import { registerPlayerLeaveHandler } from '@core/events/playerLeave.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import { setTeamChatState } from '@features/social/team/commands/team.js';
import { getTeamByPlayer, initialize as initializeTeams } from '@features/social/team/manager.js';

/**
 * Initializes team management, registers services and config resets, and hooks player leave cleanup.
 *
 * @param _isMigration Whether initialization runs during a version migration.
 */
export async function initialize(_isMigration: boolean) {
  initializeTeams();
  registerPlayerLeaveHandler((playerId) => {
    setTeamChatState(playerId, false);
  });
  serviceLocator.registerService('team.manager', {
    getTeamByPlayer,
  });

  // Register configurations
  const { resetTeamConfig, registerConfigReset } = await import('@core/config/configurations.js');
  registerConfigReset('team', {
    reset: resetTeamConfig,
    message: 'The team configuration section has been reset to default.',
  });
}
