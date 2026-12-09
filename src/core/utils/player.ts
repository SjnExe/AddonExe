import { findPlayerByName, getAllPlayersFromCache } from '@core/data/playerCache.js';
import {
  getOrCreatePlayer,
  getPlayer,
  getPlayerIdByName,
  getPlayerNameById,
  loadPlayerData,
  type PlayerData,
} from '@core/data/playerDataManager.js';
import { handlePlayerJoin } from '@core/events/playerSpawn.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { errorLog } from '@core/utils/logger.js';
import { escapeCommandArg } from '@core/utils/sanitization.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

/**
 * Resolves a selector (`@s`, `@p`, `@a`, `@r`) or player name query to matching online players.
 *
 * @param input Selector or player name query.
 * @param executor Player executing the target resolution.
 * @returns Array of matching online players.
 */
export function resolveTarget(input: string, executor: mc.Player): mc.Player[] {
  if (!input) {
    return [];
  }

  const lowerInput = input.toLowerCase();

  // 1. Selector Support (@s, @p, @a, @r)
  if (input.startsWith('@')) {
    // @s: Self
    if (lowerInput === '@s') {
      return executor.isValid ? [executor] : [];
    }

    // @p: Nearest player (excluding self?) - Vanilla includes self usually.
    // Documentation memory says "@p excludes the executing player" in this codebase.
    if (lowerInput === '@p') {
      if (!executor.isValid) {
        return [];
      }
      // Manual distance check to find nearest other
      let nearest: mc.Player | undefined;
      let minDist = Number.MAX_VALUE;
      const allPlayers = getAllPlayersFromCache();
      let eLoc: mc.Vector3;
      let executorDimId: string;
      try {
        eLoc = executor.location;
        executorDimId = executor.dimension.id;
      } catch {
        return [];
      }

      for (const player of allPlayers) {
        try {
          if (player.id === executor.id || !player.isValid || player.dimension.id !== executorDimId) {
            continue;
          }
          // Direct squared distance check without sqrt overhead
          const pLoc = player.location;
          const dx = pLoc.x - eLoc.x;
          const dy = pLoc.y - eLoc.y;
          const dz = pLoc.z - eLoc.z;
          const distSq = dx * dx + dy * dy + dz * dz;

          if (distSq < minDist) {
            minDist = distSq;
            nearest = player;
          }
        } catch {
          // Player invalidated concurrently
        }
      }
      return nearest ? [nearest] : [];
    }

    // @a: All players
    if (lowerInput === '@a') {
      return getAllPlayersFromCache();
    }

    // @r: Random player
    if (lowerInput === '@r') {
      const all = getAllPlayersFromCache();
      if (all.length === 0) {
        return [];
      }
      const randomIndex = Math.floor(Math.random() * all.length);
      const random = all[randomIndex];
      return isDefined(random) ? [random] : [];
    }
  }

  // 2. Exact Name Match
  const exactMatch = findPlayerByName(lowerInput);
  if (exactMatch) {
    return [exactMatch];
  }

  // 3. Quoted Name Match (handling "Name With Spaces")
  const cleanInput = input.replaceAll('"', '');
  if (cleanInput.length === 0) {
    return [];
  }
  const quotedMatch = findPlayerByName(cleanInput);
  // ensure exact case match like the previous implementation
  if (quotedMatch && quotedMatch.name === cleanInput) {
    return [quotedMatch];
  }

  // 4. Partial Name Match
  const lowerClean = cleanInput.toLowerCase();
  const allPlayers = getAllPlayersFromCache();
  const partialMatches = allPlayers.filter((p) => p.name.toLowerCase().includes(lowerClean));
  if (partialMatches.length > 0) {
    return partialMatches;
  }

  return [];
}

/**
 * Validates that a player object is still valid and online.
 *
 * @param player
 */
export function isValidPlayer(player: mc.Player): boolean {
  if (!isDefined(player)) {
    return false;
  }
  try {
    return player.isValid;
  } catch {
    return false;
  }
}

