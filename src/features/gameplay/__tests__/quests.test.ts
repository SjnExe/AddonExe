import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';

import { StorageManager } from '@core/data/storageManager.js';

import {
  claimQuestReward,
  getPlayerQuestStatuses,
  loadQuestState,
  recordQuestEvent,
  setQuestsConfig,
} from '../quests/manager.js';

describe('Configurable Quests & Achievements', () => {
  let stored: unknown;
  let saveSpy: ReturnType<typeof spyOn>;
  let loadSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    stored = undefined;
    saveSpy = spyOn(StorageManager.prototype, 'save').mockImplementation((data: unknown) => {
      stored = data;
      return true;
    });
    loadSpy = spyOn(StorageManager.prototype, 'load').mockImplementation(() => stored);
    setQuestsConfig({
      enabled: true,
      definitions: [
        {
          id: 'daily_mine',
          name: 'Daily Mine',
          description: 'Mine 3 blocks',
          eventType: 'blockBreak',
          scope: 'daily',
          target: 3,
          rewardMoney: 100,
        },
        {
          id: 'once_trade',
          name: 'First Trade',
          description: 'Complete 1 trade',
          eventType: 'tradeComplete',
          scope: 'once',
          target: 1,
          rewardMoney: 50,
        },
      ],
    });
    loadQuestState();
  });

  afterEach(() => {
    saveSpy.mockRestore();
    loadSpy.mockRestore();
    setQuestsConfig({ enabled: false });
  });

  it('ignores events when disabled', () => {
    setQuestsConfig({ enabled: false });
    expect(recordQuestEvent('p1', 'blockBreak', 5, 1000)).toEqual([]);
  });

  it('tracks progress, resets daily quests on new day, and prevents double claims', () => {
    const day1 = Date.UTC(2026, 0, 1, 12, 0, 0);
    const day2 = Date.UTC(2026, 0, 2, 12, 0, 0);

    expect(recordQuestEvent('p1', 'blockBreak', 2, day1)).toEqual([]);
    expect(saveSpy).toHaveBeenCalledTimes(1);
    expect(saveSpy).toHaveBeenCalledWith({
      p1: {
        daily_mine: {
          progress: 2,
          completed: false,
          claimed: false,
          periodKey: '2026-1-1',
        },
      },
    });
    expect(claimQuestReward('p1', 'daily_mine', day1).ok).toBeFalse();

    const completed = recordQuestEvent('p1', 'blockBreak', 2, day1);
    expect(completed.map((q) => q.id)).toEqual(['daily_mine']);

    expect(claimQuestReward('p1', 'daily_mine', day1)).toEqual({ ok: true, rewardMoney: 100 });
    expect(claimQuestReward('p1', 'daily_mine', day1).ok).toBeFalse();

    // Next UTC day resets daily quest progress
    const statusesDay2 = getPlayerQuestStatuses('p1', day2);
    const daily = statusesDay2.find((s) => s.definition.id === 'daily_mine')!;
    expect(daily.status.progress).toBe(0);
    expect(daily.status.completed).toBeFalse();
    expect(daily.status.claimed).toBeFalse();
  });
});
