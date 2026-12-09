import { getRanksConfig } from '@core/config/configurations.js';
import { RankDefinition } from '@features/ranks/config.js';
import { isDefined } from '@lib/guards.js';

const ranksMap = new Map<string, RankDefinition>();

/**
 * Synchronizes the in-memory rank lookup map with the provided rank definitions.
 *
 * @param allRanks Array of rank definitions to index.
 */
export function syncRanksRegistry(allRanks: RankDefinition[]): void {
  ranksMap.clear();
  for (const rank of allRanks) {
    ranksMap.set(rank.id, rank);
  }
}

/** Clears the in-memory rank lookup map for isolated test execution. */
export function clearRanksRegistryForTest(): void {
  ranksMap.clear();
}

/**
 * Gets a rank definition by its ID.
 *
 * @param rankId The ID of the rank to get.
 * @returns The matching rank definition, or undefined if not found.
 */
export function getRankById(rankId: string): RankDefinition | undefined {
  const cachedRank = ranksMap.get(rankId);
  if (isDefined(cachedRank)) {
    return cachedRank;
  }

  // Fallback if map isn't populated yet (e.g. before initialization)
  const allRanks = getRanksConfig().rankDefinitions;
  const rank = allRanks.find((r) => r.id === rankId);
  if (isDefined(rank)) {
    ranksMap.set(rank.id, rank);
  }
  return rank;
}

/**
 * Gets all rank definitions.
 *
 * @returns Array of rank definitions.
 */
export function getAllRanks(): RankDefinition[] {
  return getRanksConfig().rankDefinitions;
}
