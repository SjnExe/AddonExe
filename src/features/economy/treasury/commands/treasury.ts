import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { sendMessage } from '@core/utils/messaging.js';
import {
  getTreasuryConfig,
  getTreasurySnapshot,
  mintToTreasury,
  withdrawForEvent,
} from '@features/economy/treasury/manager.js';
import * as mc from '@minecraft/server';

interface TreasuryArgs {
  action?: string;
  amount?: number;
  reason?: string;
}

const treasuryCommand: CustomCommand = {
  name: 'treasury',
  description: 'Inspect the server tax vault, record event payouts, or mint tracked funds.',
  category: 'Economy',
  permissionNode: 'cmd.treasury.admin',
  allowConsole: true,
  parameters: [
    { name: 'action', type: 'string', optional: true },
    { name: 'amount', type: 'int', optional: true },
    { name: 'reason', type: 'text', optional: true },
  ],
  execute: (executor: CommandExecutor, args: TreasuryArgs) => {
    if (!getTreasuryConfig().enabled) {
      sendMessage('§cServer treasury is currently disabled.', executor);
      return;
    }

    const action = (args.action ?? 'status').trim().toLowerCase();
    const actor = executor instanceof mc.Player ? executor.name : 'Console';
    const amount = Number(args.amount);
    const reason = args.reason?.trim() || 'No reason provided';

    if (action === 'mint') {
      const result = mintToTreasury(amount, actor, reason);
      sendMessage(
        result.ok ? `§aMinted §e${amount}§a into treasury. Reason: ${reason}` : `§c${result.error}`,
        executor,
      );
      return;
    }

    if (action === 'payout' || action === 'withdraw') {
      const result = withdrawForEvent(amount, actor, reason);
      sendMessage(
        result.ok ? `§aWithdrew §e${amount}§a from treasury for event: ${reason}` : `§c${result.error}`,
        executor,
      );
      return;
    }

    const snap = getTreasurySnapshot();
    const lines = [
      '§6[Server Treasury]§r',
      `§7Balance: §a${snap.balance}`,
      `§7Total Tax Collected: §e${snap.totalTaxCollected}`,
      `§7Total Admin Minted: §c${snap.totalMinted}`,
      `§7Total Event Payouts: §b${snap.totalEventPayouts}`,
    ];
    if (snap.entries.length > 0) {
      lines.push('§7Recent Entries:');
      for (const entry of snap.entries.slice(-5).reverse()) {
        lines.push(`§7  - [${entry.type}] §f${entry.amount} §7by §e${entry.actor}§7: ${entry.reason}`);
      }
    }
    sendMessage(lines.join('\n'), executor);
  },
};

export default treasuryCommand;
