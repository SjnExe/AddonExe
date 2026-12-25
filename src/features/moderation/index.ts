import * as playerCache from '@core/data/playerCache.js';
import { registerPlayerLeaveHandler } from '@core/events/playerLeave.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import { initializeItemBlacklist } from '@features/moderation/blacklist/manager.js';
import { getAvailableDates, getChatLogs, initializeChatLogger } from '@features/moderation/chatLog.js';
import { setStaffChatState } from '@features/moderation/commands/staffchat.js';
import { flushWarnCounts, loadWarnCounts } from '@features/moderation/escalation.js';
import { cleanupJailManager, initializeJailManager, loadJailState } from '@features/moderation/jailManager.js';
import { loadMaintenanceState } from '@features/moderation/maintenanceManager.js';
import { initializePunishmentManager, loadPunishments } from '@features/moderation/punishmentManager.js';
import { loadReports } from '@features/moderation/reportManager.js';
import { initializeStaffInventoryListener } from '@features/moderation/staffInv/manager.js';
import { initializeWatchManager, isWatched } from '@features/moderation/watchManager.js';

/** Initializes moderation subsystem services, listeners, and background scanners. */
export async function initialize() {
  loadMaintenanceState();
  loadJailState();
  initializeJailManager();
  loadWarnCounts();
  loadPunishments();
  initializePunishmentManager();
  loadReports();
  initializeChatLogger();
  initializeWatchManager();
  initializeStaffInventoryListener();
  initializeItemBlacklist();

  registerPlayerLeaveHandler((playerId, playerName) => {
    setStaffChatState(playerId, false);
    if (isWatched(playerId)) {
      for (const staff of playerCache.getAllPlayersFromCache()) {
        if (staff.isValid && hasPermission(staff, 'group.mod')) {
          staff.sendMessage(`§6[Watchlist] §e${playerName}§r §7left the server.§r`);
        }
      }
    }
  });

  serviceLocator.registerService('moderation.chatLogs', {
    getAvailableDates,
    getChatLogs,
  });

  const { resetItemBlacklistConfig, registerConfigReset } = await import('@core/config/configurations.js');
  registerConfigReset('itemBlacklist', {
    reset: resetItemBlacklistConfig,
    message: 'The item blacklist configuration section has been reset to default.',
  });
}

/** Releases moderation subsystem intervals during addon shutdown. */
export function cleanup(): void {
  flushWarnCounts();
  cleanupJailManager();
}
