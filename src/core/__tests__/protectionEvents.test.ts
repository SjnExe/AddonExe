import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import * as configManager from '@core/config/configManager.js';
import * as playerDataManager from '@core/data/playerDataManager.js';
import {
  handleBeforeEntityHurt,
  handleBeforeExplosion,
  handleBeforeItemUse,
  handlePlayerInteractWithBlock,
  handlePortalActivate,
} from '@core/events/protectionEvents.js';
import * as protectionService from '@core/events/protectionService.js';
import { isLocationInSpawn } from '@core/events/protectionService.js';
import * as landclaimManager from '@features/essentials/protection/landclaim/manager.js';
import { setHome } from '@features/teleport/home/manager.js';
import * as mc from '@minecraft/server';
import {
  MinecraftBlockTypes,
  MinecraftDimensionTypes,
  MinecraftEntityTypes,
  MinecraftItemTypes,
} from '@minecraft/vanilla-data';

import defaultConfig from '../../config.js';

describe('protectionEvents & spawn safety', () => {
  let getConfigSpy: any;
  let protectionFlagsSpy: any;

  beforeEach(() => {
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      ...defaultConfig,
      spawn: {
        ...defaultConfig.spawn,
        spawnLocation: {
          x: 0,
          y: 64,
          z: 0,
          dimensionId: MinecraftDimensionTypes.Overworld,
        },
      },
      spawnProtection: {
        ...defaultConfig.spawnProtection,
        enabled: true,
        protectionRadius: 50,
        allowAdminBypass: true,
      },
    } as any);
  });

  afterEach(() => {
    getConfigSpy?.mockRestore();
    protectionFlagsSpy?.mockRestore();
  });

  it('isLocationInSpawn correctly identifies coordinates inside and outside spawn radius', () => {
    expect(isLocationInSpawn({ x: 10, y: 64, z: 10 }, MinecraftDimensionTypes.Overworld)).toBeTrue();
    expect(isLocationInSpawn({ x: 55, y: 64, z: 0 }, MinecraftDimensionTypes.Overworld)).toBeFalse();
    expect(isLocationInSpawn({ x: 0, y: 64, z: 0 }, MinecraftDimensionTypes.Nether)).toBeFalse();
  });

  it('prevents non-admin players from setting home in spawn', () => {
    const fakePlayer = {
      id: 'p1',
      name: 'Tester',
      location: { x: 5, y: 64, z: 5 },
      dimension: { id: MinecraftDimensionTypes.Overworld },
      hasTag: () => false,
    } as unknown as mc.Player;

    const res = setHome(fakePlayer, 'myhome');
    expect(res.success).toBeFalse();
    expect(res.message).toContain('spawn area');
  });

  it.each([MinecraftItemTypes.FlintAndSteel, MinecraftItemTypes.FireCharge])(
    'cancels fire starter item %s in PvP-protected zones during block interaction and item use',
    (itemTypeId) => {
      protectionFlagsSpy = spyOn(protectionService, 'getProtectionFlags').mockReturnValue({
        preventPvP: true,
        preventBlockInteraction: false,
        preventBlockPlacing: false,
        preventBlockBreaking: false,
        preventExplosions: false,
        preventMobGriefing: false,
        preventItemDrop: false,
        preventProjectileUsage: false,
      });

      const fakePlayer = new mc.Player('p_griefer', 'Griefer');
      fakePlayer.location = { x: 0, y: 64, z: 0 };
      fakePlayer.dimension = { id: MinecraftDimensionTypes.Overworld } as any;

      const fakeBlock = {
        location: { x: 0, y: 64, z: 0 },
      } as unknown as mc.Block;

      // Test block interaction
      const fakeInteractEvent = {
        player: fakePlayer,
        block: fakeBlock,
        blockFace: mc.Direction.Up,
        itemStack: { typeId: itemTypeId },
        cancel: false,
      } as unknown as mc.PlayerInteractWithBlockBeforeEvent;

      handlePlayerInteractWithBlock(fakeInteractEvent);
      expect(fakeInteractEvent.cancel).toBeTrue();

      // Test item use
      const fakeItemUseEvent = {
        source: fakePlayer,
        itemStack: { typeId: itemTypeId },
        cancel: false,
      } as unknown as mc.ItemUseBeforeEvent;

      handleBeforeItemUse(fakeItemUseEvent);
      expect(fakeItemUseEvent.cancel).toBeTrue();
    },
  );

  it('cancels fire starters when attempting cross-boundary ignition into protected zones', () => {
    protectionFlagsSpy = spyOn(protectionService, 'getProtectionFlags').mockImplementation((loc) => {
      // Zone boundary at x = 0 (x >= 0 is protected safezone, x < 0 is unprotected wilderness)
      const isInside = loc.x >= 0;
      return {
        preventPvP: isInside,
        preventBlockInteraction: false,
        preventBlockPlacing: false,
        preventBlockBreaking: false,
        preventExplosions: false,
        preventMobGriefing: false,
        preventItemDrop: false,
        preventProjectileUsage: false,
      };
    });

    const outsidePlayer = new mc.Player('p_outside', 'OutsideGriefer');
    outsidePlayer.location = { x: -5, y: 64, z: 0 };
    outsidePlayer.dimension = { id: MinecraftDimensionTypes.Overworld } as any;

    const outsideBlock = {
      location: { x: -1, y: 64, z: 0 },
    } as unknown as mc.Block;

    // Player outside clicks East face of outside block (target placement lands at x = 0, inside protected safezone)
    const crossBorderEvent = {
      player: outsidePlayer,
      block: outsideBlock,
      blockFace: mc.Direction.East,
      itemStack: { typeId: MinecraftItemTypes.FlintAndSteel },
      cancel: false,
    } as unknown as mc.PlayerInteractWithBlockBeforeEvent;

    handlePlayerInteractWithBlock(crossBorderEvent);
    expect(crossBorderEvent.cancel).toBeTrue();
  });

  it('normalizes fractional player location to block coordinates when evaluating fire starter protection', () => {
    protectionFlagsSpy = spyOn(protectionService, 'getProtectionFlags').mockImplementation((loc) => {
      // Zone bounds: [0, 0, 0] to [10, 10, 10]
      const inZone = loc.x >= 0 && loc.x <= 10 && loc.y >= 0 && loc.y <= 10 && loc.z >= 0 && loc.z <= 10;
      return {
        preventPvP: inZone,
        preventHostileDamage: false,
        preventHostileMobSpawning: false,
        preventBlockBreaking: false,
        preventBlockPlacing: false,
        preventExplosions: false,
        preventBlockInteraction: false,
        preventItemPickup: false,
        preventFallDamage: false,
        preventMagicDamage: false,
        preventMobGriefing: false,
        preventEntityInteraction: false,
        preventProjectileUsage: false,
      };
    });

    // Player stands inside block coordinate 10 at fractional position (10.7, 64, 5.2)
    const insidePlayer = new mc.Player('p_fractional', 'FractionalPlayer');
    insidePlayer.location = { x: 10.7, y: 5, z: 5.2 };
    insidePlayer.dimension = { id: MinecraftDimensionTypes.Overworld } as any;

    const blockOutside = {
      location: { x: 11, y: 5, z: 5 },
    } as unknown as mc.Block;

    const event = {
      player: insidePlayer,
      block: blockOutside,
      blockFace: mc.Direction.East,
      itemStack: { typeId: MinecraftItemTypes.FlintAndSteel },
      cancel: false,
    } as unknown as mc.PlayerInteractWithBlockBeforeEvent;

    handlePlayerInteractWithBlock(event);
    expect(event.cancel).toBeTrue();
  });

  it.each([
    mc.EntityDamageCause.fire,
    mc.EntityDamageCause.fireTick,
    mc.EntityDamageCause.lava,
    mc.EntityDamageCause.campfire,
    mc.EntityDamageCause.soulCampfire,
  ])('cancels %s burning damage in PvP-protected safezones', (cause) => {
    expect(cause).toBeDefined();

    const victim = {
      id: 'victim_p',
      typeId: MinecraftEntityTypes.Player,
      isValid: true,
      location: { x: 0, y: 64, z: 0 },
      dimension: { id: MinecraftDimensionTypes.Overworld },
    } as unknown as mc.Player;

    const fakeEvent = {
      hurtEntity: victim,
      damageSource: {
        cause,
      },
      cancel: false,
    } as unknown as mc.EntityHurtBeforeEvent;

    handleBeforeEntityHurt(fakeEvent);
    expect(fakeEvent.cancel).toBeTrue();
  });

  it('empties impacted blocks and cancels explosion when preventExplosions is active', () => {
    const fakeBlock = {
      location: { x: 0, y: 64, z: 0 },
    } as unknown as mc.Block;

    let clearedBlocks: mc.Block[] | undefined;
    const fakeEvent = {
      source: undefined,
      dimension: { id: MinecraftDimensionTypes.Overworld },
      getImpactedBlocks: () => [fakeBlock],
      setImpactedBlocks: (blocks: mc.Block[]) => {
        clearedBlocks = blocks;
      },
      cancel: false,
    } as unknown as mc.ExplosionBeforeEvent;

    handleBeforeExplosion(fakeEvent);
    expect(fakeEvent.cancel).toBeTrue();
    expect(clearedBlocks).toEqual([]);
  });

  it('allows explosions and entity damage when preventExplosions is disabled', () => {
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      spawn: {
        cooldownSeconds: 60,
        teleportWarmupSeconds: 10,
        cost: 0,
        syncWorldSpawn: true,
        worldSpawnRadius: 1,
        spawnLocation: {
          x: 0,
          y: 64,
          z: 0,
          dimensionId: MinecraftDimensionTypes.Overworld,
        },
      },
      spawnProtection: {
        enabled: true,
        protectionRadius: 32,
        preventExplosions: false,
      },
    } as any);

    const fakeBlock = {
      location: { x: 0, y: 64, z: 0 },
    } as unknown as mc.Block;

    let clearedBlocks: mc.Block[] | undefined;
    const explosionEvent = {
      source: undefined,
      dimension: { id: MinecraftDimensionTypes.Overworld },
      getImpactedBlocks: () => [fakeBlock],
      setImpactedBlocks: (blocks: mc.Block[]) => {
        clearedBlocks = blocks;
      },
      cancel: false,
    } as unknown as mc.ExplosionBeforeEvent;

    handleBeforeExplosion(explosionEvent);
    expect(explosionEvent.cancel).toBeFalse();
    expect(clearedBlocks).toBeUndefined();

    const victim = {
      id: 'victim_exp_allowed',
      typeId: MinecraftEntityTypes.Player,
      location: { x: 0, y: 64, z: 0 },
      dimension: { id: MinecraftDimensionTypes.Overworld },
    } as unknown as mc.Entity;

    const hurtEvent = {
      hurtEntity: victim,
      damageSource: {
        cause: mc.EntityDamageCause.blockExplosion,
      },
      cancel: false,
    } as unknown as mc.EntityHurtBeforeEvent;

    handleBeforeEntityHurt(hurtEvent);
    expect(hurtEvent.cancel).toBeFalse();
  });

  it.each([
    { cause: mc.EntityDamageCause.entityExplosion, typeId: MinecraftEntityTypes.Player },
    { cause: mc.EntityDamageCause.blockExplosion, typeId: MinecraftEntityTypes.Player },
    { cause: mc.EntityDamageCause.entityExplosion, typeId: MinecraftEntityTypes.Cow },
    { cause: mc.EntityDamageCause.blockExplosion, typeId: MinecraftEntityTypes.Cow },
  ])('cancels entity damage from $cause for $typeId when preventExplosions is active', ({ cause, typeId }) => {
    const victim = {
      id: 'victim_exp',
      typeId,
      isValid: true,
      location: { x: 0, y: 64, z: 0 },
      dimension: { id: MinecraftDimensionTypes.Overworld },
    } as unknown as mc.Entity;

    const fakeEvent = {
      hurtEntity: victim,
      damageSource: {
        cause,
      },
      cancel: false,
    } as unknown as mc.EntityHurtBeforeEvent;

    handleBeforeEntityHurt(fakeEvent);
    expect(fakeEvent.cancel).toBeTrue();
  });

  it('cancels player attack on non-hostile entity when preventEntityInteraction is active', () => {
    protectionFlagsSpy = spyOn(protectionService, 'getProtectionFlags').mockReturnValue({
      preventEntityInteraction: true,
    } as any);

    const attacker = {
      id: 'attacker_1',
      name: 'Player1',
      typeId: MinecraftEntityTypes.Player,
      isValid: true,
      hasTag: () => false,
      onScreenDisplay: { setActionBar: mock() },
    } as unknown as mc.Player;

    const victim = {
      id: 'cow_1',
      typeId: MinecraftEntityTypes.Cow,
      isValid: true,
      location: { x: 0, y: 64, z: 0 },
      dimension: { id: MinecraftDimensionTypes.Overworld },
      getComponent: () => ({ hasTypeFamily: (family: string) => family === 'mob' }),
    } as unknown as mc.Entity;

    const fakeEvent = {
      hurtEntity: victim,
      damageSource: {
        cause: mc.EntityDamageCause.entityAttack,
        damagingEntity: attacker,
      },
      cancel: false,
    } as unknown as mc.EntityHurtBeforeEvent;

    handleBeforeEntityHurt(fakeEvent);
    expect(fakeEvent.cancel).toBeTrue();
  });

  it('allows player attack on monster entity even when preventEntityInteraction is active', () => {
    protectionFlagsSpy = spyOn(protectionService, 'getProtectionFlags').mockReturnValue({
      preventEntityInteraction: true,
    } as any);

    const attacker = {
      id: 'attacker_2',
      name: 'Player2',
      typeId: MinecraftEntityTypes.Player,
      isValid: true,
      hasTag: () => false,
      onScreenDisplay: { setActionBar: mock() },
    } as unknown as mc.Player;

    const victim = {
      id: 'zombie_1',
      typeId: MinecraftEntityTypes.Zombie,
      isValid: true,
      location: { x: 0, y: 64, z: 0 },
      dimension: { id: MinecraftDimensionTypes.Overworld },
      getComponent: () => ({ hasTypeFamily: (family: string) => family === 'monster' }),
    } as unknown as mc.Entity;

    const fakeEvent = {
      hurtEntity: victim,
      damageSource: {
        cause: mc.EntityDamageCause.entityAttack,
        damagingEntity: attacker,
      },
      cancel: false,
    } as unknown as mc.EntityHurtBeforeEvent;

    handleBeforeEntityHurt(fakeEvent);
    expect(fakeEvent.cancel).toBeFalse();
  });

  it('extinguishes Nether portal on portalActivate when netherLock is active', () => {
    const lockSpy = spyOn(playerDataManager, 'getLockState').mockImplementation((dim) => dim === 'nether');
    const setType = mock();
    const dimension = {
      id: MinecraftDimensionTypes.Overworld,
      getBlock: () => ({ typeId: MinecraftBlockTypes.Portal, setType }),
    } as unknown as mc.Dimension;
    const player = {
      id: 'p_portal_1',
      name: 'PortalUser',
      isValid: true,
      hasTag: () => false,
      onScreenDisplay: { setActionBar: mock() },
    } as unknown as mc.Player;

    handlePortalActivate({
      dimension,
      location: { x: 0, y: 64, z: 0 },
      player,
    } as unknown as mc.PortalActivateAfterEvent);

    lockSpy.mockRestore();
    expect(setType).toHaveBeenCalledWith(MinecraftBlockTypes.Air);
  });

  it('extinguishes Nether portal on portalActivate inside claimed land without permission', () => {
    const lockSpy = spyOn(playerDataManager, 'getLockState').mockReturnValue(false);
    const modifySpy = spyOn(landclaimManager, 'canPlayerModify').mockReturnValue(false);
    protectionFlagsSpy = spyOn(protectionService, 'getProtectionFlags').mockReturnValue({
      preventBlockPlacing: false,
    } as any);
    const setType = mock();
    const dimension = {
      id: MinecraftDimensionTypes.Overworld,
      getBlock: () => ({ typeId: MinecraftBlockTypes.Portal, setType }),
    } as unknown as mc.Dimension;
    const player = {
      id: 'p_portal_2',
      name: 'ClaimTrespasser',
      isValid: true,
      onScreenDisplay: { setActionBar: mock() },
    } as unknown as mc.Player;

    handlePortalActivate({
      dimension,
      location: { x: 50, y: 64, z: 50 },
      player,
    } as unknown as mc.PortalActivateAfterEvent);

    lockSpy.mockRestore();
    modifySpy.mockRestore();
    expect(setType).toHaveBeenCalledWith(MinecraftBlockTypes.Air);
  });
});
