import { getAnticheatConfig } from '@core/config/configurations.js';
import { registerEvent } from '@core/events/eventManager.js';
import { AntiCheatCheck } from '@features/anticheat/core/check.js';
import { checkRegistry } from '@features/anticheat/core/checkRegistry.js';
import { flag } from '@features/anticheat/flagManager.js';
import { isDefined } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { MinecraftEntityTypes } from '@minecraft/vanilla-data';

interface PlayerCombatState {
  hitTimestamps: number[];
  reachVl: number;
  cpsVl: number;
  angleVl: number;
  losVl: number;
  lastHitTime: number;
  lastSwingTime: number;
  recentTargetsInSwing: Set<string>;
}

const combatStates = new Map<string, PlayerCombatState>();

/**
 * Clears cached combat check state for a player upon departure.
 *
 * @param playerId The departing player's unique identifier.
 */
export function clearPlayerCombatState(playerId: string): void {
  combatStates.delete(playerId);
}

/** Resets all cached combat states across all players for unit test isolation. */
export function _clearCombatCheckForTest(): void {
  combatStates.clear();
}

/** Approximate bounding-box radii (in blocks) for entities with wide physical collision geometry. */
const largeEntityHitboxAllowances: Record<string, number> = {
  [MinecraftEntityTypes.EnderDragon as string]: 7.5,
  [MinecraftEntityTypes.Ghast as string]: 2.5,
  [MinecraftEntityTypes.Ravager as string]: 1.5,
  [MinecraftEntityTypes.Warden as string]: 1.5,
  [MinecraftEntityTypes.IronGolem as string]: 1.0,
};

/** Approximate bounding-box heights (in blocks) for tall or large entities. */
const entityHitboxHeights: Record<string, number> = {
  [MinecraftEntityTypes.EnderDragon as string]: 4.0,
  [MinecraftEntityTypes.Ghast as string]: 4.0,
  [MinecraftEntityTypes.Wither as string]: 3.5,
  [MinecraftEntityTypes.Enderman as string]: 2.9,
  [MinecraftEntityTypes.IronGolem as string]: 2.7,
  [MinecraftEntityTypes.Warden as string]: 2.9,
  [MinecraftEntityTypes.Ravager as string]: 2.2,
};

function isPartialOrTransparentBlock(typeId: string): boolean {
  return (
    typeId.includes('slab') ||
    typeId.includes('stairs') ||
    typeId.includes('fence') ||
    typeId.includes('wall') ||
    typeId.includes('glass') ||
    typeId.includes('leaves') ||
    typeId.includes('door') ||
    typeId.includes('carpet') ||
    typeId.includes('scaffolding') ||
    typeId.includes('bars') ||
    typeId.includes('pane') ||
    typeId.includes('gate') ||
    typeId.includes('sign') ||
    typeId.includes('banner') ||
    typeId.includes('chain')
  );
}

/**
 * Casts a ray from `origin` toward `targetPoint`, continuing past air/partial/transparent blocks up to the target
 * distance, and returns the first solid opaque obstructing block if any.
 *
 * @param dimension The dimension to raycast in.
 * @param origin The attacker's eye/head location.
 * @param targetPoint A candidate point on the target's hitbox.
 * @returns The first solid opaque block obstructing the ray, or undefined if clear.
 */
function findObstructingBlock(
  dimension: mc.Dimension,
  origin: mc.Vector3,
  targetPoint: mc.Vector3,
): mc.Block | undefined {
  const dx = targetPoint.x - origin.x;
  const dy = targetPoint.y - origin.y;
  const dz = targetPoint.z - origin.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist <= 0.75) {
    return undefined;
  }

  const invDist = 1 / dist;
  const rayDir = { x: dx * invDist, y: dy * invDist, z: dz * invDist };
  let currentOrigin = origin;
  let remainingDist = Math.max(0.5, dist - 0.75);

  for (let stepIdx = 0; stepIdx < 8 && remainingDist > 0.25; stepIdx++) {
    const rayHit = dimension.getBlockFromRay(currentOrigin, rayDir, {
      maxDistance: remainingDist,
      includePassableBlocks: false,
      includeLiquidBlocks: false,
    });
    if (!isDefined(rayHit?.block)) {
      return undefined;
    }
    if (!rayHit.block.isAir && !isPartialOrTransparentBlock(rayHit.block.typeId)) {
      return rayHit.block;
    }

    const blockLoc = rayHit.block.location;
    if (!isDefined(blockLoc)) {
      return undefined;
    }
    const proj =
      (blockLoc.x + 0.5 - currentOrigin.x) * rayDir.x +
      (blockLoc.y + 0.5 - currentOrigin.y) * rayDir.y +
      (blockLoc.z + 0.5 - currentOrigin.z) * rayDir.z;
    const advance = Math.max(0.5, proj + 0.55);
    if (advance >= remainingDist) {
      return undefined;
    }
    currentOrigin = {
      x: currentOrigin.x + rayDir.x * advance,
      y: currentOrigin.y + rayDir.y * advance,
      z: currentOrigin.z + rayDir.z * advance,
    };
    remainingDist -= advance;
  }

  return undefined;
}

