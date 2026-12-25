import { getAllPlayersFromCache } from '@core/data/playerCache.js';

const gameChatMembers = new Set<string>();
const gameChatTalkingMode = new Map<string, boolean>();
let activeNumberGuessHandler: ((player: import('@minecraft/server').Player, text: string) => boolean) | undefined;
let activeChannelGameHandler: ((player: import('@minecraft/server').Player, text: string) => boolean) | undefined;

/**
 * Registers a callback invoked for GameChat messages before fallback broadcast.
 *
 * @param handler Callback returning true when the message is consumed by a channel game.
 */
export function registerChannelGameChatInterceptor(
  handler: (player: import('@minecraft/server').Player, text: string) => boolean,
): void {
  activeChannelGameHandler = handler;
}

export function registerNumberGuessChatInterceptor(
  handler: (player: import('@minecraft/server').Player, text: string) => boolean,
): void {
  activeNumberGuessHandler = handler;
}

export function joinGameChatChannel(playerId: string): void {
  gameChatMembers.add(playerId);
}

export function leaveGameChatChannel(playerId: string): void {
  gameChatMembers.delete(playerId);
  gameChatTalkingMode.delete(playerId);
}

export function isPlayerInGameChatChannel(playerId: string): boolean {
  return gameChatMembers.has(playerId);
}

export function setGameChatTalkingMode(playerId: string, enabled: boolean): void {
  if (enabled) {
    gameChatMembers.add(playerId);
    gameChatTalkingMode.set(playerId, true);
  } else {
    gameChatTalkingMode.delete(playerId);
  }
}

export function isGameChatTalkingEnabled(playerId: string): boolean {
  return gameChatTalkingMode.get(playerId) === true;
}

export function toggleGameChatTalking(playerId: string): boolean {
  const next = !isGameChatTalkingEnabled(playerId);
  setGameChatTalkingMode(playerId, next);
  return next;
}

export function broadcastToGameChatChannel(message: string): void {
  for (const player of getAllPlayersFromCache()) {
    if (player.isValid && gameChatMembers.has(player.id)) {
      player.sendMessage(message);
    }
  }
}

/**
 * Routes a player's GameChat message to active game interceptors or broadcasts it to GameChat members.
 *
 * @param player Sender player instance.
 * @param message Raw message text.
 * @returns True if the player was in GameChat talking mode and the message was handled.
 */
export function handleGameChatInput(player: import('@minecraft/server').Player, message: string): boolean {
  if (!isGameChatTalkingEnabled(player.id)) {
    return false;
  }
  const trimmed = message.trim();
  if (activeChannelGameHandler && activeChannelGameHandler(player, trimmed)) {
    return true;
  }
  if (activeNumberGuessHandler && /^-?\d+$/.test(trimmed)) {
    if (activeNumberGuessHandler(player, trimmed)) {
      return true;
    }
  }
  broadcastToGameChatChannel(`§d[GameChat] §e${player.name}§r: §f${trimmed}`);
  return true;
}

/** Clears GameChat membership, talking mode, and interceptor callbacks for unit tests. */
export function _clearGameChatForTest(): void {
  gameChatMembers.clear();
  gameChatTalkingMode.clear();
  activeChannelGameHandler = undefined;
  activeNumberGuessHandler = undefined;
}
