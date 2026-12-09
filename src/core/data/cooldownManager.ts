import { StorageManager } from '@core/data/storageManager.js';
import { debugLog, errorLog } from '@core/utils/logger.js';
import { isDefined, isNumber } from '@lib/guards.js';

const cooldownDbKey = 'exe:cooldowns';
const cooldownStorage = new StorageManager(cooldownDbKey);

/** Map<"playerId:identifier", { expiry: number; persistent: boolean }> */
let cooldowns = new Map<string, { expiry: number; persistent: boolean }>();
let needsSave = false;

/** Loads persistent cooldowns from world dynamic properties. */
export function loadCooldowns() {
  debugLog('[CooldownManager] Loading cooldowns...');
  try {
    const parsedData = cooldownStorage.load<[string, number][]>();
    if (isDefined(parsedData) && Array.isArray(parsedData)) {
      const now = Date.now();
      const loaded = new Map<string, { expiry: number; persistent: boolean }>();
      for (const [key, expiry] of parsedData) {
        if (isNumber(expiry) && expiry > now) {
          loaded.set(key, { expiry, persistent: true });
        }
      }
      // Preserve any transient cooldowns set before loadCooldowns ran
      for (const [key, entry] of cooldowns.entries()) {
        if (!entry.persistent && !loaded.has(key)) {
          loaded.set(key, entry);
        }
      }
      cooldowns = loaded;
      debugLog(`[CooldownManager] Loaded ${cooldowns.size} cooldowns.`);
    }
  } catch (error) {
    errorLog('[CooldownManager] Failed to load cooldown data.', error);
    cooldowns = new Map();
  }
}

/**
 * Saves persistent cooldowns to world dynamic properties if a change has occurred.
 *
 * @returns True if cooldowns were saved, false otherwise.
 */
export function saveCooldowns(): boolean {
  clearExpiredCooldowns();
  if (!needsSave) {
    return false;
  }
  try {
    const dataToSave: [string, number][] = [];
    for (const [key, entry] of cooldowns.entries()) {
      if (entry.persistent) {
        dataToSave.push([key, entry.expiry]);
      }
    }
    cooldownStorage.save(dataToSave);
    needsSave = false;
    debugLog('[CooldownManager] Saved cooldowns to world properties.');
    return true;
  } catch (error) {
    errorLog('[CooldownManager] Failed to save cooldowns.', error);
    return false;
  }
}

/**
 * Iterates through all cooldowns and removes any that have expired. This is for proactive cleanup to prevent the
 * cooldown map from growing indefinitely.
 */
export function clearExpiredCooldowns() {
  const now = Date.now();
  let clearedPersistentCount = 0;
  for (const [key, entry] of cooldowns.entries()) {
    if (now >= entry.expiry) {
      cooldowns.delete(key);
      if (entry.persistent) {
        clearedPersistentCount++;
      }
    }
  }
  if (clearedPersistentCount > 0) {
    needsSave = true;
    debugLog(`[CooldownManager] Cleared ${clearedPersistentCount} expired persistent cooldowns.`);
  }
}

function getCooldownKey(playerId: string, identifier: string): string {
  return `${playerId}:${identifier}`;
}

/**
 * Sets a cooldown for a player for a specific identifier.
 *
 * @param playerId Unique player identifier.
 * @param identifier A unique name for the cooldown (e.g., a command name).
 * @param durationSeconds The length of the cooldown in seconds.
 * @param persistent Whether to persist this cooldown across server restarts.
 */
export function setCooldown(playerId: string, identifier: string, durationSeconds: number, persistent = true) {
  if (durationSeconds <= 0) {
    return;
  }
  const key = getCooldownKey(playerId, identifier);
  const cooldownMs = durationSeconds * 1000;
  cooldowns.set(key, { expiry: Date.now() + cooldownMs, persistent });
  if (persistent) {
    needsSave = true;
  }
}

/**
 * Gets the remaining cooldown for a player for a specific identifier.
 *
 * @param playerId Unique player identifier.
 * @param identifier A unique name for the cooldown (e.g., a command name).
 * @returns Remaining cooldown in seconds (ceiled), or 0 if available.
 */
export function getCooldown(playerId: string, identifier: string): number {
  const key = getCooldownKey(playerId, identifier);
  const entry = cooldowns.get(key);

  if (!isDefined(entry)) {
    return 0;
  }

  const now = Date.now();
  if (now >= entry.expiry) {
    cooldowns.delete(key);
    if (entry.persistent) {
      needsSave = true;
    }
    return 0;
  }

  return Math.ceil((entry.expiry - now) / 1000);
}

/**
 * Clears all cooldowns for a player whose identifier starts with a given prefix, optionally filtered by persistence.
 *
 * @param playerId Unique player identifier.
 * @param identifierPrefix Prefix to match against the cooldown identifier.
 * @param persistentFilter Optional filter to clear only persistent or only transient cooldowns.
 */
export function clearCooldownsByPrefix(playerId: string, identifierPrefix: string, persistentFilter?: boolean): void {
  const fullPrefix = `${playerId}:${identifierPrefix}`;
  for (const [key, entry] of cooldowns.entries()) {
    if (key.startsWith(fullPrefix) && (!isDefined(persistentFilter) || entry.persistent === persistentFilter)) {
      cooldowns.delete(key);
      if (entry.persistent) {
        needsSave = true;
      }
    }
  }
}

/**
 * Clears one or all cooldowns for a player, optionally filtered by persistence.
 *
 * @param playerId Unique player identifier.
 * @param identifier Optional specific cooldown identifier.
 * @param persistentFilter Optional filter to clear only persistent or only transient cooldowns.
 */
export function clearCooldown(playerId: string, identifier?: string, persistentFilter?: boolean): void {
  if (isDefined(identifier)) {
    const key = getCooldownKey(playerId, identifier);
    const entry = cooldowns.get(key);
    if (isDefined(entry) && (!isDefined(persistentFilter) || entry.persistent === persistentFilter)) {
      cooldowns.delete(key);
      if (entry.persistent) {
        needsSave = true;
      }
    }
    return;
  }

  clearCooldownsByPrefix(playerId, '', persistentFilter);
}

/** Clears all cached cooldown records for isolated test execution. */
export function _clearCooldownsForTest(): void {
  cooldowns.clear();
  needsSave = false;
}
