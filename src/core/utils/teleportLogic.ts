import { getConfig } from '@core/config/configManager.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { frozenTag } from '@core/utils/constants.js';
import { errorLog } from '@core/utils/logger.js';
import { playSound } from '@core/utils/sound.js';
import { clearTrackedInterval, setTrackedInterval } from '@core/utils/timerManager.js';
import { getCountdownColor } from '@core/utils/ui.js';
import { getRemainingCombatCooldown } from '@features/essentials/combat/manager.js';
import { setActionBarOverride } from '@features/sidebar/manager.js';
import { isDefined, isNumber } from '@lib/guards.js';
import { Vector3Utils } from '@minecraft/math';
import * as mc from '@minecraft/server';
import { MinecraftEntityTypes } from '@minecraft/vanilla-data';

const activePlayerWarmups = new Map<string, () => void>();
const postTeleportImmunity = new Map<string, number>();

export function grantTeleportProtection(player: mc.Player, durationSeconds?: number): void {
  let seconds = durationSeconds;
  if (seconds === undefined) {
    try {
      seconds = Number(getConfig().teleportProtectionSeconds ?? 3);
    } catch {
      seconds = 3;
    }
  }
  if (!seconds || seconds <= 0) {
    return;
  }
  postTeleportImmunity.set(player.id, Date.now() + seconds * 1000);
}

export function hasTeleportProtection(playerId: string): boolean {
  const expiresAt = postTeleportImmunity.get(playerId);
  if (expiresAt === undefined) {
    return false;
  }
  if (Date.now() >= expiresAt) {
    postTeleportImmunity.delete(playerId);
    return false;
  }
  return true;
}

export function clearTeleportProtection(playerId: string): void {
  postTeleportImmunity.delete(playerId);
}

export function cancelActiveTeleportWarmup(playerId: string): void {
  const cancelExisting = activePlayerWarmups.get(playerId);
  if (isDefined(cancelExisting)) {
    activePlayerWarmups.delete(playerId);
    cancelExisting();
  }
}

/**
 * Starts a movement/damage-checked teleport warmup before invoking `onWarmupComplete`.
 *
 * @param player Teleporting player.
 * @param durationSeconds Warmup duration in seconds.
 * @param onWarmupComplete Callback executed when warmup completes.
 * @param teleportName Human-readable destination label.
 * @param onCancel Optional callback invoked if warmup is cancelled.
 */
