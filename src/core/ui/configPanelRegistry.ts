/** @file Aggregates domain-grouped configuration panel schemas into the canonical registry order. */

import { economyAndSocialConfigSchemas } from '@core/ui/configSchemas/economyAndSocial.js';
import type { ConfigCategory } from '@core/ui/configSchemas/helpers.js';
import { moderationAndGamesConfigSchemas } from '@core/ui/configSchemas/moderationAndGames.js';
import { survivalAndWorldConfigSchemas } from '@core/ui/configSchemas/survivalAndWorld.js';
import { teleportAndServerConfigSchemas } from '@core/ui/configSchemas/teleportAndServer.js';

export type { ConfigCategory, ConfigSetting, UIControlType } from '@core/ui/configSchemas/helpers.js';

const allConfigCategories: ConfigCategory[] = [
  ...survivalAndWorldConfigSchemas,
  ...economyAndSocialConfigSchemas,
  ...teleportAndServerConfigSchemas,
  ...moderationAndGamesConfigSchemas,
];

const categoryOrder: string[] = [
  'survivalQoL',
  'clearLag',
  'playerUtilities',
  'graves',
  'containerLocking',
  'economyExtras',
  'socialExtras',
  'afk',
  'trading',
  'mail',
  'dailyRewards',
  'general_server',
  'back',
  'auctionHouse',
  'general_gameplay',
  'gameplay',
  'general_system',
  'announcements',
  'economyGeneralSettings',
  'warps',
  'bounties',
  'chat',
  'spawn',
  'tpa',
  'homes',
  'rtp',
  'playerInfo',
  'soundEvents',
  'itemBlacklist',
  'xray',
  'dimensionLock',
  'friends',
  'team',
  'landclaim',
  'stealSystem',
  'combatSystem',
  'pvpSystem',
  'restart',
  'reports',
  'sidebar',
  'anticheat',
  'games',
  'playtimeRewards',
  'votingSettings',
  'wordle',
];

const categoryById = new Map<string, ConfigCategory>(allConfigCategories.map((category) => [category.id, category]));

/** Ordered configuration panel schemas used to generate admin settings menus. */
export const configPanelSchema: ConfigCategory[] = categoryOrder
  .map((id) => categoryById.get(id))
  .filter((category): category is ConfigCategory => category !== undefined);
