import { getWordleConfig } from '@core/config/configurations.js';
import { recordEscrow } from '@core/data/escrowManager.js';
import { getAllPlayersFromCache, getPlayerFromCache } from '@core/data/playerCache.js';
import {
  getOrCreatePlayer,
  getPlayer,
  incrementPlayerBalance,
  updatePlayerData,
} from '@core/data/playerDataManager.js';
import { formatCurrency } from '@core/utils/index.js';
import { clearTrackedTimeout, setTrackedTimeout } from '@core/utils/timerManager.js';
import {
  payoutWagerPot,
  recordSimpleGameStat,
  registerActiveMatchSession,
  registerMultiplayerGame,
  unregisterActiveMatchSession,
} from '@features/games/matchmakingManager.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import { generateId } from '@lib/id.js';
import * as mc from '@minecraft/server';

import { getWordPool } from './wordPool.js';

const solutionLimit = 500;

/**
 * Returns true if the given word is a valid Wordle guess (present in the word pool for its length).
 *
 * @param word The word to validate.
 * @returns True if the word is a valid guess, false otherwise.
 */
export function isValidWord(word: string): boolean {
  const len = word.length;
  const pool = getWordPool(len);
  if (!isNonEmptyString(pool)) {
    return false;
  }

  const idx = pool.indexOf(word.toLowerCase());
  return idx !== -1 && idx % len === 0;
}

/**
 * Selects a random solution word from the first {@link solutionLimit} entries in the word pool.
 *
 * @param length The word length to pick a solution for.
 * @returns A randomly selected solution word, or undefined if no pool exists for that length.
 */
export function getRandomSolution(length: number): string | undefined {
  const pool = getWordPool(length);
  if (!isNonEmptyString(pool)) {
    return undefined;
  }

  const maxWordsInPool = pool.length / length;
  if (maxWordsInPool === 0) {
    return undefined;
  }

  const limit = Math.min(maxWordsInPool, solutionLimit);
  const randomIdx = Math.floor(Math.random() * limit) * length;

  return pool.substring(randomIdx, randomIdx + length);
}

export interface GuessResult {
  word: string;
  pattern: string;
  isWin: boolean;
}

export interface StaffWordleOptions {
  entryFee?: number;
  taxRatePercentage?: number;
  timeLimitSeconds?: number;
  guessLimit?: number;
  guessCooldownSeconds?: number;
}

export interface WordleGame {
  id: string;
  word: string;
  guesses: string[];
  maxGuesses: number;
  playerIds: string[];
  startTime: number;
  status: 'active' | 'won' | 'lost';
  isStaffHosted: boolean;
  poolPrize: number;
  entryFee: number;
  taxRatePercentage: number;
  timeLimitSeconds: number;
  expiresAt?: number;
  guessLimit: number;
  guessCooldownSeconds: number;
  playerGuesses: Record<string, number>;
  lastGuessTime: Record<string, number>;
  winnerId?: string;
}

const activeGames = new Map<string, WordleGame>();
const playerGameMap = new Map<string, string>();
let globalStaffGameId: string | undefined;
let staffExpiryTimeoutId: number | undefined;

export function broadcastWordleMessage(message: string): void {
  for (const player of getAllPlayersFromCache()) {
    if (!player.isValid) {
      continue;
    }
    const pData = getPlayer(player.id);
    if (pData?.wordleNotificationsMuted === true) {
      continue;
    }
    player.sendMessage(message);
  }
}

export function toggleWordleNotifications(player: mc.Player): boolean {
  let muted = false;
  updatePlayerData(player.id, (d) => {
    muted = !(d.wordleNotificationsMuted ?? false);
    d.wordleNotificationsMuted = muted;
  });
  return !muted;
}

export function areWordleNotificationsEnabled(playerId: string): boolean {
  const pData = getPlayer(playerId);
  return pData?.wordleNotificationsMuted !== true;
}

