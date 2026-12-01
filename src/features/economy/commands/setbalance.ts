import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import {
  getPlayerIdByName,
  getPlayerNameById,
  incrementPlayerBalance,
  loadPlayerData,
  setPlayerBalance,
} from '@core/data/playerDataManager.js';
import { isFeatureActive } from '@core/services/featureManager.js';
import { validateCurrencyAmount } from '@core/utils/economy.js';
import { formatCurrency } from '@core/utils/index.js';
import { sendMessage } from '@core/utils/messaging.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';

// --- Online Commands (Selector Support) ---

function handleOnlineEconomyCommand(
  executor: CommandExecutor,
  args: Record<string, unknown>,
  action: 'set' | 'add' | 'remove',
): void {
  if (!isFeatureActive('eco')) {
    sendMessage('§cThe Economy system is currently disabled globally.', executor);
    return;
  }

  const targets = args.targets as mc.Player[] | undefined;
  const amount = validateCurrencyAmount(args.amount as string, action !== 'set');

  if (!isDefined(targets) || targets.length === 0) {
    return sendMessage('§cNo players found matching selector.', executor);
  }

  if (action === 'set' && (!isDefined(amount) || amount < 0)) {
    return sendMessage('§cInvalid amount. Must be non-negative with max 2 decimal places.', executor);
  }
  if (action !== 'set' && (!isDefined(amount) || amount <= 0)) {
    return sendMessage('§cInvalid amount. Must be positive with max 2 decimal places.', executor);
  }

  let count = 0;
  let failCount = 0;

  for (const target of targets) {
    if (action === 'set') {
      setPlayerBalance(target.id, amount as number);
      sendMessage(
        `§aYour balance has been set to §e${formatCurrency(amount as number)}§a by an administrator.`,
        target,
      );
      count++;
    } else if (action === 'add') {
      incrementPlayerBalance(target.id, amount as number);
      sendMessage(`§aAn administrator has added §e${formatCurrency(amount as number)}§a to your balance.`, target);
      count++;
    } else {
      const pData = loadPlayerData(target.id);
      if (!isDefined(pData) || pData.balance < (amount as number)) {
        failCount++;
        continue;
      }
      incrementPlayerBalance(target.id, -(amount as number));
      sendMessage(`§cAn administrator has removed §e${formatCurrency(amount as number)}§c from your balance.`, target);
      count++;
    }
  }

  if (action === 'set') {
    sendMessage(
      `§aSuccessfully set balance for ${count} player(s) to §e${formatCurrency(amount as number)}§a.`,
      executor,
    );
  } else if (action === 'add') {
    sendMessage(`§aSuccessfully added §e${formatCurrency(amount as number)}§a to ${count} player(s).`, executor);
  } else {
    sendMessage(
      `§aRemoved §e${formatCurrency(amount as number)}§a from ${count} player(s). §cFailed for ${failCount} (insufficient funds).`,
      executor,
    );
  }
}

type BalanceAction = 'set' | 'add' | 'remove';

function createBalanceCommand(
  name: string,
  aliases: string[],
  description: string,
  action: BalanceAction,
  isOffline: boolean,
  targetDescription?: string,
  amountDescription?: string,
): CustomCommand {
  return {
    name,
    aliases,
    description,
    category: 'Economy',
    permissionNode: `cmd.${name}.admin`,
    allowConsole: true,
    ...(isOffline ? {} : { hidden: true }),
    parameters: [
      {
        name: isOffline ? 'target' : 'targets',
        type: isOffline ? 'string' : 'player',
        ...(isNonEmptyString(targetDescription) ? { description: targetDescription } : {}),
      },
      {
        name: 'amount',
        type: 'string',
        ...(isNonEmptyString(amountDescription) ? { description: amountDescription } : {}),
      },
    ],
    execute: (executor: CommandExecutor, args: Record<string, unknown>) => {
      if (isOffline) {
        handleOfflineEconomyCommand(executor, args, action);
      } else {
        handleOnlineEconomyCommand(executor, args, action);
      }
    },
  };
}

