import { CommandExecutor } from '@commands/commandManager.js';
import { getConfig, onConfigUpdated } from '@core/config/configManager.js';
import { getRanksConfig, saveRanksConfig } from '@core/config/configurations.js';
import { findPlayerByName, getAllPlayersFromCache, getPlayerFromCache } from '@core/data/playerCache.js';
import * as playerDataManager from '@core/data/playerDataManager.js';
import * as permissionEngine from '@core/permissions/permissionEngine.js';
import {
  clearRanksRegistryForTest,
  getAllRanks,
  getRankById,
  syncRanksRegistry,
} from '@core/permissions/rankRegistry.js';
import { developerBadge, isDeveloperPlayer } from '@core/utils/constants.js';
import { debugLog, errorLog } from '@core/utils/logger.js';
import { RankDefinition } from '@features/ranks/config.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';

import { config as Config } from '../../config.js';

export { getAllRanks, getRankById };

// Cache for player ranks: Map<playerId, { rank: RankDefinition, tick: number }>
const rankCache = new Map<string, { rank: RankDefinition; tick: number }>();

let afkStatusProvider: (playerId: string) => boolean = () => false;

/**
 * Registers an AFK status lookup callback without coupling core permissions to feature modules.
 *
 * @param provider Callback returning true when the specified player ID is AFK.
 */
export function registerAfkStatusProvider(provider: (playerId: string) => boolean): void {
  afkStatusProvider = provider;
}

let configHookRegistered = false;

/** Registers a configuration update hook that refreshes nametag formatting for all valid cached players. */
function registerNameTagConfigHook(): void {
  if (configHookRegistered) {
    return;
  }
  configHookRegistered = true;
  onConfigUpdated((newConfig) => {
    for (const player of getAllPlayersFromCache()) {
      try {
        if (player.isValid) {
          updatePlayerNameTag(player, newConfig);
        }
      } catch {
        // Ignore
      }
    }
  });
}
registerNameTagConfigHook();

/**
 * Reloads and sorts the ranks from the config manager cache. This can be called to refresh ranks after they've been
 * modified in the UI.
 */
export function reloadRanks() {
  const allRanks = getRanksConfig().rankDefinitions;
  syncRanksRegistry(allRanks);

  // Clear cache on reload
  rankCache.clear();
  permissionEngine.invalidateAllRankCaches();
  debugLog(`[RankManager] Reloaded ${allRanks.length} ranks.`);
}

/** Clears internal rank definitions and player rank caches for test isolation. */
export function _clearRankManagerForTest(): void {
  rankCache.clear();
  clearRanksRegistryForTest();
}

/** Initializes the rank manager by loading and sorting ranks. This is called once at startup. */
export function clearPlayerRankCache(playerId: string): void {
  rankCache.delete(playerId);
}

/** Initializes the rank manager by loading and indexing all configured ranks at startup. */
export function initialize() {
  reloadRanks();
  debugLog(`[RankManager] Initialized ${getAllRanks().length} ranks.`);
}

/**
 * Creates a minimal, safe fallback RankDefinition when no default rank exists or entity is invalid.
 *
 * @returns A new fallback RankDefinition instance.
 */
function createFallbackRank(): RankDefinition {
  return {
    id: 'fallback',
    name: 'Fallback',
    priority: 1000,
    groups: ['default'],
    allow: [],
    deny: [],
    conditions: [{ type: 'default' }],
    chatFormatting: { prefixText: '', nameColor: '§7', messageColor: '§r' },
  };
}

/**
 * Gets the highest priority rank for a given player. Uses the permission engine to fetch all active ranks and returns
 * the one with the lowest priority number.
 *
 * @param player Target Minecraft player instance.
 * @param config The addon's configuration object.
 * @returns The resolved highest priority RankDefinition for the player.
 */
