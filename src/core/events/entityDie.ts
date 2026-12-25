import { getEconomyConfig } from '@core/config/configurations.js';
import {
  getOrCreatePlayer,
  incrementDeathCount,
  incrementKillCount,
  incrementKillStreak,
  incrementPlayerBalance,
  resetKillStreak,
  setPlayerLastDeathLocation,
} from '@core/data/playerDataManager.js';
import { isFeatureActive } from '@core/services/featureManager.js';
import { calculateTaxWithPolicy, formatCurrency, generateDisplayName } from '@core/utils/index.js';
import { errorLog, infoLog } from '@core/utils/logger.js';
import { recordTreasuryTax } from '@features/economy/treasury/manager.js';
import { processBountyAndSteal, resolveKiller } from '@features/essentials/combat/manager.js';
import { broadcastCustomDeathMessage } from '@features/essentials/deathMessages.js';
import { handlePlayerDeathGrave } from '@features/essentials/graves/manager.js';
import { recordQuestEvent } from '@features/gameplay/quests/manager.js';
import { saveLastLocation } from '@features/teleport/utils.js';
import { isDefined, isNumber } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { MinecraftEntityTypes } from '@minecraft/vanilla-data';

export const eventName = 'entityDie';

interface MobKillWindow {
  count: number;
  windowStart: number;
}

const playerMobKillWindows = new Map<string, Map<string, MobKillWindow>>();
let lastPruneTimestamp = 0;

/**
 * Clears tracked mob kill windows for a disconnected player.
 *
 * @param playerId Unique player identifier.
 */
export function clearPlayerMobKillWindow(playerId: string): void {
  playerMobKillWindows.delete(playerId);
}

function pruneExpiredMobKillWindows(now: number, windowMs: number): void {
  if (now - lastPruneTimestamp < Math.max(windowMs, 60_000)) {
    return;
  }
  lastPruneTimestamp = now;
  for (const [playerId, mobMap] of playerMobKillWindows) {
    for (const [mobId, entry] of mobMap) {
      if (now - entry.windowStart >= windowMs) {
        mobMap.delete(mobId);
      }
    }
    if (mobMap.size === 0) {
      playerMobKillWindows.delete(playerId);
    }
  }
}

/**
 * Processes entity death events, applying death taxes, kill streaks, mob kill rewards, and penalties.
 *
 * @param event Bedrock entity death event payload.
 */
export function handleEntityDie(event: mc.EntityDieAfterEvent): void {
  try {
    const { deadEntity, damageSource } = event;
    if (!isDefined(deadEntity) || !deadEntity.isValid) {
      return;
    }
    const killer = resolveKiller(deadEntity, damageSource.damagingEntity);

    if (deadEntity.typeId === MinecraftEntityTypes.Player) {
      const deadPlayer = deadEntity as mc.Player;
      const deathLoc = {
        x: deadPlayer.location.x,
        y: deadPlayer.location.y,
        z: deadPlayer.location.z,
        dimensionId: deadPlayer.dimension.id,
      };
      saveLastLocation(deadPlayer, 'death', deathLoc);
      try {
        handlePlayerDeathGrave(
          deadPlayer,
          (graveId) => {
            if (deadPlayer.isValid) {
              saveLastLocation(deadPlayer, 'death', { ...deathLoc, graveId });
            }
          },
          damageSource.cause,
        );
      } catch (graveErr: unknown) {
        errorLog('[EntityDie] Failed to create player grave.', graveErr);
      }

      getOrCreatePlayer(deadPlayer);
      setPlayerLastDeathLocation(deadPlayer.id, deathLoc);

      try {
        broadcastCustomDeathMessage(deadPlayer, damageSource, killer);
      } catch (deathMsgErr: unknown) {
        errorLog('[EntityDie] Failed to broadcast custom death message.', deathMsgErr);
      }

      resetKillStreak(deadPlayer.id);

      if (isDefined(killer) && killer.isValid && killer.id !== deadPlayer.id) {
        incrementDeathCount(deadPlayer.id);
        incrementKillCount(killer.id);
        incrementKillStreak(killer.id);
        processBountyAndSteal(deadPlayer.id, deadPlayer.name, killer, deadPlayer);
      } else if (isFeatureActive('eco')) {
        const econCfg = getEconomyConfig();
        if (econCfg.deathTax?.enabled) {
          const pData = getOrCreatePlayer(deadPlayer);
          if (pData.balance > 0) {
            const { tax } = calculateTaxWithPolicy(pData.balance, {
              ratePercent: econCfg.deathTax.ratePercent,
              minTax: econCfg.deathTax.minTax,
              maxTax: econCfg.deathTax.maxTax,
            });
            if (tax > 0) {
              incrementPlayerBalance(deadPlayer.id, -tax);
              if (econCfg.treasury?.enabled === true) {
                recordTreasuryTax(tax, 'deathTax');
              }
              deadPlayer.sendMessage(
                `§cYou lost §e${formatCurrency(tax)}§c to Death Tax! (Tip: Deposit money in the Bank to keep it safe)`,
              );
            }
          }
        }
      }
      return;
    }

    if (!isDefined(killer) || !killer.isValid || !isFeatureActive('eco')) {
      return;
    }

    recordQuestEvent(killer.id, 'mobKill', 1);

    const isCreativeOrSpectator =
      typeof killer.getGameMode === 'function' &&
      (killer.getGameMode() === mc.GameMode.Creative || killer.getGameMode() === mc.GameMode.Spectator);

    const economyConfig = getEconomyConfig();
    const reward = economyConfig.mobMoney[deadEntity.typeId];
    if (isNumber(reward) && reward !== 0) {
      if (reward > 0 && isCreativeOrSpectator) {
        return;
      }
      const mobDisplayName = generateDisplayName(deadEntity.typeId);
      if (reward > 0 && economyConfig.mobFarmCap?.enabled) {
        const now = Date.now();
        const windowMs = Math.max(10, Number(economyConfig.mobFarmCap.windowSeconds ?? 180)) * 1000;
        const maxKills = Math.max(1, Number(economyConfig.mobFarmCap.maxKillsPerWindow ?? 25));
        pruneExpiredMobKillWindows(now, windowMs);
        let mobMap = playerMobKillWindows.get(killer.id);
        if (!mobMap) {
          mobMap = new Map();
          playerMobKillWindows.set(killer.id, mobMap);
        }
        const entry = mobMap.get(deadEntity.typeId);
        if (!entry || now - entry.windowStart >= windowMs) {
          mobMap.set(deadEntity.typeId, { count: 1, windowStart: now });
        } else {
          entry.count++;
          if (entry.count > maxKills) {
            if (entry.count === maxKills + 1) {
              killer.sendMessage(
                `§e[Economy] Mob grinder limit reached for ${mobDisplayName}. Payouts paused briefly.§r`,
              );
            }
            return;
          }
        }
      }
      incrementPlayerBalance(killer.id, reward);
      if (reward > 0) {
        if (economyConfig.logToConsole) {
          infoLog(`[Economy] Gave ${killer.name} ${formatCurrency(reward)} for killing a ${mobDisplayName}.`);
        }
      } else {
        if (economyConfig.logToConsole) {
          infoLog(
            `[Economy] Took ${formatCurrency(Math.abs(reward))} from ${killer.name} for killing a ${mobDisplayName}.`,
          );
        }
        killer.sendMessage(`§cPenalty: ${formatCurrency(reward)} for killing a ${mobDisplayName}.§r`);
      }
    }
  } catch (error: unknown) {
    errorLog('[EntityDie] A fatal error occurred during entityDie processing.', error);
  }
}

export default handleEntityDie;