const setBalanceCommand = createBalanceCommand(
  'setbalance',
  ['setbal', 'setmoney'],
  "Sets a player's (or players') balance to a specific amount.",
  'set',
  false,
  'The player(s) to target.',
  'The amount to set.',
);

const addBalanceCommand = createBalanceCommand(
  'addbalance',
  ['addbal', '+bal'],
  "Adds a specific amount to a player's (or players') balance.",
  'add',
  false,
);

const removeBalanceCommand = createBalanceCommand(
  'removebalance',
  ['removebal', '-bal', 'rembal'],
  "Removes a specific amount from a player's (or players') balance.",
  'remove',
  false,
);

// --- Offline Commands (String Name Support) ---

function handleOfflineEconomyCommand(
  executor: CommandExecutor,
  args: Record<string, unknown>,
  action: 'set' | 'add' | 'remove',
): void {
  if (!isFeatureActive('eco')) {
    sendMessage('§cThe Economy system is currently disabled globally.', executor);
    return;
  }

  const targetName = args.target as string | undefined;
  const amount = validateCurrencyAmount(args.amount as string, action !== 'set');

  if (!isNonEmptyString(targetName)) {
    return sendMessage('§cPlease specify a player name.', executor);
  }

  if (action === 'set' && (!isDefined(amount) || amount < 0)) {
    return sendMessage('§cInvalid amount.', executor);
  }
  if (action !== 'set' && (!isDefined(amount) || amount <= 0)) {
    return sendMessage('§cInvalid amount.', executor);
  }

  const targetId = getPlayerIdByName(targetName);
  if (!isNonEmptyString(targetId)) {
    return sendMessage(`§cPlayer "${targetName}" never joined.`, executor);
  }

  const displayName = getPlayerNameById(targetId) ?? targetName;

  if (action === 'set') {
    setPlayerBalance(targetId, amount as number);
    sendMessage(
      `§aSuccessfully set ${displayName}'s balance to §e${formatCurrency(amount as number)}§a (Offline).`,
      executor,
    );
  } else if (action === 'add') {
    incrementPlayerBalance(targetId, amount as number);
    const pData = loadPlayerData(targetId);
    const newBal = pData?.balance ?? 0;
    sendMessage(
      `§aAdded §e${formatCurrency(amount as number)}§a to ${displayName}. New Balance: §e${formatCurrency(newBal)}§a (Offline).`,
      executor,
    );
  } else {
    const pData = loadPlayerData(targetId);
    if (!isDefined(pData) || pData.balance < (amount as number)) {
      return sendMessage(
        `§cCannot remove. ${displayName} only has §e${formatCurrency(pData?.balance ?? 0)}§c.`,
        executor,
      );
    }

    incrementPlayerBalance(targetId, -(amount as number));
    const newPData = loadPlayerData(targetId);
    const newBal = newPData?.balance ?? 0;
    sendMessage(
      `§aRemoved §e${formatCurrency(amount as number)}§a from ${displayName}. New Balance: §e${formatCurrency(newBal)}§a (Offline).`,
      executor,
    );
  }
}

const oSetBalanceCommand = createBalanceCommand(
  'osetbalance',
  ['osetbal', 'offlinesetbalance'],
  "Sets an offline player's balance.",
  'set',
  true,
  "The player's name.",
);

const oAddBalanceCommand = createBalanceCommand(
  'oaddbalance',
  ['oaddbal', 'offlineaddbalance'],
  "Adds amount to an offline player's balance.",
  'add',
  true,
);

const oRemoveBalanceCommand = createBalanceCommand(
  'oremovebalance',
  ['oremovebal', 'offlineremovebalance'],
  "Removes amount from an offline player's balance.",
  'remove',
  true,
);

export default [
  setBalanceCommand,
  addBalanceCommand,
  removeBalanceCommand,
  oSetBalanceCommand,
  oAddBalanceCommand,
  oRemoveBalanceCommand,
];
