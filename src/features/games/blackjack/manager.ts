import { recordGameResult } from '@features/games/leaderboard/manager.js';
import { isDefined } from '@lib/guards.js';

/** Plain ASCII suit identifiers (no unicode suit glyphs). */
export type CardSuit = 'S' | 'H' | 'D' | 'C';

/** Single playing card represented with plain ASCII rank and suit. */
export interface PlayingCard {
  rank: string;
  suit: CardSuit;
}

/** Active blackjack round state for a single player. */
export interface BlackjackSession {
  playerId: string;
  playerName: string;
  bet: number;
  deck: PlayingCard[];
  playerHand: PlayingCard[];
  dealerHand: PlayingCard[];
  doubled: boolean;
}

const ranks = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const suits: CardSuit[] = ['S', 'H', 'D', 'C'];
const activeSessions = new Map<string, BlackjackSession>();

/**
 * Formats a single playing card using plain ASCII and Minecraft section colors.
 *
 * @param card Playing card to format.
 * @returns Formatted card string such as `[§fA§7S§r]`.
 */
export function formatCard(card: PlayingCard): string {
  const suitColor = card.suit === 'H' || card.suit === 'D' ? '§c' : '§7';
  return `[§f${card.rank}${suitColor}${card.suit}§r]`;
}

/**
 * Formats a hand of cards as a space-separated ASCII string.
 *
 * @param hand Cards in the hand.
 * @param hideHoleCard When true, masks the second card as `[§7??§r]`.
 * @returns Formatted hand string.
 */
export function formatHand(hand: PlayingCard[], hideHoleCard = false): string {
  return hand.map((card, i) => (hideHoleCard && i === 1 ? '[§7??§r]' : formatCard(card))).join(' ');
}

/**
 * Calculates the best blackjack total for a hand, counting Aces as 11 or 1.
 *
 * @param hand Cards in the hand.
 * @returns Hand value between 0 and 30+.
 */
