/**
 * @file This file defines the schema for configuration panels in the addon. It separates configuration UI definitions
 *   from the main navigation panel registry.
 */

import { feature } from 'bun:bundle';

import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

export type UIControlType = 'toggle' | 'textField' | 'dropdown';

export interface ConfigSetting {
  /** The dot-separated path to the setting in the config object (e.g., 'tpa.enabled'). */
  key: string;
  /** The user-friendly label for the setting in the UI. */
  label: string;
  /** The type of UI control to use for this setting. */
  type: UIControlType;
  /** For 'dropdown' type, the list of available option strings. */
  options?: string[];
  /** A short description of the setting, shown as a tooltip or help text. */
  description?: string;
  /** Optional override for the config source of this specific setting. */
  configSource?: string;
}

export interface ConfigCategory {
  /** A unique identifier for the category. */
  id: string;
  /** The title of the category panel. */
  title: string;
  /** The icon texture path for the category button. */
  icon: string;
  /** The source of the configuration (e.g., 'spawn'). Defaults to 'main'. */
  configSource?: string;
  /** The configuration category this system belongs to (e.g., 'Economy', 'Moderation'). */
  category?: string;
  /** Whether this panel should be hidden from the main configuration menu (for sub-panels). */
  hidden?: boolean;
  /** An array of settings within this category. */
  settings: ConfigSetting[];
}

const setting = (
  type: UIControlType,
  key: string,
  label: string,
  description?: string,
  configSource?: string,
  options?: string[],
): ConfigSetting => ({
  key,
  label,
  type,
  ...(options !== undefined ? { options } : {}),
  ...(description !== undefined ? { description } : {}),
  ...(configSource !== undefined ? { configSource } : {}),
});

const toggle = (key: string, label: string, description?: string, configSource?: string): ConfigSetting =>
  setting('toggle', key, label, description, configSource);

const textField = (key: string, label: string, description?: string, configSource?: string): ConfigSetting =>
  setting('textField', key, label, description, configSource);

const dropdown = (
  key: string,
  label: string,
  options: string[],
  description?: string,
  configSource?: string,
): ConfigSetting => setting('dropdown', key, label, description, configSource, options);

