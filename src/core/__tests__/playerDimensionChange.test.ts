import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import * as configManager from '@core/config/configManager.js';
import * as playerDataManager from '@core/data/playerDataManager.js';
import handlePlayerDimensionChange from '@core/events/playerDimensionChange.js';
import * as permissionEngine from '@core/permissions/permissionEngine.js';
import * as teleportUtils from '@features/teleport/utils.js';
import * as mc from '@minecraft/server';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

import defaultConfig from '../../config.js';

describe('playerDimensionChange', () => {
  let getConfigSpy: ReturnType<typeof spyOn>;
  let getLockStateSpy: ReturnType<typeof spyOn>;
  let hasPermissionSpy: ReturnType<typeof spyOn>;
  let teleportSpy: ReturnType<typeof spyOn>;
  let safeLocSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      ...defaultConfig,
      dimensionLock: { netherLock: false, endLock: false, allowAdminBypass: true },
    } as typeof defaultConfig);
    getLockStateSpy = spyOn(playerDataManager, 'getLockState').mockReturnValue(false);
    hasPermissionSpy = spyOn(permissionEngine, 'hasPermission').mockReturnValue(false);
    safeLocSpy = spyOn(teleportUtils, 'findSafeLocation').mockImplementation((_dim, loc) => loc);
    teleportSpy = spyOn(teleportUtils, 'teleportPlayerWithTransition').mockImplementation(() => {});
  });

  afterEach(() => {
    getConfigSpy.mockRestore();
    getLockStateSpy.mockRestore();
    hasPermissionSpy.mockRestore();
    safeLocSpy.mockRestore();
    teleportSpy.mockRestore();
  });

  function createEvent(
    toDimId: string,
    source: mc.PlayerDimensionChangeSource,
  ): { event: mc.PlayerDimensionChangeAfterEvent; sendMessage: ReturnType<typeof mock> } {
    const sendMessage = mock();
    const player = {
      id: 'p1',
      name: 'Steve',
      isValid: true,
      sendMessage,
    } as unknown as mc.Player;

    const event = {
      player,
      fromDimension: { id: MinecraftDimensionTypes.Overworld } as mc.Dimension,
      fromLocation: { x: 10, y: 64, z: 10 },
      toDimension: { id: toDimId } as mc.Dimension,
      toLocation: { x: 0, y: 64, z: 0 },
      source,
    } as unknown as mc.PlayerDimensionChangeAfterEvent;

    return { event, sendMessage };
  }

  it('returns non-admin player with portal message when Nether is locked and source is Portal', () => {
    getLockStateSpy.mockImplementation((dim) => dim === 'nether');
    const { event, sendMessage } = createEvent(MinecraftDimensionTypes.Nether, mc.PlayerDimensionChangeSource.Portal);

    handlePlayerDimensionChange(event);

    expect(teleportSpy).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith('§cThe nether dimension is currently locked.');
  });

  it('sends teleport-specific message when End is locked and source is TeleportCommand', () => {
    getLockStateSpy.mockImplementation((dim) => dim === 'end');
    const { event, sendMessage } = createEvent(
      MinecraftDimensionTypes.TheEnd,
      mc.PlayerDimensionChangeSource.TeleportCommand,
    );

    handlePlayerDimensionChange(event);

    expect(teleportSpy).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith('§cThe end dimension is currently locked. Teleport blocked.');
  });

  it('sends respawn-specific message when Nether is locked and source is PlayerRespawn', () => {
    getLockStateSpy.mockImplementation((dim) => dim === 'nether');
    const { event, sendMessage } = createEvent(
      MinecraftDimensionTypes.Nether,
      mc.PlayerDimensionChangeSource.PlayerRespawn,
    );

    handlePlayerDimensionChange(event);

    expect(teleportSpy).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith('§cThe nether dimension is currently locked. Returned to safety.');
  });

  it('allows admin bypass when dimensionLock.allowAdminBypass is enabled', () => {
    getLockStateSpy.mockReturnValue(true);
    hasPermissionSpy.mockReturnValue(true);
    const { event, sendMessage } = createEvent(MinecraftDimensionTypes.TheEnd, mc.PlayerDimensionChangeSource.Portal);

    handlePlayerDimensionChange(event);

    expect(teleportSpy).not.toHaveBeenCalled();
    expect(sendMessage).not.toHaveBeenCalled();
  });
});