export function evaluateGuess(guess: string, answer: string): GuessResult {
  guess = guess.toLowerCase();
  answer = answer.toLowerCase();

  const pattern = Array.from({ length: guess.length }).fill('-');
  const answerChars: (string | null)[] = answer.split('');
  let isWin = true;

  for (let i = 0; i < guess.length; i++) {
    if (guess[i] === answer[i]) {
      pattern[i] = 'g';
      answerChars[i] = null;
    } else {
      isWin = false;
    }
  }

  for (let i = 0; i < guess.length; i++) {
    if (pattern[i] !== 'g') {
      const charIndex = answerChars.indexOf(guess[i] as string);
      if (charIndex !== -1) {
        pattern[i] = 'y';
        answerChars[charIndex] = null;
      }
    }
  }

  return {
    word: guess,
    pattern: pattern.join(''),
    isWin,
  };
}

export function createSinglePlayerGame(player: mc.Player, wordLength: number = 5): WordleGame | undefined {
  const word = getRandomSolution(wordLength);
  if (!isNonEmptyString(word)) {
    return undefined;
  }

  const config = getWordleConfig();
  const game: WordleGame = {
    id: generateId('wrd'),
    word,
    guesses: [],
    maxGuesses: config.singlePlayer.defaultLimit,
    playerIds: [player.id],
    startTime: Date.now(),
    status: 'active',
    isStaffHosted: false,
    poolPrize: 0,
    entryFee: config.singlePlayer.cost,
    taxRatePercentage: 0,
    timeLimitSeconds: 0,
    guessLimit: config.singlePlayer.defaultLimit,
    guessCooldownSeconds: 0,
    playerGuesses: {},
    lastGuessTime: {},
  };

  activeGames.set(game.id, game);
  playerGameMap.set(player.id, game.id);
  return game;
}

export function getPlayerActiveGame(player: mc.Player): WordleGame | undefined {
  const gameId = playerGameMap.get(player.id);
  if (isNonEmptyString(gameId)) {
    const game = activeGames.get(gameId);
    if (isDefined(game) && game.status === 'active' && game.maxGuesses > 0) {
      return game;
    }
    playerGameMap.delete(player.id);
    activeGames.delete(gameId);
  }
  return undefined;
}

export function forfeitPlayerGame(player: mc.Player): WordleGame | undefined {
  const gameId = playerGameMap.get(player.id);
  if (!isNonEmptyString(gameId)) {
    return undefined;
  }
  const game = activeGames.get(gameId);
  playerGameMap.delete(player.id);
  activeGames.delete(gameId);
  if (isDefined(game)) {
    game.status = 'lost';
  }
  return game;
}

export function getStaffHostedGame(): WordleGame | undefined {
  if (isNonEmptyString(globalStaffGameId)) {
    const game = activeGames.get(globalStaffGameId);
    if (isDefined(game) && isDefined(game.expiresAt) && Date.now() >= game.expiresAt) {
      endStaffHostedGame(undefined, true);
      return undefined;
    }
    return game;
  }
  return undefined;
}

