import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { getPlayer, incrementPlayerBalance } from '@core/data/playerDataManager.js';
import { sendMessage } from '@core/utils/messaging.js';
import {
  doubleBlackjack,
  getBlackjackSession,
  hitBlackjack,
  standBlackjack,
  startBlackjack,
} from '@features/games/blackjack/manager.js';
import { isNumber } from '@lib/guards.js';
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
    const bet = isNumber(args.bet) ? Math.max(0, Math.floor(args.bet)) : 0;
    if (bet > 0 && (getPlayer(executor.id)?.balance ?? 0) < bet) {
      sendMessage(`§cInsufficient balance for a ${bet} bet.`, executor);
      return;
    }
    if (bet > 0) {
      incrementPlayerBalance(executor.id, -bet);
    }
    const result = startBlackjack(executor.id, executor.name, bet);
    if (!result.ok && bet > 0) {
      incrementPlayerBalance(executor.id, bet);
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
    const session = getBlackjackSession(executor.id);
    if (session && session.bet > 0 && (getPlayer(executor.id)?.balance ?? 0) < session.bet) {
      sendMessage('§cInsufficient balance to double down.', executor);
      return;
    }
    const extraBet = session?.bet ?? 0;
    const result = doubleBlackjack(executor.id);
    if (result.ok && extraBet > 0) {
      incrementPlayerBalance(executor.id, -extraBet);
    }
    if (result.finished && (result.payout ?? 0) > 0) {
      incrementPlayerBalance(executor.id, result.payout!);
    }
    sendMessage(result.message, executor);
  },
};

const blackjackCommands: CustomCommand[] = [bjCommand, hitCommand, standCommand, doubleCommand];
export default blackjackCommands;
