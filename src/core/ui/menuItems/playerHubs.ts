import { hasPermission } from '@core/permissions/permissionEngine.js';
import type { MenuItem } from '@core/ui/menuRegistry.js';
import { showPanel } from '@core/ui/uiManager.js';

/**
 * Registers default player-facing hub categories and items (economy, travel, social, games, profile).
 *
 * @param register Registration callback provided by menuRegistry.
 */
export function registerPlayerHubMenuItems(register: (item: MenuItem) => void): void {
  // --- MAIN HUB CATEGORIES ---
  register({
    id: 'hub_economy',
    title: '§l§6Economy & Commerce',
    description: 'Shop, Bank, Auctions & Kits',
    icon: 'textures/items/gold_ingot',
    hub: 'main',
    order: 10,
    action: async (p) => showPanel(p, 'economyHub'),
  });

  register({
    id: 'hub_teleport',
    title: '§l§dTravel & Land',
    description: 'Homes, Warps, RTP, TPA & Claims',
    icon: 'textures/items/ender_pearl',
    hub: 'main',
    order: 15,
    action: async (p) => showPanel(p, 'teleportHub'),
  });

  register({
    id: 'hub_social',
    title: '§l§bSocial & Community',
    description: 'Friends, Teams, Players & Polls',
    icon: 'textures/ui/icon_multiplayer',
    hub: 'main',
    order: 20,
    action: async (p) => showPanel(p, 'socialHub'),
  });

  register({
    id: 'hub_games',
    title: '§l§aMini-Games',
    description: 'Wordle, Minesweeper, RPS & TTT',
    icon: 'textures/ui/controller_glyph_color',
    hub: 'main',
    featureId: 'game',
    order: 30,
    action: async (p) => showPanel(p, 'gamesHub'),
  });

  register({
    id: 'hub_profile',
    title: '§l§eProfile & Server Info',
    description: 'Stats, Ranks, HUD, Rules & Links',
    icon: 'textures/ui/FriendsIcon',
    hub: 'main',
    order: 40,
    action: async (p) => showPanel(p, 'profileHub'),
  });

  register({
    id: 'hub_staff',
    title: '§l§cStaff Dashboard',
    description: 'Moderation, World, Content & Configs',
    icon: 'textures/ui/op',
    hub: 'main',
    permissionNode: 'ui.panel.mod',
    order: 50,
    action: async (p) => showPanel(p, 'staffHub'),
  });

  // --- ECONOMY HUB ITEMS ---
  register({
    id: 'eco_shop',
    title: 'Shop',
    description: 'Buy and sell items',
    icon: 'textures/ui/trade_icon',
    hub: 'economy',
    featureId: 'eco.shop',
    order: 10,
    action: async (p) => showPanel(p, 'shopMainPanel'),
  });

  register({
    id: 'eco_bank',
    title: 'Server Bank & FDs',
    description: 'Savings AMB interest & FDs',
    icon: 'textures/items/diamond',
    hub: 'economy',
    featureId: 'eco.bank',
    order: 15,
    action: async (p) => {
      const { showBankMainPanel } = await import('@features/economy/bank/ui/panel.js');
      await showBankMainPanel(p);
    },
  });

  register({
    id: 'eco_ah',
    title: 'Auction House',
    description: 'Buy & bid on player listings',
    icon: 'textures/items/gold_ingot',
    hub: 'economy',
    featureId: 'eco.ah',
    order: 20,
    action: async (p) => {
      const { showAuctionHouse } = await import('@features/economy/auction/ui/panel.js');
      await showAuctionHouse(p, 1);
    },
  });

  register({
    id: 'eco_kits',
    title: 'Kit Claim',
    description: 'Claim your available kits',
    icon: 'textures/ui/icon_recipe_equipment',
    hub: 'economy',
    featureId: 'util.kit',
    order: 30,
    action: async (p) => {
      const { showKitClaimPanel } = await import('@features/economy/kit/ui/panel.js');
      await showKitClaimPanel(p);
    },
  });

  register({
    id: 'eco_daily',
    title: 'Daily Rewards',
    description: 'Claim daily login bonuses',
    icon: 'textures/ui/gift_square',
    hub: 'economy',
    featureId: 'util.daily',
    order: 40,
    action: async (p) => {
      const { claimDailyReward } = await import('@features/economy/daily/manager.js');
      claimDailyReward(p);
    },
  });

  register({
    id: 'eco_playtime',
    title: 'Playtime Rewards',
    description: 'AFK drops & milestones',
    icon: 'textures/items/clock_item',
    hub: 'economy',
    featureId: 'eco.playtime',
    order: 45,
    action: async (p) => {
      const { showPlaytimeRewardsPanel } = await import('@features/economy/playtime/commands/playtime.js');
      await showPlaytimeRewardsPanel(p);
    },
  });

  register({
    id: 'eco_bounty',
    title: 'Bounty Board',
    description: 'View or place bounties',
    icon: 'textures/items/netherite_sword',
    hub: 'economy',
    featureId: 'eco.bounty',
    order: 50,
    action: async (p) => showPanel(p, 'bountyListPanel'),
  });

  register({
    id: 'eco_transfer',
    title: 'Send Money',
    description: 'Pay another player',
    icon: 'textures/items/emerald',
    hub: 'economy',
    featureId: 'eco',
    order: 60,
    action: async (p) =>
      showPanel(p, 'playerListPanel', {
        page: 1,
        onBack: () => showPanel(p, 'economyHub', {}, { replace: true }),
      }),
  });

  // --- TRAVEL & LAND HUB ITEMS ---
  register({
    id: 'tp_homes',
    title: 'My Homes',
    description: 'Teleport to or set your homes',
    icon: 'textures/ui/icon_recipe_item',
    hub: 'teleport',
    featureId: 'tp.home',
    order: 10,
    action: async (p) => {
      const { showHomesMenuPanel } = await import('@features/teleport/ui/hubPanel.js');
      await showHomesMenuPanel(p);
    },
  });

  register({
    id: 'tp_warps',
    title: 'Server Warps',
    description: 'Browse public server warps',
    icon: 'textures/ui/NetherPortal',
    hub: 'teleport',
    featureId: 'tp.warp',
    order: 20,
    action: async (p) => {
      const { showWarpsMenuPanel } = await import('@features/teleport/ui/hubPanel.js');
      await showWarpsMenuPanel(p);
    },
  });

  register({
    id: 'tp_tpa',
    title: 'TPA Requests',
    description: 'Send or accept player teleports',
    icon: 'textures/items/ender_pearl',
    hub: 'teleport',
    featureId: 'tp.tpa',
    order: 30,
    action: async (p) => {
      const { showTpaMenuPanel } = await import('@features/teleport/ui/hubPanel.js');
      await showTpaMenuPanel(p);
    },
  });

  register({
    id: 'tp_spawn',
    title: 'Server Spawn',
    description: 'Teleport to world spawn',
    icon: 'textures/blocks/beacon',
    hub: 'teleport',
    featureId: 'tp.spawn',
    order: 40,
    action: async (p) => {
      const { default: spawnCmds } = await import('@features/essentials/commands/spawn.js');
      await spawnCmds[0]!.execute(p, {});
    },
  });

  register({
    id: 'tp_rtp',
    title: 'Random Teleport',
    description: 'Find a random safe location',
    icon: 'textures/ui/icon_map',
    hub: 'teleport',
    featureId: 'tp.rtp',
    order: 50,
    action: async (p) => {
      const { default: rtpCmd } = await import('@features/teleport/commands/rtp.js');
      await rtpCmd.execute(p, {});
    },
  });

  register({
    id: 'tp_back',
    title: 'Return (/back)',
    description: 'Teleport to previous/death spot',
    icon: 'textures/ui/refresh_light',
    hub: 'teleport',
    featureId: 'tp.back',
    order: 60,
    action: async (p) => {
      const { default: backCmds } = await import('@features/teleport/commands/back.js');
      await backCmds[0]!.execute(p, {});
    },
  });

  register({
    id: 'tp_claims',
    title: 'Land Claims',
    description: 'Claim chunks & protect your builds',
    icon: 'textures/ui/world_glyph',
    hub: 'teleport',
    featureId: 'world.claim',
    canAccess: (p) =>
      hasPermission(p, 'cmd.claim') ||
      p.hasTag('admin') ||
      hasPermission(p, 'cmd.admin') ||
      hasPermission(p, 'cmd.claim.admin') ||
      hasPermission(p, 'bypass.landclaim'),
    order: 70,
    action: async (p) => showPanel(p, 'landClaimPanel'),
  });

  // --- SOCIAL HUB ITEMS ---
  register({
    id: 'soc_friends',
    title: 'Friends',
    description: 'Friends list & requests',
    icon: 'textures/ui/icon_steve',
    hub: 'social',
    featureId: 'soc',
    order: 10,
    action: async (p) => showPanel(p, 'friendMainPanel'),
  });

  register({
    id: 'soc_teams',
    title: 'Teams',
    description: 'Create or manage your team',
    icon: 'textures/ui/icon_multiplayer',
    hub: 'social',
    featureId: 'soc.team',
    order: 20,
    action: async (p) => showPanel(p, 'teamMainPanel'),
  });

  register({
    id: 'soc_playerlist',
    title: 'Online Players',
    description: 'Browse online players',
    icon: 'textures/ui/multiplayer_glyph_color',
    hub: 'social',
    order: 30,
    action: async (p) => showPanel(p, 'playerListPanel', { page: 1 }),
  });

  register({
    id: 'soc_vote',
    title: 'Vote Polls',
    description: 'Vote on active server polls',
    icon: 'textures/ui/color_plus',
    hub: 'social',
    featureId: 'util.vote',
    order: 40,
    action: async (p) => {
      const { showVoteMenu } = await import('@features/social/vote/ui/panel.js');
      await showVoteMenu(p);
    },
  });

  // --- GAMES HUB ITEMS ---
  register({
    id: 'games_coinflip',
    title: 'Coin Flip',
    description: 'Solo & 2P 50/50 flips',
    icon: 'textures/ui/MCoin',
    hub: 'games',
    featureId: 'game.coinflip',
    order: 3,
    action: async (p) => showPanel(p, 'coinFlipMainPanel'),
  });

  register({
    id: 'games_tictactoe',
    title: 'Tic-Tac-Toe',
    description: '2P 3x3 board matches',
    icon: 'textures/ui/controller_glyph_color',
    hub: 'games',
    featureId: 'game.tictactoe',
    order: 5,
    action: async (p) => showPanel(p, 'ticTacToeMainPanel'),
  });

  register({
    id: 'games_2048',
    title: '2048 Puzzle',
    description: '4x4 square tile merger',
    icon: 'textures/items/emerald',
    hub: 'games',
    featureId: 'game.2048',
    order: 6,
    action: async (p) => showPanel(p, 'game2048MainPanel'),
  });

  register({
    id: 'games_connect4',
    title: 'Connect 4',
    description: '2P 7x6 disc drop board',
    icon: 'textures/items/redstone_dust',
    hub: 'games',
    featureId: 'game.connect4',
    order: 7,
    action: async (p) => showPanel(p, 'connect4MainPanel'),
  });

  register({
    id: 'games_rps',
    title: 'Rock Paper Scissors',
    description: 'Solo vs Bot or 2P matches',
    icon: 'textures/items/shears',
    hub: 'games',
    featureId: 'game.rps',
    order: 8,
    action: async (p) => showPanel(p, 'rpsMainPanel'),
  });

  register({
    id: 'games_codebreaker',
    title: 'Codebreaker',
    description: 'Solo & 2P 4-color code',
    icon: 'textures/items/comparator',
    hub: 'games',
    featureId: 'game.codebreaker',
    order: 8.5,
    action: async (p) => showPanel(p, 'codebreakerMainPanel'),
  });

  register({
    id: 'games_minesweeper',
    title: 'Minesweeper',
    description: 'Solo & 2P Race minefields',
    icon: 'textures/items/iron_pickaxe',
    hub: 'games',
    featureId: 'game.minesweeper',
    order: 9,
    action: async (p) => showPanel(p, 'minesweeperMainPanel'),
  });

  register({
    id: 'games_wordle',
    title: 'Wordle Game',
    description: 'Solo & Staff-Hosted Wordle',
    icon: 'textures/ui/icon_recipe_item',
    hub: 'games',
    featureId: 'game',
    order: 10,
    action: async (p) => showPanel(p, 'wordleMainPanel'),
  });

  register({
    id: 'games_staff_rounds',
    title: 'Scramble, Math & # Guess',
    description: 'Global & /gc prize rounds',
    icon: 'textures/items/book_writable',
    hub: 'games',
    featureId: 'game',
    order: 12,
    action: async (p) => showPanel(p, 'staffRoundsMainPanel'),
  });

  // --- PROFILE HUB ITEMS ---
  register({
    id: 'profile_stats',
    title: 'My Statistics',
    description: 'Balance, rank & combat stats',
    icon: 'textures/ui/FriendsIcon',
    hub: 'profile',
    order: 10,
    action: async (p) => showPanel(p, 'profileMainPanel'),
  });

  register({
    id: 'profile_ranks',
    title: 'Ranks & Perks',
    description: 'View your rank and perks',
    icon: 'textures/ui/permissions_member_star',
    hub: 'profile',
    featureId: 'ranks',
    order: 15,
    action: async (p) => {
      if (hasPermission(p, 'ui.panel.admin')) {
        await showPanel(p, 'rankSystemConfigPanel');
      } else {
        await showPanel(p, 'profileMainPanel');
      }
    },
  });

  register({
    id: 'profile_hud',
    title: 'HUD & Sidebar',
    description: 'Toggle HUD or switch layout',
    icon: 'textures/items/book_writable',
    hub: 'profile',
    featureId: 'util.sidebar',
    order: 20,
    action: async (p) => showPanel(p, 'sidebarPlayerPanel'),
  });

  register({
    id: 'profile_rules',
    title: 'Server Rules',
    description: 'Read official server rules',
    icon: 'textures/items/book_enchanted',
    hub: 'profile',
    order: 30,
    action: async (p) => {
      const { showServerRulesPanel } = await import('@core/ui/panels/serverInfoPanel.js');
      await showServerRulesPanel(p, 'profile');
    },
  });

  register({
    id: 'profile_links',
    title: 'Links & Discord',
    description: 'Discord & community links',
    icon: 'textures/items/chain',
    hub: 'profile',
    order: 40,
    action: async (p) => {
      const { showHelpfulLinksPanel } = await import('@core/ui/panels/serverInfoPanel.js');
      await showHelpfulLinksPanel(p, 'profile');
    },
  });
}
