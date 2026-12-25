import { StorageManager } from '@core/data/storageManager.js';
import { recordGameResult } from '@features/games/leaderboard/manager.js';
import { isDefined, isNonEmptyString, isNumber } from '@lib/guards.js';

const storage = new StorageManager('exe:physicalEvents');
const maxCheckpointsPerPreset = 50;

/** Supported in-world physical game types with staff-friendly setup. */
export type PhysicalGameType = 'parkour' | 'spleef' | 'koth' | 'hidenseek' | 'hunt' | 'floorislava' | 'hotpotato';

/** Serialized 3D coordinate in a specific dimension. */
export interface EventLocation {
  dimensionId: string;
  x: number;
  y: number;
  z: number;
}

/** Saved arena setup preset for a physical game type. */
export interface PhysicalArenaPreset {
  type: PhysicalGameType;
  spawn?: EventLocation;
  pos1?: EventLocation;
  pos2?: EventLocation;
  checkpoints: EventLocation[];
  zoneRadius: number;
}

/** Active in-world physical event session state. */
export interface ActivePhysicalEvent {
  type: PhysicalGameType;
  hostName: string;
  startedAt: number;
  participants: Set<string>;
  participantNames: Map<string, string>;
  eliminated: Set<string>;
  scores: Map<string, number>;
  checkpointProgress: Map<string, number>;
  hotPotatoHolderId?: string;
}

/** Complete list of supported physical game identifiers. */
export const physicalGameTypes: PhysicalGameType[] = [
  'parkour',
  'spleef',
  'koth',
  'hidenseek',
  'hunt',
  'floorislava',
  'hotpotato',
];

const presets = new Map<PhysicalGameType, PhysicalArenaPreset>();
let activeEvent: ActivePhysicalEvent | undefined;

const physicalGameTypeSet = new Set<string>(physicalGameTypes);

function isValidEventLocation(loc: unknown): loc is EventLocation {
  if (!isDefined(loc) || typeof loc !== 'object') {
    return false;
  }
  const candidate = loc as Partial<EventLocation>;
  return (
    isNonEmptyString(candidate.dimensionId) &&
    isNumber(candidate.x) &&
    Number.isFinite(candidate.x) &&
    isNumber(candidate.y) &&
    Number.isFinite(candidate.y) &&
    isNumber(candidate.z) &&
    Number.isFinite(candidate.z)
  );
}

/**
 * Checks whether a string is a valid physical game identifier.
 *
 * @param value Raw game type string.
 * @returns True if supported.
 */
export function isPhysicalGameType(value: string): value is PhysicalGameType {
  return physicalGameTypeSet.has(value);
}

/** Loads persisted physical arena presets from storage. */
export function loadPhysicalEvents(): void {
  presets.clear();
  const data = storage.load<Record<string, PhysicalArenaPreset>>();
  if (!isDefined(data) || typeof data !== 'object') {
    return;
  }
  for (const [key, preset] of Object.entries(data)) {
    if (isPhysicalGameType(key) && isDefined(preset) && typeof preset === 'object') {
      presets.set(key, {
        type: key,
        ...(isValidEventLocation(preset.spawn) ? { spawn: preset.spawn } : {}),
        ...(isValidEventLocation(preset.pos1) ? { pos1: preset.pos1 } : {}),
        ...(isValidEventLocation(preset.pos2) ? { pos2: preset.pos2 } : {}),
        checkpoints: Array.isArray(preset.checkpoints)
          ? preset.checkpoints.filter(isValidEventLocation).slice(0, maxCheckpointsPerPreset)
          : [],
        zoneRadius: isNumber(preset.zoneRadius) ? Math.max(2, Math.floor(preset.zoneRadius)) : 8,
      });
    }
  }
}

/**
 * Persists all physical arena presets to storage.
 *
 * @returns True if storage saved successfully.
 */
export function savePhysicalEvents(): boolean {
  return storage.save(Object.fromEntries(presets.entries()));
}

/**
 * Returns the saved arena preset for a game type, or undefined if unset.
 *
 * @param type Physical game type.
 * @returns Arena preset or undefined.
 */
