import {
  _clearCooldownsForTest,
  clearCooldown,
  clearCooldownsByPrefix,
  clearExpiredCooldowns,
  getCooldown,
  setCooldown,
} from '@core/data/cooldownManager.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { isDefined } from '@lib/guards.js';
import * as mc from '@minecraft/server';

const commandCooldownPrefix = 'cmd:';

function toCommandIdentifier(commandName: string): string {
  return `${commandCooldownPrefix}${commandName.toLowerCase()}`;
}

/**
 * Assigns an active cooldown duration to a player for a specific command.
 *
 * @param playerId Unique player identifier.
 * @param commandName Name of the command.
 * @param durationSeconds Cooldown duration in seconds.
 */
export function setCommandCooldown(playerId: string, commandName: string, durationSeconds: number): void {
  setCooldown(playerId, toCommandIdentifier(commandName), durationSeconds, false);
}

/**
 * Computes the remaining cooldown in seconds for a player on a given command. Returns 0 if no active cooldown exists or
 * if it has expired.
 *
 * @param playerId Unique player identifier.
 * @param commandName Name of the command.
 * @returns Remaining cooldown duration in seconds (ceiled), or 0.
 */
export function getRemainingCommandCooldown(playerId: string, commandName: string): number {
  return getCooldown(playerId, toCommandIdentifier(commandName));
}

/**
 * Clears active cooldowns for a player. If commandName is provided, clears only that command; otherwise clears all
 * active command cooldowns for the player.
 *
 * @param playerId Unique player identifier.
 * @param commandName Optional specific command name.
 */
export function clearCommandCooldown(playerId: string, commandName?: string): void {
  if (isDefined(commandName)) {
    clearCooldown(playerId, toCommandIdentifier(commandName), false);
    return;
  }
  clearCooldownsByPrefix(playerId, commandCooldownPrefix, false);
}

/**
 * Evaluates whether a player is permitted to bypass command cooldowns.
 *
 * @param player Player executing the command.
 * @returns True if the player possesses the bypass permission.
 */
export function canBypassCommandCooldown(player: mc.Player): boolean {
  if (!player.isValid) {
    return false;
  }
  return hasPermission(player, 'cmd.cooldown.bypass');
}

/** Sweeps and purges expired command cooldown entries across all players to keep memory bounded. */
export function cleanupExpiredCooldowns(): void {
  clearExpiredCooldowns();
}

/** Clears all cached cooldown records for isolated test execution. */
export function resetAllCooldownsForTest(): void {
  _clearCooldownsForTest();
}
