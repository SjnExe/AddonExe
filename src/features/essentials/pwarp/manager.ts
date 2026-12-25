import { StorageManager } from '@core/data/storageManager.js';
import { isDefined, isNonEmptyString, isNumber } from '@lib/guards.js';

const storage = new StorageManager('exe:playerWarps');
const maxWarpNameLength = 24;
const defaultMaxWarpsPerPlayer = 3;

/** Stored player warp entry with optional visit fee, category, and player ratings. */
export interface PlayerWarp {
  name: string;
  ownerId: string;
  ownerName: string;
  dimensionId: string;
  x: number;
  y: number;
  z: number;
  category: string;
  visitFee: number;
  visits: number;
  ratings: Record<string, number>;
  createdAt: number;
}

/** Configuration for player warps (defaults to disabled). */
export interface PlayerWarpConfig {
  enabled: boolean;
  maxWarpsPerPlayer: number;
  maxVisitFee: number;
}

/** Default configuration for player warps. */
export const defaultPlayerWarpConfig: PlayerWarpConfig = {
  enabled: false,
  maxWarpsPerPlayer: defaultMaxWarpsPerPlayer,
  maxVisitFee: 10000,
};

interface PersistedWarpState {
  warps: Record<string, PlayerWarp>;
}

const warps = new Map<string, PlayerWarp>();
let activeConfig: PlayerWarpConfig = { ...defaultPlayerWarpConfig };

function normalizeKey(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Replaces the active player warp configuration.
 *
 * @param config Partial config overrides.
 */
export function setPlayerWarpConfig(config: Partial<PlayerWarpConfig>): void {
  activeConfig = { ...activeConfig, ...config };
}

/**
 * Returns the active player warp configuration.
 *
 * @returns Active player warp configuration object.
 */
export function getPlayerWarpConfig(): PlayerWarpConfig {
  return activeConfig;
}

/** Loads persisted player warps from storage. */
export function loadPlayerWarps(): void {
  warps.clear();
  const data = storage.load<PersistedWarpState>();
  if (!isDefined(data) || !isDefined(data.warps) || typeof data.warps !== 'object') {
    return;
  }
  for (const [key, entry] of Object.entries(data.warps)) {
    if (isDefined(entry) && typeof entry === 'object' && isNonEmptyString(entry.name)) {
      warps.set(normalizeKey(key), entry);
    }
  }
}

/**
 * Persists all player warps to storage.
 *
 * @returns True if storage saved successfully.
 */
export function savePlayerWarps(): boolean {
  return storage.save({ warps: Object.fromEntries(warps.entries()) });
}

/**
 * Returns a player warp by name (case-insensitive).
 *
 * @param name Warp name to look up.
 * @returns Matching warp or undefined.
 */
export function getPlayerWarp(name: string): PlayerWarp | undefined {
  return warps.get(normalizeKey(name));
}

/**
 * Returns all player warps, optionally filtered by category.
 *
 * @param category Optional category filter.
 * @returns Array of matching player warps.
 */
export function listPlayerWarps(category?: string): PlayerWarp[] {
  const all = [...warps.values()];
  if (!isNonEmptyString(category)) {
    return all;
  }
  const lower = category.trim().toLowerCase();
  return all.filter((w) => w.category.toLowerCase() === lower);
}

/**
 * Returns the average rating for a warp, or `0` if unrated.
 *
 * @param warp Warp entry to compute rating for.
 * @returns Average star rating rounded to one decimal place.
 */
export function getWarpAverageRating(warp: PlayerWarp): number {
  const values = Object.values(warp.ratings);
  if (values.length === 0) {
    return 0;
  }
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / values.length) * 10) / 10;
}

/**
 * Creates a new player warp after enforcing name, fee, and per-player limit rules.
 *
 * @param input Warp creation parameters.
 * @returns Result object indicating success or failure reason.
 */
