import { registerDataSaver } from '@core/data/dataManager.js';
import { getPlayerFromCache } from '@core/data/playerCache.js';
import { StorageManager } from '@core/data/storageManager.js';
import { debugLog, errorLog } from '@core/utils/logger.js';
import { sendMessage } from '@core/utils/messaging.js';
import { clearTrackedInterval, setTrackedInterval } from '@core/utils/timerManager.js';
import { isDefined, isNumber } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

const storage = new StorageManager('exe:jail');
const defaultJailRadius = 6;
const minJailRadius = 2;
const maxJailRadius = 64;

/** Serialized world location used for the jail cell and inmate return coordinates. */
export interface JailLocation {
  dimensionId: string;
  x: number;
  y: number;
  z: number;
}

/** Persistent record for an actively jailed player. */
export interface JailEntry {
  playerId: string;
  playerName: string;
  jailedBy: string;
  reason: string;
  /** Epoch timestamp in milliseconds when the sentence expires, or `null` for permanent. */
  expiresAt: number | null;
  /** Whether the inmate is blocked from sending chat messages while jailed. */
  muted?: boolean;
  returnLocation?: JailLocation;
}

interface PersistedJailState {
  cell?: JailLocation;
  radius: number;
  inmates: Record<string, JailEntry>;
}

let cellLocation: JailLocation | undefined;
let jailRadius = defaultJailRadius;
const inmates = new Map<string, JailEntry>();
let needsSave = false;
let enforcementIntervalId: number | undefined;

function clampRadius(radius: number): number {
  if (!Number.isFinite(radius)) {
    return defaultJailRadius;
  }
  return Math.max(minJailRadius, Math.min(maxJailRadius, Math.floor(radius)));
}

function isValidLocation(loc: unknown): loc is JailLocation {
  if (!isDefined(loc) || typeof loc !== 'object') {
    return false;
  }
  const candidate = loc as Partial<JailLocation>;
  return (
    typeof candidate.dimensionId === 'string' &&
    candidate.dimensionId.length > 0 &&
    isNumber(candidate.x) &&
    Number.isFinite(candidate.x) &&
    isNumber(candidate.y) &&
    Number.isFinite(candidate.y) &&
    isNumber(candidate.z) &&
    Number.isFinite(candidate.z)
  );
}

/** Loads persisted jail location, radius, and active inmates from world dynamic properties. */
export function loadJailState(): void {
  const data = storage.load<PersistedJailState>();
  inmates.clear();
  cellLocation = undefined;
  jailRadius = defaultJailRadius;

  if (!isDefined(data) || typeof data !== 'object') {
    return;
  }

  if (isValidLocation(data.cell)) {
    cellLocation = data.cell;
  }
  if (isNumber(data.radius)) {
    jailRadius = clampRadius(data.radius);
  }
  if (isDefined(data.inmates) && typeof data.inmates === 'object') {
    for (const [playerId, entry] of Object.entries(data.inmates)) {
      if (isDefined(entry) && typeof entry === 'object' && entry.playerId === playerId) {
        inmates.set(playerId, entry);
      }
    }
  }
  needsSave = false;
  debugLog(`[JailManager] Loaded ${inmates.size} active inmate(s).`);
}

/**
 * Persists the current jail configuration and inmate list to storage.
 *
 * @returns True if storage saved successfully, false otherwise.
 */
export function saveJailState(): boolean {
  const payload: PersistedJailState = {
    ...(isDefined(cellLocation) ? { cell: cellLocation } : {}),
    radius: jailRadius,
    inmates: Object.fromEntries(inmates.entries()),
  };
  const saved = storage.save(payload);
  if (saved) {
    needsSave = false;
  }
  return saved;
}

function saveJailStateIfDirty(): void {
  if (!needsSave) {
    return;
  }
  saveJailState();
}

/**
 * Sets the server jail cell location and optional containment radius.
 *
 * @param location Target jail cell coordinates and dimension ID.
 * @param radius Optional containment radius in blocks (clamped between 2 and 64).
 */
export function setJailLocation(location: JailLocation, radius?: number): void {
  cellLocation = { ...location };
  if (radius !== undefined) {
    jailRadius = clampRadius(radius);
  }
  needsSave = true;
  saveJailState();
}

/**
 * Returns the configured jail cell location, if set.
 *
 * @returns The jail location or undefined.
 */
export function getJailLocation(): JailLocation | undefined {
  return isDefined(cellLocation) ? { ...cellLocation } : undefined;
}

