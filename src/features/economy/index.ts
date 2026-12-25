import { getEconomyConfig } from '@core/config/configurations.js';
import { consumeRecoveredEscrowPlayerIds } from '@core/data/escrowManager.js';
import { getPlayerNameById, loadPlayerData } from '@core/data/playerDataManager.js';
import { registerPlayerLeaveHandler } from '@core/events/playerLeave.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import { loadBounties } from '@features/economy/bounty/manager.js';
import { loadChestShops } from '@features/economy/chestShop/manager.js';
import { initializeJobs } from '@features/economy/jobs/manager.js';
import {
  cleanupLeaderboardManager,
  getLeaderboard,
  initializeLeaderboard,
  updateAndSaveLeaderboard,
} from '@features/economy/leaderboard.js';
import { loadLedger } from '@features/economy/ledger/manager.js';
import { initializeBuyOrders } from '@features/economy/orders/manager.js';
import { clearPlayerPlaytimeState, initializePlaytimeRewards } from '@features/economy/playtime/manager.js';
import { clearPlayerTradeOffers } from '@features/economy/trade/manager.js';
import { loadTreasuryState, setTreasuryConfig } from '@features/economy/treasury/manager.js';
import { initializeVouchers } from '@features/economy/vouchers/manager.js';

/**
 * Initializes economy subsystems including bounties, chest shops, jobs, ledger, buy orders, vouchers, and playtime
 * rewards.
 *
 * @param _isMigration Whether initialization runs during a version migration.
 */
export async function initialize(_isMigration: boolean) {
  loadBounties();
  loadChestShops();
  initializeJobs();
  loadLedger();
  const treasuryCfg = getEconomyConfig().treasury;
  if (treasuryCfg) {
    setTreasuryConfig(treasuryCfg);
  }
  loadTreasuryState();
  initializeBuyOrders();
  initializeLeaderboard();
  initializeVouchers();
  initializePlaytimeRewards();
  registerPlayerLeaveHandler((playerId) => {
    clearPlayerPlaytimeState(playerId);
    clearPlayerTradeOffers(playerId);
  });
  serviceLocator.registerService('economy.leaderboard', {
    getLeaderboard,
    updateAndSaveLeaderboard,
  });
  for (const playerId of consumeRecoveredEscrowPlayerIds()) {
    const recoveredData = loadPlayerData(playerId);
    if (recoveredData) {
      updateAndSaveLeaderboard(playerId, getPlayerNameById(playerId) ?? playerId, recoveredData.balance);
    }
  }

  // Register configurations
  const { resetEconomyConfig, registerConfigReset } = await import('@core/config/configurations.js');
  registerConfigReset('economy', {
    reset: resetEconomyConfig,
    message: 'The economy configuration section has been reset to default.',
  });
}

/** Releases economy subsystem resources during addon shutdown. */
export function cleanup(): void {
  cleanupLeaderboardManager();
}
