import { clearCommandCooldown } from '@core/commands/cooldownManager.js';
import { getConfig } from '@core/config/configManager.js';
import * as playerCache from '@core/data/playerCache.js';
import * as playerDataManager from '@core/data/playerDataManager.js';
import { clearPlayerChatFilterState } from '@core/events/beforeChatSend.js';
import { invalidatePlayerPermissionCache } from '@core/permissions/permissionEngine.js';
import { clearPlayerRankCache } from '@core/permissions/rankManager.js';
import { clearPlayerUiTimestamp } from '@core/ui/uiManager.js';
import { diagnosticBotName } from '@core/utils/constants.js';
import { formatString } from '@core/utils/index.js';
import { debugLog, errorLog } from '@core/utils/logger.js';
import { cancelActiveTeleportWarmup, clearTeleportProtection } from '@core/utils/teleportLogic.js';
import { clearPlayerUiSession } from '@core/utils/ui.js';
import * as mc from '@minecraft/server';

export const eventName = 'playerLeave';

/** Handler invoked whenever a player leaves the server so features can release per-player state. */
export type PlayerLeaveHandler = (playerId: string, playerName: string) => void;

const featureLeaveHandlers = new Set<PlayerLeaveHandler>();

/**
 * Registers a feature cleanup handler to run when a player disconnects.
 *
 * @param handler Callback invoked with the departing player's ID and name.
 */
export function registerPlayerLeaveHandler(handler: PlayerLeaveHandler): void {
  featureLeaveHandlers.add(handler);
}

/** Removes all registered feature player-leave handlers (used on shutdown and tests). */
export function clearPlayerLeaveHandlers(): void {
  featureLeaveHandlers.clear();
}

function handlePlayerLeave(event: mc.PlayerLeaveAfterEvent) {
  const pData = playerDataManager.getPlayer(event.playerId);
  const config = getConfig();
  const joinLeaveConfig = config.playerInfo.customJoinLeave;

  if (pData?.isVanished !== true && joinLeaveConfig?.leaveMessage && event.playerName !== diagnosticBotName) {
    const msg = formatString(joinLeaveConfig.leaveMessage, { playerName: event.playerName });
    mc.world.sendMessage(msg);
  }

  playerCache.removePlayerFromCache(event.playerId);

  cancelActiveTeleportWarmup(event.playerId);
  clearTeleportProtection(event.playerId);
  playerDataManager.clearPendingPayment(event.playerId);
  clearPlayerChatFilterState(event.playerId);
  clearPlayerUiTimestamp(event.playerId);
  clearPlayerUiSession(event.playerId);

  for (const handler of featureLeaveHandlers) {
    try {
      handler(event.playerId, event.playerName);
    } catch (error) {
      errorLog(`[PlayerLeave] Feature leave handler failed for ${event.playerName}: ${String(error)}`);
    }
  }

  invalidatePlayerPermissionCache(event.playerId);
  clearPlayerRankCache(event.playerId);
  clearCommandCooldown(event.playerId);
  playerDataManager.handlePlayerLeave(event.playerId);
  debugLog(`[AddonExe] Player ${event.playerName} left.`);
}

export default handlePlayerLeave;
