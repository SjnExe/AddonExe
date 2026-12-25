import { economyMainDefaults } from '@features/economy/config.js';
import { kitsConfig } from '@features/economy/kit/config.js';
import { essentialsConfig } from '@features/essentials/config.js';
import { moderationMainDefaults } from '@features/moderation/config.js';
import { socialMainDefaults } from '@features/social/config.js';
import { teleportConfig } from '@features/teleport/config.js';

export const config = {
  // --- System & Core Settings ---
  serverName: '§cServerExe§r',
  defaultGamemode: 'survival',
  logLevel: 2, // 0=ERROR, 1=WARN, 2=INFO, 3=DEBUG
  exeGlobalNotificationsDefaultOn: true,
  data: {
    autoSaveIntervalSeconds: 30,
  },
  restart: {
    countdownSeconds: 30,
    kickMessage: 'Server is restarting. Please rejoin in a moment.',
    subtitle: '§eServer Restarting...',
  },

  // --- Spawn, World & Teleportation ---
  spawn: essentialsConfig.spawn,
  spawnProtection: essentialsConfig.spawnProtection,
  ...teleportConfig,

  // --- Economy, Shop, Kits & Rewards ---
  kits: kitsConfig,
  shop: { enabled: false },
  auctionHouse: { enabled: false },
  dailyRewards: { enabled: false },
  playtimeRewards: economyMainDefaults.playtimeRewards,
  economy: {
    enabled: false,
    baltopLimit: 10,
    paymentConfirmationThreshold: 10_000,
    paymentConfirmationTimeout: 60,
  },
  bounties: economyMainDefaults.bounties,
  trading: economyMainDefaults.trading,
  bank: economyMainDefaults.bank,

  // --- Social, Chat & Moderation ---
  voting: socialMainDefaults.voting,
  mail: socialMainDefaults.mail,
  ignore: socialMainDefaults.ignore,
  nick: socialMainDefaults.nick,
  afk: essentialsConfig.afk,
  playerUtilities: essentialsConfig.playerUtilities,
  survivalQoL: essentialsConfig.survivalQoL,
  graves: essentialsConfig.graves,
  containerLocking: essentialsConfig.containerLocking,
  clearLag: essentialsConfig.clearLag,
  reports: moderationMainDefaults.reports,
  chat: moderationMainDefaults.chat,
  jail: moderationMainDefaults.jail,
  escalation: moderationMainDefaults.escalation,
  combat: essentialsConfig.combat,
  announcements: essentialsConfig.announcements,
  dimensionLock: essentialsConfig.dimensionLock,
  playerInfo: essentialsConfig.playerInfo,
  ranks: {
    nameTagStyle: 'above',
  },
  playerDefaults: {
    ranks: ['member'],
    rankId: 'member',
    xrayNotificationsEnabled: false,
  },
  serverInfo: essentialsConfig.serverInfo,
  helpSystem: essentialsConfig.helpSystem,
  soundEvents: essentialsConfig.soundEvents,
  pwarp: essentialsConfig.pwarp,
  mobStacking: essentialsConfig.mobStacking,
  quests: {
    enabled: false,
    definitions: [],
  },
};

export default config;
