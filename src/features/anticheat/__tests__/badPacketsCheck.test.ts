import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import { MockConstructable } from '@core/__tests__/__mocks__/utils.js';
import * as configLoader from '@core/config/configurations.js';
import {
  _clearBadPacketsCheckForTest,
  badPacketsCheck,
  handleBadPacketsBreakBlock,
  handleBadPacketsEntityHit,
  handleBadPacketsPlaceBlock,
} from '@features/anticheat/badPacketsCheck.js';
import * as flagManager from '@features/anticheat/flagManager.js';
import { EntityComponentTypes } from '@minecraft/server';
import * as mc from '@minecraft/server';
import { MinecraftEntityTypes } from '@minecraft/vanilla-data';

describe('BadPacketsCheck', () => {
  let getAnticheatConfigSpy: ReturnType<typeof spyOn>;
  let flagSpy: ReturnType<typeof spyOn>;
  const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;

  beforeEach(() => {
    _clearBadPacketsCheckForTest();
    flagSpy = spyOn(flagManager, 'flag').mockImplementation(() => true);
    getAnticheatConfigSpy = spyOn(configLoader, 'getAnticheatConfig').mockReturnValue({
      enabled: true,
      badPacketsCheck: {
        enabled: true,
        notifyStaff: true,
        flagDecaySeconds: 60,
        violations: [],
        checkSelfAttack: true,
        checkInvalidRotation: true,
        checkDeadAction: true,
        checkInvalidSlot: true,
      },
    } as ReturnType<typeof configLoader.getAnticheatConfig>);
  });

  afterEach(() => {
    _clearBadPacketsCheckForTest();
    flagSpy?.mockRestore();
    getAnticheatConfigSpy?.mockRestore();
  });

  function createSurvivalPlayer(id: string, name: string): mc.Player {
    const player = new PlayerMock(id, name);
    player.typeId = MinecraftEntityTypes.Player;
    player.getGameMode = () => mc.GameMode.Survival;
    player.getRotation = () => ({ x: 15, y: 90 });
    player.selectedSlotIndex = 0;
    player.getComponent = ((compId: string) => {
      if (compId === EntityComponentTypes.Health) {
        return { currentValue: 20 };
      }
      return undefined;
    }) as mc.Player['getComponent'];
    return player;
  }

  it('flags self-attack hits', () => {
    const player = createSurvivalPlayer('bp_self', 'SelfHitter');
    const event = {
      damagingEntity: player,
      hitEntity: player,
    } as unknown as mc.EntityHitEntityAfterEvent;

    handleBadPacketsEntityHit(event);

    expect(flagSpy).toHaveBeenCalledTimes(1);
    expect(flagSpy).toHaveBeenCalledWith(player, 'badPacketsCheck', expect.stringContaining('Self-attack'), 2, {
      category: 'world',
      confidence: 'high',
    });
  });

  it('flags impossible out-of-bounds pitch rotation on block break', () => {
    const player = createSurvivalPlayer('bp_pitch', 'Spinbot');
    player.getRotation = () => ({ x: 120, y: 0 });
    const event = { player } as unknown as mc.PlayerBreakBlockAfterEvent;

    handleBadPacketsBreakBlock(event);

    expect(flagSpy).toHaveBeenCalledTimes(1);
    expect(flagSpy).toHaveBeenCalledWith(
      player,
      'badPacketsCheck',
      expect.stringContaining('Impossible rotation pitch'),
      1,
      { category: 'world', confidence: 'high' },
    );
  });

  it('flags dead actions when health is 0 or below', () => {
    const player = createSurvivalPlayer('bp_dead', 'ZombiePlayer');
    player.getComponent = ((compId: string) => {
      if (compId === EntityComponentTypes.Health) {
        return { currentValue: 0 };
      }
      return undefined;
    }) as mc.Player['getComponent'];
    const event = { player } as unknown as mc.PlayerPlaceBlockAfterEvent;

    handleBadPacketsPlaceBlock(event);

    expect(flagSpy).toHaveBeenCalledTimes(1);
    expect(flagSpy).toHaveBeenCalledWith(player, 'badPacketsCheck', expect.stringContaining('while dead'), 1, {
      category: 'world',
      confidence: 'medium',
    });
  });

  it('flags invalid hotbar slot indices', () => {
    const player = createSurvivalPlayer('bp_slot', 'SlotSpoofer');
    player.selectedSlotIndex = 12;
    const event = { player } as unknown as mc.PlayerBreakBlockAfterEvent;

    handleBadPacketsBreakBlock(event);

    expect(flagSpy).toHaveBeenCalledTimes(1);
    expect(flagSpy).toHaveBeenCalledWith(
      player,
      'badPacketsCheck',
      expect.stringContaining('Invalid hotbar slot (12)'),
      1,
      { category: 'world', confidence: 'high' },
    );
  });

  it('does not flag valid survival actions or creative players', () => {
    const survival = createSurvivalPlayer('bp_ok', 'Legit');
    const target = new PlayerMock('bp_target', 'Target');
    handleBadPacketsEntityHit({
      damagingEntity: survival,
      hitEntity: target,
    } as unknown as mc.EntityHitEntityAfterEvent);
    handleBadPacketsBreakBlock({ player: survival } as unknown as mc.PlayerBreakBlockAfterEvent);
    handleBadPacketsPlaceBlock({ player: survival } as unknown as mc.PlayerPlaceBlockAfterEvent);

    const creative = createSurvivalPlayer('bp_creative', 'Builder');
    creative.getGameMode = () => mc.GameMode.Creative;
    creative.getRotation = () => ({ x: 180, y: 0 });
    handleBadPacketsPlaceBlock({ player: creative } as unknown as mc.PlayerPlaceBlockAfterEvent);

    expect(flagSpy).not.toHaveBeenCalled();
  });

  it('supports start, stop, and reset lifecycle cleanly', () => {
    const afterEvents = mc.world.afterEvents as unknown as Record<
      string,
      { subscribe: ReturnType<typeof mock>; unsubscribe: ReturnType<typeof mock> } | undefined
    >;
    const origEntityHit = afterEvents.entityHitEntity;
    const origBreakBlock = afterEvents.playerBreakBlock;
    const origPlaceBlock = afterEvents.playerPlaceBlock;

    const hitSignal = { subscribe: mock(() => {}), unsubscribe: mock(() => {}) };
    const breakSignal = { subscribe: mock(() => {}), unsubscribe: mock(() => {}) };
    const placeSignal = { subscribe: mock(() => {}), unsubscribe: mock(() => {}) };
    afterEvents.entityHitEntity = hitSignal;
    afterEvents.playerBreakBlock = breakSignal;
    afterEvents.playerPlaceBlock = placeSignal;

    try {
      expect(badPacketsCheck.id).toBe('badPacketsCheck');

      badPacketsCheck.start();
      expect(hitSignal.subscribe).toHaveBeenCalledTimes(1);
      expect(hitSignal.subscribe).toHaveBeenCalledWith(handleBadPacketsEntityHit);
      expect(breakSignal.subscribe).toHaveBeenCalledTimes(1);
      expect(breakSignal.subscribe).toHaveBeenCalledWith(handleBadPacketsBreakBlock);
      expect(placeSignal.subscribe).toHaveBeenCalledTimes(1);
      expect(placeSignal.subscribe).toHaveBeenCalledWith(handleBadPacketsPlaceBlock);

      // Repeated start must be idempotent
      badPacketsCheck.start();
      expect(hitSignal.subscribe).toHaveBeenCalledTimes(1);
      expect(breakSignal.subscribe).toHaveBeenCalledTimes(1);
      expect(placeSignal.subscribe).toHaveBeenCalledTimes(1);

      // Reset clears registration guard so subsequent start() re-subscribes
      badPacketsCheck.reset();
      expect(hitSignal.unsubscribe).not.toHaveBeenCalled();

      badPacketsCheck.start();
      expect(hitSignal.subscribe).toHaveBeenCalledTimes(2);
      expect(breakSignal.subscribe).toHaveBeenCalledTimes(2);
      expect(placeSignal.subscribe).toHaveBeenCalledTimes(2);

      // Stop unsubscribes active listeners and is idempotent on repeat
      badPacketsCheck.stop();
      expect(hitSignal.unsubscribe).toHaveBeenCalledTimes(1);
      expect(hitSignal.unsubscribe).toHaveBeenCalledWith(handleBadPacketsEntityHit);
      expect(breakSignal.unsubscribe).toHaveBeenCalledTimes(1);
      expect(breakSignal.unsubscribe).toHaveBeenCalledWith(handleBadPacketsBreakBlock);
      expect(placeSignal.unsubscribe).toHaveBeenCalledTimes(1);
      expect(placeSignal.unsubscribe).toHaveBeenCalledWith(handleBadPacketsPlaceBlock);

      badPacketsCheck.stop();
      expect(hitSignal.unsubscribe).toHaveBeenCalledTimes(1);
      expect(breakSignal.unsubscribe).toHaveBeenCalledTimes(1);
      expect(placeSignal.unsubscribe).toHaveBeenCalledTimes(1);
    } finally {
      afterEvents.entityHitEntity = origEntityHit;
      afterEvents.playerBreakBlock = origBreakBlock;
      afterEvents.playerPlaceBlock = origPlaceBlock;
    }
  });
});
