import { registerPlayerLeaveHandler } from '@core/events/playerLeave.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import { clearPlayerCombatState } from '@features/anticheat/combatCheck.js';
import { showChatFilter } from '@features/anticheat/commands/logs.js';
import { checkRegistry, clearPlayerAntiCheatState } from '@features/anticheat/core/checkRegistry.js';
import { initializeFlagManager } from '@features/anticheat/flagManager.js';
import { addPunishmentLog, initializeLogManager } from '@features/anticheat/logManager.js';
import { clearPlayerMiningRateState } from '@features/anticheat/miningCheck.js';
import { clearPlayerMovementState } from '@features/anticheat/movementCheck.js';
import { clearPlayerMiningStats, initializeXrayDetection } from '@features/anticheat/xray/manager.js';

// Side-effect imports to register default checks into checkRegistry
import '@features/anticheat/itemCheck.js';
import '@features/anticheat/movementCheck.js';
import '@features/anticheat/combatCheck.js';
import '@features/anticheat/miningCheck.js';
import '@features/anticheat/scaffoldCheck.js';
import '@features/anticheat/noSlowCheck.js';
import '@features/anticheat/badPacketsCheck.js';

export * from '@features/anticheat/core/check.js';
export * from '@features/anticheat/core/checkRegistry.js';
export * from '@features/anticheat/core/graceManager.js';

/**
 * Initializes the anti-cheat framework, log managers, violation storage, and detection checks.
 *
 * @param _isMigration Whether initialization is executing within a data migration step.
 */
export async function initialize(_isMigration: boolean): Promise<void> {
  initializeLogManager();
  initializeFlagManager();
  checkRegistry.startAll();
  initializeXrayDetection();

  registerPlayerLeaveHandler((playerId) => {
    clearPlayerAntiCheatState(playerId);
    clearPlayerMovementState(playerId);
    clearPlayerCombatState(playerId);
    clearPlayerMiningRateState(playerId);
    clearPlayerMiningStats(playerId);
  });

  serviceLocator.registerService('anticheat.logs', {
    addPunishmentLog,
    showChatFilter,
  });

  const { resetXrayConfig, registerConfigReset } = await import('@core/config/configurations.js');
  registerConfigReset('xray', {
    reset: resetXrayConfig,
    message: 'The X-ray configuration section has been reset to default.',
  });
}