export function createStaffHostedGame(
  word: string,
  poolPrize: number = 0,
  options: StaffWordleOptions = {},
): WordleGame {
  if (isDefined(staffExpiryTimeoutId)) {
    clearTrackedTimeout(staffExpiryTimeoutId);
    staffExpiryTimeoutId = undefined;
  }

  const cfg = getWordleConfig().staffHosted;
  const entryFee = Math.max(0, options.entryFee ?? cfg.defaultCost ?? 50);
  const taxRatePercentage = Math.max(0, Math.min(100, options.taxRatePercentage ?? cfg.taxRatePercentage ?? 10));
  const timeLimitSeconds = Math.max(0, options.timeLimitSeconds ?? cfg.defaultTimeLimitSeconds ?? 300);
  const guessLimit = Math.max(0, options.guessLimit ?? cfg.guessLimit ?? 6);
  const guessCooldownSeconds = Math.max(0, options.guessCooldownSeconds ?? cfg.guessCooldownSeconds ?? 5);
  const now = Date.now();

  const game: WordleGame = {
    id: generateId('staffwrd'),
    word: word.toLowerCase(),
    guesses: [],
    maxGuesses: 99999,
    playerIds: [],
    startTime: now,
    status: 'active',
    isStaffHosted: true,
    poolPrize: Math.max(0, poolPrize),
    entryFee,
    taxRatePercentage,
    timeLimitSeconds,
    ...(timeLimitSeconds > 0 ? { expiresAt: now + timeLimitSeconds * 1000 } : {}),
    guessLimit,
    guessCooldownSeconds,
    playerGuesses: {},
    lastGuessTime: {},
  };

  globalStaffGameId = game.id;
  activeGames.set(game.id, game);

  if (timeLimitSeconds > 0) {
    const targetId = game.id;
    staffExpiryTimeoutId = setTrackedTimeout(() => {
      if (globalStaffGameId === targetId) {
        endStaffHostedGame(undefined, true);
      }
    }, timeLimitSeconds * 20);
  }

  return game;
}

export function endStaffHostedGame(winnerId?: string, expired = false): void {
  void import('@features/games/wordle/commands/guess.js').then((m) => m.clearAllWordleConfirmations());
  if (isDefined(staffExpiryTimeoutId)) {
    clearTrackedTimeout(staffExpiryTimeoutId);
    staffExpiryTimeoutId = undefined;
  }

  if (isNonEmptyString(globalStaffGameId)) {
    const game = activeGames.get(globalStaffGameId);
    globalStaffGameId = undefined;

    if (isDefined(game)) {
      game.status = isNonEmptyString(winnerId) ? 'won' : 'lost';
      game.winnerId = winnerId;

      if (expired && !isNonEmptyString(winnerId)) {
        broadcastWordleMessage(
          `§e[Wordle] §cTime is up! Nobody solved the staff-hosted Wordle. The word was §e${game.word.toUpperCase()}§c.`,
        );
      }

      const config = getWordleConfig();
      if (config.staffHosted.unlimitedAutoStart && config.staffHosted.enabled) {
        setTrackedTimeout(() => {
          const freshConfig = getWordleConfig();
          if (freshConfig.staffHosted.enabled && !isDefined(getStaffHostedGame())) {
            const nextWord = getRandomSolution(5) ?? 'apple';
            const nextGame = createStaffHostedGame(nextWord, 0);
            broadcastWordleMessage(
              `§e[Wordle] §aA new Staff-Hosted Wordle round has automatically started! Entry Fee: §6${formatCurrency(nextGame.entryFee)}§a. Type §e/gs <word>§a to join!`,
            );
          }
        }, 100);
      }
    }
  }
}

export function submitGuess(gameId: string, player: mc.Player, guess: string): GuessResult | string {
  const game = activeGames.get(gameId);
  if (!isDefined(game)) {
    return 'Game not found.';
  }
  if (game.status !== 'active') {
    return 'Game is no longer active.';
  }

  const cleanGuess = guess.trim().toLowerCase();
  if (cleanGuess.length !== game.word.length) {
    return `Word must be exactly ${game.word.length} letters long.`;
  }

  if (!isValidWord(cleanGuess)) {
    return 'Not a valid 5-letter English word.';
  }

  const result = evaluateGuess(cleanGuess, game.word);
  game.guesses.push(cleanGuess);
  game.playerGuesses[player.id] = (game.playerGuesses[player.id] ?? 0) + 1;
  game.lastGuessTime[player.id] = Date.now();

  if (result.isWin) {
    game.status = 'won';
    game.winnerId = player.id;
    recordSimpleGameStat(player.id, 'wordle', 'wins');
    if (!game.isStaffHosted) {
      playerGameMap.delete(player.id);
      const config = getWordleConfig();
      if (config.singlePlayer.reward > 0) {
        incrementPlayerBalance(player.id, config.singlePlayer.reward);
        player.sendMessage(`§aYou won ${formatCurrency(config.singlePlayer.reward)} for guessing the word!`);
      }
    } else {
      endStaffHostedGame(player.id);
    }
  } else if (game.guesses.length >= game.maxGuesses) {
    game.status = 'lost';
    if (!game.isStaffHosted) {
      playerGameMap.delete(player.id);
    } else {
      endStaffHostedGame();
    }
  }

  return result;
}