export function createPlayerWarp(input: {
  name: string;
  ownerId: string;
  ownerName: string;
  dimensionId: string;
  x: number;
  y: number;
  z: number;
  category?: string;
  visitFee?: number;
}): { ok: boolean; error?: string; warp?: PlayerWarp } {
  if (!activeConfig.enabled) {
    return { ok: false, error: 'Player warps are currently disabled.' };
  }
  const trimmed = input.name.trim();
  if (!isNonEmptyString(trimmed) || trimmed.length > maxWarpNameLength || !/^[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return { ok: false, error: `Warp name must be 1-${maxWarpNameLength} alphanumeric, dash, or underscore chars.` };
  }
  const key = normalizeKey(trimmed);
  if (warps.has(key)) {
    return { ok: false, error: `A warp named "${trimmed}" already exists.` };
  }
  const ownedCount = [...warps.values()].filter((w) => w.ownerId === input.ownerId).length;
  if (ownedCount >= activeConfig.maxWarpsPerPlayer) {
    return { ok: false, error: `You have reached the limit of ${activeConfig.maxWarpsPerPlayer} warps.` };
  }
  const fee = isNumber(input.visitFee) && Number.isFinite(input.visitFee) ? Math.max(0, Math.floor(input.visitFee)) : 0;
  if (fee > activeConfig.maxVisitFee) {
    return { ok: false, error: `Visit fee cannot exceed ${activeConfig.maxVisitFee}.` };
  }

  const warp: PlayerWarp = {
    name: trimmed,
    ownerId: input.ownerId,
    ownerName: input.ownerName,
    dimensionId: input.dimensionId,
    x: Math.floor(input.x) + 0.5,
    y: Math.floor(input.y),
    z: Math.floor(input.z) + 0.5,
    category: isNonEmptyString(input.category) ? input.category.trim().slice(0, 16) : 'general',
    visitFee: fee,
    visits: 0,
    ratings: {},
    createdAt: Date.now(),
  };

  warps.set(key, warp);
  if (!savePlayerWarps()) {
    warps.delete(key);
    return { ok: false, error: 'Failed to save player warp.' };
  }
  return { ok: true, warp };
}

/**
 * Deletes a player warp if owned by the requester (or force-deleted by staff).
 *
 * @param name Warp name.
 * @param requesterId Player ID requesting deletion.
 * @param force Bypass ownership check when true.
 * @returns Result object indicating success or error message.
 */
export function deletePlayerWarp(name: string, requesterId: string, force = false): { ok: boolean; error?: string } {
  if (!activeConfig.enabled) {
    return { ok: false, error: 'Player warps are currently disabled.' };
  }
  const key = normalizeKey(name);
  const existing = warps.get(key);
  if (!isDefined(existing)) {
    return { ok: false, error: `Warp "${name}" not found.` };
  }
  if (!force && existing.ownerId !== requesterId) {
    return { ok: false, error: 'You do not own this warp.' };
  }
  warps.delete(key);
  if (!savePlayerWarps()) {
    warps.set(key, existing);
    return { ok: false, error: 'Failed to persist warp deletion.' };
  }
  return { ok: true };
}

/**
 * Records a 1-5 star rating for a player warp.
 *
 * @param name Warp name.
 * @param raterId Player ID submitting the rating.
 * @param stars Rating from 1 to 5.
 * @returns Result object with updated average rating or error message.
 */
export function ratePlayerWarp(
  name: string,
  raterId: string,
  stars: number,
): { ok: boolean; error?: string; average?: number } {
  if (!activeConfig.enabled) {
    return { ok: false, error: 'Player warps are currently disabled.' };
  }
  if (!Number.isFinite(stars)) {
    return { ok: false, error: 'Rating must be a number from 1 to 5.' };
  }
  const warp = warps.get(normalizeKey(name));
  if (!isDefined(warp)) {
    return { ok: false, error: `Warp "${name}" not found.` };
  }
  if (warp.ownerId === raterId) {
    return { ok: false, error: 'You cannot rate your own warp.' };
  }
  const clamped = Math.max(1, Math.min(5, Math.floor(stars)));
  const hadPrevious = Object.prototype.hasOwnProperty.call(warp.ratings, raterId);
  const previous = warp.ratings[raterId];
  warp.ratings[raterId] = clamped;
  if (!savePlayerWarps()) {
    if (hadPrevious && isNumber(previous)) {
      warp.ratings[raterId] = previous;
    } else {
      delete warp.ratings[raterId];
    }
    return { ok: false, error: 'Failed to save warp rating.' };
  }
  return { ok: true, average: getWarpAverageRating(warp) };
}

/**
 * Increments visit count for a player warp and persists it.
 *
 * @param name Warp name to increment visits for.
 */
export function recordWarpVisit(name: string): void {
  if (!activeConfig.enabled) {
    return;
  }
  const warp = warps.get(normalizeKey(name));
  if (!isDefined(warp)) {
    return;
  }
  warp.visits += 1;
  savePlayerWarps();
}
