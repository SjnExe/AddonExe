import { registerPlayerLeaveHandler } from '@core/events/playerLeave.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import {
  cleanup as cleanupSidebar,
  clearPlayerSidebarState,
  forceUpdate,
  initializeSidebar,
  resolveGlobalPlaceholders,
} from '@features/sidebar/manager.js';

/**
 * Initializes the sidebar manager, registers services and config resets, and hooks player leave cleanup.
 *
 * @param _isMigration Whether initialization runs during a version migration.
 */
export async function initialize(_isMigration: boolean) {
  const { getSidebarConfig, registerConfigReset, resetSidebarConfig } = await import('@core/config/configurations.js');

  const current = getSidebarConfig();
  if (
    current.globalInfo?.sidebarLines?.[0] === '§7----------------' ||
    current.globalInfo?.sidebarLines?.includes('§8━━━━━━━━━━━━━━')
  ) {
    await resetSidebarConfig();
  }

  initializeSidebar();
  registerPlayerLeaveHandler((playerId) => {
    clearPlayerSidebarState(playerId);
  });

  serviceLocator.registerService('sidebar.manager', {
    forceUpdate,
  });

  serviceLocator.registerService('sidebar.utils', {
    resolveGlobalPlaceholders,
  });

  registerConfigReset('sidebar', {
    reset: resetSidebarConfig,
    message: 'The sidebar configuration section has been reset to default.',
  });
}

/** Releases sidebar subsystem resources during addon shutdown. */
export function cleanup(): void {
  cleanupSidebar();
}
