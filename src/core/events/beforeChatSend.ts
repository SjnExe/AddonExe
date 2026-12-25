import { getConfig } from '@core/config/configManager.js';
import { findPlayerByName, getAllPlayersFromCache, getPlayerFromCache } from '@core/data/playerCache.js';
import { getPlayer } from '@core/data/playerDataManager.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { getPlayerRank } from '@core/permissions/rankManager.js';
import { developerBadge, isDeveloperPlayer } from '@core/utils/constants.js';
import { stripColorCodes } from '@core/utils/formatting.js';
import { rawLog } from '@core/utils/logger.js';
import { isPlayerAfk, setPlayerAfk } from '@features/essentials/afk/manager.js';
import { handleGameChatInput, isGameChatTalkingEnabled } from '@features/games/gameChat/manager.js';
import { addChatLog } from '@features/moderation/chatLog.js';
import {
  isStaffChatEnabled,
  sendStaffChatMessage,
  setStaffChatState,
} from '@features/moderation/commands/staffchat.js';
import { isJailMuted } from '@features/moderation/jailManager.js';
import { getPunishment } from '@features/moderation/punishmentManager.js';
import { isWatched } from '@features/moderation/watchManager.js';
import { isPlayerIgnored } from '@features/social/ignore/manager.js';
import { getDisplayPlayerName } from '@features/social/nick/manager.js';
import { isTeamChatEnabled, sendTeamChatMessage } from '@features/social/team/commands/team.js';
import { isDefined } from '@lib/guards.js';
import * as mc from '@minecraft/server';

const lastChatTimestamp = new Map<string, number>();
const lastChatMessage = new Map<string, string>();
let globalChatMuted = false;
let slowmodeOverrideSeconds: number | undefined;

export function isGlobalChatMuted(): boolean {
  return globalChatMuted;
}

export function setGlobalChatMuted(muted: boolean): void {
  globalChatMuted = muted;
}

export function getSlowmodeOverrideSeconds(): number | undefined {
  return slowmodeOverrideSeconds;
}

export function setSlowmodeOverrideSeconds(seconds: number | undefined): void {
  slowmodeOverrideSeconds = seconds;
}

export function clearPlayerChatFilterState(playerId: string): void {
  lastChatTimestamp.delete(playerId);
  lastChatMessage.delete(playerId);
}

let cachedBlockedWordsSource: string[] | undefined;
let cachedNormalizedBlockedWords: string[] = [];

function getNormalizedBlockedWords(rawWords: string[]): string[] {
  if (rawWords === cachedBlockedWordsSource) {
    return cachedNormalizedBlockedWords;
  }
  cachedBlockedWordsSource = rawWords;
  cachedNormalizedBlockedWords = rawWords.map((w) => w.trim().toLowerCase()).filter((w) => w.length > 0);
  return cachedNormalizedBlockedWords;
}

/** Clears in-memory chat filter state and cached blocked words for isolated test runs. */
export function _clearChatFilterStateForTest(): void {
  lastChatTimestamp.clear();
  lastChatMessage.clear();
  globalChatMuted = false;
  slowmodeOverrideSeconds = undefined;
  cachedBlockedWordsSource = undefined;
  cachedNormalizedBlockedWords = [];
}

/**
 * Handles chat messages before they are sent. Manages chat formatting, muting, staff chat, team chat, logging, and
 * mentions.
 *
 * @param event The chat send before event.
 */
