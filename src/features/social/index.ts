import { registerPlayerLeaveHandler } from '@core/events/playerLeave.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import { initialize as initSocial, isFriend } from '@features/social/friends/manager.js';
import { loadIgnores } from '@features/social/ignore/manager.js';
import { loadNicknames } from '@features/social/nick/manager.js';
import { clearPlayerReplyPartner } from '@features/social/pm/manager.js';

/**
 * Initializes social subsystem managers and registers dynamic configuration resets.
 *
 * @param _isMigration Whether the addon is running in migration mode.
 */
export async function initialize(_isMigration: boolean) {
  initSocial();
  loadIgnores();
  loadNicknames();
  registerPlayerLeaveHandler((playerId) => {
    clearPlayerReplyPartner(playerId);
  });

  serviceLocator.registerService('social.friends', {
    isFriend,
  });

  // Register configurations
  const { resetFriendConfig, registerConfigReset } = await import('@core/config/configurations.js');
  registerConfigReset('friend', {
    reset: resetFriendConfig,
    message: 'The friend configuration section has been reset to default.',
  });
}