export function getPlayerRank(player: mc.Player, config: typeof Config = getConfig()): RankDefinition {
  if (player.isValid === false) {
    const defaultRank = getRankById(config.playerDefaults.rankId);
    if (isDefined(defaultRank)) {
      return defaultRank;
    }
    return createFallbackRank();
  }

  const currentTick = mc.system.currentTick;
  const cached = rankCache.get(player.id);

  if (cached && currentTick - cached.tick < 20) {
    return cached.rank;
  }

  const ranks = permissionEngine.getPlayerRanks(player);
  let highestRank: RankDefinition | undefined = undefined;

  for (const rank of ranks) {
    if (!highestRank || rank.priority < highestRank.priority) {
      highestRank = rank;
    }
  }

  if (highestRank) {
    rankCache.set(player.id, { rank: highestRank, tick: currentTick });
    return highestRank;
  }

  // Fallback to the configured default rank if no conditions are met
  const defaultRank = getRankById(config.playerDefaults.rankId);
  if (isDefined(defaultRank)) {
    rankCache.set(player.id, { rank: defaultRank, tick: currentTick });
    return defaultRank;
  }

  // If the configured default rank doesn't exist, log an error and return a minimal, safe fallback.
  errorLog(
    `[RankManager] CRITICAL: The configured default rank with id "${config.playerDefaults.rankId}" was not found. Please check your configuration.`,
  );
  const fallback = createFallbackRank();
  rankCache.set(player.id, { rank: fallback, tick: currentTick });
  return fallback;
}

/**
 * Checks if a player or console executor can target another player based on rank priorities. Returns true if the
 * executor's highest rank priority is mathematically lower (higher importance) than the target's highest rank priority.
 * Console always returns true.
 *
 * @param executor The player or console executing the command.
 * @param targetId The ID of the targeted player.
 * @param config The addon's configuration object.
 */
export function canTarget(
  executor: mc.Player | CommandExecutor,
  targetId: string,
  config: typeof Config = getConfig(),
): boolean {
  if (!(executor instanceof mc.Player)) {
    // Console can target anyone
    return true;
  }

  if (executor.id === targetId) {
    // Cannot target self in most hierarchical checks
    return false;
  }

  const executorRank = getPlayerRank(executor, config);

  // Attempt to resolve target rank. Target might be offline.
  let targetRankPriority = 1000;

  // Check if target is online
  const targetPlayer = getPlayerFromCache(targetId) || findPlayerByName(targetId);
  if (targetPlayer) {
    const targetRank = getPlayerRank(targetPlayer, config);
    targetRankPriority = targetRank.priority;
  } else {
    // Target is offline, try to load data
    const targetData = playerDataManager.loadPlayerData(targetId);
    if (targetData && targetData.ranks.length > 0) {
      let highestOfflinePriority = 1000;
      for (const rankId of targetData.ranks) {
        const rank = getRankById(rankId);
        if (rank && rank.priority < highestOfflinePriority) {
          highestOfflinePriority = rank.priority;
        }
      }
      targetRankPriority = highestOfflinePriority;
    } else {
      // Fallback for offline player with no data or ranks, assume lowest priority
      const defaultRank = getRankById(config.playerDefaults.rankId);
      if (defaultRank) {
        targetRankPriority = defaultRank.priority;
      }
    }
  }

  return executorRank.priority < targetRankPriority;
}

/**
 * Evaluates whether an editor is permitted to grant or revoke a rank for a target player.
 *
 * @param editor Player or console executor attempting the change.
 * @param targetPlayerId Target player ID.
 * @param rankId Rank ID being assigned or revoked.
 * @returns Result object indicating whether the assignment is allowed and an optional denial reason.
 */