export function formatGuess(guess: string, pattern: string): string {
  let result = '';
  for (let i = 0; i < guess.length; i++) {
    const char = guess[i]?.toUpperCase();
    if (!char) {
      continue;
    }
    if (pattern[i] === 'g') {
      result += `§a${char} `;
    } else if (pattern[i] === 'y') {
      result += `§e${char} `;
    } else {
      result += `§f${char} `;
    }
  }
  return result.trim();
}

export interface WordleDuelMatch {
  id: string;
  word: string;
  maxGuesses: number;
  player1Id: string;
  player1Name: string;
  player2Id: string;
  player2Name: string;
  p1Guesses: string[];
  p2Guesses: string[];
  wager: number;
  status: 'active' | 'won' | 'draw' | 'forfeit';
  winnerId?: string;
  endReason?: string;
  expiresAt: number;
}

const activeWordleDuels = new Map<string, WordleDuelMatch>();
const playerWordleDuelMap = new Map<string, string>();

export function initializeWordleMultiplayer(): void {
  registerMultiplayerGame({
    id: 'wordle',
    name: 'Wordle 2P Race',
    icon: 'textures/ui/icon_recipe_item',
    isEnabled: () => {
      const cfg = getWordleConfig();
      return cfg.enabled === true && cfg.multiplayer?.enabled !== false;
    },
    onStartMatch: async (host, guest, wager) => {
      const match = startWordleDuelMatch(host, guest, wager);
      if (isDefined(match)) {
        const { showWordleDuelPanel } = await import('@features/games/wordle/ui/panel.js');
        void showWordleDuelPanel(host);
        void showWordleDuelPanel(guest);
      }
    },
  });
}

/**
 * Starts a 2-player Wordle race match and escrows any wagers.
 *
 * @param player1 First player.
 * @param player2 Second player.
 * @param wager Optional currency wager per player.
 * @returns The created duel match, or undefined if players/balances are invalid.
 */
export function startWordleDuelMatch(
  player1: mc.Player,
  player2: mc.Player,
  wager: number = 0,
): WordleDuelMatch | undefined {
  if (!player1.isValid || !player2.isValid) {
    return undefined;
  }
  const word = getRandomSolution(5) ?? 'apple';
  const mpCfg = getWordleConfig().multiplayer;
  const maxGuesses = Math.max(1, Number(mpCfg?.defaultLimit ?? 6));
  const timeLimitSec = Math.max(30, Number(mpCfg?.timeLimitSeconds ?? 120));

  if (wager > 0) {
    if (getOrCreatePlayer(player1).balance < wager || getOrCreatePlayer(player2).balance < wager) {
      return undefined;
    }
    if (!incrementPlayerBalance(player1.id, -wager)) {
      return undefined;
    }
    if (!incrementPlayerBalance(player2.id, -wager)) {
      const refundId = `wrd2p_refund_${Date.now()}_${player1.id}`;
      if (!incrementPlayerBalance(player1.id, wager, `${refundId}:money`)) {
        recordEscrow({
          id: refundId,
          playerId: player1.id,
          money: wager,
          reason: 'wordle_duel_start_refund',
          timestamp: Date.now(),
        });
      }
      return undefined;
    }
  }

  const matchId = generateId('wrd2p');
  const match: WordleDuelMatch = {
    id: matchId,
    word,
    maxGuesses,
    player1Id: player1.id,
    player1Name: player1.name,
    player2Id: player2.id,
    player2Name: player2.name,
    p1Guesses: [],
    p2Guesses: [],
    wager,
    status: 'active',
    expiresAt: Date.now() + timeLimitSec * 1000,
  };

  activeWordleDuels.set(matchId, match);
  playerWordleDuelMap.set(player1.id, matchId);
  playerWordleDuelMap.set(player2.id, matchId);

  registerActiveMatchSession({
    matchId,
    gameId: 'wordle',
    playerIds: [player1.id, player2.id],
    wager: match.wager,
    onPlayerDisconnect: (disconnectedId) => {
      forfeitWordleDuel(matchId, disconnectedId, 'disconnected');
    },
  });

  return match;
}