export function getArenaPreset(type: PhysicalGameType): PhysicalArenaPreset | undefined {
  return presets.get(type);
}

function getOrCreatePreset(type: PhysicalGameType): PhysicalArenaPreset {
  const existing = presets.get(type);
  if (isDefined(existing)) {
    return existing;
  }
  const created: PhysicalArenaPreset = { type, checkpoints: [], zoneRadius: 8 };
  presets.set(type, created);
  return created;
}

/**
 * Saves a staff-captured location point (`spawn`, `pos1`, `pos2`, or `checkpoint`) for a physical game.
 *
 * @param type Physical game type.
 * @param slot Point slot to set.
 * @param location Captured world coordinates and dimension ID.
 * @returns Updated arena preset.
 */
export function setArenaPoint(
  type: PhysicalGameType,
  slot: 'spawn' | 'pos1' | 'pos2' | 'checkpoint',
  location: EventLocation,
): PhysicalArenaPreset {
  if (!isValidEventLocation(location)) {
    throw new Error('Invalid arena location coordinates.');
  }
  const preset = getOrCreatePreset(type);
  if (slot !== 'spawn' && isDefined(preset.spawn) && preset.spawn.dimensionId !== location.dimensionId) {
    throw new Error(`Arena ${slot} must be in the same dimension as spawn (${preset.spawn.dimensionId}).`);
  }
  if (slot === 'checkpoint' && preset.checkpoints.length >= maxCheckpointsPerPreset) {
    throw new Error(`Maximum of ${maxCheckpointsPerPreset} checkpoints reached for ${type}.`);
  }
  const rounded: EventLocation = {
    dimensionId: location.dimensionId,
    x: Math.floor(location.x) + 0.5,
    y: Math.floor(location.y),
    z: Math.floor(location.z) + 0.5,
  };
  const previousSlotValue = slot === 'checkpoint' ? undefined : preset[slot];
  if (slot === 'checkpoint') {
    preset.checkpoints.push(rounded);
  } else {
    preset[slot] = rounded;
  }
  if (!savePhysicalEvents()) {
    if (slot === 'checkpoint') {
      preset.checkpoints.pop();
    } else if (isDefined(previousSlotValue)) {
      preset[slot] = previousSlotValue;
    } else {
      delete preset[slot];
    }
    throw new Error('Failed to save arena preset to storage.');
  }
  return preset;
}

/**
 * Clears saved checkpoints for a parkour or checkpoint course.
 *
 * @param type Physical game type.
 * @returns True if checkpoints were cleared and persisted.
 */
export function clearArenaCheckpoints(type: PhysicalGameType): boolean {
  const preset = presets.get(type);
  if (!isDefined(preset)) {
    return true;
  }
  const previous = [...preset.checkpoints];
  preset.checkpoints = [];
  if (!savePhysicalEvents()) {
    preset.checkpoints = previous;
    return false;
  }
  return true;
}

/**
 * Returns the currently running physical event session, if any.
 *
 * @returns Active event session or undefined.
 */
export function getActivePhysicalEvent(): ActivePhysicalEvent | undefined {
  return activeEvent;
}

/**
 * Starts a physical event session if a spawn point has been configured.
 *
 * @param type Physical game type to launch.
 * @param hostName Name of the staff member hosting the event.
 * @returns Result object indicating success or missing setup details.
 */
export function startPhysicalEvent(
  type: PhysicalGameType,
  hostName: string,
): { ok: boolean; error?: string; event?: ActivePhysicalEvent } {
  if (isDefined(activeEvent)) {
    return { ok: false, error: `Event "${activeEvent.type}" is already running. Stop it first.` };
  }
  const preset = presets.get(type);
  if (!isDefined(preset) || !isDefined(preset.spawn)) {
    return { ok: false, error: `No spawn set for "${type}". Run /eventgame setup ${type} spawn first.` };
  }
  activeEvent = {
    type,
    hostName,
    startedAt: Date.now(),
    participants: new Set<string>(),
    participantNames: new Map<string, string>(),
    eliminated: new Set<string>(),
    scores: new Map<string, number>(),
    checkpointProgress: new Map<string, number>(),
  };
  return { ok: true, event: activeEvent };
}

