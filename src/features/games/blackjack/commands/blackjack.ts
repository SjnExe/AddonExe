import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { getGamesConfig } from '@core/config/configurations.js';
import { getPlayer, incrementPlayerBalance, incrementPlayerBalanceWithDelta } from '@core/data/playerDataManager.js';
import { sendMessage } from '@core/utils/messaging.js';
import {
  doubleBlackjack,
  getBlackjackSession,
  hitBlackjack,
  standBlackjack,
  startBlackjack,
} from '@features/games/blackjack/manager.js';
import { isDefined, isNumber } from '@lib/guards.js';
import * as mc from '@minecraft/server';

interface BjArgs {
  bet?: number;
}

const bjCommand: CustomCommand = {
  name: 'bj',
  description: 'Starts a plain-ASCII Blackjack game.',
  category: 'Games',
  permissionNode: 'cmd.bj.member',
  allowConsole: false,
  parameters: [{ name: 'bet', type: 'int', optional: true }],
  execute: (executor: CommandExecutor, args: BjArgs) => {
    if (!(executor instanceof mc.Player) || !executor.isValid) {
      return;
    }
    if (!getGamesConfig().enabled) {
      sendMessage('§cGames are currently disabled.', executor);
      return;
    }
    if (isDefined(getBlackjackSession(executor.id))) {
      sendMessage('§cYou already have an active Blackjack hand.', executor);
      return;
    }
    let bet = 0;
    if (isNumber(args.bet)) {
      if (!Number.isInteger(args.bet) || args.bet < 0) {
        sendMessage('§cBet must be a non-negative whole number.', executor);
        return;
      }
      bet = args.bet;
    }
    if (bet > 0 && (getPlayer(executor.id)?.balance ?? 0) < bet) {
      sendMessage(`§cInsufficient balance for a ${bet} bet.`, executor);
      return;
    }
    let deducted = 0;
    if (bet > 0) {
      const debitRes = incrementPlayerBalanceWithDelta(executor.id, -bet);
      if (!debitRes.success || Math.abs(debitRes.appliedDelta + bet) > 0.001) {
        if (debitRes.appliedDelta < 0) {
          incrementPlayerBalance(executor.id, Math.abs(debitRes.appliedDelta));
        }
        sendMessage('§cFailed to place bet. Please try again.', executor);
        return;
      }
      deducted = Math.abs(debitRes.appliedDelta);
    }
    const result = startBlackjack(executor.id, executor.name, bet);
    if (!result.ok && deducted > 0) {
      incrementPlayerBalance(executor.id, deducted);
    }
    if (result.finished && (result.payout ?? 0) > 0) {
      incrementPlayerBalance(executor.id, result.payout!);
    }
    sendMessage(result.message, executor);
  },
};

const hitCommand: CustomCommand = {
  name: 'hit',
  description: 'Draw a card in your active Blackjack game.',
  category: 'Games',
  permissionNode: 'cmd.bj.member',
  allowConsole: false,
  parameters: [],
  execute: (executor: CommandExecutor) => {
    if (!(executor instanceof mc.Player) || !executor.isValid) {
      return;
    }
    if (!getGamesConfig().enabled) {
      sendMessage('§cGames are currently disabled.', executor);
      return;
    }
    const result = hitBlackjack(executor.id);
    if (result.finished && (result.payout ?? 0) > 0) {
      incrementPlayerBalance(executor.id, result.payout!);
    }
    sendMessage(result.message, executor);
  },
};

const standCommand: CustomCommand = {
  name: 'stand',
  description: 'Stand on your current Blackjack hand.',
  category: 'Games',
  permissionNode: 'cmd.bj.member',
  allowConsole: false,
  parameters: [],
  execute: (executor: CommandExecutor) => {
    if (!(executor instanceof mc.Player) || !executor.isValid) {
      return;
    }
    if (!getGamesConfig().enabled) {
      sendMessage('§cGames are currently disabled.', executor);
      return;
    }
    const result = standBlackjack(executor.id);
    if (result.finished && (result.payout ?? 0) > 0) {
      incrementPlayerBalance(executor.id, result.payout!);
    }
    sendMessage(result.message, executor);
  },
};

const doubleCommand: CustomCommand = {
  name: 'double',
  description: 'Double your Blackjack bet, draw one card, and stand.',
  category: 'Games',
  permissionNode: 'cmd.bj.member',
  allowConsole: false,
  parameters: [],
  execute: (executor: CommandExecutor) => {
    if (!(executor instanceof mc.Player) || !executor.isValid) {
      return;
    }
    if (!getGamesConfig().enabled) {
      sendMessage('§cGames are currently disabled.', executor);
      return;
    }
    const session = getBlackjackSession(executor.id);
    if (!isDefined(session)) {
      sendMessage('§cNo active Blackjack hand. Start one with /bj.', executor);
      return;
    }
    if (session.playerHand.length !== 2 || session.doubled) {
      sendMessage('§cYou can only double down on your opening two cards.', executor);
      return;
    }
    const extraBet = session.bet;
    if (extraBet > 0 && (getPlayer(executor.id)?.balance ?? 0) < extraBet) {
      sendMessage('§cInsufficient balance to double down.', executor);
      return;
    }
    let extraDeducted = 0;
    if (extraBet > 0) {
      const debitRes = incrementPlayerBalanceWithDelta(executor.id, -extraBet);
      if (!debitRes.success || Math.abs(debitRes.appliedDelta + extraBet) > 0.001) {
        if (debitRes.appliedDelta < 0) {
          incrementPlayerBalance(executor.id, Math.abs(debitRes.appliedDelta));
        }
        sendMessage('§cFailed to deduct double-down wager.', executor);
        return;
      }
      extraDeducted = Math.abs(debitRes.appliedDelta);
    }
    const result = doubleBlackjack(executor.id);
    if (!result.ok && extraDeducted > 0) {
      incrementPlayerBalance(executor.id, extraDeducted);
    }
    if (result.finished && (result.payout ?? 0) > 0) {
      incrementPlayerBalance(executor.id, result.payout!);
    }
    sendMessage(result.message, executor);
  },
};

const blackjackCommands: CustomCommand[] = [bjCommand, hitCommand, standCommand, doubleCommand];
export default blackjackCommands;
