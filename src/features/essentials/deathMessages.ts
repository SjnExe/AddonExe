import { getConfig } from '@core/config/configManager.js';
import { formatString, generateDisplayName } from '@core/utils/index.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';

/**
 * Formats a custom death message for a player using configured templates.
 *
 * @param deadPlayer The player who died.
 * @param damageSource The Bedrock damage source associated with the death.
 * @param killer Resolved attacking player, if any.
 * @returns The formatted death message string, or undefined when disabled.
 */
export function formatCustomDeathMessage(
  deadPlayer: mc.Player,
  damageSource: mc.EntityDamageSource,
  killer?: mc.Player,
): string | undefined {
  if (!deadPlayer.isValid) {
    return undefined;
  }
  const cfg = getConfig().playerInfo?.customDeathMessages;
  if (!cfg?.enabled) {
    return undefined;
  }

  const cause = String(damageSource?.cause ?? '');
  let damagingEntityType: string | undefined;
  try {
    const damagingEntity = damageSource?.damagingEntity;
    if (isDefined(damagingEntity) && damagingEntity.isValid) {
      damagingEntityType = damagingEntity.typeId;
    }
  } catch {
    damagingEntityType = undefined;
  }

  const entityName = isNonEmptyString(damagingEntityType) ? generateDisplayName(damagingEntityType) : 'something';
  const loc = deadPlayer.location;
  const placeholders: Record<string, string> = {
    playerName: deadPlayer.name,
    killerName: isDefined(killer) && killer.isValid ? killer.name : entityName,
    entityName,
    cause,
    x: String(Math.floor(loc.x)),
    y: String(Math.floor(loc.y)),
    z: String(Math.floor(loc.z)),
  };

  let template: string | undefined;
  if (isDefined(killer) && killer.isValid && killer.id !== deadPlayer.id) {
    template = cfg.killedByPlayerMessage;
  } else if (
    isNonEmptyString(cause) &&
    isDefined(cfg.causeMessages) &&
    Object.prototype.hasOwnProperty.call(cfg.causeMessages, cause) &&
    isNonEmptyString(cfg.causeMessages[cause])
  ) {
    template = cfg.causeMessages[cause];
  } else if (isNonEmptyString(damagingEntityType)) {
    template = cfg.killedByEntityMessage;
  } else {
    template = cfg.defaultMessage;
  }

  if (!isNonEmptyString(template)) {
    return undefined;
  }
  return formatString(template, placeholders);
}

/**
 * Broadcasts a custom death message to the world when custom death messages are enabled.
 *
 * @param deadPlayer The player who died.
 * @param damageSource The Bedrock damage source associated with the death.
 * @param killer Resolved attacking player, if any.
 */
export function broadcastCustomDeathMessage(
  deadPlayer: mc.Player,
  damageSource: mc.EntityDamageSource,
  killer?: mc.Player,
): void {
  const message = formatCustomDeathMessage(deadPlayer, damageSource, killer);
  if (isNonEmptyString(message)) {
    mc.world.sendMessage(message);
  }
}