export const configPanelSchema: ConfigCategory[] = [
  {
    id: 'survivalQoL',
    title: 'Survival Quality of Life',
    icon: 'textures/items/iron_axe',
    configSource: 'main',
    category: 'Survival & Utilities',
    settings: [
      toggle(
        'survivalQoL.treeCapitator.enabled',
        'Enable TreeCapitator (Fell Trees)',
        'Fells connected log blocks when breaking a log while holding an axe.',
      ),
      toggle(
        'survivalQoL.treeCapitator.requireSneak',
        'TreeCapitator: Require Sneaking',
        'Only trigger when the player is sneaking.',
      ),
      textField(
        'survivalQoL.treeCapitator.maxLogs',
        'TreeCapitator: Max Logs Limit',
        'Maximum connected logs felled per chop.',
      ),
      toggle(
        'survivalQoL.treeCapitator.damageTool',
        'TreeCapitator: Damage Tool',
        'Damage axe durability per felled log.',
      ),
      toggle(
        'survivalQoL.treeCapitator.preventToolBreak',
        'TreeCapitator: Prevent Tool Breakage',
        'Stops felling if axe reaches 1 durability to protect it from breaking.',
      ),
      toggle(
        'survivalQoL.treeCapitator.ignoreStrippedLogs',
        'TreeCapitator: Ignore Stripped Logs',
        'Protects stripped log builds and decorative bark from being felled.',
      ),
      toggle(
        'survivalQoL.treeCapitator.requireLeaves',
        'TreeCapitator: Require Canopy Leaves',
        'Requires natural leaves above logs to protect wooden houses and structures.',
      ),
      toggle(
        'survivalQoL.veinMiner.enabled',
        'Enable VeinMiner (Mine Ore Veins)',
        'Mines connected ores when breaking an ore while holding a pickaxe.',
      ),
      toggle(
        'survivalQoL.veinMiner.requireSneak',
        'VeinMiner: Require Sneaking',
        'Only trigger when the player is sneaking.',
      ),
      textField(
        'survivalQoL.veinMiner.maxOres',
        'VeinMiner: Max Ores Limit',
        'Maximum connected ores mined in one break.',
      ),
      toggle('survivalQoL.veinMiner.damageTool', 'VeinMiner: Damage Tool', 'Damage pickaxe durability per mined ore.'),
      toggle(
        'survivalQoL.veinMiner.preventToolBreak',
        'VeinMiner: Prevent Tool Breakage',
        'Stops mining if pickaxe reaches 1 durability to protect it from breaking.',
      ),
      toggle(
        'survivalQoL.veinMiner.silkTouchEnabled',
        'VeinMiner: Silk Touch Support',
        'Drops raw ore blocks when using a Silk Touch pickaxe.',
      ),
      toggle(
        'survivalQoL.veinMiner.fortuneMultiplier',
        'VeinMiner: Fortune Support',
        'Applies vanilla Fortune drop multipliers when not using Silk Touch.',
      ),
      toggle(
        'survivalQoL.veinMiner.dropExperience',
        'VeinMiner: Drop Experience',
        'Grants vanilla experience when mining ores without Silk Touch.',
      ),
      toggle(
        'survivalQoL.autoReplant.enabled',
        'Enable AutoReplant (Crops)',
        'Automatically replants mature crops upon harvest.',
      ),
      toggle(
        'survivalQoL.fastLeafDecay.enabled',
        'Enable Fast Leaf Decay',
        'Accelerates the decay of orphaned tree leaves.',
      ),
      textField(
        'survivalQoL.fastLeafDecay.decayRadius',
        'Fast Leaf Decay: Radius',
        'Radius in blocks around felled logs to decay leaves.',
      ),
      toggle(
        'survivalQoL.fastLeafDecay.ignorePlayerPlacedLeaves',
        'Fast Leaf Decay: Protect Player Leaves',
        'Preserves player-placed decorative leaves (persistent_bit) from decaying.',
      ),
      toggle(
        'survivalQoL.doubleDoors.enabled',
        'Enable Double Doors Sync',
        'Automatically opens/closes adjacent double doors simultaneously.',
      ),
      toggle(
        'survivalQoL.onePlayerSleep.enabled',
        'Enable One-Player Sleep',
        'Skips night when the configured percentage of Overworld players are sleeping.',
      ),
      textField(
        'survivalQoL.onePlayerSleep.requiredPercentage',
        'Sleep Required Percentage (1-100%)',
        'Percentage of Overworld players required to sleep to skip night.',
      ),
      toggle(
        'survivalQoL.onePlayerSleep.skipWeather',
        'Sleep Clears Weather',
        'Clears rain/thunderstorms when night is skipped by sleeping.',
      ),
      toggle(
        'survivalQoL.telekinesis.enabled',
        'Enable Telekinesis (Auto-Pickup)',
        'Automatically places mined block drops and mob drops into your inventory.',
      ),
      toggle(
        'survivalQoL.autoTool.enabled',
        'Enable Auto-Tool Switch',
        'Automatically selects the best matching tool in your hotbar when mining.',
      ),
      toggle(
        'survivalQoL.dynamicLighting.enabled',
        'Enable Dynamic Lighting',
        'Casts temporary light when holding torches, lanterns, or glowstone.',
      ),
      toggle(
        'survivalQoL.sit.enabled',
        'Enable Sitting (/sit & Stairs)',
        'Allows players to sit with /sit or by empty-hand interacting with stairs/slabs.',
      ),
      toggle(
        'survivalQoL.carry.enabled',
        'Enable Pick Up & Carry',
        'Allows players to sneak-interact to pick up and carry mobs.',
      ),
      toggle(
        'survivalQoL.signColors.enabled',
        'Enable Sign Color Codes (&)',
        'Converts & color codes into section colors when editing signs.',
      ),
    ],
  },
  {
    id: 'clearLag',
    title: 'ClearLag & Entity Sweeper',
    icon: 'textures/ui/trash',
    configSource: 'main',
    category: 'Survival & Utilities',
    settings: [
      toggle(
        'clearLag.enabled',
        'Enable ClearLag Auto-Sweeper',
        'Enables automatic periodic sweeps of ground items and lag entities.',
      ),
      textField(
        'clearLag.autoIntervalSeconds',
        'Auto Sweep Interval (s)',
        'Interval in seconds between automated entity lag sweeps (min 60s).',
      ),
      toggle(
        'clearLag.broadcastWarnings',
        'Broadcast Countdown Warnings',
        'Broadcasts 30s, 10s, and 3s warning alerts before sweeping.',
      ),
      toggle(
        'clearLag.clearItems',
        'Clear Dropped Ground Items',
        'Clears dropped ground items (excluding protected valuables).',
      ),
      toggle('clearLag.clearExperienceOrbs', 'Clear Experience Orbs', 'Clears ground XP orbs during sweeps.'),
      toggle(
        'clearLag.clearHostileMobs',
        'Clear Hostile Monster Mobs',
        'Clears hostile mobs (never clears named mobs or bosses).',
      ),
      toggle(
        'clearLag.exemptValuableItems',
        'Exempt Valuable Items',
        'Protects Netherite, Elytra, Totems, and Shulker Boxes from being cleared.',
      ),
    ],
  },
  {
    id: 'playerUtilities',
    title: 'Player Utilities',
    icon: 'textures/items/apple_golden',
    configSource: 'main',
    category: 'Survival & Utilities',
    settings: [
      toggle('playerUtilities.healEnabled', 'Enable /heal Command', 'Allows players to heal themselves using /heal.'),
      textField('playerUtilities.healCost', '/heal Economy Cost', 'Economy balance deducted per /heal usage.'),
      toggle('playerUtilities.feedEnabled', 'Enable /feed Command', 'Allows players to satisfy hunger using /feed.'),
      textField('playerUtilities.feedCost', '/feed Economy Cost', 'Economy balance deducted per /feed usage.'),
      toggle(
        'playerUtilities.repairEnabled',
        'Enable /repair Command',
        'Allows players to repair held items using /repair.',
      ),
      textField('playerUtilities.repairCost', '/repair Economy Cost', 'Economy balance deducted per /repair usage.'),
      toggle('playerUtilities.trashEnabled', 'Enable /trash Command', 'Allows players to open safe item disposal bin.'),
      toggle('playerUtilities.nearEnabled', 'Enable /near Command', 'Allows players to view nearby players.'),
      textField('playerUtilities.nearRadius', '/near Search Radius (blocks)', 'Maximum block distance for /near scan.'),
      toggle(
        'playerUtilities.renameEnabled',
        'Enable /rename Command',
        'Allows players to rename held items with color codes.',
      ),
      toggle(
        'playerUtilities.loreEnabled',
        'Enable /lore Command',
        'Allows players to customize held item lore lines.',
      ),
      toggle(
        'playerUtilities.hatEnabled',
        'Enable /hat Command',
        'Allows players to wear their held item on their head.',
      ),
      toggle(
        'playerUtilities.enderchestEnabled',
        'Enable /enderchest Command',
        'Allows players to access personal virtual Ender Chest storage.',
      ),
      toggle(
        'playerUtilities.workbenchEnabled',
        'Enable /workbench Command',
        'Allows players to open a portable quick-craft workbench.',
      ),
      toggle(
        'playerUtilities.backpackEnabled',
        'Enable /backpack Command',
        'Allows players to open a personal virtual backpack.',
      ),
      textField(
        'playerUtilities.backpackSlots',
        'Virtual Backpack Slots (9-54)',
        'Maximum number of item stacks each player can store in /backpack.',
      ),
    ],
  },
  {
    id: 'graves',
    title: 'Protected Graves (Death Chests)',
    icon: 'textures/blocks/chest_front',
    configSource: 'main',
    category: 'Survival & Utilities',
    settings: [
      toggle('graves.enabled', 'Enable Protected Graves', 'Saves player items into a protected grave on death.'),
      textField(
        'graves.expiryMinutes',
        'Grave Expiry (Minutes, 0 = Never)',
        'Minutes before unclaimed graves expire and despawn.',
      ),
      textField(
        'graves.unlockCost',
        'Grave Unlock Cost (0 = Free)',
        'Optional cost in money or XP levels to unlock a grave.',
      ),
      dropdown(
        'graves.unlockCostType',
        'Unlock Cost Type',
        ['money', 'xp'],
        'Currency used for grave unlock cost (money or xp levels).',
      ),
      textField(
        'graves.publicUnlockMinutes',
        'Public Unlock Delay (Minutes, 0 = Never)',
        'Minutes before other players can loot an unclaimed grave.',
      ),
      toggle(
        'graves.autoEquipOnCollect',
        'Auto-Equip Armor on Collect',
        'Automatically re-equips armor and offhand items when collecting a grave.',
      ),
      toggle(
        'graves.allowTeleport',
        'Allow Grave Teleport (/grave)',
        'Adds a Teleport to Grave button inside the /grave UI.',
      ),
      textField(
        'graves.teleportCost',
        'Grave Teleport Cost (0 = Free)',
        'Economy cost to teleport directly to a grave from /grave.',
      ),
    ],
  },
  {
    id: 'containerLocking',
    title: 'Container Locking (/lock)',
    icon: 'textures/ui/lock_color',
    configSource: 'main',
    category: 'Survival & Utilities',
    settings: [
      toggle(
        'containerLocking.enabled',
        'Enable Container Locking',
        'Allows players to lock chests, barrels, and shulker boxes with /lock.',
      ),
      textField(
        'containerLocking.maxLocksPerPlayer',
        'Max Locks Per Player',
        'Maximum number of locked containers a non-admin player can own.',
      ),
      toggle(
        'containerLocking.allowTeamAccess',
        'Allow Teammates Access',
        'Allows members of the owner team to access locked containers.',
      ),
      toggle(
        'containerLocking.autoLockOnPlace',
        'Auto-Lock Newly Placed Containers',
        'Automatically locks chests, barrels, and shulker boxes when placed.',
      ),
    ],
  },
  {
    id: 'economyExtras',
    title: 'Economy Extras (Sell, Jobs, ChestShop)',
    icon: 'textures/items/emerald',
    configSource: 'economy',
    category: 'Economy & Trade',
    settings: [
      toggle(
        'sell.enabled',
        'Enable /sell & /sellall',
        'Allows players to quick-sell held or inventory items to the server shop.',
      ),
      toggle(
        'bottle.enabled',
        'Enable /bottle (XP Bottling)',
        'Allows players to convert XP levels into Bottles o Enchanting.',
      ),
      toggle(
        'jobs.enabled',
        'Enable Jobs System (/jobs)',
        'Pays players for mining ores, cutting logs, harvesting crops, or hunting mobs.',
      ),
      toggle(
        'chestShop.enabled',
        'Enable Player Chest Shops (/chestshop)',
        'Allows players to create buy/sell chest shops in the world.',
      ),
    ],
  },
  {
    id: 'socialExtras',
    title: 'Ignore & Nicknames (/ignore, /nick)',
    icon: 'textures/ui/chat_send',
    configSource: 'main',
    category: 'Social & Communication',
    settings: [
      toggle(
        'ignore.enabled',
        'Enable /ignore Command',
        'Allows players to ignore chat, PMs, and TPA requests from other players.',
      ),
      toggle('nick.enabled', 'Enable /nick Command', 'Allows players to set custom chat display nicknames.'),
      toggle('nick.allowColors', 'Allow Color Codes in /nick', 'Permits section color codes inside player nicknames.'),
    ],
  },
  {
    id: 'afk',
    title: 'AFK System',
    icon: 'textures/items/clock_item',
    configSource: 'main',
    category: 'Survival & Utilities',
    settings: [
      toggle('afk.enabled', 'Enable AFK System (/afk)', 'Enables manual /afk command and auto-AFK detection.'),
      textField(
        'afk.autoAfkMinutes',
        'Auto AFK Inactivity Minutes',
        'Minutes of inactivity before a player is automatically marked AFK.',
      ),
      toggle(
        'afk.broadcastAfk',
        'Broadcast AFK Status Changes',
        'Announces in chat when a player goes AFK or returns.',
      ),
    ],
  },
  {
    id: 'trading',
    title: 'Trading System',
    icon: 'textures/ui/trade_icon',
    configSource: 'main',
    category: 'Economy',
    settings: [
      toggle('trading.enabled', 'Enable Secure Trading (/trade)', 'Allows players to initiate secure in-game trading.'),
      textField(
        'trading.requestTimeoutSeconds',
        'Trade Request Timeout (s)',
        'Seconds before an unaccepted trade request expires.',
      ),
      textField('trading.flatFee', 'Trade Flat Fee', 'Flat economy fee charged per trade transaction.'),
      textField(
        'trading.moneyTaxPercentage',
        'Trade Money Tax %',
        'Percentage fee applied to money transferred in trades.',
      ),
      textField('trading.maxTax', 'Trade Maximum Tax Cap', 'Maximum tax amount charged for money trades.'),
    ],
  },
  {
    id: 'mail',
    title: 'Mail System',
    icon: 'textures/items/paper',
    configSource: 'main',
    category: 'Social',
    settings: [
      toggle(
        'mail.enabled',
        'Enable Mail System (/mail)',
        'Allows players to send and receive offline player messages.',
      ),
      textField('mail.maxInboxSize', 'Max Inbox Messages', 'Maximum number of messages stored per player inbox.'),
    ],
  },
  {
    id: 'dailyRewards',
    title: 'Daily Rewards',
    icon: 'textures/items/gold_ingot',
    configSource: 'dailyRewards',
    category: 'Economy',
    settings: [
      toggle('dailyRewards.enabled', 'Enable Daily Rewards', 'Enables or disables the daily rewards system.', 'main'),
      textField('claimCooldownHours', 'Claim Cooldown (Hours)', 'Hours between daily reward claims (default 24).'),
      textField(
        'streakResetHours',
        'Streak Reset Window (Hours)',
        'Hours before an unclaimed daily streak resets (default 48).',
      ),
    ],
  },
  {
    id: 'general_server',
    title: 'Server Info',
    icon: 'textures/ui/icon_book_writable',
    configSource: 'main',
    category: 'Server & Network',
    settings: [
      textField('serverName', 'Server Name', 'The name of the server, displayed in various messages.'),
      textField('serverInfo.discordLink', 'Discord Link', 'Link to your Discord server.'),
      textField('serverInfo.websiteLink', 'Website Link', 'Link to your website.'),
      toggle(
        'serverInfo.requireRulesAcceptance',
        'Require Rules Acceptance',
        'Prompts players with an unclosable rules modal on join until accepted.',
      ),
      textField(
        'serverInfo.rulesVersion',
        'Rules Version',
        'Increment this number to require all players to re-accept updated rules.',
      ),
    ],
  },
  {
    id: 'back',
    title: 'Back System',
    icon: 'textures/ui/refresh_light',
    configSource: 'main',
    category: 'Teleportation & World',
    settings: [
      toggle('back.enabled', 'Enable Back System', 'Enables or disables /back.'),
      textField('back.cost', 'Cost', 'Cost to use /back.'),
      toggle('back.saveOnDeath', 'Save on Death', 'Saves location when a player dies.'),
      toggle('back.saveOnTeleport', 'Save on Teleport', 'Saves location before a player teleports.'),
      textField('back.cooldownSeconds', 'Cooldown (s)', 'How long a player must wait between using /back.'),
      textField('back.teleportWarmupSeconds', 'Warmup (s)', 'How long a player must stand still before teleporting.'),
    ],
  },
  {
    id: 'auctionHouse',
    title: 'Auction System',
    icon: 'textures/items/gold_ingot',
    configSource: 'auctionHouse',
    category: 'Economy',
    settings: [
      toggle(
        'auctionHouse.enabled',
        'Auction House Enabled',
        'Enables or disables the entire auction house system.',
        'main',
      ),
      textField('taxRate', 'Tax Rate (0.05 = 5%)', 'The tax taken from the seller on a successful sale.'),
      textField('listingFee', 'Listing Fee', 'Cost to list an item.'),
      textField('maxListingsPerPlayer', 'Max Listings', 'Maximum active listings per player.'),
      textField('defaultDurationSeconds', 'Duration (s)', 'How long a listing lasts (e.g. 86400 for 24h).'),
      toggle('allowBidding', 'Allow Bidding', 'If disabled, only Buy It Now (BIN) is allowed.'),
      textField(
        'blockedItemIds',
        'Blocked Item IDs (Comma-Separated)',
        'Item type IDs that cannot be listed on the Auction House.',
      ),
    ],
  },
  {
    id: 'general_gameplay',
    title: 'Gameplay & Starter Kit',
    icon: 'textures/items/iron_sword',
    configSource: 'main',
    category: 'Server & Network',
    settings: [
      dropdown(
        'defaultGamemode',
        'Default Gamemode',
        ['survival', 'creative', 'adventure', 'spectator'],
        'The default gamemode for new players.',
      ),
      dropdown(
        'helpSystem.defaultMode',
        'Default /xhelp Mode',
        ['chat', 'ui'],
        'Whether /xhelp opens in chat or UI by default.',
      ),
      toggle('kits.starterKit.enabled', 'Enable Starter Kit', 'Give starter kit to new players on first join.'),
      textField('kits.starterKit.kitName', 'Starter Kit Name', 'Name of the kit given to new players.'),
    ],
  },
  {
    id: 'gameplay',
    title: 'Gameplay Mechanics',
    icon: 'textures/ui/refresh',
    configSource: 'gameplay',
    category: 'Gameplay',
    settings: [
      toggle('customKnockback', 'Enable Custom Knockback', 'Applies custom velocity multiplier on combat damage.'),
      textField(
        'knockbackScale',
        'Knockback Multiplier',
        'Multiplicative scale for combat knockback (0.0 = none, 1.0 = vanilla, 2.0 = double).',
      ),
      toggle('preventFallDamage', 'Prevent Fall Damage', 'Cancels fall damage across all players when active.'),
      toggle(
        'keepInventory',
        'Keep Inventory on Death',
        'Synchronizes keepInventory gamerule on world load and toggle.',
      ),
      toggle('voidRescue', 'Void Fall Rescue', 'Safely teleports players falling into the void back to world spawn.'),
    ],
  },
  {
    id: 'general_system',
    title: 'System Settings',
    icon: 'textures/ui/settings_glyph_color_2x',
    configSource: 'main',
    category: 'Server & Network',
    settings: [
      dropdown(
        'logLevel',
        'Log Level',
        feature('CANARY') ? ['0: ERROR', '1: WARN', '2: INFO', '3: DEBUG'] : ['0: ERROR', '1: WARN', '2: INFO'],
        'Sets the verbosity of the server console logs.',
      ),
      textField(
        'data.autoSaveIntervalSeconds',
        'Autosave Interval (s)',
        'How often to save player data, in seconds. Set to 0 to disable.',
      ),
      toggle(
        'exeGlobalNotificationsDefaultOn',
        'Global Notifications Default On',
        'Default state for global notifications.',
      ),
    ],
  },
  {
    id: 'announcements',
    title: 'Announcement System',
    icon: 'textures/ui/icon_bell',
    configSource: 'main',
    category: 'Server & Network',
    settings: [
      toggle('announcements.enabled', 'Enable Announcements', 'Enables or disables periodic announcements.'),
      textField(
        'announcements.message',
        'Announcement Message',
        'The message to be broadcast. Use color codes for formatting.',
      ),
      textField('announcements.interval', 'Interval (seconds)', 'How often the message is broadcast, in seconds.'),
    ],
  },
  {
    id: 'economyGeneralSettings',
    title: 'Economy Settings',
    icon: 'textures/blocks/scaffolding_top',
    configSource: 'economy',
    category: 'Economy',
    settings: [
      toggle('economy.enabled', 'Enable Economy', 'Master switch for Economy.', 'main'),
      textField('currencySymbol', 'Currency Symbol', 'The symbol used for currency (e.g., $).'),
      textField('startingBalance', 'Starting Balance', 'The amount of money new players start with.'),
      textField('minBalance', 'Minimum Balance', 'The minimum balance a player can have (e.g., -1000).'),
      textField('maxBalance', 'Maximum Balance', 'The maximum balance a player can have.'),
      textField(
        'economy.baltopLimit',
        'Baltop Leaderboard Size',
        'Number of top players displayed in /baltop.',
        'main',
      ),
      textField(
        'economy.paymentConfirmationThreshold',
        'Payment Confirm Threshold',
        'Payments above this amount require /payconfirm.',
        'main',
      ),
      textField(
        'economy.paymentConfirmationTimeout',
        'Payment Confirm Timeout (s)',
        'Seconds to confirm a large payment before expiry.',
        'main',
      ),
      toggle('logToConsole', 'Log Transactions', 'Logs all economy transactions to the console.'),
      textField(
        'transferTax.ratePercent',
        'Transfer (/pay) Base Tax %',
        'Tax % deducted on /pay up to the tier threshold.',
      ),
      textField(
        'transferTax.tierThreshold',
        'Transfer Tier Threshold ($)',
        'Amount above which the Above-Tier Tax % applies.',
      ),
      textField(
        'transferTax.aboveTierRatePercent',
        'Transfer Above-Tier Tax %',
        'Marginal tax % applied to the portion above Tier Threshold.',
      ),
      textField('transferTax.minTax', 'Transfer Minimum Tax ($)', 'Minimum tax charged on /pay (0 for none).'),
      textField('transferTax.maxTax', 'Transfer Maximum Tax Cap ($)', 'Maximum tax cap on /pay (0 for uncapped).'),
      toggle(
        'deathTax.enabled',
        'Enable PvE Wallet Death Tax',
        'Deducts a small % of wallet balance on non-PvP deaths.',
      ),
      textField('deathTax.ratePercent', 'Death Tax %', 'Percentage of wallet balance lost on non-PvP death.'),
      textField('deathTax.maxTax', 'Death Tax Max Cap ($)', 'Maximum wallet money lost on a single non-PvP death.'),
      toggle(
        'mobFarmCap.enabled',
        'Enable Anti-Grinder Mob Money Cap',
        'Pauses mob money when a player farms the same mob repeatedly.',
      ),
      textField(
        'mobFarmCap.maxKillsPerWindow',
        'Max Same-Mob Kills per Window',
        'Max paid kills of the same mob type per time window.',
      ),
      toggle(
        'bank.enabled',
        'Enable Bank & Fixed Deposits (/bank)',
        'Enables banking, savings accounts, and fixed deposits.',
        'main',
      ),
      textField(
        'bank.savingsInterestPercent',
        'Bank Savings Interest % per Cycle',
        'Base interest % paid on Average Minimum Balance (AMB).',
        'main',
      ),
      textField(
        'bank.freeWithdrawalsPerDay',
        'Bank Free Withdrawals / Day',
        'Number of fee-free savings withdrawals per player each day.',
        'main',
      ),
      textField(
        'bank.withdrawalFeePercent',
        'Bank Withdrawal Fee % (After Free Quota)',
        'Fee % charged when daily free withdrawals are exhausted.',
        'main',
      ),
    ],
  },
  {
    id: 'warps',
    title: 'Warp System',
    icon: 'textures/ui/NetherPortal',
    configSource: 'main',
    category: 'Teleportation & World',
    settings: [
      toggle('warps.enabled', 'Enable Warps', 'Enables or disables /warp.'),
      textField('warps.cooldownSeconds', 'Cooldown (s)', 'How long a player must wait between using /warp.'),
      textField('warps.teleportWarmupSeconds', 'Warmup (s)', 'How long a player must stand still before teleporting.'),
      textField('warps.cost', 'Warp Teleport Cost ($)', 'Cost to teleport to a server warp (0 for free).'),
    ],
  },
  {
    id: 'bounties',
    title: 'Bounty System',
    icon: 'textures/items/diamond_sword',
    configSource: 'main',
    category: 'Economy',
    settings: [
      toggle('bounties.enabled', 'Enable Bounties', 'Enables or disables player bounties.'),
      textField(
        'bounties.bountyCreditTimeoutSeconds',
        'Credit Timeout (s)',
        'How long a player is credited for a kill after their last hit.',
      ),
      textField('bounties.minimumBounty', 'Minimum Bounty', 'The minimum amount for setting a bounty.'),
      textField(
        'bounties.placementTaxPercentage',
        'Bounty Placement Tax %',
        'Non-refundable tax % charged when placing a bounty.',
      ),
    ],
  },
  {
    id: 'chat',
    title: 'Chat Settings',
    icon: 'textures/ui/chat_send',
    configSource: 'main',
    category: 'Server & Network',
    settings: [
      toggle('chat.enabled', 'Enable Custom Chat', 'Enables rank chat formatting and mute enforcement.'),
      toggle('chat.allowMentions', 'Allow @Mentions', 'Allows players to ping others with @Name.'),
      toggle('chat.loggingEnabled', 'Logging Enabled', 'Enables in-game chat history logging.'),
      textField('chat.logExpirationDays', 'Log Expiration Days', 'How long chat logs are kept.'),
      toggle('chat.logToConsole', 'Log Chat to Console', 'Prints player chat messages to the server console.'),
      textField('chat.cooldownSeconds', 'Chat Cooldown (s)', 'Minimum seconds between chat messages (0 to disable).'),
      toggle(
        'chat.preventDuplicateMessages',
        'Block Duplicate Messages',
        'Prevents players from repeating the exact same message consecutively.',
      ),
      textField(
        'chat.maxCapsPercentage',
        'Max Caps Percentage (0-100)',
        'Automatically lowercases messages exceeding this % of capital letters (0 = off).',
      ),
      textField('chat.blockedWords', 'Blocked Words (Comma-Separated)', 'Words blocked from being sent in chat.'),
    ],
  },
  {
    id: 'spawn',
    title: 'Spawn System',
    icon: 'textures/blocks/beacon',
    configSource: 'main',
    category: 'Teleportation & World',
    settings: [
      toggle(
        'spawn.syncWorldSpawn',
        'Sync World Spawn',
        'If enabled, /setspawn updates the vanilla world spawn point too.',
      ),
      textField(
        'spawn.worldSpawnRadius',
        'World Spawn Radius',
        'Sets the vanilla spawn radius. Set to -1 to disable update.',
      ),
      textField('spawn.cooldownSeconds', 'Cooldown (s)', 'How long a player must wait between using /spawn.'),
      textField(
        'spawn.teleportWarmupSeconds',
        'Warmup (s)',
        'How long a player must stand still before teleporting to spawn.',
      ),
      textField('spawn.cost', 'Teleport Cost ($)', 'Cost to use /spawn (0 for free).'),
      dropdown(
        'spawn.spawnLocation.dimensionId',
        'Spawn Dimension',
        [MinecraftDimensionTypes.Overworld, MinecraftDimensionTypes.Nether, MinecraftDimensionTypes.TheEnd],
        'The dimension where spawn is located.',
      ),
      textField('spawn.spawnLocation.x', 'Spawn X Coordinate', 'Leave blank or set with /setspawn.'),
      textField('spawn.spawnLocation.y', 'Spawn Y Coordinate', 'Leave blank or set with /setspawn.'),
      textField('spawn.spawnLocation.z', 'Spawn Z Coordinate', 'Leave blank or set with /setspawn.'),
      toggle('spawnProtection.enabled', 'Enable Spawn Protection', 'Enables radius-based protection around spawn.'),
      textField(
        'spawnProtection.protectionRadius',
        'Protection Radius',
        'The radius (in blocks) from spawn to protect.',
      ),
      toggle('spawnProtection.allowAdminBypass', 'Admin Bypass', 'Allows admins to bypass all spawn protection rules.'),
      toggle(
        'spawnProtection.preventPvP',
        'Prevent PvP',
        'Prevents ONLY PLAYERS from damaging other players in spawn.',
      ),
      toggle(
        'spawnProtection.preventHostileDamage',
        'Prevent Hostile Damage',
        'Prevents hostile mobs from damaging ONLY PLAYERS in spawn.',
      ),
      toggle(
        'spawnProtection.preventItemPickup',
        'Prevent Item Pickup',
        'Prevents ONLY PLAYERS from picking up items in spawn.',
      ),
      toggle(
        'spawnProtection.preventHostileMobSpawning',
        'Prevent Hostile Mob Spawning',
        'Prevents hostile mobs (NON-PLAYERS) from spawning in the protected area.',
      ),
      toggle(
        'spawnProtection.preventBlockBreaking',
        'Prevent Block Breaking',
        'Prevents ONLY PLAYERS from breaking blocks in spawn.',
      ),
      toggle(
        'spawnProtection.preventBlockPlacing',
        'Prevent Block Placing',
        'Prevents ONLY PLAYERS from placing blocks in spawn.',
      ),
      toggle(
        'spawnProtection.preventExplosions',
        'Prevent Explosions',
        'Prevents explosions from destroying blocks in spawn.',
      ),
      toggle(
        'spawnProtection.preventBlockInteraction',
        'Prevent Block Interaction',
        'Prevents ONLY PLAYERS from interacting with blocks (chests, doors, etc.) in spawn.',
      ),
      toggle(
        'spawnProtection.preventFallDamage',
        'Prevent Fall Damage',
        'Prevents ALL ENTITIES from taking fall damage.',
      ),
      toggle(
        'spawnProtection.preventMagicDamage',
        'Prevent Magic Damage',
        'Prevents ALL ENTITIES from taking magic/potion damage.',
      ),
      toggle(
        'spawnProtection.preventMobGriefing',
        'Prevent Mob Griefing',
        'Prevents mobs (non-players) from breaking blocks or exploding.',
      ),
      toggle(
        'spawnProtection.preventEntityInteraction',
        'Prevent Entity Interaction',
        'Prevents players from interacting with entities (ignores rideables/pets).',
      ),
      toggle(
        'spawnProtection.preventProjectileUsage',
        'Prevent Projectile Usage',
        'Prevents players from shooting or using projectiles (bows, ender pearls, etc.).',
      ),
    ],
  },
  {
    id: 'tpa',
    title: 'TPA System',
    icon: 'textures/items/ender_pearl',
    configSource: 'main',
    category: 'Teleportation & World',
    settings: [
      toggle('tpa.enabled', 'Enable TPA', 'Enables or disables /tpa.'),
      textField(
        'tpa.requestTimeoutSeconds',
        'Request Timeout (s)',
        'How long a TPA request remains valid before expiring.',
      ),
      textField('tpa.cooldownSeconds', 'Cooldown (s)', 'How long a player must wait between TPA uses.'),
      textField('tpa.teleportWarmupSeconds', 'Warmup (s)', 'How long a player must stand still before teleporting.'),
      textField('tpa.cost', 'TPA Cost ($)', 'Cost to send/complete a TPA request (0 for free).'),
    ],
  },
  {
    id: 'homes',
    title: 'Home System',
    icon: 'textures/ui/icon_recipe_item',
    configSource: 'main',
    category: 'Teleportation & World',
    settings: [
      toggle('homes.enabled', 'Enable Homes', 'Enables or disables player homes.'),
      textField('homes.maxHomes', 'Max Homes', 'The maximum number of homes a player can set.'),
      textField('homes.cooldownSeconds', 'Cooldown (s)', 'How long a player must wait between using /home.'),
      textField('homes.teleportWarmupSeconds', 'Warmup (s)', 'How long a player must stand still before teleporting.'),
      textField('homes.cost', 'Home Teleport Cost ($)', 'Cost to teleport to a home (0 for free).'),
      textField('homes.setHomeCost', 'Set Home Cost ($)', 'Cost to create a new home with /sethome (0 for free).'),
    ],
  },
  {
    id: 'rtp',
    title: 'Random Teleport',
    icon: 'textures/items/ender_pearl',
    configSource: 'main',
    category: 'Teleportation & World',
    settings: [
      toggle('rtp.enabled', 'Enable RTP', 'Enables or disables /rtp.'),
      textField('rtp.minRange', 'Minimum Range', 'The minimum distance a player can be teleported.'),
      textField('rtp.maxRange', 'Maximum Range', 'The maximum distance a player can be teleported.'),
      textField('rtp.cooldownSeconds', 'Cooldown (s)', 'How long a player must wait between using /rtp.'),
      textField('rtp.teleportWarmupSeconds', 'Warmup (s)', 'How long a player must stand still before teleporting.'),
      textField('rtp.cost', 'Cost', 'Economy cost to use /rtp (0 for free).'),
      dropdown(
        'rtp.shape',
        'Search Shape',
        ['circle', 'square'],
        'Coordinate distribution shape (circle annulus or square ring).',
      ),
      dropdown(
        'rtp.centerMode',
        'Center Origin Mode',
        ['spawn', 'zero', 'player'],
        'Center RTP range around world spawn, (0, 0), or the player.',
      ),
      textField(
        'rtp.minPlayerDistance',
        'Min Distance From Players',
        'Minimum blocks away from other online players (0 to disable).',
      ),
      toggle(
        'rtp.avoidProtectedZones',
        'Avoid Protected Zones',
        'Prevents landing inside Spawn Protection or 3D World Protection Zones.',
      ),
      textField('rtp.maxAttempts', 'Max Search Attempts', 'Maximum chunk search attempts before aborting.'),
      toggle(
        'rtp.useLocationCache',
        'Pre-Cache Safe Locations',
        'Maintains a background pool of verified safe spots for instant /rtp.',
      ),
    ],
  },
  {
    id: 'playerInfo',
    title: 'Player Info & Defaults',
    icon: 'textures/ui/icon_multiplayer',
    configSource: 'main',
    category: 'Visuals & UI',
    settings: [
      toggle('playerInfo.enableWelcomer', 'Enable Welcomer', 'Sends a welcome message to new players.'),
      textField(
        'playerInfo.welcomeMessage',
        'Welcome Message',
        'The message sent to new players. Use {playerName}, etc.',
      ),
      toggle(
        'playerInfo.notifyAdminOnNewPlayer',
        'Notify Admin on New Player',
        'Alerts admins when a new player joins for the first time.',
      ),
      toggle(
        'playerInfo.enableDeathCoords',
        'Enable Death Coords',
        'Tells players their coordinates upon respawning after death.',
      ),
      textField(
        'playerInfo.deathCoordsMessage',
        'Death Coords Message',
        'Message format for death coordinates ({x}, {y}, {z}, {dimensionId}).',
      ),
      textField('playerInfo.customJoinLeave.joinMessage', 'Join Message', 'Use {playerName} for the player name.'),
      textField('playerInfo.customJoinLeave.leaveMessage', 'Leave Message', 'Use {playerName} for the player name.'),
      toggle(
        'playerInfo.healthIndicator.enabled',
        'Player Health Indicator',
        'Displays health hearts under or after other players’ nametags.',
      ),
      toggle(
        'playerInfo.healthIndicator.showMaxHealth',
        'Show Max Health (HP/MaxHP)',
        'Whether to show the maximum health alongside current health.',
      ),
      dropdown(
        'playerInfo.healthIndicator.displayMode',
        'Health Indicator Position',
        ['under', 'suffix'],
        'Whether health appears on a new line under the nametag or as a suffix.',
      ),
      dropdown(
        'ranks.nameTagStyle',
        'Nametag Rank Style',
        ['above', 'before', 'after', 'under'],
        'Where the rank prefix appears relative to the player name.',
      ),
      textField('playerDefaults.rankId', 'Default Primary Rank ID', 'Default rank ID for new players (e.g. member).'),
      textField('playerDefaults.ranks', 'Default Ranks (Comma-Separated)', 'Initial rank list for new players.'),
      toggle(
        'playerDefaults.xrayNotificationsEnabled',
        'Default X-Ray Alerts On',
        'Whether staff have X-Ray notifications enabled by default.',
      ),
    ],
  },
  {
    id: 'soundEvents',
    title: 'Sound Events',
    icon: 'textures/ui/sound_glyph_color_2x',
    configSource: 'main',
    category: 'Visuals & UI',
    settings: [
      toggle('soundEvents.tpaRequestReceived.enabled', 'TPA Received Sound Enabled'),
      textField('soundEvents.tpaRequestReceived.soundId', 'TPA Sound ID'),
      textField('soundEvents.tpaRequestReceived.volume', 'TPA Sound Volume'),
      textField('soundEvents.tpaRequestReceived.pitch', 'TPA Sound Pitch'),
      toggle('soundEvents.adminNotificationReceived.enabled', 'Admin Alert Sound Enabled'),
      textField('soundEvents.adminNotificationReceived.soundId', 'Admin Alert Sound ID'),
      textField('soundEvents.adminNotificationReceived.volume', 'Admin Alert Volume'),
      textField('soundEvents.adminNotificationReceived.pitch', 'Admin Alert Pitch'),
      toggle('soundEvents.playerWarningReceived.enabled', 'Player Warning Sound Enabled'),
      textField('soundEvents.playerWarningReceived.soundId', 'Player Warning Sound ID'),
      textField('soundEvents.playerWarningReceived.volume', 'Player Warning Volume'),
      textField('soundEvents.playerWarningReceived.pitch', 'Player Warning Pitch'),
      toggle('soundEvents.commandError.enabled', 'Command Error Sound Enabled'),
      textField('soundEvents.commandError.soundId', 'Command Error Sound ID'),
      textField('soundEvents.commandError.volume', 'Command Error Volume'),
      textField('soundEvents.commandError.pitch', 'Command Error Pitch'),
    ],
  },
  {
    id: 'itemBlacklist',
    title: 'Item Blacklist Settings',
    icon: 'textures/ui/icon_recipe_equipment',
    configSource: 'itemBlacklist',
    category: 'Moderation & Rules',
    settings: [
      toggle(
        'enabled',
        'Enable Item Blacklist',
        'Enforces security policy and confiscation for prohibited server items.',
      ),
      dropdown(
        'action',
        'Enforcement Action',
        ['confiscate', 'cancel'],
        'Action to apply upon detecting a prohibited item (confiscate or cancel).',
      ),
      toggle(
        'broadcastToStaff',
        'Broadcast Staff Alerts',
        'Sends real-time in-game alert to online staff members upon infraction.',
      ),
      toggle(
        'persistToLog',
        'Persist Audit History',
        'Records infraction details to persistent dynamic property storage.',
      ),
      toggle('logToConsole', 'Console Warning Logs', 'Outputs a warning entry to the server console log.'),
    ],
  },
  {
    id: 'xray',
    title: 'X-Ray System',
    icon: 'textures/blocks/diamond_ore',
    configSource: 'xray',
    category: 'Moderation & Rules',
    settings: [
      toggle(
        'settings.ignoreCreative',
        'Ignore Creative Mode',
        'If enabled, players in Creative Mode will not trigger X-Ray alerts.',
      ),
      toggle(
        'settings.ignoreSpectator',
        'Ignore Spectator Mode',
        'If enabled, players in Spectator Mode will not trigger X-Ray alerts.',
      ),
      toggle('settings.adminBypass', 'Admin Bypass', 'If enabled, admins will not trigger X-Ray alerts.'),
      toggle('notifications.logToConsole', 'Log to Console', 'Logs X-ray notifications to the server console.'),
      textField(
        'notifications.alertBufferingSeconds',
        'Alert Buffering (s)',
        'Groups multiple alerts into one message within this time window.',
      ),
    ],
  },
  {
    id: 'dimensionLock',
    title: 'Dimension Locking',
    icon: 'textures/ui/realmPortalSmall',
    configSource: 'main',
    category: 'Teleportation & World',
    settings: [
      toggle('dimensionLock.netherLock', 'Lock Nether Dimension', 'Prevents non-admins from entering the Nether.'),
      toggle('dimensionLock.endLock', 'Lock End Dimension', 'Prevents non-admins from entering the End.'),
      toggle('dimensionLock.allowAdminBypass', 'Allow Admin Bypass', 'If enabled, admins can enter locked dimensions.'),
    ],
  },
  {
    id: 'friends',
    title: 'Friend System',
    icon: 'textures/ui/icon_steve',
    configSource: 'friend',
    category: 'Social',
    settings: [
      toggle('enabled', 'Enable Friend System', 'Enables or disables the friend system.'),
      textField('maxFriends', 'Max Friends per Player', 'Maximum number of friends a player can have.'),
      textField('requestExpirySeconds', 'Request Expiry (s)', 'How long a friend request stays valid in seconds.'),
    ],
  },
  {
    id: 'team',
    title: 'Team System',
    icon: 'textures/ui/icon_multiplayer',
    configSource: 'team',
    category: 'Social',
    settings: [
      toggle('enabled', 'Enable Team System', 'Enables or disables the entire team system.'),
      textField('creationCost', 'Creation Cost', 'The cost to create a new team.'),
      textField('maxMembers', 'Max Members', 'The maximum number of members a team can have.'),
      textField('maxTeamInvites', 'Max Outgoing Team Invites', 'Max pending invites a team can send.'),
      textField('maxPlayerInvites', 'Max Incoming Player Invites', 'Max pending invites a player can hold.'),
      textField('maxApplications', 'Max Team Applications', 'Max pending join applications per team.'),
      textField(
        'requestExpirySeconds',
        'Invite/Application Expiry (s)',
        'Seconds before pending invites/applications expire.',
      ),
      textField('nameMinLength', 'Min Name Length', 'Minimum length of a team name.'),
      textField('nameMaxLength', 'Max Name Length', 'Maximum length of a team name.'),
      textField('nameBlacklist', 'Blacklisted Names (Comma-Separated)', 'Reserved words disallowed in team names.'),
      textField(
        'teleportWarmupSeconds',
        'Home Warmup (s)',
        'How long a player must wait before teleporting to team home.',
      ),
    ],
  },
  {
    id: 'landclaim',
    title: 'Land Claim System',
    icon: 'textures/ui/world_glyph',
    configSource: 'landclaim',
    category: 'Teleportation & World',
    settings: [
      toggle('enabled', 'Enable Land Claim', 'Enables or disables chunk-based land claiming for players.'),
      textField('maxClaimsPerPlayer', 'Max Claims Per Player', 'Maximum number of chunks a player can claim.'),
      textField('claimCost', 'Claim Cost (Currency)', 'Cost to claim a chunk. Set to 0 for free claiming.'),
      toggle('allowNether', 'Allow Nether Claims', 'Whether players are allowed to claim chunks in the Nether.'),
      toggle(
        'allowTheEnd',
        'Allow The End Claims',
        'Whether claims are allowed in The End outside the protected central island.',
      ),
      textField(
        'endIslandProtectedRadius',
        'Central End Island Safe Radius',
        'Radius around (0,0) in The End strictly prohibited from being claimed.',
      ),
      toggle(
        'preventExplosionsDefault',
        'Default: Prevent Explosions',
        'Default setting for explosion damage prevention in new claims.',
      ),
      toggle('preventPvPDefault', 'Default: Prevent PvP', 'Default setting for PvP prevention in new claims.'),
      textField(
        'visualizerDurationSeconds',
        'Boundary Visualizer Duration (s)',
        'How many seconds chunk boundary particles stay visible.',
      ),
    ],
  },
  {
    id: 'stealSystem',
    title: 'Steal System',
    icon: 'textures/items/iron_sword',
    configSource: 'economy',
    category: 'Economy',
    settings: [
      toggle('steal.enabled', 'Enable Steal System', 'Enables or disables stealing money on player kills.'),
      textField('steal.percent', 'Steal Percentage', "Percentage of victim's balance to steal (0-100)."),
      toggle('steal.sameTeamImmunity', 'Same Team Immunity', 'Prevents stealing from teammates.'),
    ],
  },
  {
    id: 'combatSystem',
    title: 'Combat Tag & Anti-Log',
    icon: 'textures/items/iron_sword',
    configSource: 'main',
    category: 'Moderation & Rules',
    settings: [
      toggle('combat.enabled', 'Enable Combat Tagging', 'Tracks PvP combat state for players.'),
      textField(
        'combat.tagDurationSeconds',
        'Combat Tag Duration (s)',
        'Seconds a player remains in combat after PvP damage (default 15).',
      ),
      toggle(
        'combat.blockTeleportInCombat',
        'Block Teleports in Combat',
        'Prevents /spawn, /home, /tpa, /warp, /rtp, and /back while in combat.',
      ),
      toggle(
        'combat.combatLogPenalty',
        'Penalize Combat Logging',
        'Awards kill, bounty, and steal payout to attacker if a tagged player disconnects.',
      ),
      textField(
        'combat.reconnectGraceSeconds',
        'Disconnect Grace Period (s)',
        'Seconds allowed to reconnect after an internet drop before penalty applies (0 = instant).',
      ),
      toggle(
        'combat.killOnRejoin',
        'Kill Combat Logger on Rejoin',
        'If enabled, kills the player upon reconnecting after a confirmed combat log.',
      ),
    ],
  },
  {
    id: 'pvpSystem',
    title: 'PvP System',
    icon: 'textures/items/diamond_sword',
    configSource: 'economy',
    category: 'Economy',
    settings: [
      toggle('pvp.enabled', 'Enable PvP System', 'Enables or disables the /pvp command.'),
      textField('pvp.defaultWinPercent', 'Default Win %', "Percentage of loser's money won if no wager is set."),
      textField('pvp.requestTimeout', 'Request Timeout (s)', 'Time before a PvP request expires.'),
      textField('pvp.duelTimeout', 'Duel Timeout (s)', 'Max duration of a duel. Money refunded if time runs out.'),
      textField('pvp.maxConcurrentDuels', 'Max Concurrent Duels', 'Max active duels allowed per player (usually 1).'),
    ],
  },
  {
    id: 'restart',
    title: 'Restart Settings',
    icon: 'textures/ui/refresh_light',
    configSource: 'main',
    category: 'Server & Network',
    settings: [
      textField('restart.countdownSeconds', 'Countdown (s)', 'Duration of the restart countdown.'),
      textField('restart.kickMessage', 'Kick Message', 'Message shown to players when kicked for restart.'),
      textField('restart.subtitle', 'Countdown Subtitle', 'Subtitle shown during the countdown.'),
    ],
  },
  {
    id: 'reports',
    title: 'Report Settings',
    icon: 'textures/ui/WarningGlyph',
    configSource: 'main',
    category: 'Moderation & Rules',
    settings: [
      textField(
        'reports.resolvedReportLifetimeDays',
        'Report Lifetime (Days)',
        'How long resolved reports are kept before deletion.',
      ),
    ],
  },
  {
    id: 'sidebar',
    title: 'Sidebar System',
    icon: 'textures/items/book_writable',
    configSource: 'sidebar',
    category: 'Visuals & UI',
    settings: [
      toggle('enabled', 'Enable Sidebar Module', 'Master switch for Sidebar and HUD module.'),
      toggle('globalInfo.enabled', 'Enable Global Sidebar', 'Enables the Scoreboard Sidebar.'),
      dropdown(
        'globalInfo.opacity',
        'Sidebar Opacity',
        ['low', 'medium', 'high'],
        'Visual opacity preset for sidebar.',
      ),
      textField(
        'globalInfo.title',
        'Sidebar Title',
        'Title displayed at top of sidebar (supports placeholders like {server_name}).',
      ),
      textField(
        'globalInfo.sidebarLines',
        'Sidebar Lines (Comma-Separated)',
        'Lines displayed on Scoreboard Sidebar. Separate lines with commas.',
      ),
      textField(
        'globalInfo.updateInterval',
        'Sidebar Update Interval (ticks)',
        'How often sidebar updates in ticks (20 = 1s).',
      ),
      textField('globalInfo.maxPlayers', 'Max Players (Visual)', 'Value for {max_online} placeholder.'),
      toggle('hud.enabled', 'Enable Action Bar HUD', 'Enables player HUD above action bar.'),
      textField(
        'hud.actionBarLines',
        'Action Bar HUD Lines (Comma-Separated)',
        'Elements shown on Action Bar HUD. Separate elements with commas.',
      ),
      textField('hud.updateInterval', 'HUD Update Interval (ticks)', 'How fast the HUD updates in ticks (20 = 1s).'),
    ],
  },
  {
    id: 'anticheat',
    title: 'Anti-Cheat System',
    icon: 'textures/items/iron_chestplate',
    configSource: 'anticheat',
    category: 'Moderation & Rules',
    settings: [
      toggle('enabled', 'Enable Anti-Cheat', 'Master switch for the entire anti-cheat system.'),
      toggle(
        'adminBypass',
        'Admin & Staff Bypass',
        'When enabled, admins/bypass-permitted staff are exempt from checks and item removal.',
      ),
      toggle(
        'consoleNotifications',
        'Console Notifications',
        'If enabled, violations are logged to the server console.',
      ),
      textField(
        'alertCooldownSeconds',
        'Staff Alert Cooldown (s)',
        'Minimum seconds between repeat staff alerts per check.',
      ),
      textField('minAlertVl', 'Min Alert VL Threshold', 'Minimum violation level before staff alerts are broadcast.'),
      toggle('itemCheck.enabled', 'Item Check Enabled', 'Scans inventories for banned or illegal items.'),
      toggle('itemCheck.notifyStaff', 'Item Check Alerts', 'Notify staff when illegal items are found.'),
      textField('itemCheck.flagDecaySeconds', 'Item Flag Decay (s)', 'Seconds before item violation flags decay.'),
      toggle('itemCheck.illegalEnchantments', 'Check Enchants', 'Detects enchantments above max level.'),
      textField('itemCheck.maxEnchantLevel', 'Max Enchantment Level', 'Maximum allowed enchantment level (default 5).'),
      toggle('itemCheck.removeIllegalItems', 'Remove Illegal Items', 'Automatically deletes detected illegal items.'),
      textField(
        'itemCheck.bannedItems',
        'Banned Items (Comma-Separated)',
        'Item IDs prohibited in player inventories.',
      ),
      toggle('movementCheck.enabled', 'Movement Check Enabled', 'Detects speed and fly hacks.'),
      toggle(
        'movementCheck.notifyStaff',
        'Movement Check Alerts',
        'Notify staff when movement anomalies are detected.',
      ),
      textField(
        'movementCheck.flagDecaySeconds',
        'Movement Flag Decay (s)',
        'Seconds before movement violation flags decay.',
      ),
      textField('movementCheck.maxSpeed', 'Max Walk/Sprint Speed', 'Base speed limit.'),
      textField('movementCheck.maxSpeedIce', 'Max Ice/Slime Speed', 'Speed allowance on ice or slime.'),
      textField('movementCheck.maxSpeedElytra', 'Max Elytra Speed', 'Speed allowance while gliding.'),
      toggle('movementCheck.flightDetection', 'Enable Flight Detection', 'Detects unauthorized flight.'),
      toggle('movementCheck.invalidSprint', 'Invalid Sprint Detection', 'Flags sprinting while sneaking or blinded.'),
      toggle(
        'movementCheck.checkPositionSpeed',
        'Check Position Speed (Blink/Timer)',
        'Verifies horizontal position displacement between checks.',
      ),
      toggle(
        'combatCheck.enabled',
        'Combat Check Enabled',
        'Detects AutoClicker, Reach, and KillAura angle violations.',
      ),
      toggle('combatCheck.notifyStaff', 'Combat Check Alerts', 'Notify staff on combat violations.'),
      textField(
        'combatCheck.flagDecaySeconds',
        'Combat Flag Decay (s)',
        'Seconds before combat violation flags decay.',
      ),
      toggle('combatCheck.checkAutoClicker', 'Check Auto-Clicker (CPS)', 'Flags sustained attacks exceeding max CPS.'),
      textField('combatCheck.maxCps', 'Max Allowed CPS', 'Maximum clicks per second before flagging.'),
      toggle('combatCheck.checkReach', 'Check Combat Reach', 'Flags melee hits outside normal reach.'),
      textField('combatCheck.maxReach', 'Max Combat Reach (blocks)', 'Maximum melee reach distance.'),
      toggle('combatCheck.checkAngle', 'Check KillAura Angle', 'Flags melee hits aimed clearly behind the attacker.'),
      toggle(
        'combatCheck.checkLineOfSight',
        'Check Line of Sight (Wall-Hit)',
        'Flags melee hits through solid opaque blocks.',
      ),
      textField('combatCheck.maxReachLargeMobs', 'Max Reach Large Mobs', 'Maximum reach distance for large boss mobs.'),
      toggle('miningCheck.enabled', 'Mining Check Enabled', 'Detects Nuker, FastBreak, and impossible break reach.'),
      toggle('miningCheck.notifyStaff', 'Mining Check Alerts', 'Notify staff on mining violations.'),
      textField(
        'miningCheck.flagDecaySeconds',
        'Mining Flag Decay (s)',
        'Seconds before mining violation flags decay.',
      ),
      textField('miningCheck.maxBreaksPerTick', 'Max Breaks Per Tick', 'Maximum solid blocks broken in a single tick.'),
      toggle('miningCheck.checkBreakReach', 'Check Block Break Reach', 'Flags block breaks beyond survival reach.'),
      textField('miningCheck.maxBreakReach', 'Max Break Reach (blocks)', 'Maximum allowed block break distance.'),
      toggle('scaffoldCheck.enabled', 'Scaffold Check Enabled', 'Detects FastPlace and impossible placement angles.'),
      toggle('scaffoldCheck.notifyStaff', 'Scaffold Check Alerts', 'Notify staff on scaffold violations.'),
      textField(
        'scaffoldCheck.flagDecaySeconds',
        'Scaffold Flag Decay (s)',
        'Seconds before scaffold violation flags decay.',
      ),
      textField(
        'scaffoldCheck.maxPlacementsPerTick',
        'Max Placements Per Tick',
        'Maximum block placements permitted per tick.',
      ),
      toggle(
        'scaffoldCheck.checkImpossibleAngle',
        'Check Impossible Angle',
        'Flags block placements aimed away from the target block.',
      ),
      toggle(
        'scaffoldCheck.checkAirPlace',
        'Check AirPlace',
        'Flags block placements with no adjacent solid supporting block.',
      ),
      toggle('noSlowCheck.enabled', 'NoSlow Check Enabled', 'Detects full-speed movement while eating or shielding.'),
      toggle('noSlowCheck.notifyStaff', 'NoSlow Check Alerts', 'Notify staff on NoSlow violations.'),
      textField(
        'noSlowCheck.flagDecaySeconds',
        'NoSlow Flag Decay (s)',
        'Seconds before NoSlow violation flags decay.',
      ),
      textField(
        'noSlowCheck.maxSpeedWhileUsing',
        'Max Speed While Using Item',
        'Max horizontal speed (bps) while using an item.',
      ),
      toggle(
        'badPacketsCheck.enabled',
        'BadPackets Check Enabled',
        'Detects self-hits, out-of-bounds pitch, dead actions, and invalid slots.',
      ),
      toggle('badPacketsCheck.notifyStaff', 'BadPackets Check Alerts', 'Notify staff on BadPackets violations.'),
      textField(
        'badPacketsCheck.flagDecaySeconds',
        'BadPackets Flag Decay (s)',
        'Seconds before BadPackets violation flags decay.',
      ),
      toggle('badPacketsCheck.checkSelfAttack', 'Check Self-Attack', 'Flags entities attacking themselves.'),
      toggle(
        'badPacketsCheck.checkInvalidRotation',
        'Check Invalid Rotation',
        'Flags impossible pitch angles outside [-90, 90].',
      ),
      toggle('badPacketsCheck.checkDeadAction', 'Check Dead Actions', 'Flags combat or block actions while dead.'),
      toggle('badPacketsCheck.checkInvalidSlot', 'Check Invalid Slot', 'Flags out-of-range hotbar slot indices.'),
      toggle(
        'antiNetherRoof.enabled',
        'Prevent Nether Roof',
        'Prevents players from going above the Nether bedrock roof.',
      ),
      textField(
        'antiNetherRoof.maxHeight',
        'Nether Max Height (Y)',
        'Maximum allowed Y coordinate in the Nether (default 128).',
      ),
    ],
  },
  {
    id: 'games',
    title: 'Games Config',
    icon: 'textures/ui/controller_glyph_color',
    configSource: 'games',
    category: 'Games',
    settings: [
      toggle('enabled', 'Enable Games System', 'Master switch for all games.'),
      textField(
        'wagerTaxPercentage',
        '2-Player Wager Tax % (0 - 100)',
        'Tax percentage deducted from 2-player wager pots (default 5%).',
      ),
      toggle(
        'coinFlip.enabled',
        'Enable Coin Flip (/cf)',
        'Enables /coinflip (/cf) random chat flips, solo wagers, and 2P challenges.',
      ),
      textField(
        'coinFlip.cooldownSeconds',
        'Coin Flip Cooldown (s)',
        'Cooldown in seconds between free chat coin flips.',
      ),
      toggle('coinFlip.allowWagers', 'Allow Coin Flip Wagers', 'Allows solo and 2-player money wagers on /coinflip.'),
      toggle('wordle.enabled', 'Enable Wordle Module', 'Enables the Wordle mini-game module.'),
      toggle('ticTacToe.enabled', 'Enable Tic-Tac-Toe Module', 'Enables the multiplayer Tic-Tac-Toe mini-game.'),
      toggle(
        'ticTacToe.requireFriends',
        'Require Friends for Game Invites',
        'Players must be friends to send game invitations.',
      ),
      textField(
        'ticTacToe.inviteTimeoutSeconds',
        'Game Invite Timeout (s)',
        'Seconds before a game invitation expires.',
      ),
      textField(
        'ticTacToe.turnTimeoutSeconds',
        'Tic-Tac-Toe Turn Timeout (s)',
        'Seconds allowed per turn before forfeiting.',
      ),
      toggle('ticTacToe.allowWagers', 'Allow Money Wagers', 'Allow players to wager money on multiplayer matches.'),
      toggle(
        'rps.enabled',
        'Enable Rock Paper Scissors Module',
        'Enables the multiplayer and solo Rock Paper Scissors mini-game.',
      ),
      textField(
        'rps.bestOfRounds',
        'RPS Best-Of Rounds (1, 3, or 5)',
        'Number of rounds in a Rock Paper Scissors match (default 3).',
      ),
      textField('rps.turnTimeoutSeconds', 'RPS Turn Timeout (s)', 'Seconds allowed per round before forfeiting.'),
      toggle(
        'rps.allowWagers',
        'Allow RPS Money Wagers',
        'Allow players to wager money on Rock Paper Scissors matches.',
      ),
      toggle(
        'minesweeper.enabled',
        'Enable Minesweeper (Solo & 2P Race)',
        'Enables Beginner (9x9), Intermediate (12x12), and Expert (16x12) Minesweeper.',
      ),
      textField(
        'minesweeper.easyReward',
        'Minesweeper Beginner (9x9) Base Reward',
        'Base money reward for clearing Beginner (9x9, 10 mines).',
      ),
      textField(
        'minesweeper.easySpeedBonusMax',
        'Minesweeper Beginner Max Speed Bonus',
        'Max bonus money for clearing Beginner under par time.',
      ),
      textField(
        'minesweeper.easyParSeconds',
        'Minesweeper Beginner Par Time (s)',
        'Par time in seconds for Beginner speed bonus (default 180s).',
      ),
      textField(
        'minesweeper.mediumReward',
        'Minesweeper Intermediate (12x12) Base Reward',
        'Base money reward for clearing Intermediate (12x12, 24 mines).',
      ),
      textField(
        'minesweeper.mediumSpeedBonusMax',
        'Minesweeper Intermediate Max Speed Bonus',
        'Max bonus money for clearing Intermediate under par time.',
      ),
      textField(
        'minesweeper.mediumParSeconds',
        'Minesweeper Intermediate Par Time (s)',
        'Par time in seconds for Intermediate speed bonus (default 300s).',
      ),
      textField(
        'minesweeper.hardReward',
        'Minesweeper Expert (16x12) Base Reward',
        'Base money reward for clearing Expert (16x12, 40 mines).',
      ),
      textField(
        'minesweeper.hardSpeedBonusMax',
        'Minesweeper Expert Max Speed Bonus',
        'Max bonus money for clearing Expert under par time.',
      ),
      textField(
        'minesweeper.hardParSeconds',
        'Minesweeper Expert Par Time (s)',
        'Par time in seconds for Expert speed bonus (default 480s).',
      ),
      toggle(
        'minesweeper.allowWagers',
        'Allow Minesweeper 2P Race Wagers',
        'Allow players to wager money on 2-player Minesweeper races.',
      ),
      toggle('game2048.enabled', 'Enable 2048 (/2048)', 'Enables the 4x4 2048 puzzle game.'),
      textField(
        'game2048.winReward2048',
        '2048 Tile Win Reward',
        'Money reward granted when a player reaches the 2048 tile.',
      ),
      toggle('connect4.enabled', 'Enable Connect 4 (/c4)', 'Enables 2-player 7x6 Connect 4.'),
      toggle('codebreaker.enabled', 'Enable Codebreaker (/cb)', 'Enables Solo and 2P Codebreaker (Mastermind).'),
      toggle('scramble.enabled', 'Enable Staff Scramble (/scramble)', 'Enables staff-hosted word unscramble rounds.'),
      toggle('fastMath.enabled', 'Enable Staff Fast Math (/math)', 'Enables staff-hosted fast math rounds.'),
      toggle(
        'numberGuess.enabled',
        'Enable Staff Number Guess (/numguess)',
        'Enables staff-hosted number guess rounds in Game Chat (/gc).',
      ),
    ],
  },
  {
    id: 'playtimeRewards',
    title: 'Playtime & AFK Rewards',
    icon: 'textures/items/clock_item',
    configSource: 'main',
    category: 'Economy',
    settings: [
      toggle(
        'playtimeRewards.enabled',
        'Enable Playtime & AFK Rewards',
        'Enables recurring stay-online/AFK payouts and playtime milestones.',
      ),
      textField(
        'playtimeRewards.afkIntervalMinutes',
        'Stay-Online / AFK Payout Interval (Minutes)',
        'Minutes between automatic stay-online reward drops (default 15).',
      ),
      textField(
        'playtimeRewards.afkRewardMoney',
        'Stay-Online / AFK Money Reward',
        'Money granted each interval while online/AFK.',
      ),
      textField(
        'playtimeRewards.afkRewardXpLevels',
        'Stay-Online / AFK XP Levels',
        'XP levels granted each interval (0 to disable).',
      ),
      toggle(
        'playtimeRewards.notifyOnAfkReward',
        'Notify Player on Stay-Online Payout',
        'Sends a chat message and sound when an AFK/Online drop is received.',
      ),
      toggle(
        'playtimeRewards.requireActiveMovement',
        'Require Movement (Pause When AFK)',
        'If enabled, pauses stay-online payouts if a player stands completely still beyond Max Idle Minutes.',
      ),
      textField(
        'playtimeRewards.maxIdleMinutes',
        'Max Idle Minutes Before AFK',
        'Minutes a player can stand still before being marked AFK when Require Movement is enabled.',
      ),
    ],
  },
  {
    id: 'votingSettings',
    title: 'Voting & Polls',
    icon: 'textures/ui/color_plus',
    configSource: 'main',
    category: 'Social',
    settings: [
      toggle('voting.enabled', 'Enable Voting System (/vote)', 'Enables server-wide community polls.'),
      textField(
        'voting.rewardMoney',
        'Vote Participation Reward',
        'Money awarded to a player when they cast a vote in an active poll (0 to disable).',
      ),
    ],
  },
  {
    id: 'wordle',
    title: 'Wordle Config',
    icon: 'textures/ui/icon_recipe_item',
    configSource: 'wordle',
    category: 'Games',
    settings: [
      toggle('enabled', 'Enable Wordle', 'Enable or disable the Wordle game.'),
      toggle('singlePlayer.enabled', 'Enable Single Player', 'Enable or disable single player Wordle.'),
      textField('singlePlayer.cost', 'Single Player Entry Cost', 'Cost to start a single player Wordle game.'),
      textField('singlePlayer.reward', 'Single Player Win Reward', 'Money reward for winning single player Wordle.'),
      textField(
        'singlePlayer.defaultLimit',
        'Single Player Max Guesses',
        'Max guesses allowed in single player (default 6).',
      ),
      toggle('multiplayer.enabled', 'Enable Multiplayer', 'Enable or disable multiplayer Wordle.'),
      textField('multiplayer.defaultLimit', 'Multiplayer Max Guesses', 'Max guesses allowed in multiplayer.'),
      textField(
        'multiplayer.timeLimitSeconds',
        'Multiplayer Time Limit (s)',
        'Time limit in seconds for multiplayer games.',
      ),
      toggle('staffHosted.enabled', 'Enable Staff Hosted Game', 'Enable or disable staff hosted Wordle games.'),
      textField('staffHosted.taxRatePercentage', 'Staff Hosted Tax %', 'Tax percentage for staff hosted prize pools.'),
      toggle('staffHosted.unlimitedAutoStart', 'Staff Hosted Auto-Start', 'Automatically start new rounds.'),
      textField('staffHosted.defaultCost', 'Staff Hosted Default Cost', 'Default entry cost for staff hosted games.'),
      textField(
        'staffHosted.defaultTimeLimitSeconds',
        'Staff Hosted Time Limit (s)',
        'Default time limit in seconds for staff hosted games.',
      ),
      textField(
        'staffHosted.guessCooldownSeconds',
        'Staff Hosted Guess Cooldown (s)',
        'Cooldown in seconds between guesses for each player.',
      ),
      textField(
        'staffHosted.guessLimit',
        'Staff Hosted Guess Limit per Fee',
        'Max guesses per paid entry fee (0 for unlimited).',
      ),
    ],
  },
];
