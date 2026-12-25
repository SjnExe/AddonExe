import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import * as configManager from '@core/config/configManager.js';
import * as playerCache from '@core/data/playerCache.js';
import * as playerDataManager from '@core/data/playerDataManager.js';
import { StorageManager } from '@core/data/storageManager.js';
import * as mc from '@minecraft/server';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

import { jailPlayer, unjailPlayer } from '../commands/jail.js';
import {
  getJailEntry,
  getJailLocation,
  getJailRadius,
  isJailMuted,
  isPlayerJailed,
  jailPlayerEntry,
  loadJailState,
  releasePlayerEntry,
  setJailLocation,
} from '../jailManager.js';
import * as punishmentManager from '../punishmentManager.js';

describe('Jail Manager & Commands', () => {
  let storedState: unknown;
  let saveSpy: ReturnType<typeof spyOn>;
  let loadSpy: ReturnType<typeof spyOn>;
  let getConfigSpy: ReturnType<typeof spyOn>;
  let validateSpy: ReturnType<typeof spyOn>;
  let getIdSpy: ReturnType<typeof spyOn>;
  let getNameSpy: ReturnType<typeof spyOn>;
  let findPlayerSpy: ReturnType<typeof spyOn>;
  let getDimensionSpy: ReturnType<typeof spyOn>;
  const teleportMock = mock();

  beforeEach(() => {
    storedState = undefined;
    teleportMock.mockClear();
    saveSpy = spyOn(StorageManager.prototype, 'save').mockImplementation((data: unknown) => {
      storedState = data;
      return true;
    });
    loadSpy = spyOn(StorageManager.prototype, 'load').mockImplementation(() => storedState);
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({ jail: { muteInmates: false } } as never);
    validateSpy = spyOn(punishmentManager, 'validateModerationTarget').mockReturnValue(true);
    getIdSpy = spyOn(playerDataManager, 'getPlayerIdByName').mockReturnValue('target_1');
    getNameSpy = spyOn(playerDataManager, 'getPlayerNameById').mockReturnValue('BadPlayer');
    findPlayerSpy = spyOn(playerCache, 'findPlayerByName').mockReturnValue(undefined);
    getDimensionSpy = spyOn(mc.world, 'getDimension').mockReturnValue({
      id: MinecraftDimensionTypes.Overworld,
    } as unknown as mc.Dimension);
    loadJailState();
  });

  afterEach(() => {
    saveSpy.mockRestore();
    loadSpy.mockRestore();
    getConfigSpy.mockRestore();
    validateSpy.mockRestore();
    getIdSpy.mockRestore();
    getNameSpy.mockRestore();
    findPlayerSpy.mockRestore();
    getDimensionSpy.mockRestore();
  });

  it('persists jail location and clamps containment radius', () => {
    setJailLocation({ dimensionId: MinecraftDimensionTypes.Overworld, x: 10, y: 64, z: -5 }, 1);
    expect(getJailLocation()).toEqual({ dimensionId: MinecraftDimensionTypes.Overworld, x: 10, y: 64, z: -5 });
    expect(getJailRadius()).toBe(2);

    setJailLocation({ dimensionId: MinecraftDimensionTypes.Overworld, x: 10, y: 64, z: -5 }, 999);
    expect(getJailRadius()).toBe(64);
  });

  it('tracks active inmates and respects expiration', () => {
    jailPlayerEntry({
      playerId: 'p_active',
      playerName: 'Active',
      jailedBy: 'Admin',
      reason: 'Testing',
      expiresAt: Date.now() + 60_000,
    });
    jailPlayerEntry({
      playerId: 'p_expired',
      playerName: 'Expired',
      jailedBy: 'Admin',
      reason: 'Old',
      expiresAt: Date.now() - 1000,
    });

    expect(isPlayerJailed('p_active')).toBeTrue();
    expect(isPlayerJailed('p_expired')).toBeFalse();
    expect(releasePlayerEntry('p_active')?.playerName).toBe('Active');
    expect(getJailEntry('p_active')).toBeUndefined();
  });

  it('rejects /jail when no jail cell is configured', () => {
    const sendMessage = mock();
    const executor = { sendMessage } as unknown as mc.CommandResult;
    const target = {
      id: 'target_1',
      name: 'BadPlayer',
      isValid: true,
      location: { x: 0, y: 64, z: 0 },
      dimension: { id: MinecraftDimensionTypes.Overworld },
      teleport: teleportMock,
      sendMessage: mock(),
      playSound: mock(),
    } as unknown as mc.Player;

    jailPlayer(executor as never, target, '10m', 'Griefing');

    expect(isPlayerJailed('target_1')).toBeFalse();
    expect(teleportMock).not.toHaveBeenCalled();
    expect(sendMessage).toHaveBeenCalledWith(
      '§cNo jail location has been configured. An admin must run /setjail first.',
    );
  });

  it('jails and unjails a player, saving and restoring returnLocation', () => {
    setJailLocation({ dimensionId: MinecraftDimensionTypes.Overworld, x: 100, y: 70, z: 100 }, 5);

    const executor = { sendMessage: mock() };
    const target = {
      id: 'target_1',
      name: 'BadPlayer',
      isValid: true,
      location: { x: 12, y: 65, z: -30 },
      dimension: { id: MinecraftDimensionTypes.Overworld },
      teleport: teleportMock,
      sendMessage: mock(),
      playSound: mock(),
    } as unknown as mc.Player;

    jailPlayer(executor as never, target, '10m', 'Spam');
    expect(isPlayerJailed('target_1')).toBeTrue();
    expect(getJailEntry('target_1')?.returnLocation).toEqual({
      dimensionId: MinecraftDimensionTypes.Overworld,
      x: 12,
      y: 65,
      z: -30,
    });
    expect(teleportMock).toHaveBeenCalledTimes(1);

    findPlayerSpy.mockReturnValue(target);
    unjailPlayer(executor as never, 'BadPlayer');
    expect(isPlayerJailed('target_1')).toBeFalse();
    expect(teleportMock).toHaveBeenCalledTimes(2);
    expect(teleportMock.mock.calls[1]?.[0]).toEqual({ x: 12, y: 65, z: -30 });
  });

  it('tracks muted inmates separately and respects expiration', () => {
    setJailLocation({ dimensionId: MinecraftDimensionTypes.Overworld, x: 100, y: 70, z: 100 }, 5);
    const executor = { sendMessage: mock() };
    const target = {
      id: 'target_1',
      name: 'BadPlayer',
      isValid: true,
      location: { x: 0, y: 64, z: 0 },
      dimension: { id: MinecraftDimensionTypes.Overworld },
      teleport: teleportMock,
      sendMessage: mock(),
      playSound: mock(),
    } as unknown as mc.Player;

    jailPlayer(executor as never, target, '10m', 'Spam', true);
    expect(isJailMuted('target_1')).toBeTrue();

    jailPlayerEntry({
      playerId: 'p_unmuted',
      playerName: 'Quiet',
      jailedBy: 'Admin',
      reason: 'Timeout',
      expiresAt: Date.now() + 60_000,
    });
    expect(isJailMuted('p_unmuted')).toBeFalse();

    jailPlayerEntry({
      playerId: 'p_expired_muted',
      playerName: 'Old',
      jailedBy: 'Admin',
      reason: 'Old',
      expiresAt: Date.now() - 1000,
      muted: true,
    });
    expect(isJailMuted('p_expired_muted')).toBeFalse();
  });
});
