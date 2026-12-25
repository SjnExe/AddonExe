import type { CommandModule } from '@core/commands/commandManager.js';

import cmdAh from '../auction/commands/ah.js';
import cmdBank from '../bank/commands/bank.js';
import cmdBounty from '../bounty/commands/bounty.js';
import cmdDaily from '../daily/commands/daily.js';
import cmdKit from '../kit/commands/kit.js';
import cmdLedger from '../ledger/commands/ledger.js';
import cmdOrders from '../orders/commands/orders.js';
import cmdPlaytime from '../playtime/commands/playtime.js';
import cmdShop from '../shop/commands/shop.js';
import cmdTrade from '../trade/commands/trade.js';
import cmdTreasury from '../treasury/commands/treasury.js';
import cmdVoucher from '../vouchers/commands/voucher.js';
import cmdBalance from './balance.js';
import cmdBottle from './bottle.js';
import cmdChestshop from './chestshop.js';
import cmdJobs from './jobs.js';
import cmdPay from './pay.js';
import cmdSell from './sell.js';
import cmdSetbalance from './setbalance.js';

/** Economy domain slash commands. */
export const economyCommands: CommandModule[] = [
  cmdAh,
  cmdBalance,
  cmdBank,
  cmdBottle,
  cmdBounty,
  cmdChestshop,
  cmdDaily,
  cmdJobs,
  cmdKit,
  cmdLedger,
  cmdOrders,
  cmdPay,
  cmdPlaytime,
  cmdSell,
  cmdSetbalance,
  cmdShop,
  cmdTrade,
  cmdTreasury,
  cmdVoucher,
];
