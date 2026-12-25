import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';

import { MockConstructable } from '@core/__tests__/__mocks__/utils.js';
import * as configManager from '@core/config/configManager.js';
import { broadcastCustomDeathMessage, formatCustomDeathMessage } from '@features/essentials/deathMessages.js';
import * as mc from '@minecraft/server';
import { MinecraftEntityTypes } from '@minecraft/vanilla-data';

describe('customDeathMessages', () => {
  const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
  let configSpy: ReturnType<typeof spyOn> | undefined;
  let sendMessageSpy: ReturnType<typeof spyOn> | undefined;

  const baseConfig = {
    playerInfo: {
      customDeathMessages: {
        enabled: true,
        defaultMessage: '{playerName} died at {x},{y},{z}',
        killedByPlayerMessage: '{playerName} was slain by {killerName}',
        killedByEntityMessage: '{playerName} was slain by {entityName}',
        causeMessages: {
          fall: '{playerName} hit the ground too hard',
        },
      },
    },
  };

  afterEach(() => {
    configSpy?.mockRestore();
    sendMessageSpy?.mockRestore();
    configSpy = undefined;
    sendMessageSpy = undefined;
  });

  function createPlayer(id: string, name: string, loc = { x: 10.9, y: 64.2, z: -5.1 }): mc.Player {
    const p = new PlayerMock(id, name);
    p.location = loc;
    p.isValid = true;
    return p;
  }

  it('returns undefined and does not broadcast when disabled', () => {
    configSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      playerInfo: { customDeathMessages: { ...baseConfig.playerInfo.customDeathMessages, enabled: false } },
    } as any);
    sendMessageSpy = spyOn(mc.world, 'sendMessage').mockImplementation(() => {});

    const victim = createPlayer('p1', 'Alex');
    const source = { cause: 'fall' } as unknown as mc.EntityDamageSource;

    expect(formatCustomDeathMessage(victim, source)).toBeUndefined();
    broadcastCustomDeathMessage(victim, source);
    expect(sendMessageSpy).not.toHaveBeenCalled();
  });

  it('formats PvP kill message using killerName', () => {
    configSpy = spyOn(configManager, 'getConfig').mockReturnValue(baseConfig as any);
    sendMessageSpy = spyOn(mc.world, 'sendMessage').mockImplementation(() => {});

    const victim = createPlayer('p1', 'Alex');
    const killer = createPlayer('p2', 'Steve');
    const source = { cause: 'entityAttack', damagingEntity: killer } as unknown as mc.EntityDamageSource;

    const msg = formatCustomDeathMessage(victim, source, killer);
    expect(msg).toBe('Alex was slain by Steve');
    broadcastCustomDeathMessage(victim, source, killer);
    expect(sendMessageSpy).toHaveBeenCalledTimes(1);
    expect(sendMessageSpy).toHaveBeenCalledWith('Alex was slain by Steve');
  });

  it('formats cause-specific death message when configured', () => {
    configSpy = spyOn(configManager, 'getConfig').mockReturnValue(baseConfig as any);
    const victim = createPlayer('p1', 'Alex');
    const source = { cause: 'fall' } as unknown as mc.EntityDamageSource;

    expect(formatCustomDeathMessage(victim, source)).toBe('Alex hit the ground too hard');
  });

  it('formats entity kill message when no cause override matches', () => {
    configSpy = spyOn(configManager, 'getConfig').mockReturnValue(baseConfig as any);
    const victim = createPlayer('p1', 'Alex');
    const zombie = { typeId: MinecraftEntityTypes.Zombie, isValid: true } as unknown as mc.Entity;
    const source = { cause: 'entityAttack', damagingEntity: zombie } as unknown as mc.EntityDamageSource;

    expect(formatCustomDeathMessage(victim, source)).toBe('Alex was slain by Zombie');
  });

  it('falls back to default message when damagingEntity getter throws', () => {
    configSpy = spyOn(configManager, 'getConfig').mockReturnValue(baseConfig as any);
    const victim = createPlayer('p1', 'Alex', { x: 10.9, y: 64.2, z: -5.1 });
    const source = {
      cause: 'override',
      get damagingEntity() {
        throw new Error('Entity invalid');
      },
    } as unknown as mc.EntityDamageSource;

    expect(formatCustomDeathMessage(victim, source)).toBe('Alex died at 10,64,-6');
  });
});
