import { StorageManager } from '@core/data/storageManager.js';
import { isDefined, isNonEmptyString, isNumber } from '@lib/guards.js';

const storage = new StorageManager('exe:gameLeaderboard');

/** Cumulative statistics for a single player in one game or overall. */
export interface GameStatEntry {
  playerId: string;
  playerName: string;
  wins: number;
  losses: number;
  points: number;
}

interface PersistedLeaderboard {
  byGame: Record<string, Record<string, GameStatEntry>>;
}

const byGame = new Map<string, Map<string, GameStatEntry>>();

/** Loads persisted cross-game leaderboard statistics from storage. */
export function loadGameLeaderboard(): void {
  byGame.clear();
  const data = storage.load<PersistedLeaderboard>();
  if (!isDefined(data) || !isDefined(data.byGame) || typeof data.byGame !== 'object') {
    return;
  }
  for (const [game, players] of Object.entries(data.byGame)) {
    if (!isDefined(players) || typeof players !== 'object') {
      continue;
    }
    const map = new Map<string, GameStatEntry>();
    for (const [playerId, entry] of Object.entries(players)) {
      if (
        isDefined(entry) &&
        typeof entry === 'object' &&
        isNonEmptyString(entry.playerName) &&
        isNumber(entry.points) &&
        isNumber(entry.wins) &&
        isNumber(entry.losses)
      ) {
        map.set(playerId, entry);
      }
    }
    byGame.set(game.toLowerCase(), map);
  }
}

/**
 * Persists the current cross-game leaderboard to storage.
 *
 * @returns True if storage saved successfully.
 */
export function saveGameLeaderboard(): boolean {
  const payload: Record<string, Record<string, GameStatEntry>> = {};
  for (const [game, map] of byGame.entries()) {
    payload[game] = Object.fromEntries(map.entries());
  }
  return storage.save({ byGame: payload });
}

/**
 * Records a win, loss, or point adjustment for a player in a specific game.
 *
 * @param game Game identifier (e.g. `blackjack`, `trivia`, `reaction`).
 * @param playerId Unique player ID.
 * @param playerName Display name of the player.
 * @param outcome Result of the round (`win`, `loss`, or `draw`).
 * @param pointsDelta Points awarded for this outcome.
 */
export function recordGameResult(
  game: string,
  playerId: string,
  playerName: string,
  outcome: 'win' | 'loss' | 'draw',
  pointsDelta = 0,
): void {
  if (!Number.isFinite(pointsDelta)) {
    return;
  }
  const key = game.trim().toLowerCase();
  const gameMap = byGame.get(key) ?? new Map<string, GameStatEntry>();
  const existing = gameMap.get(playerId) ?? { playerId, playerName, wins: 0, losses: 0, points: 0 };
  existing.playerName = playerName;
  if (outcome === 'win') {
    existing.wins += 1;
  } else if (outcome === 'loss') {
    existing.losses += 1;
  }
  existing.points += pointsDelta;
  gameMap.set(playerId, existing);
  byGame.set(key, gameMap);
  saveGameLeaderboard();
}

/**
 * Returns the top players either for a specific game or aggregated across all games.
 *
 * @param game Optional game identifier filter. Omit for global totals.
 * @param limit Maximum number of leaderboard rows to return.
 * @returns Ranked array of player stat entries sorted by points then wins.
 */
export function getGameLeaderboard(game?: string, limit = 10): GameStatEntry[] {
  const safeLimit = Math.max(1, Math.min(25, Math.floor(limit)));
  if (isDefined(game) && game.trim().length > 0) {
    const gameMap = byGame.get(game.trim().toLowerCase());
    if (!isDefined(gameMap)) {
      return [];
    }
    return [...gameMap.values()].sort((a, b) => b.points - a.points || b.wins - a.wins).slice(0, safeLimit);
  }

  const combined = new Map<string, GameStatEntry>();
  for (const gameMap of byGame.values()) {
    for (const entry of gameMap.values()) {
      const existing = combined.get(entry.playerId) ?? {
        playerId: entry.playerId,
        playerName: entry.playerName,
        wins: 0,
        losses: 0,
        points: 0,
      };
      existing.playerName = entry.playerName;
      existing.wins += entry.wins;
      existing.losses += entry.losses;
      existing.points += entry.points;
      combined.set(entry.playerId, existing);
    }
  }
  return [...combined.values()].sort((a, b) => b.points - a.points || b.wins - a.wins).slice(0, safeLimit);
}
