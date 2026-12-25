import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';

import { StorageManager } from '@core/data/storageManager.js';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

import {
  addEventScore,
  clearArenaCheckpoints,
  eliminateEventParticipant,
  getActivePhysicalEvent,
  getArenaPreset,
  joinPhysicalEvent,
  leavePhysicalEvent,
  loadPhysicalEvents,
  physicalGameTypes,
  setArenaPoint,
  startPhysicalEvent,
  stopPhysicalEvent,
} from '../physicalEvents/manager.js';

describe('Physical Event Games Manager', () => {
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
    stopPhysicalEvent();
    loadPhysicalEvents();
  });

  afterEach(() => {
    stopPhysicalEvent();
    saveSpy.mockRestore();
    loadSpy.mockRestore();
  });

  it('supports all 7 confirmed physical game types', () => {
    expect(physicalGameTypes).toEqual(['parkour', 'spleef', 'koth', 'hidenseek', 'hunt', 'floorislava', 'hotpotato']);
  });

  it('requires spawn setup before starting an event', () => {
    const res = startPhysicalEvent('spleef', 'Admin');
    expect(res.ok).toBeFalse();
  });

  it('captures spawn and checkpoints, runs a session, and computes standings', () => {
    setArenaPoint('parkour', 'spawn', { dimensionId: MinecraftDimensionTypes.Overworld, x: 10, y: 64, z: 20 });
    setArenaPoint('parkour', 'checkpoint', { dimensionId: MinecraftDimensionTypes.Overworld, x: 20, y: 70, z: 20 });
    expect(getArenaPreset('parkour')?.checkpoints.length).toBe(1);

    const started = startPhysicalEvent('parkour', 'Admin');
    expect(started.ok).toBeTrue();
    expect(joinPhysicalEvent('p1', 'Alice').ok).toBeTrue();
    expect(joinPhysicalEvent('p2', 'Bob').ok).toBeTrue();
    expect(addEventScore('p1', 100)).toBe(100);
    expect(addEventScore('p2', 50)).toBe(50);
    expect(eliminateEventParticipant('p2')).toBe(1);

    const summary = stopPhysicalEvent();
    expect(summary?.type).toBe('parkour');
    expect(summary?.standings[0]?.playerName).toBe('Alice');
    expect(summary?.standings[1]?.eliminated).toBeTrue();
    expect(getActivePhysicalEvent()).toBeUndefined();

    clearArenaCheckpoints('parkour');
    expect(getArenaPreset('parkour')?.checkpoints.length).toBe(0);
  });

  it('removes disconnected players from active events', () => {
    setArenaPoint('koth', 'spawn', { dimensionId: MinecraftDimensionTypes.Overworld, x: 0, y: 64, z: 0 });
    startPhysicalEvent('koth', 'Admin');
    joinPhysicalEvent('p1', 'Alice');
    leavePhysicalEvent('p1');
    expect(getActivePhysicalEvent()?.participants.size).toBe(0);
  });
});