export function calculateHandValue(hand: PlayingCard[]): number {
  let total = 0;
  let aces = 0;
  for (const card of hand) {
    if (card.rank === 'A') {
      total += 11;
      aces += 1;
    } else if (card.rank === 'K' || card.rank === 'Q' || card.rank === 'J') {
      total += 10;
    } else {
      total += Number(card.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return total;
}

/**
 * Creates a shuffled 52-card deck.
 *
 * @param rng Optional deterministic random generator for testing.
 * @returns Shuffled array of playing cards.
 */
export function createShuffledDeck(rng: () => number = Math.random): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of suits) {
    for (const rank of ranks) {
      deck.push({ rank, suit });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  return deck;
}

/**
 * Clears a player's active blackjack session (used in tests).
 *
 * @param playerId Player ID to clear.
 * @returns The removed session if one was active.
 */
export function clearBlackjackSession(playerId: string): BlackjackSession | undefined {
  const existing = activeSessions.get(playerId);
  activeSessions.delete(playerId);
  return existing;
}

/**
 * Forfeits a dealt active blackjack hand on disconnect so players cannot cancel unfavorable deals.
 *
 * @param playerId Player ID that disconnected.
 */
export function forfeitBlackjackSession(playerId: string): void {
  const existing = activeSessions.get(playerId);
  if (!isDefined(existing)) {
    return;
  }
  activeSessions.delete(playerId);
  recordGameResult('blackjack', existing.playerId, existing.playerName, 'loss', 0);
}

/**
 * Returns a player's active blackjack session, if any.
 *
 * @param playerId Player ID to inspect.
 * @returns Active session or undefined.
 */
export function getBlackjackSession(playerId: string): BlackjackSession | undefined {
  return activeSessions.get(playerId);
}

/** Result returned by a blackjack action. */
export interface BlackjackResult {
  ok: boolean;
  finished: boolean;
  message: string;
  payout?: number;
}

function settleRound(session: BlackjackSession): BlackjackResult {
  activeSessions.delete(session.playerId);
  const playerVal = calculateHandValue(session.playerHand);

  if (playerVal > 21) {
    const dealerVal = calculateHandValue(session.dealerHand);
    const handsLine = `§7Your hand: ${formatHand(session.playerHand)} (§f${playerVal}§7) | Dealer: ${formatHand(session.dealerHand)} (§f${dealerVal}§7)`;
    recordGameResult('blackjack', session.playerId, session.playerName, 'loss', 0);
    return { ok: true, finished: true, payout: 0, message: `§cBust! ${handsLine}` };
  }

  while (calculateHandValue(session.dealerHand) < 17 && session.deck.length > 0) {
    session.dealerHand.push(session.deck.pop()!);
  }
  const dealerVal = calculateHandValue(session.dealerHand);

  const handsLine = `§7Your hand: ${formatHand(session.playerHand)} (§f${playerVal}§7) | Dealer: ${formatHand(session.dealerHand)} (§f${dealerVal}§7)`;

  if (dealerVal > 21 || playerVal > dealerVal) {
    recordGameResult('blackjack', session.playerId, session.playerName, 'win', 10);
    return { ok: true, finished: true, payout: session.bet * 2, message: `§aYou win! ${handsLine}` };
  }
  if (playerVal === dealerVal) {
    recordGameResult('blackjack', session.playerId, session.playerName, 'draw', 2);
    return { ok: true, finished: true, payout: session.bet, message: `§ePush (tie)! ${handsLine}` };
  }
  recordGameResult('blackjack', session.playerId, session.playerName, 'loss', 0);
  return { ok: true, finished: true, payout: 0, message: `§cDealer wins. ${handsLine}` };
}

/**
 * Starts a new blackjack round for a player.
 *
 * @param playerId Unique player ID.
 * @param playerName Display name.
 * @param bet Optional wager amount (0 for free play).
 * @param deckOverride Optional prebuilt deck for deterministic testing.
 * @returns Initial round status and formatted hands.
 */
export function startBlackjack(
  playerId: string,
  playerName: string,
  bet = 0,
  deckOverride?: PlayingCard[],
): BlackjackResult {
  if (activeSessions.has(playerId)) {
    return { ok: false, finished: false, message: '§cYou already have an active Blackjack hand.' };
  }
  const deck = deckOverride ? [...deckOverride] : createShuffledDeck();
  if (deck.length < 4) {
    return { ok: false, finished: false, message: '§cDeck does not contain enough cards to start a round.' };
  }
  const safeBet = Number.isFinite(bet) ? Math.max(0, Math.floor(bet)) : 0;
  const playerHand = [deck.pop()!, deck.pop()!];
  const dealerHand = [deck.pop()!, deck.pop()!];
  const session: BlackjackSession = {
    playerId,
    playerName,
    bet: safeBet,
    deck,
    playerHand,
    dealerHand,
    doubled: false,
  };
  activeSessions.set(playerId, session);

  const playerVal = calculateHandValue(playerHand);
  const dealerVal = calculateHandValue(dealerHand);
  if (playerVal === 21) {
    activeSessions.delete(playerId);
    if (dealerVal === 21) {
      recordGameResult('blackjack', playerId, playerName, 'draw', 2);
      return {
        ok: true,
        finished: true,
        payout: session.bet,
        message: `§eBoth Blackjack! Push. ${formatHand(playerHand)} vs ${formatHand(dealerHand)}`,
      };
    }
    recordGameResult('blackjack', playerId, playerName, 'win', 15);
    return {
      ok: true,
      finished: true,
      payout: Math.floor(session.bet * 2.5),
      message: `§aBLACKJACK! ${formatHand(playerHand)} (§f21§a) | Dealer: ${formatHand(dealerHand)} (§f${dealerVal}§a)`,
    };
  }
  if (dealerVal === 21) {
    activeSessions.delete(playerId);
    recordGameResult('blackjack', playerId, playerName, 'loss', 0);
    return {
      ok: true,
      finished: true,
      payout: 0,
      message: `§cDealer Blackjack! ${formatHand(playerHand)} (§f${playerVal}§c) | Dealer: ${formatHand(dealerHand)} (§f21§c)`,
    };
  }

  return {
    ok: true,
    finished: false,
    message: `§6[Blackjack] §7Your hand: ${formatHand(playerHand)} (§f${playerVal}§7) | Dealer: ${formatHand(dealerHand, true)}. Use /hit, /stand, or /double.`,
  };
}

/**
 * Draws one card for the player's active blackjack hand.
 *
 * @param playerId Unique player ID.
 * @returns Updated round status.
 */
export function hitBlackjack(playerId: string): BlackjackResult {
  const session = activeSessions.get(playerId);
  if (!isDefined(session)) {
    return { ok: false, finished: false, message: '§cNo active Blackjack hand. Start one with /bj.' };
  }
  const card = session.deck.pop();
  if (isDefined(card)) {
    session.playerHand.push(card);
  }
  const val = calculateHandValue(session.playerHand);
  if (val >= 21) {
    return settleRound(session);
  }
  return {
    ok: true,
    finished: false,
    message: `§6[Blackjack] §7Drew ${card ? formatCard(card) : ''}. Hand: ${formatHand(session.playerHand)} (§f${val}§7) | Dealer: ${formatHand(session.dealerHand, true)}`,
  };
}

/**
 * Stands on the player's current hand and resolves the dealer's turn.
 *
 * @param playerId Unique player ID.
 * @returns Final round outcome.
 */
export function standBlackjack(playerId: string): BlackjackResult {
  const session = activeSessions.get(playerId);
  if (!isDefined(session)) {
    return { ok: false, finished: false, message: '§cNo active Blackjack hand. Start one with /bj.' };
  }
  return settleRound(session);
}

/**
 * Doubles the wager, draws exactly one card, and stands immediately.
 *
 * @param playerId Unique player ID.
 * @returns Final round outcome.
 */
export function doubleBlackjack(playerId: string): BlackjackResult {
  const session = activeSessions.get(playerId);
  if (!isDefined(session)) {
    return { ok: false, finished: false, message: '§cNo active Blackjack hand. Start one with /bj.' };
  }
  if (session.playerHand.length !== 2 || session.doubled) {
    return { ok: false, finished: false, message: '§cYou can only double down on your opening two cards.' };
  }
  session.bet *= 2;
  session.doubled = true;
  const card = session.deck.pop();
  if (isDefined(card)) {
    session.playerHand.push(card);
  }
  return settleRound(session);
}
