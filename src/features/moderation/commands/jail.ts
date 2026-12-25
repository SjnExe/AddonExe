import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { getConfig } from '@core/config/configManager.js';
import { findPlayerByName } from '@core/data/playerCache.js';
import { getPlayerIdByName, getPlayerNameById } from '@core/data/playerDataManager.js';
import { parseDuration, playSound } from '@core/utils/index.js';
import { sendMessage } from '@core/utils/messaging.js';
import {
  getJailLocation,
  getJailRadius,
  jailPlayerEntry,
  releasePlayerEntry,
  setJailLocation,
  teleportToJailLocation,
} from '@features/moderation/jailManager.js';
import { validateModerationTarget } from '@features/moderation/punishmentManager.js';
import { isDefined, isNumber } from '@lib/guards.js';
import * as mc from '@minecraft/server';

interface SetJailArgs {
  radius?: number;
}

interface JailArgs {
  target?: mc.Player[];
  duration?: string;
  reason?: string;
  muted?: boolean;
}

interface UnjailArgs {
  target?: string;
}

/**
 * Jails a target player at the configured jail cell and saves their return location.
 *
 * @param executor Staff member or console issuing the jail command.
 * @param targetPlayer Online target player to jail.
 * @param duration Optional duration string (e.g. `10m`, `1h`). Undefined means permanent.
 * @param reason Reason recorded for the jail sentence.
 * @param muted Optional override to mute the inmate while jailed.
 */
export function jailPlayer(
  executor: CommandExecutor,
  targetPlayer: mc.Player,
  duration: string | undefined,
  reason: string,
  muted?: boolean,
): void {
  if (!validateModerationTarget(executor, targetPlayer.id, 'jail', true)) {
    return;
  }

  const cell = getJailLocation();
  if (!isDefined(cell)) {
    sendMessage('§cNo jail location has been configured. An admin must run /setjail first.', executor);
    return;
  }

  const durationMs = isDefined(duration) ? parseDuration(duration) : Infinity;
  const expiresAt = durationMs === Infinity ? null : Date.now() + durationMs;
  const announcer = executor instanceof mc.Player ? executor.name : 'the Console';

  const returnLocation = targetPlayer.isValid
    ? {
        dimensionId: targetPlayer.dimension.id,
        x: targetPlayer.location.x,
        y: targetPlayer.location.y,
        z: targetPlayer.location.z,
      }
    : undefined;

  const isMuted = muted ?? getConfig().jail?.muteInmates === true;

  jailPlayerEntry({
    playerId: targetPlayer.id,
    playerName: targetPlayer.name,
    jailedBy: announcer,
    reason,
    expiresAt,
    ...(isMuted ? { muted: true } : {}),
    ...(isDefined(returnLocation) ? { returnLocation } : {}),
  });

  teleportToJailLocation(targetPlayer, cell);

  const durationText = durationMs === Infinity ? 'permanently' : `for ${duration}`;
  const muteText = isMuted ? ' (muted)' : '';
  sendMessage(`§aSuccessfully jailed ${targetPlayer.name} ${durationText}${muteText}. Reason: ${reason}`, executor);
  if (executor instanceof mc.Player) {
    playSound(executor, 'random.orb');
  }
  sendMessage(`§cYou have been jailed ${durationText}${muteText} by ${announcer}. Reason: ${reason}`, targetPlayer);
  playSound(targetPlayer, 'mob.villager.no');
}

/**
 * Releases a jailed player (online or offline) and teleports online players back to their saved location.
 *
 * @param executor Staff member or console issuing the release.
 * @param targetName Name of the player to release.
 */
