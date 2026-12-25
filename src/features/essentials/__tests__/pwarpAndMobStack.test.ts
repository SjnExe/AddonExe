import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';

import { StorageManager } from '@core/data/storageManager.js';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

import { applyMobStackTag, computeMobStackMerge, formatMobStackLabel, parseMobStackCount } from '../mobStacking.js';
import {
  createPlayerWarp,
  deletePlayerWarp,
  getPlayerWarp,
  getWarpAverageRating,
  listPlayerWarps,
  loadPlayerWarps,
  ratePlayerWarp,
  setPlayerWarpConfig,
} from '../pwarp/manager.js';

describe('Player Warps Manager', () => {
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
    setPlayerWarpConfig({ enabled: true, maxWarpsPerPlayer: 2, maxVisitFee: 500 });
    loadPlayerWarps();
  });

  afterEach(() => {
    saveSpy.mockRestore();
    loadSpy.mockRestore();
    setPlayerWarpConfig({ enabled: false });
  });

  it('rejects creation when disabled', () => {
    setPlayerWarpConfig({ enabled: false });
    const res = createPlayerWarp({
      name: 'shop1',
      ownerId: 'u1',
      ownerName: 'Alice',
      dimensionId: MinecraftDimensionTypes.Overworld,
      x: 10,
      y: 64,
      z: 20,
    });
    expect(res.ok).toBeFalse();
  });

  it('creates, filters, rates, and deletes player warps respecting limits', () => {
    const r1 = createPlayerWarp({
      name: 'Mall',
      ownerId: 'u1',
      ownerName: 'Alice',
      dimensionId: MinecraftDimensionTypes.Overworld,
      x: 10,
      y: 64,
      z: 20,
      category: 'shop',
      visitFee: 50,
    });
    expect(r1.ok).toBeTrue();
    expect(getPlayerWarp('mall')?.ownerName).toBe('Alice');
    expect(listPlayerWarps('shop').length).toBe(1);

    const selfRate = ratePlayerWarp('Mall', 'u1', 5);
    expect(selfRate.ok).toBeFalse();
    expect(ratePlayerWarp('Mall', 'u2', 5).ok).toBeTrue();
    expect(ratePlayerWarp('Mall', 'u3', 3).ok).toBeTrue();
    expect(getWarpAverageRating(getPlayerWarp('Mall')!)).toBe(4);

    expect(deletePlayerWarp('Mall', 'u2', false).ok).toBeFalse();
    expect(deletePlayerWarp('Mall', 'u1', false).ok).toBeTrue();
    expect(getPlayerWarp('Mall')).toBeUndefined();
  });
});

describe('Mob Stacking Helpers', () => {
  it('parses tags, merges within maxStackSize, and formats plain labels', () => {
    expect(parseMobStackCount(['other', 'exe_stack:7'])).toBe(7);
    expect(parseMobStackCount([])).toBe(1);
    expect(computeMobStackMerge(12, 8, 16)).toEqual({ merged: 16, overflow: 4 });
    expect(computeMobStackMerge(4, 5, 16)).toEqual({ merged: 9, overflow: 0 });
    expect(formatMobStackLabel('custom:zombie', 5)).toBe('§e5x §fzombie');

    const tags = ['exe_stack:2'];
    const entity = {
      isValid: true,
      typeId: 'custom:zombie',
      nameTag: '',
      getTags: () => [...tags],
      removeTag: (t: string) => {
        const idx = tags.indexOf(t);
        if (idx >= 0) {
          tags.splice(idx, 1);
        }
        return true;
      },
      addTag: (t: string) => {
        tags.push(t);
        return true;
      },
    };
    expect(applyMobStackTag(entity, 5)).toBeTrue();
    expect(tags).toEqual(['exe_stack:5']);
    expect(entity.nameTag).toBe('§e5x §fzombie');
    expect(applyMobStackTag(entity, Number.NaN)).toBeFalse();
    expect(applyMobStackTag(entity, 2.5)).toBeFalse();
  });
});