export function startTeleportWarmup(
  player: mc.Player,
  durationSeconds: number,
  onWarmupComplete: () => boolean | void,
  teleportName = 'teleport',
  onCancel?: () => void,
): void {
  if (!player?.isValid) {
    return;
  }
  cancelActiveTeleportWarmup(player.id);

  if (typeof player.hasTag === 'function' && player.hasTag(frozenTag)) {
    player.sendMessage('§cYou cannot teleport while frozen.');
    if (isDefined(onCancel)) {
      onCancel();
    }
    return;
  }

  try {
    const cfg = getConfig();
    if (cfg.combat?.enabled !== false && cfg.combat?.blockTeleportInCombat !== false) {
      const combatRem = getRemainingCombatCooldown(player.id);
      if (combatRem > 0 && !hasPermission(player, 'group.admin')) {
        player.sendMessage(`§cYou cannot teleport while in combat! (${combatRem}s remaining)`);
        if (isDefined(onCancel)) {
          onCancel();
        }
        return;
      }
    }
  } catch {
    // Proceed if config not loaded in unit test
  }

  if (!Number.isFinite(durationSeconds)) {
    durationSeconds = 0;
  }

  if (durationSeconds <= 0) {
    if (onWarmupComplete() !== false) {
      grantTeleportProtection(player);
    }
    return;
  }

  let remainingSeconds = durationSeconds;
  let initialLocation: mc.Vector3;
  let dimensionId: string;
  try {
    initialLocation = { x: player.location.x, y: player.location.y, z: player.location.z };
    dimensionId = player.dimension.id;
  } catch {
    return;
  }
  let intervalId: number | undefined = undefined;
  let hurtListener: ((event: mc.EntityHurtAfterEvent) => void) | undefined = undefined;

  const cleanup = () => {
    activePlayerWarmups.delete(player.id);
    if (isNumber(intervalId)) {
      clearTrackedInterval(intervalId);
      intervalId = undefined;
    }
    if (isDefined(hurtListener)) {
      try {
        if (
          isDefined(mc.world?.afterEvents?.entityHurt) &&
          typeof mc.world.afterEvents.entityHurt.unsubscribe === 'function'
        ) {
          mc.world.afterEvents.entityHurt.unsubscribe(hurtListener);
        }
      } catch {
        // Ignore cleanup errors
      }
      hurtListener = undefined;
    }
  };

  const cancel = () => {
    cleanup();
    if (isDefined(onCancel)) {
      onCancel();
    }
  };

  activePlayerWarmups.set(player.id, cancel);

  hurtListener = (event: mc.EntityHurtAfterEvent) => {
    if (event.hurtEntity?.isValid !== false && event.hurtEntity?.id === player.id) {
      if (player.isValid) {
        try {
          setActionBarOverride(player, '§cTeleport canceled because you took damage.', 3000);
          playSound(player, 'note.bass', { volume: 1, pitch: 0.5 });
        } catch {
          // Ignore feedback errors
        }
      }
      cancel();
    }
  };

  mc.world.afterEvents.entityHurt.subscribe(hurtListener, { entityTypes: [MinecraftEntityTypes.Player] });

  player.sendMessage(`§aTeleporting to ${teleportName} in ${durationSeconds} seconds. Don't move or take damage!`);

  intervalId = setTrackedInterval(() => {
    try {
      if (!player.isValid || (typeof player.hasTag === 'function' && player.hasTag(frozenTag))) {
        cancel();
        return;
      }
      let cfg: ReturnType<typeof getConfig> | undefined;
      try {
        cfg = getConfig();
      } catch {
        // Ignore if config not loaded in unit test
      }
      if (
        cfg &&
        cfg.combat?.enabled !== false &&
        cfg.combat?.blockTeleportInCombat !== false &&
        getRemainingCombatCooldown(player.id) > 0 &&
        !hasPermission(player, 'group.admin')
      ) {
        cancel();
        try {
          setActionBarOverride(player, '§cTeleport canceled because you entered combat.', 3000);
          playSound(player, 'note.bass', { volume: 1, pitch: 0.5 });
        } catch {
          // Ignore feedback errors after cancellation
        }
        return;
      }
      const currentLocation = player.location;
      const distanceMoved = Vector3Utils.distance(currentLocation, initialLocation);

      if (distanceMoved > 2 || player.dimension.id !== dimensionId) {
        setActionBarOverride(player, '§cTeleport canceled because you moved.', 3000);
        playSound(player, 'note.bass', { volume: 1, pitch: 0.5 });
        cancel();
        return;
      }

      remainingSeconds--;

      if (remainingSeconds > 0) {
        const color = getCountdownColor(remainingSeconds);
        setActionBarOverride(player, `${color}Teleporting in ${remainingSeconds}...`, 1100);

        const pitch = 0.5 + 1.5 * (1 - remainingSeconds / durationSeconds);
        playSound(player, 'note.pling', { volume: 0.5, pitch });
      } else {
        setActionBarOverride(player, '§aTeleporting...', 2000);
        playSound(player, 'random.levelup', { volume: 0.5, pitch: 1 });
        cleanup();
        if (onWarmupComplete() !== false && player.isValid) {
          grantTeleportProtection(player);
        }
      }
    } catch (error: unknown) {
      const pName = player.isValid ? player.name : 'Unknown';
      errorLog(`[Warmup] Error during warmup interval for ${pName}: ${String(error)}`);
      cancel();
    }
  }, 20);
}
