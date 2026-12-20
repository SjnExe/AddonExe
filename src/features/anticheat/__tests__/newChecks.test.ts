import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import { MockConstructable } from '@core/__tests__/__mocks__/utils.js';
import * as configLoader from '@core/config/configurations.js';
import * as playerCache from '@core/data/playerCache.js';
import { _clearCombatCheckForTest, handleEntityHit } from '@features/anticheat/combatCheck.js';
import { _resetGraceManagerForTest } from '@features/anticheat/core/graceManager.js';
import * as flagManager from '@features/anticheat/flagManager.js';
import { _resetMovementCheckForTest, checkPlayersGenerator } from '@features/anticheat/movementCheck.js';
import {
  _clearNoSlowCheckForTest,
  clearPlayerNoSlowState,
  evaluateNoSlowPlayers,
  handleItemStartUse,
} from '@features/anticheat/noSlowCheck.js';
import { _clearScaffoldCheckForTest, handlePlayerPlaceBlock } from '@features/anticheat/scaffoldCheck.js';
import * as sidebarManager from '@features/sidebar/manager.js';
import * as mc from '@minecraft/server';
import { MinecraftBlockTypes, MinecraftEntityTypes } from '@minecraft/vanilla-data';

describe('New AntiCheat Checks & Lag Safety', () => {
  let getAnticheatConfigSpy: ReturnType<typeof spyOn>;
  let flagSpy: ReturnType<typeof spyOn>;
  let getTpsSpy: ReturnType<typeof spyOn>;
  let getAllPlayersSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    _clearScaffoldCheckForTest();
    _clearNoSlowCheckForTest();
    _resetGraceManagerForTest();
    flagManager._resetFlagManagerForTest();
    getAnticheatConfigSpy = spyOn(configLoader, 'getAnticheatConfig').mockReturnValue({
      enabled: true,
      consoleNotifications: false,
      scaffoldCheck: {
        enabled: true,
        notifyStaff: false,
        flagDecaySeconds: 60,
        violations: [],
        maxPlacementsPerTick: 2,
        checkImpossibleAngle: true,
      },
      noSlowCheck: {
        enabled: true,
        notifyStaff: false,
        flagDecaySeconds: 60,
        violations: [],
        maxSpeedWhileUsing: 5.5,
      },
      movementCheck: {
        enabled: true,
        notifyStaff: false,
        flagDecaySeconds: 60,
        violations: [{ threshold: 1, command: 'kick {player} Speed' }],
        maxSpeed: 11.5,
        maxSpeedIce: 30,
        maxSpeedElytra: 80,
        flightDetection: false,
        invalidSprint: true,
      },
    } as ReturnType<typeof configLoader.getAnticheatConfig>);
  });

  afterEach(() => {
    _clearScaffoldCheckForTest();
    _clearNoSlowCheckForTest();
    _resetGraceManagerForTest();
    flagManager._resetFlagManagerForTest();
    getAnticheatConfigSpy?.mockRestore();
    flagSpy?.mockRestore();
    getTpsSpy?.mockRestore();
    getAllPlayersSpy?.mockRestore();
  });

  it('scaffoldCheck flags fast-place when exceeding maxPlacementsPerTick', () => {
    flagSpy = spyOn(flagManager, 'flag').mockImplementation(() => {});
    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const player = new PlayerMock('p_scaf', 'Scaffolder');
    player.getGameMode = () => mc.GameMode.Survival;
    player.getViewDirection = () => ({ x: 0, y: -1, z: 0 });

    const block = { location: { x: 0, y: 63, z: 0 } } as mc.Block;
    const event = { player, block } as unknown as mc.PlayerPlaceBlockAfterEvent;

    handlePlayerPlaceBlock(event);
    handlePlayerPlaceBlock(event);
    expect(flagSpy).not.toHaveBeenCalled();

    handlePlayerPlaceBlock(event);
    expect(flagSpy).toHaveBeenCalledTimes(1);
    expect(flagSpy).toHaveBeenCalledWith(player, 'scaffoldCheck', expect.stringContaining('FastPlace:'), 1, {
      category: 'world',
      confidence: 'low',
    });
  });

  it('scaffoldCheck flags impossible backward placement angle after sustained violations', () => {
    flagSpy = spyOn(flagManager, 'flag').mockImplementation(() => true);
    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const player = new PlayerMock('p_angle', 'BackwardPlacer');
    player.getGameMode = () => mc.GameMode.Survival;
    player.getHeadLocation = () => ({ x: 0, y: 65.62, z: 0 });
    // Looking +Z while placing behind at -Z
    player.getViewDirection = () => ({ x: 0, y: 0, z: 1 });

    const block = { location: { x: 0, y: 64, z: -3 } } as mc.Block;
    const event = { player, block } as unknown as mc.PlayerPlaceBlockAfterEvent;

    // Simulate distinct ticks so FastPlace does not fire
    const originalTick = mc.system.currentTick;
    try {
      for (let i = 0; i < 3; i++) {
        (mc.system as { currentTick: number }).currentTick = originalTick + i + 1;
        handlePlayerPlaceBlock(event);
      }
      expect(flagSpy).not.toHaveBeenCalled();

      (mc.system as { currentTick: number }).currentTick = originalTick + 4;
      handlePlayerPlaceBlock(event);
      expect(flagSpy).toHaveBeenCalledTimes(1);
      expect(flagSpy).toHaveBeenCalledWith(player, 'scaffoldCheck', expect.stringContaining('Scaffold Angle:'), 1, {
        category: 'world',
        confidence: 'low',
      });
    } finally {
      (mc.system as { currentTick: number }).currentTick = originalTick;
    }
  });

  it('flagManager suppresses movement flags during severe server TPS drop (< 15.5)', () => {
    getTpsSpy = spyOn(sidebarManager, 'getCurrentTps').mockReturnValue({ tps: '14.0', tpsNum: 14.0 });
    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const player = new PlayerMock('p_tps', 'LaggyServerPlayer');
    const mockRunCommand = mock();
    Object.defineProperty(player, 'dimension', { value: { runCommand: mockRunCommand }, writable: true });

    flagManager.flag(player, 'movementCheck', 'Speed spike during server freeze', 5, { category: 'movement' });
    expect(mockRunCommand).not.toHaveBeenCalled();
  });

  it('flagManager skips severe kick/ban punishments for high-ping players (> 200ms)', () => {
    getTpsSpy = spyOn(sidebarManager, 'getCurrentTps').mockReturnValue({ tps: '20.0', tpsNum: 20.0 });
    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const player = new PlayerMock('p_ping', 'HighPingPlayer');
    player.getPing = () => 280;
    const mockRunCommand = mock();
    Object.defineProperty(player, 'dimension', { value: { runCommand: mockRunCommand }, writable: true });

    flagManager.flag(player, 'movementCheck', 'Speed spike at 280ms ping', 5, { category: 'movement' });
    expect(mockRunCommand).not.toHaveBeenCalled();
  });

  it('noSlowCheck does not flag when no players are using items, and flags sustained sprint while using an item', () => {
    flagSpy = spyOn(flagManager, 'flag').mockImplementation(() => true);
    getAllPlayersSpy = spyOn(playerCache, 'getAllPlayersFromCache').mockReturnValue([]);
    evaluateNoSlowPlayers();
    clearPlayerNoSlowState('none');
    expect(flagSpy).not.toHaveBeenCalled();

    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const player = new PlayerMock('p_noslow', 'FastEater');
    player.getGameMode = () => mc.GameMode.Survival;
    player.isOnGround = true;
    player.isSprinting = true;
    player.getVelocity = () => ({ x: 0.45, y: 0, z: 0 }); // 9.0 bps (> 5.5)

    getAllPlayersSpy.mockReturnValue([player]);
    const nowSpy = spyOn(Date, 'now').mockReturnValue(1000);
    handleItemStartUse({ source: player } as unknown as mc.ItemStartUseAfterEvent);
    evaluateNoSlowPlayers();
    expect(flagSpy).not.toHaveBeenCalled(); // Within 500ms startup grace

    nowSpy.mockReturnValue(2000);
    evaluateNoSlowPlayers();
    evaluateNoSlowPlayers();
    evaluateNoSlowPlayers();
    expect(flagSpy).toHaveBeenCalledTimes(1);
    expect(flagSpy).toHaveBeenCalledWith(player, 'noSlowCheck', expect.stringContaining('NoSlow:'), 1, {
      category: 'movement',
      confidence: 'low',
    });
    nowSpy.mockRestore();
  });

  it('flagManager respects adminBypass toggle (false logs admin violations, true exempts)', async () => {
    const permissionEngine = await import('@core/permissions/permissionEngine.js');
    const logManager = await import('@features/anticheat/logManager.js');
    const permSpy = spyOn(permissionEngine, 'hasPermission').mockReturnValue(true);
    const logSpy = spyOn(logManager, 'addFlagLog').mockImplementation(() => {});

    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const admin = new PlayerMock('admin_1', 'AdminTester');

    // adminBypass: true -> exempt
    getAnticheatConfigSpy.mockReturnValue({
      enabled: true,
      adminBypass: true,
      consoleNotifications: false,
      itemCheck: { enabled: true, notifyStaff: false, flagDecaySeconds: 300, violations: [] },
    } as ReturnType<typeof configLoader.getAnticheatConfig>);
    flagManager.flag(admin, 'itemCheck', 'Banned Item: minecraft:bedrock');
    expect(logSpy).not.toHaveBeenCalled();

    // adminBypass: false -> flagged & logged
    getAnticheatConfigSpy.mockReturnValue({
      enabled: true,
      adminBypass: false,
      consoleNotifications: false,
      itemCheck: { enabled: true, notifyStaff: false, flagDecaySeconds: 300, violations: [] },
    } as ReturnType<typeof configLoader.getAnticheatConfig>);
    flagManager.flag(admin, 'itemCheck', 'Banned Item: minecraft:bedrock');
    expect(logSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledWith('AdminTester', 'itemCheck', 1, 'Banned Item: minecraft:bedrock');

    permSpy.mockRestore();
    logSpy.mockRestore();
  });

  it('scaffoldCheck flags AirPlace when placed with no adjacent solid block and supports 6-neighbor checks', () => {
    flagSpy = spyOn(flagManager, 'flag').mockImplementation(() => true);
    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const player = new PlayerMock('p_airplace', 'AirPlacer');
    player.getGameMode = () => mc.GameMode.Survival;
    player.getHeadLocation = () => ({ x: 0, y: 65.62, z: 0 });
    player.getViewDirection = () => ({ x: 0, y: -1, z: 0 });

    const airNeighbor = { isAir: true, isLiquid: false, typeId: MinecraftBlockTypes.Air };
    const solidNeighbor = { isAir: false, isLiquid: false, typeId: MinecraftBlockTypes.Stone };
    const liquidNeighbor = { isAir: false, isLiquid: true, typeId: MinecraftBlockTypes.Water };
    const placedLoc = { x: 0, y: 63, z: 0 };

    const originalTick = mc.system.currentTick;
    let tickOffset = 1;
    try {
      // 1. Each of the 6 cardinal neighbors providing solid support -> 0 flags & short-circuits native reads
      const offsets = [
        { x: 1, y: 0, z: 0 },
        { x: -1, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 },
        { x: 0, y: -1, z: 0 },
        { x: 0, y: 0, z: 1 },
        { x: 0, y: 0, z: -1 },
      ];
      for (const offset of offsets) {
        let getBlockCalls = 0;
        const block = {
          typeId: MinecraftBlockTypes.Stone,
          location: placedLoc,
          dimension: {
            getBlock: (pos: mc.Vector3) => {
              getBlockCalls++;
              if (
                pos.x === placedLoc.x + offset.x &&
                pos.y === placedLoc.y + offset.y &&
                pos.z === placedLoc.z + offset.z
              ) {
                return solidNeighbor;
              }
              return airNeighbor;
            },
          },
        } as unknown as mc.Block;
        for (let i = 0; i < 3; i++) {
          (mc.system as { currentTick: number }).currentTick = originalTick + tickOffset++;
          handlePlayerPlaceBlock({ player, block } as unknown as mc.PlayerPlaceBlockAfterEvent);
        }
        expect(flagSpy).not.toHaveBeenCalled();
        expect(getBlockCalls).toBeLessThanOrEqual(3 * (offsets.indexOf(offset) + 1));
      }

      // 2. Undefined neighbor (unloaded chunk) -> treated as supported -> 0 flags
      const unloadedBlock = {
        typeId: MinecraftBlockTypes.Stone,
        location: placedLoc,
        dimension: { getBlock: () => undefined },
      } as unknown as mc.Block;
      for (let i = 0; i < 3; i++) {
        (mc.system as { currentTick: number }).currentTick = originalTick + tickOffset++;
        handlePlayerPlaceBlock({ player, block: unloadedBlock } as unknown as mc.PlayerPlaceBlockAfterEvent);
      }
      expect(flagSpy).not.toHaveBeenCalled();

      // 3. Liquid-only neighbor -> not solid support -> flags AirPlace on 2nd placement
      const liquidOnlyBlock = {
        typeId: MinecraftBlockTypes.Stone,
        location: placedLoc,
        dimension: {
          getBlock: (pos: mc.Vector3) => (pos.x === 1 && pos.y === 63 && pos.z === 0 ? liquidNeighbor : airNeighbor),
        },
      } as unknown as mc.Block;
      (mc.system as { currentTick: number }).currentTick = originalTick + tickOffset++;
      handlePlayerPlaceBlock({ player, block: liquidOnlyBlock } as unknown as mc.PlayerPlaceBlockAfterEvent);
      expect(flagSpy).not.toHaveBeenCalled();

      (mc.system as { currentTick: number }).currentTick = originalTick + tickOffset++;
      handlePlayerPlaceBlock({ player, block: liquidOnlyBlock } as unknown as mc.PlayerPlaceBlockAfterEvent);
      expect(flagSpy).toHaveBeenCalledTimes(1);
      expect(flagSpy).toHaveBeenCalledWith(player, 'scaffoldCheck', expect.stringContaining('AirPlace:'), 1, {
        category: 'world',
        confidence: 'low',
      });
    } finally {
      (mc.system as { currentTick: number }).currentTick = originalTick;
    }
  });

  it('combatCheck clamps vertical hitbox for tall mobs and flags wall-hits', () => {
    _clearCombatCheckForTest();
    flagSpy = spyOn(flagManager, 'flag').mockImplementation(() => true);
    getAnticheatConfigSpy.mockReturnValue({
      enabled: true,
      combatCheck: {
        enabled: true,
        notifyStaff: false,
        flagDecaySeconds: 60,
        violations: [],
        maxCps: 20,
        maxReach: 4.5,
        checkAutoClicker: false,
        checkReach: true,
        checkAngle: false,
        checkLineOfSight: true,
      },
    } as ReturnType<typeof configLoader.getAnticheatConfig>);

    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const attacker = new PlayerMock('p_combat_los', 'WallHitter');
    attacker.typeId = MinecraftEntityTypes.Player;
    attacker.getGameMode = () => mc.GameMode.Survival;
    attacker.getHeadLocation = () => ({ x: 0, y: 65.62, z: 0 });
    attacker.getPing = () => 20;

    // 1. Tall Enderman at horizontal distance 3.8, feet at 63.0 (within 4.5 + 0.35 reach when clamped to hitbox!)
    const rayState: { block?: { isAir: boolean; typeId: string } } = {};
    Object.defineProperty(attacker, 'dimension', {
      value: {
        getBlockFromRay: () => (rayState.block ? { block: rayState.block } : undefined),
      },
      writable: true,
    });

    const enderman = {
      id: 'ender_1',
      typeId: MinecraftEntityTypes.Enderman,
      location: { x: 3.8, y: 63.0, z: 0 },
      isValid: true,
    } as unknown as mc.Entity;

    for (let i = 0; i < 4; i++) {
      handleEntityHit({ damagingEntity: attacker, hitEntity: enderman } as unknown as mc.EntityHitEntityAfterEvent);
    }
    expect(flagSpy).not.toHaveBeenCalled();

    // 2. Solid stone wall between attacker and target -> flags Wall Hit on 3rd hit
    rayState.block = { isAir: false, typeId: MinecraftBlockTypes.Stone };
    for (let i = 0; i < 3; i++) {
      handleEntityHit({ damagingEntity: attacker, hitEntity: enderman } as unknown as mc.EntityHitEntityAfterEvent);
    }
    expect(flagSpy).toHaveBeenCalledTimes(1);
    expect(flagSpy).toHaveBeenCalledWith(attacker, 'combatCheck', expect.stringContaining('Wall Hit:'), 1, {
      category: 'combat',
      confidence: 'low',
    });

    // 3. Exempt block (Glass) followed by solid block (Stone) still flags Wall Hit
    flagSpy.mockClear();
    _clearCombatCheckForTest();
    const glassBlock = { isAir: false, typeId: MinecraftBlockTypes.Glass, location: { x: 1, y: 65, z: 0 } };
    const stoneBlock = { isAir: false, typeId: MinecraftBlockTypes.Stone, location: { x: 2, y: 65, z: 0 } };
    Object.defineProperty(attacker, 'dimension', {
      value: {
        getBlockFromRay: (rayOrigin: mc.Vector3) => (rayOrigin.x < 1.5 ? { block: glassBlock } : { block: stoneBlock }),
      },
      writable: true,
    });
    for (let i = 0; i < 3; i++) {
      handleEntityHit({ damagingEntity: attacker, hitEntity: enderman } as unknown as mc.EntityHitEntityAfterEvent);
    }
    expect(flagSpy).toHaveBeenCalledTimes(1);
    expect(flagSpy).toHaveBeenCalledWith(attacker, 'combatCheck', expect.stringContaining('Wall Hit:'), 1, {
      category: 'combat',
      confidence: 'low',
    });

    // 4. Lower body blocked by Stone, upper hitbox exposed -> 0 flags
    flagSpy.mockClear();
    _clearCombatCheckForTest();
    Object.defineProperty(attacker, 'dimension', {
      value: {
        getBlockFromRay: (_rayOrigin: mc.Vector3, dir: mc.Vector3) => (dir.y < 0 ? { block: stoneBlock } : undefined),
      },
      writable: true,
    });
    for (let i = 0; i < 4; i++) {
      handleEntityHit({ damagingEntity: attacker, hitEntity: enderman } as unknown as mc.EntityHitEntityAfterEvent);
    }
    expect(flagSpy).not.toHaveBeenCalled();

    _clearCombatCheckForTest();
  });

  it('movementCheck clears gliding position sample so first walking sample after landing is not flagged', () => {
    _resetMovementCheckForTest();
    flagSpy = spyOn(flagManager, 'flag').mockImplementation(() => true);
    const movementCfg = {
      enabled: true,
      antiNetherRoof: {
        enabled: false,
      },
      movementCheck: {
        enabled: true,
        notifyStaff: false,
        flagDecaySeconds: 60,
        violations: [],
        maxSpeed: 9,
        maxSpeedIce: 30,
        maxSpeedElytra: 45,
        checkPositionSpeed: true,
        flightDetection: false,
      },
    } as ReturnType<typeof configLoader.getAnticheatConfig>;
    getAnticheatConfigSpy.mockReturnValue(movementCfg);

    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const player = new PlayerMock('p_glide_land', 'ElytraLander');
    player.getGameMode = () => mc.GameMode.Survival;
    player.getVelocity = () => ({ x: 0.1, y: 0, z: 0 });
    player.isGliding = true;
    player.location = { x: 0, y: 80, z: 0 };
    getAllPlayersSpy = spyOn(playerCache, 'getAllPlayersFromCache').mockReturnValue([player]);

    let fakeNow = 200000;
    const nowSpy = spyOn(Date, 'now').mockImplementation(() => fakeNow);

    // Tick 1: gliding at x=0
    for (const _ of checkPlayersGenerator(movementCfg)) {
      // drain
    }
    // Tick 2: gliding fast to x=12 over 250ms
    fakeNow += 250;
    player.location = { x: 12, y: 65, z: 0 };
    for (const _ of checkPlayersGenerator(movementCfg)) {
      // drain
    }
    // Tick 3: landed & walking at x=12.5 after 250ms (must NOT compare against gliding x=12 or x=0)
    fakeNow += 250;
    player.isGliding = false;
    player.location = { x: 12.5, y: 64, z: 0 };
    for (const _ of checkPlayersGenerator(movementCfg)) {
      // drain
    }
    expect(flagSpy).not.toHaveBeenCalled();

    nowSpy.mockRestore();
    _resetMovementCheckForTest();
  });

  it('flagManager parses duration-only /ban {player} 7d template without treating 7d as reason', async () => {
    const banMod = await import('@features/moderation/commands/ban.js');
    const banSpy = spyOn(banMod, 'banPlayer').mockImplementation(() => {});

    getAnticheatConfigSpy.mockReturnValue({
      enabled: true,
      adminBypass: false,
      consoleNotifications: false,
      itemCheck: {
        enabled: true,
        notifyStaff: false,
        flagDecaySeconds: 300,
        violations: [{ threshold: 1, command: '/ban {player} 7d' }],
      },
    } as ReturnType<typeof configLoader.getAnticheatConfig>);

    const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
    const player = new PlayerMock('p_ban_dur', 'BanTarget');
    flagManager.flag(player, 'itemCheck', 'Banned Item');

    // Wait for dynamic import(ban.js) promise to settle
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(banSpy).toHaveBeenCalledTimes(1);
    expect(banSpy).toHaveBeenCalledWith(expect.anything(), player, '7d', 'Anti-cheat violation');
    banSpy.mockRestore();
  });
});