export function unjailPlayer(executor: CommandExecutor, targetName: string): void {
  const targetId = getPlayerIdByName(targetName);
  if (!isDefined(targetId)) {
    sendMessage(`§cPlayer "${targetName}" has never joined the server or name is misspelled.`, executor);
    return;
  }
  if (!validateModerationTarget(executor, targetId, 'unjail')) {
    return;
  }

  const entry = releasePlayerEntry(targetId);
  if (!isDefined(entry)) {
    const displayName = getPlayerNameById(targetId) ?? targetName;
    sendMessage(`§ePlayer ${displayName} is not currently jailed.`, executor);
    return;
  }

  const displayName = getPlayerNameById(targetId) ?? entry.playerName;
  const onlineTarget = findPlayerByName(displayName);
  if (isDefined(onlineTarget) && onlineTarget.isValid) {
    if (isDefined(entry.returnLocation)) {
      teleportToJailLocation(onlineTarget, entry.returnLocation);
    }
    sendMessage('§aYou have been released from jail.', onlineTarget);
    playSound(onlineTarget, 'random.levelup');
  }

  sendMessage(`§aSuccessfully unjailed ${displayName}.`, executor);
  if (executor instanceof mc.Player) {
    playSound(executor, 'random.orb');
  }
}

const setJailCommand: CustomCommand = {
  name: 'setjail',
  description: 'Sets the server jail cell at your current location.',
  category: 'Moderation',
  permissionNode: 'cmd.setjail.admin',
  allowConsole: false,
  parameters: [{ name: 'radius', type: 'int', optional: true }],
  execute: (executor: CommandExecutor, args: SetJailArgs) => {
    if (!(executor instanceof mc.Player) || !executor.isValid) {
      return;
    }
    const radius = isNumber(args.radius) ? args.radius : undefined;
    setJailLocation(
      {
        dimensionId: executor.dimension.id,
        x: Math.floor(executor.location.x) + 0.5,
        y: Math.floor(executor.location.y),
        z: Math.floor(executor.location.z) + 0.5,
      },
      radius,
    );
    const activeRadius = getJailRadius();
    sendMessage(
      `§aJail location set at (${Math.floor(executor.location.x)}, ${Math.floor(executor.location.y)}, ${Math.floor(executor.location.z)}) with radius ${activeRadius} blocks.`,
      executor,
    );
    playSound(executor, 'random.orb');
  },
};

const jailCommand: CustomCommand = {
  name: 'jail',
  description: 'Jails a player inside the configured jail cell. Usage: /exe:jail <target> [duration] [reason] [muted].',
  category: 'Moderation',
  permissionNode: 'cmd.jail.mod',
  allowConsole: true,
  parameters: [
    { name: 'target', type: 'player' },
    { name: 'duration', type: 'string', optional: true },
    { name: 'reason', type: 'text', optional: true },
    { name: 'muted', type: 'boolean', optional: true },
  ],
  execute: (executor: CommandExecutor, args: JailArgs) => {
    const targetPlayer = args.target?.[0];
    if (!isDefined(targetPlayer)) {
      sendMessage('§cPlayer not found.', executor);
      return;
    }

    let { duration, reason } = args;
    if (isDefined(duration) && parseDuration(duration) === 0) {
      reason = `${duration}${isDefined(reason) ? ' ' + reason : ''}`;
      duration = undefined;
    }

    jailPlayer(executor, targetPlayer, duration, isDefined(reason) ? reason : 'No reason provided.', args.muted);
  },
};

const unjailCommand: CustomCommand = {
  name: 'unjail',
  description: 'Releases a jailed player and returns them to their previous location.',
  category: 'Moderation',
  permissionNode: 'cmd.unjail.mod',
  allowConsole: true,
  parameters: [{ name: 'target', type: 'string' }],
  execute: (executor: CommandExecutor, args: UnjailArgs) => {
    const targetName = args.target?.trim();
    if (!isDefined(targetName) || targetName.length === 0) {
      sendMessage('§cUsage: /unjail <playerName>', executor);
      return;
    }
    unjailPlayer(executor, targetName);
  },
};

const jailCommands: CustomCommand[] = [setJailCommand, jailCommand, unjailCommand];

export default jailCommands;
