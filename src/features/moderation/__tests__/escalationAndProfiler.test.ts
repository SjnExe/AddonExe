import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import * as configManager from '@core/config/configManager.js';
import * as playerUtils from '@core/utils/player.js';
import * as mc from '@minecraft/server';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

import { collectLagProfile } from '../commands/lagprofiler.js';
import { evaluateWarnEscalation } from '../escalation.js';
import * as jailManager from '../jailManager.js';
import * as punishmentManager from '../punishmentManager.js';

describe('Warn Escalation Ladder', () => {
  let getConfigSpy: ReturnType<typeof spyOn>;
  let addPunishmentSpy: ReturnType<typeof spyOn>;
  let kickSpy: ReturnType<typeof spyOn>;
  let getJailLocSpy: ReturnType<typeof spyOn>;
  let jailEntrySpy: ReturnType<typeof spyOn>;
  let teleportSpy: ReturnType<typeof spyOn>;

  const makeTarget = () =>
    ({
      id: 'p1',
      name: 'RuleBreaker',
      isValid: true,
      dimension: { id: MinecraftDimensionTypes.Overworld },
      location: { x: 10, y: 64, z: 20 },
      sendMessage: mock(),
    }) as unknown as mc.Player;

  beforeEach(() => {
    addPunishmentSpy = spyOn(punishmentManager, 'addPunishment').mockImplementation(() => {});
    kickSpy = spyOn(playerUtils, 'kickPlayer').mockImplementation(() => true);
    getJailLocSpy = spyOn(jailManager, 'getJailLocation').mockReturnValue({
      dimensionId: MinecraftDimensionTypes.Overworld,
      x: 0,
      y: 70,
      z: 0,
    });
    jailEntrySpy = spyOn(jailManager, 'jailPlayerEntry').mockImplementation(() => {});
    teleportSpy = spyOn(jailManager, 'teleportToJailLocation').mockReturnValue(true);
  });

  afterEach(() => {
    getConfigSpy?.mockRestore();
    addPunishmentSpy.mockRestore();
    kickSpy.mockRestore();
    getJailLocSpy.mockRestore();
    jailEntrySpy.mockRestore();
    teleportSpy.mockRestore();
  });

  it('does nothing when escalation is disabled', () => {
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      escalation: {
        enabled: false,
        steps: [{ warnCount: 3, action: 'mute', duration: '30m' }],
      },
    } as never);

    const executor = { sendMessage: mock() };
    const result = evaluateWarnEscalation(executor as never, makeTarget(), 3, 'Spam');
    expect(result).toBeUndefined();
    expect(addPunishmentSpy).not.toHaveBeenCalled();
  });

  it('auto-mutes on matching warn threshold when enabled', () => {
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      escalation: {
        enabled: true,
        steps: [{ warnCount: 3, action: 'mute', duration: '30m', reason: '3 warnings' }],
      },
    } as never);

    const executor = { sendMessage: mock() };
    const target = makeTarget();
    const result = evaluateWarnEscalation(executor as never, target, 3, 'Spam');
    expect(result).toBe('mute');
    expect(addPunishmentSpy).toHaveBeenCalledTimes(1);
    const args = addPunishmentSpy.mock.calls[0];
    expect(args[0]).toBe('p1');
    expect(args[2].type).toBe('mute');
    expect(args[2].reason).toBe('3 warnings');
  });

  it('auto-jails on matching warn threshold when jail cell is configured', () => {
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      jail: { muteInmates: true },
      escalation: {
        enabled: true,
        steps: [{ warnCount: 5, action: 'jail', duration: '1h' }],
      },
    } as never);

    const executor = { sendMessage: mock() };
    const target = makeTarget();
    const result = evaluateWarnEscalation(executor as never, target, 5, 'Grief');
    expect(result).toBe('jail');
    expect(jailEntrySpy).toHaveBeenCalledTimes(1);
    expect(jailEntrySpy.mock.calls[0][0].muted).toBeTrue();
    expect(teleportSpy).toHaveBeenCalledTimes(1);
  });

  it('skips jail escalation when no jail cell is configured', () => {
    getJailLocSpy.mockReturnValue(undefined);
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      escalation: {
        enabled: true,
        steps: [{ warnCount: 5, action: 'jail', duration: '1h' }],
      },
    } as never);

    const executor = { sendMessage: mock() };
    const result = evaluateWarnEscalation(executor as never, makeTarget(), 5, 'Grief');
    expect(result).toBeUndefined();
    expect(jailEntrySpy).not.toHaveBeenCalled();
  });

  it('auto-bans and kicks on matching ban threshold', () => {
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      escalation: {
        enabled: true,
        steps: [{ warnCount: 7, action: 'ban', duration: '1d' }],
      },
    } as never);

    const executor = { sendMessage: mock() };
    const result = evaluateWarnEscalation(executor as never, makeTarget(), 7, 'Severe');
    expect(result).toBe('ban');
    expect(addPunishmentSpy).toHaveBeenCalledTimes(1);
    expect(addPunishmentSpy.mock.calls[0][2].type).toBe('ban');
    expect(kickSpy).toHaveBeenCalledTimes(1);
  });
});

describe('Lag Profiler', () => {
  let getDimensionSpy: ReturnType<typeof spyOn>;

  afterEach(() => {
    getDimensionSpy?.mockRestore();
  });

  it('groups valid loaded entities by typeId and chunk coordinate', () => {
    const entities = [
      { isValid: true, typeId: 'entity.item', location: { x: 2, y: 64, z: 3 } },
      { isValid: true, typeId: 'entity.item', location: { x: 10, y: 64, z: 12 } },
      { isValid: true, typeId: 'entity.item', location: { x: -1, y: 64, z: 5 } },
      { isValid: true, typeId: 'entity.zombie', location: { x: 1, y: 64, z: 1 } },
      { isValid: false, typeId: 'entity.dead', location: { x: 0, y: 64, z: 0 } },
    ];
    getDimensionSpy = spyOn(mc.world, 'getDimension').mockReturnValue({
      id: MinecraftDimensionTypes.Overworld,
      getEntities: () => entities,
    } as unknown as mc.Dimension);

    const report = collectLagProfile(MinecraftDimensionTypes.Overworld, 2);
    expect(report.totalEntities).toBe(4);
    expect(report.topEntityTypes).toEqual([
      { typeId: 'entity.item', count: 3 },
      { typeId: 'entity.zombie', count: 1 },
    ]);
    expect(report.topChunks).toEqual([
      { chunkKey: '0,0', chunkX: 0, chunkZ: 0, count: 3 },
      { chunkKey: '-1,0', chunkX: -1, chunkZ: 0, count: 1 },
    ]);
  });

  it('falls back to default limit when NaN is provided', () => {
    const entities = Array.from({ length: 7 }, (_, i) => ({
      isValid: true,
      typeId: `entity.type_${i}`,
      location: { x: i * 16 + 1, y: 64, z: 0 },
    }));
    getDimensionSpy = spyOn(mc.world, 'getDimension').mockReturnValue({
      id: MinecraftDimensionTypes.Overworld,
      getEntities: () => entities,
    } as unknown as mc.Dimension);

    const report = collectLagProfile(MinecraftDimensionTypes.Overworld, Number.NaN);
    expect(report.topEntityTypes).toHaveLength(5);
    expect(report.topChunks).toHaveLength(5);
    expect(report.totalEntities).toBe(7);
  });
});