export default function handleBeforeChatSend(event: mc.ChatSendBeforeEvent) {
  const config = getConfig();
  const player = event.sender;

  if (isPlayerAfk(player.id)) {
    setPlayerAfk(player, false);
  }

  // Staff Chat Routing (Always intercept before general chat)
  if (isStaffChatEnabled(player.id)) {
    event.cancel = true;
    if (hasPermission(player, 'cmd.staffchat.mod') || hasPermission(player, 'group.mod')) {
      sendStaffChatMessage(player, event.message);
      return;
    }
    setStaffChatState(player.id, false);
    player.sendMessage('§cYou no longer have permission for Staff Chat. Switched back to General Chat.');
    return;
  }

  // Mute Check
  const mute = getPunishment(player.id, 'mute');
  if (isDefined(mute)) {
    event.cancel = true;
    const reason = mute.reason ? ` Reason: ${mute.reason}` : '';
    const durationStr =
      !Number.isFinite(mute.expires) || mute.expires === Infinity || mute.expires <= 0
        ? 'Permanently'
        : `Until: ${new Date(mute.expires).toLocaleString()}`;
    player.sendMessage(`§cYou are muted. ${durationStr}${reason}`);
    return;
  }

  // Jail Mute Check
  if (isJailMuted(player.id)) {
    event.cancel = true;
    player.sendMessage('§cYou are jailed and cannot chat while serving your sentence.');
    return;
  }

  const rank = getPlayerRank(player, config);

  // Team Chat Routing (Always intercept before general chat)
  if (isTeamChatEnabled(player.id)) {
    event.cancel = true;
    if (sendTeamChatMessage(player, event.message)) {
      addChatLog(player.name, `[TeamChat] ${event.message}`, rank.name);
      if (config.chat.logToConsole === true) {
        rawLog(`[TeamChat] ${player.name}: ${stripColorCodes(event.message)}`);
      }
      return;
    }
    player.sendMessage('§cYou are no longer in a team. Switched back to General Chat.');
    return;
  }

  // Game Chat Routing (Visible only to active Game Chat participants)
  if (isGameChatTalkingEnabled(player.id)) {
    event.cancel = true;
    handleGameChatInput(player, event.message);
    addChatLog(player.name, `[GameChat] ${event.message}`, rank.name);
    return;
  }

  if (config.chat.enabled !== true) {
    if (config.ignore?.enabled) {
      event.targets = getAllPlayersFromCache().filter((r) => r.isValid && !isPlayerIgnored(r.id, player.id));
    }
    return;
  }

  let finalMessageText = event.message;
  const isStaffBypass = hasPermission(player, 'group.mod');

  if (!isStaffBypass) {
    if (globalChatMuted) {
      event.cancel = true;
      player.sendMessage('§cGlobal chat is currently muted by staff.');
      return;
    }
    const now = Date.now();
    const cooldownSec = isDefined(slowmodeOverrideSeconds)
      ? slowmodeOverrideSeconds
      : Number(config.chat.cooldownSeconds ?? 0);
    if (cooldownSec > 0) {
      const prevTime = lastChatTimestamp.get(player.id) ?? 0;
      const elapsedMs = now - prevTime;
      if (elapsedMs < cooldownSec * 1000) {
        event.cancel = true;
        const rem = ((cooldownSec * 1000 - elapsedMs) / 1000).toFixed(1);
        player.sendMessage(`§cPlease wait ${rem}s before sending another message.`);
        return;
      }
    }

    const normalizedMsg = finalMessageText.trim().toLowerCase();
    if (
      config.chat.preventDuplicateMessages === true &&
      normalizedMsg.length > 0 &&
      lastChatMessage.get(player.id) === normalizedMsg
    ) {
      event.cancel = true;
      player.sendMessage('§cPlease do not repeat the same message.');
      return;
    }

    const blockedWords = getNormalizedBlockedWords(config.chat.blockedWords ?? []);
    if (blockedWords.length > 0) {
      const cleanNoColor = stripColorCodes(normalizedMsg);
      for (const word of blockedWords) {
        if (cleanNoColor.includes(word)) {
          event.cancel = true;
          player.sendMessage('§cYour message contains blocked language and was not sent.');
          return;
        }
      }
    }

    const maxCaps = Number(config.chat.maxCapsPercentage ?? 0);
    if (maxCaps > 0 && finalMessageText.length >= 6) {
      let letterCount = 0;
      let upperCount = 0;
      for (let i = 0; i < finalMessageText.length; i++) {
        const code = finalMessageText.charCodeAt(i);
        if (code >= 65 && code <= 90) {
          letterCount++;
          upperCount++;
        } else if (code >= 97 && code <= 122) {
          letterCount++;
        }
      }
      if (letterCount >= 5 && (upperCount / letterCount) * 100 > maxCaps) {
        finalMessageText = finalMessageText.toLowerCase();
      }
    }

    lastChatTimestamp.set(player.id, now);
    lastChatMessage.set(player.id, normalizedMsg);
  }

  const watchPrefix = isWatched(player.id) ? '[WATCHED] ' : '';
  addChatLog(player.name, `${watchPrefix}${finalMessageText}`, rank.name);

  // Apply Rank Formatting
  const chatFormatting = rank.chatFormatting;
  if (chatFormatting) {
    event.cancel = true;
    const devTag = isDeveloperPlayer(player.name) ? `${developerBadge} ` : '';
    const prefix = `${devTag}${chatFormatting.prefixText ? `§e[§r${chatFormatting.prefixText}§e]§r ` : ''}`;
    const nameColor = chatFormatting.nameColor || '§7';
    const msgColor = chatFormatting.messageColor || '§f';
    const displayName = getDisplayPlayerName(player);
    const formattedMessage = `${prefix}${nameColor}${displayName}§r: ${msgColor}${finalMessageText}§r`;

    if (config.ignore?.enabled) {
      for (const recipient of getAllPlayersFromCache()) {
        if (recipient.isValid && !isPlayerIgnored(recipient.id, player.id)) {
          recipient.sendMessage(formattedMessage);
        }
      }
    } else {
      mc.world.sendMessage(formattedMessage);
    }

    if (config.chat.logToConsole === true) {
      rawLog(stripColorCodes(formattedMessage));
    }
  } else {
    if (config.ignore?.enabled) {
      event.targets = getAllPlayersFromCache().filter((r) => r.isValid && !isPlayerIgnored(r.id, player.id));
    }
    if (config.chat.logToConsole === true) {
      rawLog(`[CHAT] ${player.name}: ${finalMessageText}`);
    }
  }

  // Mentions
  if (config.chat.allowMentions === true && event.message.includes('@')) {
    const words = event.message.split(' ');
    for (const word of words) {
      if (word.startsWith('@') && word.length > 1) {
        const cleanName = word.slice(1).replaceAll(/[^a-zA-Z0-9_ -]/g, '');
        const target = findPlayerByName(cleanName) ?? getPlayerFromCache(cleanName);
        if (isDefined(target) && target.isValid && !isPlayerIgnored(target.id, player.id)) {
          const targetData = getPlayer(target.id);
          if (targetData?.isVanished === true && !hasPermission(player, 'group.mod')) {
            continue;
          }
          target.playSound('random.orb');
          target.sendMessage(`§e${player.name}§r §ementioned you!§r`);
        }
      }
    }
  }
}
