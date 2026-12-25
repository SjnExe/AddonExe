import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';

import { StorageManager } from '@core/data/storageManager.js';

import {
  calculateHandValue,
  clearBlackjackSession,
  doubleBlackjack,
  formatCard,
  hitBlackjack,
  standBlackjack,
  startBlackjack,
} from '../blackjack/manager.js';
import {
  getActiveChannelGame,
  handleChannelGameMessage,
  startChannelGame,
  stopChannelGame,
} from '../channelGames/manager.js';
import { getGameLeaderboard, loadGameLeaderboard, recordGameResult } from '../leaderboard/manager.js';

describe('Game Leaderboard', () => {
  let stored: unknown;
  let saveSpy: ReturnType<typeof spyOn>;
  let loadSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    stored = undefined;
    saveSpy = spyOn(StorageManager.prototype, 'save').mockImplementation((data: unknown) => {
      stored = data;
      return true;
    });
    loadSpy = spyOn(StorageManager.prototype, 'load').mockImplementation(() => stored);
    loadGameLeaderboard();
  });

  afterEach(() => {
    saveSpy.mockRestore();
    loadSpy.mockRestore();
  });

  it('aggregates stats per game and globally', () => {
    recordGameResult('blackjack', 'p1', 'Alice', 'win', 10);
    recordGameResult('trivia', 'p1', 'Alice', 'win', 15);
    recordGameResult('trivia', 'p2', 'Bob', 'loss', 0);

    expect(getGameLeaderboard('trivia').map((r) => r.playerName)).toEqual(['Alice', 'Bob']);
    expect(getGameLeaderboard(undefined)[0]?.points).toBe(25);
    expect(getGameLeaderboard(undefined)[0]?.wins).toBe(2);
  });
});

describe('Plain ASCII Blackjack', () => {
  let saveSpy: ReturnType<typeof spyOn>;
  let loadSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    saveSpy = spyOn(StorageManager.prototype, 'save').mockReturnValue(true);
    loadSpy = spyOn(StorageManager.prototype, 'load').mockReturnValue(undefined);
    loadGameLeaderboard();
    clearBlackjackSession('p1');
  });

  afterEach(() => {
    clearBlackjackSession('p1');
    saveSpy.mockRestore();
    loadSpy.mockRestore();
  });

  it('formats cards with plain ASCII and calculates soft aces correctly', () => {
    expect(formatCard({ rank: 'A', suit: 'S' })).toBe('[§fA§7S§r]');
    expect(formatCard({ rank: '10', suit: 'H' })).toBe('[§f10§cH§r]');
    expect(
      calculateHandValue([
        { rank: 'A', suit: 'S' },
        { rank: 'A', suit: 'H' },
        { rank: '9', suit: 'C' },
      ]),
    ).toBe(21);
    expect(
      calculateHandValue([
        { rank: 'A', suit: 'S' },
        { rank: 'K', suit: 'H' },
        { rank: '5', suit: 'D' },
      ]),
    ).toBe(16);
  });

  it('handles start, hit, stand, and double deterministically', () => {
    // Deck pops from the end: player gets [9, 7]=16, dealer gets [10, 7]=17
    const deck = [
      { rank: '2', suit: 'C' as const },
      { rank: '7', suit: 'D' as const },
      { rank: '10', suit: 'H' as const },
      { rank: '7', suit: 'S' as const },
      { rank: '9', suit: 'C' as const },
    ];
    const started = startBlackjack('p1', 'Alice', 50, deck);
    expect(started.ok).toBeTrue();
    expect(started.finished).toBeFalse();

    const stood = standBlackjack('p1');
    expect(stood.finished).toBeTrue();
    expect(stood.payout).toBe(0);

    // Double down: player gets [5, 6]=11, draws K=21, dealer gets [9, 8]=17 -> wins 2x doubled bet
    const doubleDeck = [
      { rank: 'K', suit: 'S' as const },
      { rank: '8', suit: 'D' as const },
      { rank: '9', suit: 'H' as const },
      { rank: '6', suit: 'S' as const },
      { rank: '5', suit: 'C' as const },
    ];
    startBlackjack('p1', 'Alice', 50, doubleDeck);
    const doubled = doubleBlackjack('p1');
    expect(doubled.ok).toBeTrue();
    expect(doubled.finished).toBeTrue();
    expect(doubled.payout).toBe(200);

    // Hit bust check
    const bustDeck = [
      { rank: 'K', suit: 'S' as const },
      { rank: '8', suit: 'D' as const },
      { rank: '9', suit: 'H' as const },
      { rank: '9', suit: 'S' as const },
      { rank: '7', suit: 'C' as const },
    ];
    startBlackjack('p1', 'Alice', 10, bustDeck);
    const busted = hitBlackjack('p1');
    expect(busted.finished).toBeTrue();
    expect(busted.payout).toBe(0);
  });
});

describe('GameChat Channel Games', () => {
  let saveSpy: ReturnType<typeof spyOn>;
  let loadSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    saveSpy = spyOn(StorageManager.prototype, 'save').mockReturnValue(true);
    loadSpy = spyOn(StorageManager.prototype, 'load').mockReturnValue(undefined);
    loadGameLeaderboard();
    stopChannelGame();
  });

  afterEach(() => {
    stopChannelGame();
    saveSpy.mockRestore();
    loadSpy.mockRestore();
  });

  it('runs reaction and oddoneout with 1-based position input', () => {
    const react = startChannelGame('reaction', () => 0);
    expect(handleChannelGameMessage('p1', 'Alice', 'wrong')).toBeFalse();
    expect(handleChannelGameMessage('p1', 'Alice', react.answer)).toBeTrue();
    expect(getActiveChannelGame()).toBeUndefined();

    const odd = startChannelGame('oddoneout', () => 0.5);
    expect(odd.prompt).toContain('1-6');
    expect(handleChannelGameMessage('p1', 'Alice', odd.answer)).toBeTrue();
    expect(getActiveChannelGame()).toBeUndefined();
  });

  it('supports hangman, wordchain, reverse, hilo, and dice', () => {
    const hang = startChannelGame('hangman', () => 0);
    expect(handleChannelGameMessage('p1', 'Alice', hang.answer)).toBeTrue();

    const chain = startChannelGame('wordchain', () => 0);
    const nextWord = `${chain.answer}stone`;
    expect(handleChannelGameMessage('p1', 'Alice', nextWord)).toBeTrue();
    // Same player cannot go twice in a row
    expect(handleChannelGameMessage('p1', 'Alice', 'emerald')).toBeFalse();
    stopChannelGame();

    const rev = startChannelGame('reverse', () => 0);
    expect(handleChannelGameMessage('p1', 'Alice', rev.answer)).toBeTrue();

    startChannelGame('hilo', () => 0); // currentNumber = 1
    expect(handleChannelGameMessage('p1', 'Alice', 'high', () => 0.9)).toBeTrue();

    startChannelGame('dice', () => 0); // dealerRoll = 1
    expect(handleChannelGameMessage('p1', 'Alice', 'roll', () => 0.9)).toBeTrue();
  });
});