export function canAssignRankToPlayer(
  editor: mc.Player | CommandExecutor,
  targetPlayerId: string,
  rankId: string,
): { allowed: boolean; reason?: string } {
  const cleanRankId = rankId.trim().toLowerCase();

  if (cleanRankId === 'owner') {
    if (editor instanceof mc.Player) {
      return {
        allowed: false,
        reason: '§cThe Owner rank can only be granted via /function owner (or server console).',
      };
    }
    return { allowed: true };
  }

  if (cleanRankId === 'admin' && !permissionEngine.isOwner(editor)) {
    return { allowed: false, reason: '§cOnly the Server Owner can grant or revoke the Admin rank.' };
  }

  if (!permissionEngine.isAdmin(editor)) {
    return { allowed: false, reason: '§cYou do not have permission to manage player ranks.' };
  }

  if (editor instanceof mc.Player && !permissionEngine.isOwner(editor)) {
    if (editor.id !== targetPlayerId && !canTarget(editor, targetPlayerId)) {
      return {
        allowed: false,
        reason: '§cYou cannot modify the ranks of a player with the same or higher rank than you.',
      };
    }
    const editorRank = getPlayerRank(editor);
    const targetRankDef = getRankById(cleanRankId);
    if (isDefined(targetRankDef) && targetRankDef.priority <= editorRank.priority) {
      return {
        allowed: false,
        reason: '§cYou cannot grant or revoke a rank with equal or higher priority than your own.',
      };
    }
  }

  return { allowed: true };
}

/** Updates all player ranks and nametags across online cached players. */
export function updateAllPlayerRanks(): void {
  const config = getConfig();
  for (const player of getAllPlayersFromCache()) {
    updatePlayerNameTag(player, config);
  }
}

/**
 * Updates a player's nametag to display their rank and team.
 *
 * @param player The player whose nametag should be updated.
 * @param config The addon's configuration object.
 */
export function updatePlayerNameTag(player: mc.Player, config: typeof Config = getConfig()) {
  if (player.isValid === false) {
    return;
  }
  // Invalidate caches to force fresh calculation when explicitly updating nametags
  rankCache.delete(player.id);
  permissionEngine.invalidatePlayerPermissionCache(player.id);

  const rank = getPlayerRank(player, config);
  const rankPrefix =
    (isDefined(rank.chatFormatting) ? rank.chatFormatting.prefixText : undefined) ?? rank.nametagPrefix ?? '';
  const nameTagStyle = (isDefined(config.ranks) ? config.ranks.nameTagStyle : undefined) ?? 'above';

  // Hardcoded brackets: §e[§r PREFIX §e]§r
  const afkPrefix = afkStatusProvider(player.id) ? '§7[AFK]§r' : '';
  const devPrefix = isDeveloperPlayer(player.name) ? developerBadge : '';
  const baseRankPrefix = rankPrefix === '' ? '' : `§e[§r${rankPrefix}§e]§r`;
  const finalPrefix = [afkPrefix, devPrefix, baseRankPrefix].filter(Boolean).join(' ');

  let newNameTag: string;

  if (finalPrefix) {
    switch (nameTagStyle) {
      case 'before': {
        newNameTag = `${finalPrefix} ${player.name}`;
        break;
      }
      case 'after': {
        newNameTag = `${player.name} ${finalPrefix}`;
        break;
      }
      case 'under': {
        newNameTag = `${player.name}\n${finalPrefix}`;
        break;
      }
      default: {
        newNameTag = `${finalPrefix}\n${player.name}`;
        break;
      }
    }
  } else {
    newNameTag = player.name;
  }

  // Health indicator display (using Bedrock special glyph \uE10C)
  if (config.playerInfo?.healthIndicator?.enabled === true) {
    try {
      const healthComp = player.getComponent(mc.EntityComponentTypes.Health) as mc.EntityHealthComponent | undefined;
      if (healthComp && isDefined(healthComp.currentValue)) {
        const curHp = Math.max(0, Math.ceil(healthComp.currentValue));
        const maxHp = Math.ceil(healthComp.effectiveMax ?? 20);
        const hpText = config.playerInfo.healthIndicator.showMaxHealth ? `${curHp}/${maxHp}` : `${curHp}`;
        const healthBadge = `§c\uE10C §f${hpText}§r`;

        if (config.playerInfo.healthIndicator.displayMode === 'suffix') {
          newNameTag = `${newNameTag} ${healthBadge}`;
        } else {
          newNameTag = `${newNameTag}\n${healthBadge}`;
        }
      }
    } catch {
      // In case component access is temporarily unavailable
    }
  }

  if (player.nameTag !== newNameTag) {
    player.nameTag = newNameTag;
  }
}

