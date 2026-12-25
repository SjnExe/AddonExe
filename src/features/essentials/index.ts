import { getConfig } from '@core/config/configManager.js';
import { registerPlayerLeaveHandler } from '@core/events/playerLeave.js';
import { clearPlayerAfkState } from '@features/essentials/afk/manager.js';
import { initializeChunky } from '@features/essentials/chunky/manager.js';
import { handleCombatPlayerLeave } from '@features/essentials/combat/manager.js';
import { restartAnnouncer } from '@features/essentials/commands/announcement.js';
import { clearPlayerTrashUndo } from '@features/essentials/commands/utilities.js';
import {
  cleanup as cleanupFloatingText,
  initialize as initializeFloatingText,
} from '@features/essentials/floatingText/manager.js';
import { initializeGraves } from '@features/essentials/graves/manager.js';
import { initializeLagSweeper } from '@features/essentials/lagSweeper.js';
import { initializeContainerLocks } from '@features/essentials/protection/containerLockManager.js';
import { initializeLandClaim } from '@features/essentials/protection/landclaim/manager.js';
import { cleanupSpawnProtection, initializeSpawnProtection } from '@features/essentials/protection/spawnProtection.js';
import { clearZoneSelection } from '@features/essentials/protection/zoneSelectionManager.js';
import { loadPlayerWarps, setPlayerWarpConfig } from '@features/essentials/pwarp/manager.js';
import { initializeSurvivalQoL } from '@features/essentials/survival/index.js';
import { clearPlayerSafeBorderPosition, initializeWorldBorder } from '@features/essentials/worldBorder/manager.js';

/**
 * Initializes world, survival, protection, and essentials systems and registers dynamic configuration resets.
 *
 * @param _isMigration Whether the addon is running in migration mode.
 */
export async function initialize(_isMigration: boolean) {
  initializeWorldBorder();
  initializeChunky();
  initializeFloatingText();
  initializeGraves();
  initializeContainerLocks();
  initializeSpawnProtection();
  initializeLandClaim();
  initializeSurvivalQoL();
  initializeLagSweeper();
  const pwarpCfg = getConfig().pwarp;
  if (pwarpCfg) {
    setPlayerWarpConfig(pwarpCfg);
  }
  loadPlayerWarps();
  restartAnnouncer();

  registerPlayerLeaveHandler((playerId, playerName) => {
    clearPlayerAfkState(playerId);
    clearPlayerTrashUndo(playerId);
    handleCombatPlayerLeave(playerId, playerName);
    clearPlayerSafeBorderPosition(playerId);
    clearZoneSelection(playerId);
  });

  // Register configurations
  const { resetWorldProtectionConfig, resetLandClaimConfig, registerConfigReset } =
    await import('@core/config/configurations.js');
  registerConfigReset('worldProtection', {
    reset: resetWorldProtectionConfig,
    message: 'The World Protection configuration section has been reset to default.',
  });
  registerConfigReset('landclaim', {
    reset: resetLandClaimConfig,
    message: 'The land claim configuration section has been reset to default.',
  });
}

/** Releases essentials subsystem resources and intervals during addon shutdown. */
export function cleanup(): void {
  cleanupSpawnProtection();
  cleanupFloatingText();
}