export function getPlayerWordleDuel(playerId: string): WordleDuelMatch | undefined {
  const id = playerWordleDuelMap.get(playerId);
  return isNonEmptyString(id) ? activeWordleDuels.get(id) : undefined;
}

export function clearPlayerWordleDuel(playerId: string): void {
  playerWordleDuelMap.delete(playerId);
}

function finalizeWordleDuelCleanup(match: WordleDuelMatch): void {
  unregisterActiveMatchSession(match.id);
  setTrackedTimeout(() => {
    if (playerWordleDuelMap.get(match.player1Id) === match.id) {
      playerWordleDuelMap.delete(match.player1Id);
    }
    if (playerWordleDuelMap.get(match.player2Id) === match.id) {
      playerWordleDuelMap.delete(match.player2Id);
    }
    activeWordleDuels.delete(match.id);
  }, 600);
}

/**
 * Forfeits an active 2-player Wordle duel (or settles as draw if already expired).
 *
 * @param matchId Duel match identifier.
 * @param losingPlayerId Player ID forfeiting the match.
 * @param reason Human-readable forfeit reason.
 */
export function forfeitWordleDuel(matchId: string, losingPlayerId: string, reason: string): void {
  const match = activeWordleDuels.get(matchId);
  if (!isDefined(match) || match.status !== 'active') {
    return;
  }

  if (Date.now() >= match.expiresAt) {
    match.status = 'draw';
    match.endReason = `§eTime expired! The word was §b${match.word.toUpperCase()}§e.`;
    if (match.wager > 0) {
      incrementPlayerBalance(match.player1Id, match.wager);
      incrementPlayerBalance(match.player2Id, match.wager);
    }
    const p1 = getPlayerFromCache(match.player1Id);
    const p2 = getPlayerFromCache(match.player2Id);
    if (isDefined(p1) && p1.isValid) {
      p1.sendMessage(`§e[Wordle 2P] ${match.endReason}`);
    }
    if (isDefined(p2) && p2.isValid) {
      p2.sendMessage(`§e[Wordle 2P] ${match.endReason}`);
    }
    finalizeWordleDuelCleanup(match);
    return;
  }

  const winnerId = losingPlayerId === match.player1Id ? match.player2Id : match.player1Id;
  const winnerName = losingPlayerId === match.player1Id ? match.player2Name : match.player1Name;
  const loserName = losingPlayerId === match.player1Id ? match.player1Name : match.player2Name;

  match.status = 'forfeit';
  match.winnerId = winnerId;
  match.endReason = `§c${loserName} §7${reason}! §a${winnerName} §7wins the Wordle Race!`;

  const payout = match.wager > 0 ? payoutWagerPot(winnerId, match.wager) : { netPrize: 0, taxRate: 0 };

  const p1 = getPlayerFromCache(match.player1Id);
  const p2 = getPlayerFromCache(match.player2Id);
  const prizeText = match.wager > 0 ? ` §6(+${formatCurrency(payout.netPrize)})` : '';
  if (isDefined(p1) && p1.isValid) {
    p1.sendMessage(`§e[Wordle 2P] ${match.endReason}${prizeText}`);
  }
  if (isDefined(p2) && p2.isValid) {
    p2.sendMessage(`§e[Wordle 2P] ${match.endReason}${prizeText}`);
  }

  finalizeWordleDuelCleanup(match);
}

