import { CommandExecutor } from '@commands/commandManager.js';
import { getConfig } from '@core/config/configManager.js';
import { StorageManager } from '@core/data/storageManager.js';
import { parseDuration } from '@core/utils/index.js';
import { sendMessage } from '@core/utils/messaging.js';
import { kickPlayer } from '@core/utils/player.js';
import { getJailLocation, jailPlayerEntry, teleportToJailLocation } from '@features/moderation/jailManager.js';
import { addPunishment } from '@features/moderation/punishmentManager.js';
import { isDefined, isNumber } from '@lib/guards.js';
import * as mc from '@minecraft/server';

const warnCountStorage = new StorageManager('exe:warnCounts');
const warnCountsByPlayerId = new Map<string, number>();
let warnCountsDirty = false;

/** Loads persisted per-playerId warning counts from world storage. */
export function loadWarnCounts(): void {
  warnCountsByPlayerId.clear();
  warnCountsDirty = false;
  const stored = warnCountStorage.load<Record<string, number>>();
  if (!isDefined(stored) || typeof stored !== 'object') {
    return;
  }
  for (const [playerId, count] of Object.entries(stored)) {
    if (isNumber(count) && Number.isInteger(count) && count > 0) {
      warnCountsByPlayerId.set(playerId, count);
    }
  }
}

/**
 * Retries persisting warning counts if a previous save failed.
 *
 * @returns True if storage is clean or the flush succeeded.
 */
export function flushWarnCounts(): boolean {
  if (!warnCountsDirty) {
    return true;
  }
  const saved = warnCountStorage.save(Object.fromEntries(warnCountsByPlayerId));
  warnCountsDirty = !saved;
  return saved;
}

/**
 * Increments and persists the warning count for a player ID, seeding once from legacy punishment logs when absent.
 *
 * @param playerId Stable Bedrock player identifier.
 * @param legacyPriorCount Optional count of prior warnings in the legacy log (before adding the current warning).
 * @returns Updated warning count including this warning.
 */
export function incrementPlayerWarningCount(playerId: string, legacyPriorCount = 0): number {
  const base = warnCountsByPlayerId.has(playerId)
    ? warnCountsByPlayerId.get(playerId)!
    : Math.max(0, Math.floor(legacyPriorCount));
  const next = base + 1;
  warnCountsByPlayerId.set(playerId, next);
  const saved = warnCountStorage.save(Object.fromEntries(warnCountsByPlayerId));
  warnCountsDirty = !saved;
  return next;
}

/**
 * Returns the persisted warning count for a player ID.
 *
 * @param playerId Stable Bedrock player identifier.
 * @returns Stored warning count (0 if none).
 */
export function getPersistedWarningCount(playerId: string): number {
  return warnCountsByPlayerId.get(playerId) ?? 0;
}

/** Clears in-memory warning counts for unit tests. */
export function _clearWarnCountsForTest(): void {
  warnCountsByPlayerId.clear();
  warnCountsDirty = false;
}

/** Single threshold rule for automatic warning escalation. */
export interface EscalationStep {
  warnCount: number;
  action: 'mute' | 'jail' | 'ban';
  duration: string;
  reason?: string;
}

/**
 * Evaluates configured warn escalation rules and applies the matching punishment if enabled.
 *
 * @param executor Staff member or console that issued the warning.
 * @param target Warned online player.
 * @param warnCount Total warning count for the player including the newly issued warning.
 * @param triggerReason Reason from the warning that triggered escalation.
 * @returns The applied escalation action, or `undefined` if no rule matched.
 */
export function evaluateWarnEscalation(
  executor: CommandExecutor,
  target: mc.Player,
  warnCount: number,
  triggerReason: string,
): EscalationStep['action'] | undefined {
  const escalationConfig = getConfig().escalation;
  if (escalationConfig?.enabled !== true || !Array.isArray(escalationConfig.steps)) {
    return undefined;
  }
  if (!target.isValid) {
    return undefined;
  }

  const matchedStep = escalationConfig.steps.find((step) => step.warnCount === warnCount);
  if (!isDefined(matchedStep)) {
    return undefined;
  }

  const adminName = executor instanceof mc.Player ? executor.name : 'Console';
  const durationMs = parseDuration(matchedStep.duration);
  const expiresAt = durationMs > 0 && Number.isFinite(durationMs) ? Date.now() + durationMs : Infinity;
  const durationLabel = Number.isFinite(expiresAt) ? `for ${matchedStep.duration}` : 'permanently';
  const durationBadge = Number.isFinite(expiresAt) ? matchedStep.duration : 'permanent';
  const finalReason = matchedStep.reason?.trim() || `Auto-escalation at ${warnCount} warnings: ${triggerReason}`;

  if (matchedStep.action === 'mute') {
    addPunishment(target.id, target.name, { type: 'mute', expires: expiresAt, reason: finalReason }, adminName);
    sendMessage(`§cYou were automatically muted (${durationBadge}): ${finalReason}`, target);
    sendMessage(`§e[Escalation] Auto-muted ${target.name} ${durationLabel}.`, executor);
    return 'mute';
  }

  if (matchedStep.action === 'jail') {
    const cell = getJailLocation();
    if (!isDefined(cell)) {
      sendMessage('§e[Escalation] Jail step skipped: no jail cell configured.', executor);
      return undefined;
    }
    const returnLocation = {
      dimensionId: target.dimension.id,
      x: target.location.x,
      y: target.location.y,
      z: target.location.z,
    };
    jailPlayerEntry({
      playerId: target.id,
      playerName: target.name,
      jailedBy: adminName,
      reason: finalReason,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : null,
      muted: getConfig().jail?.muteInmates === true,
      returnLocation,
    });
    teleportToJailLocation(target, cell);
    sendMessage(`§cYou were automatically jailed (${durationBadge}): ${finalReason}`, target);
    sendMessage(`§e[Escalation] Auto-jailed ${target.name} ${durationLabel}.`, executor);
    return 'jail';
  }

  addPunishment(target.id, target.name, { type: 'ban', expires: expiresAt, reason: finalReason }, adminName);
  sendMessage(`§e[Escalation] Auto-banned ${target.name} ${durationLabel}.`, executor);
  const kicked = kickPlayer(target.name, `§cBanned (${durationBadge}): ${finalReason}`);
  if (!kicked) {
    sendMessage(`§e[Escalation] Could not kick ${target.name}; ban will apply on next join.`, executor);
  }
  return 'ban';
}