/**
 * Registers a player as a participant in the active physical event.
 *
 * @param playerId Unique player ID.
 * @param playerName Display name of the player.
 * @returns Result object indicating success or error message.
 */
export function joinPhysicalEvent(playerId: string, playerName: string): { ok: boolean; error?: string } {
  if (!isDefined(activeEvent)) {
    return { ok: false, error: 'No physical event is currently active.' };
  }
  if (activeEvent.eliminated.has(playerId)) {
    return { ok: false, error: 'You have already been eliminated from this event.' };
  }
  if (activeEvent.participants.has(playerId)) {
    return { ok: false, error: 'You have already joined this event.' };
  }
  activeEvent.participants.add(playerId);
  activeEvent.participantNames.set(playerId, playerName);
  activeEvent.scores.set(playerId, 0);
  activeEvent.checkpointProgress.set(playerId, 0);
  return { ok: true };
}

/**
 * Removes a player from the active physical event (e.g. on disconnect).
 *
 * @param playerId Unique player ID.
 */
export function leavePhysicalEvent(playerId: string): void {
  if (!isDefined(activeEvent)) {
    return;
  }
  activeEvent.participants.delete(playerId);
  activeEvent.participantNames.delete(playerId);
  activeEvent.eliminated.delete(playerId);
  activeEvent.scores.delete(playerId);
  activeEvent.checkpointProgress.delete(playerId);
  if (activeEvent.hotPotatoHolderId === playerId) {
    activeEvent.hotPotatoHolderId = undefined;
  }
}

/**
 * Marks a participant as eliminated (used for Spleef, Floor-is-Lava, Hide & Seek, Hot Potato).
 *
 * @param playerId Player ID to eliminate.
 * @returns Remaining active (non-eliminated) participant count.
 */
export function eliminateEventParticipant(playerId: string): number {
  if (!isDefined(activeEvent)) {
    return 0;
  }
  if (!activeEvent.participants.has(playerId)) {
    return [...activeEvent.participants].filter((id) => !activeEvent!.eliminated.has(id)).length;
  }
  activeEvent.eliminated.add(playerId);
  if (activeEvent.hotPotatoHolderId === playerId) {
    activeEvent.hotPotatoHolderId = undefined;
  }
  return [...activeEvent.participants].filter((id) => !activeEvent!.eliminated.has(id)).length;
}

/**
 * Increments a participant's score (used for KOTH, Fishing Contest, Mob Hunt).
 *
 * @param playerId Player ID to award points to.
 * @param delta Points to add.
 * @returns Updated score for the participant.
 */
export function addEventScore(playerId: string, delta: number): number {
  if (!isDefined(activeEvent) || !activeEvent.participants.has(playerId) || !Number.isFinite(delta)) {
    return 0;
  }
  const next = Math.max(0, (activeEvent.scores.get(playerId) ?? 0) + delta);
  activeEvent.scores.set(playerId, next);
  return next;
}

/**
 * Stops the active physical event and returns the top scoreboard entries.
 *
 * @returns Summary of the stopped event, or undefined if none was running.
 */
export function stopPhysicalEvent():
  | {
      type: PhysicalGameType;
      standings: Array<{ playerId: string; playerName: string; score: number; eliminated: boolean }>;
    }
  | undefined {
  if (!isDefined(activeEvent)) {
    return undefined;
  }
  const ended = activeEvent;
  activeEvent = undefined;
  const standings = [...ended.participants]
    .map((playerId) => ({
      playerId,
      playerName: ended.participantNames.get(playerId) ?? playerId,
      score: ended.scores.get(playerId) ?? 0,
      eliminated: ended.eliminated.has(playerId),
    }))
    .sort((a, b) => Number(a.eliminated) - Number(b.eliminated) || b.score - a.score);

  const winner = standings[0];
  if (isDefined(winner) && !winner.eliminated) {
    recordGameResult(ended.type, winner.playerId, winner.playerName, 'win', Math.max(10, winner.score));
  }
  return { type: ended.type, standings };
}