/** Gets a clean name for display, checking vanish status. */
export function getSafeDisplayName(player: mc.Player, observer?: mc.Player): string {
  const pData = getPlayer(player.id);
  if (isDefined(pData) && pData.isVanished) {
    // Check if observer can see vanished players
    if (observer) {
      if (hasPermission(observer, 'group.mod')) {
        return `§7[V] ${player.name}§r`;
      }
    }
    return '§kUnknown§r'; // Obfuscated for non-staff
  }
  return player.name;
}

export interface ResolvedPlayerRecord {
  player?: mc.Player;
  playerId: string;
  playerName: string;
  pData?: PlayerData;
  isOnline: boolean;
}

/** Resolves an online or offline player by name or selector into a unified record. */
export function resolvePlayerRecord(input: string, executor?: mc.Player): ResolvedPlayerRecord | undefined {
  if (!input || input.trim().length === 0) {
    return undefined;
  }
  const clean = input.trim();
  const onlineMatch = executor ? resolveTarget(clean, executor)[0] : findPlayerByName(clean);
  if (isDefined(onlineMatch)) {
    return {
      player: onlineMatch,
      playerId: onlineMatch.id,
      playerName: onlineMatch.name,
      pData: getPlayer(onlineMatch.id) ?? getOrCreatePlayer(onlineMatch),
      isOnline: true,
    };
  }

  const offlineId = getPlayerIdByName(clean);
  if (isDefined(offlineId)) {
    const pData = getPlayer(offlineId) ?? loadPlayerData(offlineId);
    const displayName = getPlayerNameById(offlineId) ?? pData?.name ?? clean;
    return {
      playerId: offlineId,
      playerName: displayName,
      ...(isDefined(pData) ? { pData } : {}),
      isOnline: false,
    };
  }

  return undefined;
}

export interface SingleTargetOptions {
  allowSelf?: boolean;
  disallowMassSelectors?: boolean;
  selfErrorMessage?: string;
}

export interface SingleTargetResult {
  player?: mc.Player;
  error?: string;
}

/**
 * Resolves a single online target from user/command input with standard validation (checking emptiness, mass selectors,
 * zero/multiple matches, and self targeting).
 */
export function resolveSingleOnlineTarget(
  input: unknown,
  executor: mc.Player,
  options: SingleTargetOptions = {},
): SingleTargetResult {
  if (typeof input !== 'string' || input.trim().length === 0) {
    return { error: '§cPlease specify a player.' };
  }

  const clean = input.trim();
  const lower = clean.toLowerCase();

  if (options.disallowMassSelectors !== false && (lower.startsWith('@a') || lower.startsWith('@e'))) {
    return { error: '§cSelectors @a and @e are disabled for this command.' };
  }

  const targets = resolveTarget(clean, executor);
  if (!isDefined(targets) || targets.length === 0) {
    return { error: '§cPlayer not found.' };
  }
  if (targets.length > 1) {
    return { error: '§cMultiple players found. Please be more specific.' };
  }

  const targetPlayer = targets[0]!;
  if (options.allowSelf !== true && targetPlayer.id === executor.id) {
    return { error: options.selfErrorMessage ?? '§cYou cannot target yourself.' };
  }

  return { player: targetPlayer };
}

/** Reinitializes all currently cached online players through the join pipeline. */
export function reinitializeOnlinePlayers() {
  const players = getAllPlayersFromCache();
  for (const player of players) {
    if (player.isValid) {
      handlePlayerJoin(player);
    }
  }
}

/**
 * Safely kicks a player using server-level Overworld dimension privileges. Ensures kicks work reliably even for non-OP
 * players and during restarts.
 */
export function kickPlayer(playerName: string, reason?: string): boolean {
  try {
    const safePlayer = escapeCommandArg(playerName);
    const safeReason = isNonEmptyString(reason) ? ` "${escapeCommandArg(reason)}"` : '';
    mc.world.getDimension(MinecraftDimensionTypes.Overworld).runCommand(`kick "${safePlayer}"${safeReason}`);
    return true;
  } catch (error) {
    errorLog(`[Player] Failed to kick '${playerName}':`, error);
    return false;
  }
}
