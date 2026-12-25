import { broadcastToGameChatChannel } from '@features/games/gameChat/manager.js';
import { recordGameResult } from '@features/games/leaderboard/manager.js';
import { isDefined } from '@lib/guards.js';

/** Supported GameChat channel game types. */
export type ChannelGameType =
  'reaction' | 'trivia' | 'hangman' | 'wordchain' | 'reverse' | 'hilo' | 'dice' | 'oddoneout';

/** Active channel game state. */
export interface ActiveChannelGame {
  type: ChannelGameType;
  prompt: string;
  answer: string;
  /** Hangman guessed letters. */
  guessed?: Set<string>;
  attemptsLeft?: number;
  /** Word chain last player ID and used words. */
  lastPlayerId?: string;
  usedWords?: Set<string>;
  /** Higher/Lower current number. */
  currentNumber?: number;
  /** Dice duel target roll. */
  diceTarget?: number;
  startedAt: number;
}

const reactionWords = ['bedrock', 'redstone', 'diamond', 'netherite', 'creeper', 'emerald', 'obsidian'];
const triviaBank: Array<{ q: string; a: string }> = [
  { q: 'How many obsidian blocks are needed for the minimum nether portal frame?', a: '10' },
  { q: 'Which ore is smelted into Netherite Scrap?', a: 'ancient debris' },
  { q: 'What tool mines obsidian cleanly?', a: 'diamond pickaxe' },
  { q: 'How many iron ingots make an anvil?', a: '31' },
];
const hangmanWords = ['beacon', 'pickaxe', 'compass', 'lantern', 'furnace'];
const oddOneOutPairs: Array<[string, string]> = [
  ['O', '0'],
  ['M', 'N'],
  ['I', 'l'],
  ['B', '8'],
  ['S', '5'],
];

let activeGame: ActiveChannelGame | undefined;

/**
 * Returns the currently active GameChat channel game, if any.
 *
 * @returns Active channel game or undefined.
 */
export function getActiveChannelGame(): ActiveChannelGame | undefined {
  return activeGame;
}

/**
 * Stops the currently active channel game.
 *
 * @returns True if a game was stopped.
 */
export function stopChannelGame(): boolean {
  if (!isDefined(activeGame)) {
    return false;
  }
  const stoppedType = activeGame.type;
  activeGame = undefined;
  broadcastToGameChatChannel(`§e[GameChat] Stopped active §f${stoppedType}§e round.`);
  return true;
}

function formatHangmanMask(word: string, guessed: Set<string>): string {
  return word
    .split('')
    .map((ch) => (guessed.has(ch) ? ch.toUpperCase() : '_'))
    .join(' ');
}

/**
 * Starts a new channel game and broadcasts its prompt strictly inside GameChat.
 *
 * @param type Game type identifier.
 * @param rng Optional deterministic random generator for testing.
 * @returns Created active game state.
 */
export function startChannelGame(type: ChannelGameType, rng: () => number = Math.random): ActiveChannelGame {
  if (type === 'reaction') {
    const word = reactionWords[Math.floor(rng() * reactionWords.length)]!;
    activeGame = { type, prompt: `Type first: §f${word}`, answer: word, startedAt: Date.now() };
  } else if (type === 'trivia') {
    const item = triviaBank[Math.floor(rng() * triviaBank.length)]!;
    activeGame = { type, prompt: `Trivia: §f${item.q}`, answer: item.a, startedAt: Date.now() };
  } else if (type === 'hangman') {
    const word = hangmanWords[Math.floor(rng() * hangmanWords.length)]!;
    const guessed = new Set<string>();
    activeGame = {
      type,
      prompt: `Hangman: §f${formatHangmanMask(word, guessed)} §7(type a letter or full word)`,
      answer: word,
      guessed,
      attemptsLeft: 6,
      startedAt: Date.now(),
    };
  } else if (type === 'wordchain') {
    const starter = reactionWords[Math.floor(rng() * reactionWords.length)]!;
    activeGame = {
      type,
      prompt: `Word Chain: Next word must start with §f${starter.slice(-1).toUpperCase()}§7 (from "${starter}")`,
      answer: starter.slice(-1).toLowerCase(),
      usedWords: new Set([starter]),
      startedAt: Date.now(),
    };
  } else if (type === 'reverse') {
    const word = reactionWords[Math.floor(rng() * reactionWords.length)]!;
    const reversed = word.split('').reverse().join('');
    activeGame = { type, prompt: `Unreverse: §f${reversed}`, answer: word, startedAt: Date.now() };
  } else if (type === 'hilo') {
    const current = Math.floor(rng() * 10) + 1;
    activeGame = {
      type,
      prompt: `Higher or Lower than §f${current}§7? Type §ahigh§7 or §clow`,
      answer: String(current),
      currentNumber: current,
      startedAt: Date.now(),
    };
  } else if (type === 'dice') {
    const dealerRoll = Math.floor(rng() * 6) + 1;
    activeGame = {
      type,
      prompt: `Dice Duel: House rolled §f${dealerRoll}§7! Type §froll§7 to beat it.`,
      answer: 'roll',
      diceTarget: dealerRoll,
      startedAt: Date.now(),
    };
  } else {
    const pair = oddOneOutPairs[Math.floor(rng() * oddOneOutPairs.length)]!;
    const length = 6;
    const oddIdx = Math.floor(rng() * length);
    const items = Array.from({ length }, (_, idx) => (idx === oddIdx ? pair[1] : pair[0]));
    activeGame = {
      type: 'oddoneout',
      prompt: `Odd One Out (type position 1-${length}): §f${items.join(' ')}`,
      answer: String(oddIdx + 1),
      startedAt: Date.now(),
    };
  }

  broadcastToGameChatChannel(`§6[GameChat:${activeGame.type}] §e${activeGame.prompt}`);
  return activeGame;
}

