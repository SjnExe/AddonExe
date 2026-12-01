import { getAnticheatConfig } from '@core/config/configurations.js';
import { registerEvent } from '@core/events/eventManager.js';
import { AntiCheatCheck } from '@features/anticheat/core/check.js';
import { checkRegistry } from '@features/anticheat/core/checkRegistry.js';
import { flag } from '@features/anticheat/flagManager.js';
import { isDefined } from '@lib/guards.js';
import { EntityComponentTypes } from '@minecraft/server';
import * as mc from '@minecraft/server';
import { MinecraftEntityTypes } from '@minecraft/vanilla-data';

let isBadPacketsRegistered = false;

function isExemptPlayer(player: mc.Player | undefined): boolean {
  if (!isDefined(player) || !player.isValid) {
    return true;
  }
  if (
    typeof player.getGameMode === 'function' &&
    (player.getGameMode() === mc.GameMode.Creative || player.getGameMode() === mc.GameMode.Spectator)
  ) {
    return true;
  }
  return false;
}

function validateCommonPacketState(player: mc.Player, actionName: string): void {
  const config = getAnticheatConfig();
  const bpConfig = config.badPacketsCheck;
  if (config.enabled !== true || bpConfig?.enabled !== true) {
    return;
  }

  // 1. Out-of-bounds pitch or non-finite rotation (Derp / Spinbot / Invalid Packet)
  if (bpConfig.checkInvalidRotation !== false && typeof player.getRotation === 'function') {
    const rot = player.getRotation();
    if (!isDefined(rot) || !Number.isFinite(rot.x) || !Number.isFinite(rot.y) || rot.x < -90.5 || rot.x > 90.5) {
      flag(
        player,
        'badPacketsCheck',
        `BadPackets: Impossible rotation pitch (${rot?.x?.toFixed?.(1) ?? 'NaN'}) during ${actionName}`,
        1,
        { category: 'world', confidence: 'high' },
      );
    }
  }

  // 2. Dead Action: interacting with world/combat while health <= 0
  if (bpConfig.checkDeadAction !== false && typeof player.getComponent === 'function') {
    try {
      const health = player.getComponent(EntityComponentTypes.Health) as mc.EntityHealthComponent | undefined;
      if (isDefined(health) && health.currentValue <= 0) {
        flag(player, 'badPacketsCheck', `BadPackets: Performed ${actionName} while dead`, 1, {
          category: 'world',
          confidence: 'medium',
        });
      }
    } catch {
      // Ignore component read errors on despawning entities
    }
  }

  // 3. Invalid Hotbar Slot Index
  if (bpConfig.checkInvalidSlot !== false && typeof player.selectedSlotIndex === 'number') {
    const slot = player.selectedSlotIndex;
    if (!Number.isInteger(slot) || slot < 0 || slot > 8) {
      flag(player, 'badPacketsCheck', `BadPackets: Invalid hotbar slot (${slot}) during ${actionName}`, 1, {
        category: 'world',
        confidence: 'high',
      });
    }
  }
}

/**
 * Evaluates entity hit events for impossible protocol anomalies (self-attack, dead hit, invalid rotation/slot).
 *
 * @param event The entity hit after-event payload.
 */
export function handleBadPacketsEntityHit(event: mc.EntityHitEntityAfterEvent): void {
  const attacker = event.damagingEntity;
  const target = event.hitEntity;
  if (!isDefined(attacker) || attacker.typeId !== (MinecraftEntityTypes.Player as string)) {
    return;
  }

  const player = attacker as mc.Player;
  if (isExemptPlayer(player)) {
    return;
  }

  const config = getAnticheatConfig();
  const bpConfig = config.badPacketsCheck;
  if (config.enabled !== true || bpConfig?.enabled !== true) {
    return;
  }

  if (bpConfig.checkSelfAttack !== false && isDefined(target) && target.id === player.id) {
    flag(player, 'badPacketsCheck', 'BadPackets: Self-attack detected', 2, {
      category: 'world',
      confidence: 'high',
    });
  }

  validateCommonPacketState(player, 'attack');
}

/**
 * Evaluates block break events for impossible client states (dead mining, invalid rotation/slot).
 *
 * @param event The player block break after-event payload.
 */
export function handleBadPacketsBreakBlock(event: mc.PlayerBreakBlockAfterEvent): void {
  if (!isDefined(event.player) || isExemptPlayer(event.player)) {
    return;
  }
  validateCommonPacketState(event.player, 'block break');
}

/**
 * Evaluates block placement events for impossible client states (dead building, invalid rotation/slot).
 *
 * @param event The player block place after-event payload.
 */
export function handleBadPacketsPlaceBlock(event: mc.PlayerPlaceBlockAfterEvent): void {
  if (!isDefined(event.player) || isExemptPlayer(event.player)) {
    return;
  }
  validateCommonPacketState(event.player, 'block place');
}

/** Registers event listeners for BadPackets protocol anomaly detection. */
export function startBadPacketsCheck(): void {
  if (isBadPacketsRegistered) {
    return;
  }
  if (isDefined(mc.world?.afterEvents?.entityHitEntity)) {
    registerEvent(mc.world.afterEvents.entityHitEntity, handleBadPacketsEntityHit, 'badPacketsEntityHit');
  }
  if (isDefined(mc.world?.afterEvents?.playerBreakBlock)) {
    registerEvent(mc.world.afterEvents.playerBreakBlock, handleBadPacketsBreakBlock, 'badPacketsBreakBlock');
  }
  if (isDefined(mc.world?.afterEvents?.playerPlaceBlock)) {
    registerEvent(mc.world.afterEvents.playerPlaceBlock, handleBadPacketsPlaceBlock, 'badPacketsPlaceBlock');
  }
  isBadPacketsRegistered = true;
}

/** Resets registration flags for unit test isolation. */
export function _clearBadPacketsCheckForTest(): void {
  isBadPacketsRegistered = false;
}

/** Modular BadPackets protocol anomaly check registration. */
export const badPacketsCheck: AntiCheatCheck = {
  id: 'badPacketsCheck',
  name: 'BadPackets & Protocol Check',
  category: 'world',
  description:
    'Detects impossible client states such as self-hits, out-of-bounds pitch, dead actions, and invalid hotbar slots.',
  start: () => startBadPacketsCheck(),
  stop: () => {
    if (isBadPacketsRegistered) {
      try {
        mc.world?.afterEvents?.entityHitEntity?.unsubscribe?.(handleBadPacketsEntityHit);
        mc.world?.afterEvents?.playerBreakBlock?.unsubscribe?.(handleBadPacketsBreakBlock);
        mc.world?.afterEvents?.playerPlaceBlock?.unsubscribe?.(handleBadPacketsPlaceBlock);
      } catch {
        // Ignore unsubscribe errors in mock environments
      }
      isBadPacketsRegistered = false;
    }
  },
  clearPlayer: () => {
    // Stateless per-event check
  },
  reset: () => _clearBadPacketsCheckForTest(),
};

checkRegistry.registerCheck(badPacketsCheck);