/** Adds a new rank definition and persists the ranks configuration. */
export function addRank(rankData: RankDefinition): { success: boolean; message: string } {
  const ranksConfig = getRanksConfig();
  if (isDefined(getRankById(rankData.id))) {
    return { success: false, message: `Rank with ID '${rankData.id}' already exists.` };
  }
  ranksConfig.rankDefinitions.push(rankData);
  saveRanksConfig(ranksConfig);
  reloadRanks();
  return { success: true, message: `Rank '${rankData.name}' added successfully.` };
}

/** Updates an existing rank definition and persists the ranks configuration. */
export function updateRank(
  rankId: string,
  updatedData: Partial<RankDefinition>,
): { success: boolean; message: string } {
  const ranksConfig = getRanksConfig();
  const rankIndex = ranksConfig.rankDefinitions.findIndex((r) => r.id === rankId);
  if (rankIndex === -1) {
    return { success: false, message: `Rank with ID '${rankId}' not found.` };
  }

  const originalRank = ranksConfig.rankDefinitions[rankIndex];
  if (!isDefined(originalRank)) {
    return { success: false, message: `Rank with ID '${rankId}' not found.` };
  }

  if (originalRank.locked === true && isDefined(updatedData.id) && updatedData.id !== originalRank.id) {
    return { success: false, message: 'Cannot change the ID of a locked rank.' };
  }

  if (isDefined(updatedData.id) && updatedData.id !== rankId && isDefined(getRankById(updatedData.id))) {
    return { success: false, message: `Cannot rename rank ID to '${updatedData.id}' as it already exists.` };
  }

  let message = `Rank '${updatedData.name ?? originalRank.name}' updated successfully.`;
  if (isNonEmptyString(updatedData.id) && updatedData.id !== rankId) {
    message += `\n§eWARNING:§r The rank ID was changed from '${rankId}' to '${updatedData.id}'.`;
  }

  let finalRank = { ...originalRank, ...updatedData };
  if (rankId === 'owner') {
    finalRank = {
      ...finalRank,
      id: originalRank.id,
      priority: originalRank.priority,
      allow: originalRank.allow,
      deny: originalRank.deny,
      groups: originalRank.groups,
      conditions: originalRank.conditions,
    };
  } else if (rankId === 'member') {
    finalRank = {
      ...finalRank,
      id: originalRank.id,
      priority: originalRank.priority,
    };
  }

  ranksConfig.rankDefinitions[rankIndex] = finalRank;
  saveRanksConfig(ranksConfig);
  reloadRanks();
  return { success: true, message };
}

/** Deletes a rank definition if it is not locked. */
export function deleteRank(rankId: string): { success: boolean; message: string } {
  const ranksConfig = getRanksConfig();
  const rankIndex = ranksConfig.rankDefinitions.findIndex((r) => r.id === rankId);
  if (rankIndex === -1) {
    return { success: false, message: `Rank with ID '${rankId}' not found.` };
  }

  const rank = ranksConfig.rankDefinitions[rankIndex];
  if (!isDefined(rank)) {
    return { success: false, message: `Rank with ID '${rankId}' not found.` };
  }

  if (rank.locked === true) {
    return { success: false, message: `Cannot delete locked rank '${rank.name}'.` };
  }

  const deletedRankName = rank.name;
  ranksConfig.rankDefinitions.splice(rankIndex, 1);
  saveRanksConfig(ranksConfig);
  reloadRanks();
  return { success: true, message: `Rank '${deletedRankName}' deleted successfully.` };
}