/**
 * Evaluates a player's message inside GameChat against the active channel game.
 *
 * @param playerId Unique player ID.
 * @param playerName Display name.
 * @param rawMessage Chat text submitted in GameChat.
 * @param rng Optional deterministic random generator for testing.
 * @returns True if the message was consumed by the active game.
 */
export function handleChannelGameMessage(
  playerId: string,
  playerName: string,
  rawMessage: string,
  rng: () => number = Math.random,
): boolean {
  const game = activeGame;
  if (!isDefined(game)) {
    return false;
  }
  const input = rawMessage.trim().toLowerCase();
  if (input.length === 0) {
    return false;
  }

  if (game.type === 'reaction' || game.type === 'trivia' || game.type === 'reverse' || game.type === 'oddoneout') {
    if (input === game.answer) {
      activeGame = undefined;
      recordGameResult(game.type, playerId, playerName, 'win', 10);
      broadcastToGameChatChannel(`§a[GameChat:${game.type}] ${playerName} got it! Answer: §f${game.answer}`);
      return true;
    }
    return false;
  }

  if (game.type === 'hangman' && isDefined(game.guessed) && isDefined(game.attemptsLeft)) {
    if (input === game.answer) {
      activeGame = undefined;
      recordGameResult('hangman', playerId, playerName, 'win', 15);
      broadcastToGameChatChannel(`§a[GameChat:hangman] ${playerName} solved the word: §f${game.answer}`);
      return true;
    }
    if (input.length === 1 && /^[a-z]$/.test(input)) {
      if (game.guessed.has(input)) {
        broadcastToGameChatChannel(`§7[GameChat:hangman] Letter §e${input}§7 was already guessed.`);
        return true;
      }
      game.guessed.add(input);
      if (game.answer.includes(input)) {
        const mask = formatHangmanMask(game.answer, game.guessed);
        if (!mask.includes('_')) {
          activeGame = undefined;
          recordGameResult('hangman', playerId, playerName, 'win', 10);
          broadcastToGameChatChannel(`§a[GameChat:hangman] ${playerName} completed §f${game.answer}§a!`);
        } else {
          broadcastToGameChatChannel(`§6[GameChat:hangman] §aHit! §f${mask}`);
        }
      } else {
        game.attemptsLeft -= 1;
        if (game.attemptsLeft <= 0) {
          const answer = game.answer;
          activeGame = undefined;
          broadcastToGameChatChannel(`§c[GameChat:hangman] Out of tries! Word was §f${answer}`);
        } else {
          broadcastToGameChatChannel(
            `§6[GameChat:hangman] §cMiss! §f${formatHangmanMask(game.answer, game.guessed)} §7(${game.attemptsLeft} left)`,
          );
        }
      }
      return true;
    }
    return false;
  }

  if (game.type === 'wordchain' && isDefined(game.usedWords)) {
    if (game.lastPlayerId === playerId || !/^[a-z]{2,}$/.test(input)) {
      return false;
    }
    if (input.startsWith(game.answer) && !game.usedWords.has(input)) {
      game.usedWords.add(input);
      game.lastPlayerId = playerId;
      game.answer = input.slice(-1);
      recordGameResult('wordchain', playerId, playerName, 'win', 3);
      broadcastToGameChatChannel(
        `§a[GameChat:wordchain] ${playerName}: §f${input} §7-> next starts with §e${game.answer.toUpperCase()}`,
      );
      return true;
    }
    return false;
  }

  if (game.type === 'hilo' && isDefined(game.currentNumber)) {
    if (input !== 'high' && input !== 'low') {
      return false;
    }
    const next = Math.floor(rng() * 10) + 1;
    const won = (input === 'high' && next > game.currentNumber) || (input === 'low' && next < game.currentNumber);
    activeGame = undefined;
    if (won) {
      recordGameResult('hilo', playerId, playerName, 'win', 8);
      broadcastToGameChatChannel(
        `§a[GameChat:hilo] ${playerName} wins! Rolled §f${next} §7(was ${game.currentNumber}).`,
      );
    } else {
      recordGameResult('hilo', playerId, playerName, 'loss', 0);
      broadcastToGameChatChannel(
        `§c[GameChat:hilo] ${playerName} lost! Rolled §f${next} §7(was ${game.currentNumber}).`,
      );
    }
    return true;
  }

  if (game.type === 'dice' && isDefined(game.diceTarget) && input === 'roll') {
    const roll = Math.floor(rng() * 6) + 1;
    activeGame = undefined;
    if (roll > game.diceTarget) {
      recordGameResult('dice', playerId, playerName, 'win', 8);
      broadcastToGameChatChannel(`§a[GameChat:dice] ${playerName} rolled §f${roll} §avs house ${game.diceTarget}!`);
    } else if (roll === game.diceTarget) {
      recordGameResult('dice', playerId, playerName, 'draw', 2);
      broadcastToGameChatChannel(`§e[GameChat:dice] ${playerName} tied with §f${roll}§e!`);
    } else {
      recordGameResult('dice', playerId, playerName, 'loss', 0);
      broadcastToGameChatChannel(`§c[GameChat:dice] ${playerName} rolled §f${roll} §cvs house ${game.diceTarget}.`);
    }
    return true;
  }

  return false;
}
