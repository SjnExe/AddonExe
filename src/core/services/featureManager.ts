import { getConfig } from '@core/config/configManager.js';
import * as configs from '@core/config/configurations.js';

type MainConfig = ReturnType<typeof getConfig>;

const featureChecks: Record<string, (mainConfig: MainConfig | undefined) => boolean> = {
  eco: (c) => c?.economy?.enabled === true,
  'eco.shop': (c) => c?.economy?.enabled === true && c?.shop?.enabled === true,
  'eco.ah': (c) => c?.economy?.enabled === true && c?.auctionHouse?.enabled === true,
  'eco.bounty': (c) => c?.economy?.enabled === true && c?.bounties?.enabled === true,
  'eco.trade': (c) => c?.economy?.enabled === true && c?.trading?.enabled === true,
  'eco.bank': (c) => c?.economy?.enabled === true && c?.bank?.enabled === true,
  'eco.playtime': (c) => c?.economy?.enabled === true && c?.playtimeRewards?.enabled === true,

  'util.daily': (c) => c?.dailyRewards?.enabled === true,
  'util.kit': (c) => c?.kits?.enabled === true,
  'util.vote': (c) => c?.voting?.enabled === true,
  'util.sidebar': () => configs.getSidebarConfig()?.enabled === true,

  soc: () => configs.getFriendConfig()?.enabled === true,
  'soc.team': () => configs.getTeamConfig()?.enabled === true,
  'soc.mail': (c) => c?.mail?.enabled === true,

  game: () => configs.getGamesConfig()?.enabled === true,
  'game.tictactoe': () =>
    configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.ticTacToe?.enabled === true,
  'game.rps': () => configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.rps?.enabled === true,
  'game.minesweeper': () =>
    configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.minesweeper?.enabled === true,
  'game.coinflip': () =>
    configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.coinFlip?.enabled === true,
  'game.2048': () => configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.game2048?.enabled === true,
  'game.connect4': () =>
    configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.connect4?.enabled === true,
  'game.codebreaker': () =>
    configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.codebreaker?.enabled === true,
  'game.scramble': () =>
    configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.scramble?.enabled === true,
  'game.fastmath': () =>
    configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.fastMath?.enabled === true,
  'game.numberguess': () =>
    configs.getGamesConfig()?.enabled === true && configs.getGamesConfig()?.numberGuess?.enabled === true,
  'game.wordle': () => configs.getGamesConfig()?.enabled === true && configs.getWordleConfig()?.enabled === true,

  'tp.home': (c) => c?.homes?.enabled === true,
  'tp.tpa': (c) => c?.tpa?.enabled === true,
  'tp.rtp': (c) => c?.rtp?.enabled === true,
  'tp.warp': (c) => c?.warps?.enabled === true,
  'tp.back': (c) => c?.back?.enabled === true,

  'world.claim': () => configs.getLandClaimConfig()?.enabled === true,
};

/**
 * Evaluates whether a registered feature system is currently active based on server configuration toggles.
 *
 * @param featureId The unique identifier of the feature to evaluate.
 * @returns True if the feature is enabled in system configurations, false otherwise.
 */
export function isFeatureActive(featureId: string): boolean {
  const check = featureChecks[featureId];
  if (!check) {
    return true;
  }

  let mainConfig: MainConfig | undefined;
  try {
    mainConfig = getConfig();
  } catch {
    // Config might not be ready yet
  }

  return check(mainConfig);
}
