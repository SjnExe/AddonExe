import { registerPlayerLeaveHandler } from '@core/events/playerLeave.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import { clearPlayerTpaRequests } from '@features/teleport/tpa/manager.js';
import { findSafeLocation, saveLastLocation, teleportPlayerWithTransition } from '@features/teleport/utils.js';

/** Initializes teleport services and registers per-player TPA cleanup on disconnect. */
export function initialize() {
  registerPlayerLeaveHandler((playerId) => {
    clearPlayerTpaRequests(playerId);
  });
  serviceLocator.registerService('teleport.utils', {
    saveLastLocation,
    findSafeLocation,
    teleportPlayerWithTransition,
  });
}