/**
 * Submits a 5-letter guess for an active 2-player Wordle duel.
 *
 * @param player Player submitting the guess.
 * @param rawGuess Raw guess string entered by the player.
 * @returns Evaluated guess result or an error message string.
 */
export function submitWordleDuelGuess(player: mc.Player, rawGuess: string): GuessResult | string {
  const match = getPlayerWordleDuel(player.id);
  if (!isDefined(match) || match.status !== 'active') {
    return 'No active 2P Wordle match.';
  }

  if (Date.now() >= match.expiresAt) {
    match.status = 'draw';
    match.endReason = `§eTime expired! The word was §b${match.word.toUpperCase()}§e.`;
    if (match.wager > 0) {
      incrementPlayerBalance(match.player1Id, match.wager);
      incrementPlayerBalance(match.player2Id, match.wager);
    }
    finalizeWordleDuelCleanup(match);
    return 'Time limit expired! Match ended in a draw.';
  }

  const isP1 = player.id === match.player1Id;
  const myGuesses = isP1 ? match.p1Guesses : match.p2Guesses;
  const oppGuesses = isP1 ? match.p2Guesses : match.p1Guesses;

  if (myGuesses.length >= match.maxGuesses) {
    return `You have used all ${match.maxGuesses} guesses! Waiting for opponent.`;
  }

  const cleanGuess = rawGuess.trim().toLowerCase();
  if (cleanGuess.length !== match.word.length) {
    return `Word must be ${match.word.length} letters long.`;
  }
  if (!isValidWord(cleanGuess)) {
    return 'Not a valid 5-letter English word.';
  }

  const res = evaluateGuess(cleanGuess, match.word);
  myGuesses.push(cleanGuess);

  if (res.isWin) {
    match.status = 'won';
    match.winnerId = player.id;
    const loserName = isP1 ? match.player2Name : match.player1Name;
    match.endReason = `§a${player.name} §7solved §e${match.word.toUpperCase()} §7in ${myGuesses.length} guess(es) against §c${loserName}§7!`;

    const payout = match.wager > 0 ? payoutWagerPot(player.id, match.wager) : { netPrize: 0, taxRate: 0 };

    const prizeText = match.wager > 0 ? ` §6(+${formatCurrency(payout.netPrize)})` : '';
    const p1 = getPlayerFromCache(match.player1Id);
    const p2 = getPlayerFromCache(match.player2Id);
    if (isDefined(p1) && p1.isValid) {
      p1.sendMessage(`§e[Wordle 2P] ${match.endReason}${prizeText}`);
    }
    if (isDefined(p2) && p2.isValid) {
      p2.sendMessage(`§e[Wordle 2P] ${match.endReason}${prizeText}`);
    }

    finalizeWordleDuelCleanup(match);
    return res;
  }

  if (myGuesses.length >= match.maxGuesses && oppGuesses.length >= match.maxGuesses) {
    match.status = 'draw';
    match.endReason = `§eBoth players ran out of guesses! The secret word was §b${match.word.toUpperCase()}§e.`;
    if (match.wager > 0) {
      incrementPlayerBalance(match.player1Id, match.wager);
      incrementPlayerBalance(match.player2Id, match.wager);
    }
    const p1 = getPlayerFromCache(match.player1Id);
    const p2 = getPlayerFromCache(match.player2Id);
    if (isDefined(p1) && p1.isValid) {
      p1.sendMessage(`§e[Wordle 2P] ${match.endReason}`);
    }
    if (isDefined(p2) && p2.isValid) {
      p2.sendMessage(`§e[Wordle 2P] ${match.endReason}`);
    }
    finalizeWordleDuelCleanup(match);
  }

  return res;
}