/**
 * Returns the configured jail containment radius in blocks.
 *
 * @returns Containment radius in blocks.
 */
export function getJailRadius(): number {
  return jailRadius;
}

/**
 * Checks whether a player currently has an active, non-expired jail sentence.
 *
 * @param playerId Target player ID.
 * @returns True if the player is actively jailed.
 */
export function isPlayerJailed(playerId: string): boolean {
  const entry = inmates.get(playerId);
  if (!isDefined(entry)) {
    return false;
  }
  if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
    return false;
  }
  return true;
}

/**
 * Checks whether a player is actively jailed and muted from chatting.
 *
 * @param playerId Target player ID.
 * @returns True if the player has an active jail sentence with chat mute enabled.
 */
export function isJailMuted(playerId: string): boolean {
  const entry = inmates.get(playerId);
  if (!isDefined(entry) || entry.muted !== true) {
    return false;
  }
  if (entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
    return false;
  }
  return true;
}

/**
 * Retrieves the active jail record for a player, if any.
 *
 * @param playerId Target player ID.
 * @returns The jail entry or undefined.
 */
export function getJailEntry(playerId: string): JailEntry | undefined {
  return inmates.get(playerId);
}

/**
 * Persists a new or updated jail record for a player.
 *
 * @param entry Jail record to store.
 */
export function jailPlayerEntry(entry: JailEntry): void {
  inmates.set(entry.playerId, entry);
  needsSave = true;
  saveJailState();
}

/**
 * Removes a player's jail record and persists the change.
 *
 * @param playerId Target player ID.
 * @returns The removed jail entry, or undefined if the player was not jailed.
 */
export function releasePlayerEntry(playerId: string): JailEntry | undefined {
  const existing = inmates.get(playerId);
  if (!isDefined(existing)) {
    return undefined;
  }
  inmates.delete(playerId);
  needsSave = true;
  saveJailState();
  return existing;
}

/**
 * Safely teleports a player to a serialized jail or return location.
 *
 * @param player Target player instance.
 * @param location Destination coordinates and dimension ID.
 * @returns True if teleportation succeeded, false otherwise.
 */
export function teleportToJailLocation(player: mc.Player, location: JailLocation): boolean {
  if (!player.isValid) {
    return false;
  }
  try {
    const dimId = location.dimensionId || MinecraftDimensionTypes.Overworld;
    const dimension = mc.world.getDimension(dimId);
    player.teleport({ x: location.x, y: location.y, z: location.z }, { dimension });
    return true;
  } catch (error: unknown) {
    errorLog(`[JailManager] Failed to teleport ${player.name}: ${String(error)}`);
    return false;
  }
}

function enforceJailBoundaries(): void {
  if (inmates.size === 0) {
    return;
  }
  const now = Date.now();
  const radiusSq = jailRadius * jailRadius;

  for (const [playerId, entry] of [...inmates.entries()]) {
    const player = getPlayerFromCache(playerId);

    if (entry.expiresAt !== null && now >= entry.expiresAt) {
      releasePlayerEntry(playerId);
      if (isDefined(player) && player.isValid) {
        if (isDefined(entry.returnLocation)) {
          teleportToJailLocation(player, entry.returnLocation);
        }
        sendMessage('§aYour jail sentence has expired. You have been released.', player);
      }
      continue;
    }

    if (!isDefined(player) || !player.isValid || !isDefined(cellLocation)) {
      continue;
    }

    const dx = player.location.x - cellLocation.x;
    const dy = player.location.y - cellLocation.y;
    const dz = player.location.z - cellLocation.z;
    const wrongDimension = player.dimension.id !== cellLocation.dimensionId;
    const outsideRadius = dx * dx + dy * dy + dz * dz > radiusSq;

    if (wrongDimension || outsideRadius) {
      teleportToJailLocation(player, cellLocation);
      sendMessage('§cYou are jailed and cannot leave the jail area.', player);
    }
  }
}

/** Starts the periodic jail boundary enforcement loop and registers the data saver. */
export function initializeJailManager(): void {
  registerDataSaver(saveJailStateIfDirty);
  if (isDefined(enforcementIntervalId)) {
    clearTrackedInterval(enforcementIntervalId);
  }
  enforcementIntervalId = setTrackedInterval(enforceJailBoundaries, 20);
}

/** Stops the periodic jail enforcement interval during shutdown. */
export function cleanupJailManager(): void {
  if (isDefined(enforcementIntervalId)) {
    clearTrackedInterval(enforcementIntervalId);
    enforcementIntervalId = undefined;
  }
}