/**
 * Handles entity hit events to evaluate melee reach boundaries and click speeds.
 *
 * @param event The entity hit after-event payload.
 */
export function handleEntityHit(event: mc.EntityHitEntityAfterEvent): void {
  const attacker = event.damagingEntity;
  const target = event.hitEntity;

  if (
    !isDefined(attacker) ||
    !attacker.isValid ||
    !isDefined(target) ||
    !target.isValid ||
    attacker.typeId !== (MinecraftEntityTypes.Player as string)
  ) {
    return;
  }

  const player = attacker as mc.Player;
  if (
    typeof player.getGameMode === 'function' &&
    (player.getGameMode() === mc.GameMode.Creative || player.getGameMode() === mc.GameMode.Spectator)
  ) {
    return;
  }

  const config = getAnticheatConfig();
  if (config.enabled !== true || config.combatCheck?.enabled !== true) {
    return;
  }

  const combatConfig = config.combatCheck;
  const now = Date.now();

  let state = combatStates.get(player.id);
  if (!isDefined(state)) {
    state = {
      hitTimestamps: [],
      reachVl: 0,
      cpsVl: 0,
      angleVl: 0,
      losVl: 0,
      lastHitTime: now,
      lastSwingTime: 0,
      recentTargetsInSwing: new Set<string>(),
    };
    combatStates.set(player.id, state);
  }

  // Natural decay of violation accumulators if > 2 seconds since last hit
  const elapsedSinceLastHit = now - state.lastHitTime;
  if (elapsedSinceLastHit > 2000) {
    const decay = Math.floor(elapsedSinceLastHit / 1000);
    state.reachVl = Math.max(0, state.reachVl - decay);
    state.cpsVl = Math.max(0, state.cpsVl - decay);
    state.angleVl = Math.max(0, state.angleVl - decay);
    state.losVl = Math.max(0, state.losVl - decay);
  }
  state.lastHitTime = now;

  // 1. AutoClicker / Click Speed (CPS) check
  if (combatConfig.checkAutoClicker !== false) {
    // Multi-target sweep filter: if multiple distinct entities are damaged in the exact same swing (<25ms),
    // do not count them as multiple independent physical clicks.
    const isSameSwing = state.hitTimestamps.length > 0 && now - state.lastSwingTime < 25;

    if (!isSameSwing) {
      state.lastSwingTime = now;
      state.recentTargetsInSwing.clear();
      state.recentTargetsInSwing.add(target.id);
      state.hitTimestamps.push(now);
    } else if (state.recentTargetsInSwing.has(target.id)) {
      // Rapid multiple hits against the same entity within short time window are counted
      state.hitTimestamps.push(now);
    } else {
      // New target hit in the same physical swing (sweeping edge or mob farm)
      state.recentTargetsInSwing.add(target.id);
    }

    // Keep only hits within the last 1000ms window in-place (chronological order)
    const windowStart = now - 1000;
    while (state.hitTimestamps.length > 0 && state.hitTimestamps[0]! < windowStart) {
      state.hitTimestamps.shift();
    }

    const currentCps = state.hitTimestamps.length;
    if (currentCps > combatConfig.maxCps) {
      const excess = currentCps - combatConfig.maxCps;
      state.cpsVl += excess;

      if (state.cpsVl >= 5) {
        flag(player, 'combatCheck', `AutoClicker / Fast Attack: ${currentCps} CPS (Limit: ${combatConfig.maxCps})`);
        state.cpsVl = 2.5; // Clamp
      }
    } else {
      state.cpsVl = Math.max(0, state.cpsVl - 0.5);
    }
  }

  // 2. Reach, Angle & Line-of-Sight Check (Eye-to-Hitbox Distance with Latency Compensation)
  if (
    combatConfig.checkReach !== false ||
    combatConfig.checkAngle === true ||
    combatConfig.checkLineOfSight !== false
  ) {
    const origin = typeof player.getHeadLocation === 'function' ? player.getHeadLocation() : player.location;
    const targetLoc = target.location;

    if (isDefined(origin) && isDefined(targetLoc)) {
      const targetHeight = entityHitboxHeights[target.typeId] ?? 1.8;
      const closestY = Math.max(targetLoc.y, Math.min(origin.y, targetLoc.y + targetHeight));
      const dx = targetLoc.x - origin.x;
      const dy = closestY - origin.y;
      const dz = targetLoc.z - origin.z;
      const distance = Math.hypot(dx, dy, dz);

      let pingCompensation = 0;
      let playerPing = 0;
      try {
        if (typeof player.getPing === 'function') {
          const rawPing = player.getPing();
          if (typeof rawPing === 'number' && Number.isFinite(rawPing) && rawPing > 0) {
            playerPing = rawPing;
            // Allow up to 1.25 blocks of lag compensation for moving targets at high latency
            pingCompensation = Math.min(1.25, (rawPing / 1000) * 5.0);
          }
        }
      } catch {
        // Ignore ping errors
      }

      if (combatConfig.checkReach !== false) {
        // Standard entity hitbox radius (~0.35m) + boss/large mob allowance + ping leeway
        const hitboxAllowance = largeEntityHitboxAllowances[target.typeId] ?? 0.35;
        const baseLimit =
          largeEntityHitboxAllowances[target.typeId] !== undefined
            ? Math.max(combatConfig.maxReach + hitboxAllowance, combatConfig.maxReachLargeMobs ?? 6.5)
            : combatConfig.maxReach + hitboxAllowance;
        const effectiveReachLimit = baseLimit + pingCompensation;

        if (distance > effectiveReachLimit) {
          const excess = distance - effectiveReachLimit;
          state.reachVl += excess * 2;

          if (state.reachVl >= 4) {
            flag(
              player,
              'combatCheck',
              `Reach: ${distance.toFixed(2)} blocks (Limit: ${effectiveReachLimit.toFixed(2)})`,
            );
            state.reachVl = 2; // Clamp
          }
        } else {
          state.reachVl = Math.max(0, state.reachVl - 0.5);
        }
      }

      const centerDy = targetLoc.y + targetHeight * 0.5 - origin.y;
      const centerDist = Math.hypot(dx, centerDy, dz);

      // 3. KillAura / Angle Check (hits clearly behind camera beyond close-range hitbox overlap)
      if (
        combatConfig.checkAngle === true &&
        centerDist > 1.8 &&
        playerPing <= 200 &&
        typeof player.getViewDirection === 'function'
      ) {
        const view = player.getViewDirection();
        const invDist = 1 / centerDist;
        const dot = view.x * dx * invDist + view.y * centerDy * invDist + view.z * dz * invDist;
        if (dot < -0.2) {
          state.angleVl += 1;
          if (state.angleVl >= 3) {
            flag(
              player,
              'combatCheck',
              `Invalid Attack Angle: target behind view (dot: ${dot.toFixed(2)}, dist: ${centerDist.toFixed(1)}m)`,
              1,
              { category: 'combat', confidence: 'low' },
            );
            state.angleVl = 1;
          }
        } else {
          state.angleVl = Math.max(0, state.angleVl - 0.5);
        }
      }

      // 4. Wall-Hit / Line-of-Sight Check (hits through solid opaque blocks)
      if (
        combatConfig.checkLineOfSight !== false &&
        centerDist > 1.8 &&
        playerPing <= 200 &&
        typeof player.dimension?.getBlockFromRay === 'function'
      ) {
        try {
          const candidateYs = [closestY, targetLoc.y + targetHeight * 0.5, targetLoc.y + targetHeight * 0.9];
          let blockingBlock: mc.Block | undefined;
          let hasClearSight = false;
          for (const targetY of candidateYs) {
            const hit = findObstructingBlock(player.dimension, origin, {
              x: targetLoc.x,
              y: targetY,
              z: targetLoc.z,
            });
            if (!isDefined(hit)) {
              hasClearSight = true;
              break;
            }
            blockingBlock ??= hit;
          }
          if (!hasClearSight && isDefined(blockingBlock)) {
            state.losVl += 1;
            if (state.losVl >= 3) {
              flag(player, 'combatCheck', `Wall Hit: attacked through solid block (${blockingBlock.typeId})`, 1, {
                category: 'combat',
                confidence: 'low',
              });
              state.losVl = 1;
            }
          } else {
            state.losVl = Math.max(0, state.losVl - 0.5);
          }
        } catch {
          // Ignore raycast errors on unloaded chunks
        }
      }
    }
  }
}

let isCombatCheckRegistered = false;

/** Registers the entity hit event handler to start monitoring combat activity. */
export function startCombatCheck(): void {
  if (isCombatCheckRegistered) {
    return;
  }
  if (isDefined(mc.world.afterEvents.entityHitEntity)) {
    registerEvent(mc.world.afterEvents.entityHitEntity, handleEntityHit, 'entityHitEntity');
    isCombatCheckRegistered = true;
  }
}

/** Modular combat check registration. */
export const combatCheck: AntiCheatCheck = {
  id: 'combatCheck',
  name: 'Melee Combat Check',
  category: 'combat',
  description: 'Monitors melee reach boundaries and detects automated clicker inputs.',
  start: () => startCombatCheck(),
  stop: () => {
    if (isCombatCheckRegistered) {
      try {
        mc.world?.afterEvents?.entityHitEntity?.unsubscribe?.(handleEntityHit);
      } catch {
        // Ignore unsubscribe errors in environments where afterEvents is mocked
      }
      isCombatCheckRegistered = false;
    }
  },
  clearPlayer: (playerId: string) => clearPlayerCombatState(playerId),
  reset: () => _clearCombatCheckForTest(),
};

checkRegistry.registerCheck(combatCheck);
