import { getPlayerNameById } from '@core/data/playerDataManager.js';
import {
  clearNavigationHistory,
  popNavigationEntry,
  pushNavigationEntry,
  replaceTopNavigationEntry,
} from '@core/ui/navigation.js';
import {
  showStaffConfigHub,
  showStaffContentHub,
  showStaffDashboardPanel,
  showStaffModerationHub,
  showStaffPlayerHub,
  showStaffWorldHub,
} from '@core/ui/panels/adminPanel.js';
import { showConfigCategoryPanel, showConfigResetPanel } from '@core/ui/panels/configPanel.js';
import { showDiagnosticsPanel } from '@core/ui/panels/diagnosticsPanel.js';
import {
  showEconomyHub,
  showGamesHub,
  showMainPanel,
  showProfileHub,
  showSocialHub,
  showTeleportHub,
} from '@core/ui/panels/mainPanel.js';
import {
  showMyStatsPanel,
  showPlayerActionsPanel,
  showPlayerListPanel,
  showPlayerManagementPanel,
} from '@core/ui/panels/playerPanel.js';
import { showInfoPanel } from '@core/ui/panels/serverInfoPanel.js';
import { debugLog, errorLog } from '@core/utils/logger.js';
import { showBountyListPanel } from '@features/economy/bounty/ui/panel.js';
import {
  type ReturnContext,
  type ShopViewMode,
  showBuyOrSellPanel,
  showShopMainPanel,
} from '@features/economy/shop/ui/userPanel.js';
import { showAddWorldProtectionPanel, showEditWorldProtectionPanel } from '@features/essentials/protection/ui/panel.js';
import { showCodebreakerMenu } from '@features/games/codebreaker/ui/panel.js';
import { showCoinFlipMenu } from '@features/games/coinflip/ui/panel.js';
import { showConnect4Menu } from '@features/games/connect4/ui/panel.js';
import { show2048Menu } from '@features/games/game2048/ui/panel.js';
import { showMinesweeperMenu } from '@features/games/minesweeper/ui/panel.js';
import { showRpsMenu } from '@features/games/rps/ui/panel.js';
import { showStaffGamesHubPanel } from '@features/games/staffRounds/ui/panel.js';
import { showTicTacToeMenu } from '@features/games/tictactoe/ui/panel.js';
import {
  showSinglePlayerWordle,
  showWordleMainPanel,
  showWordleStaffGamePanel,
} from '@features/games/wordle/ui/panel.js';
import { showModerationPanel, showReportListPanel } from '@features/moderation/ui/panel.js';
import { showFriendMainPanel } from '@features/social/friends/ui/panel.js';
import { showTeamMainPanel } from '@features/social/team/ui/panel.js';
import { isDefined } from '@lib/guards.js';
import * as mc from '@minecraft/server';

const uiOpenState = new Map<string, { panelId: string; timestamp: number }>();

/** Options controlling how a panel transition interacts with the player's navigation history stack. */
export interface ShowPanelOptions {
  /** Replace the current top stack entry instead of pushing a new one. */
  replace?: boolean;
  /** Clear navigation history before pushing this panel. */
  resetHistory?: boolean;
  /** Force pushing even for root panels such as mainPanel. */
  pushHistory?: boolean;
}

/**
 * Clears the cached last-open panel state and navigation history for a player (called on player leave).
 *
 * @param playerId Departed player's unique identifier.
 */
export function clearPlayerUiTimestamp(playerId: string): void {
  uiOpenState.delete(playerId);
  clearNavigationHistory(playerId);
}

type PanelRouteHandler = (player: mc.Player, context: Record<string, unknown>) => Promise<void>;

const panelRoutes: Record<string, PanelRouteHandler> = {
  mainPanel: (p) => showMainPanel(p),
  economyHub: (p) => showEconomyHub(p),
  teleportHub: (p) => showTeleportHub(p),
  socialHub: (p) => showSocialHub(p),
  gamesHub: (p) => showGamesHub(p),
  gamesMainPanel: (p) => showGamesHub(p),
  profileHub: (p) => showProfileHub(p),
  staffHub: (p) => showStaffDashboardPanel(p),
  staffModerationHub: (p) => showStaffModerationHub(p),
  staffPlayerHub: (p) => showStaffPlayerHub(p),
  staffWorldHub: (p) => showStaffWorldHub(p),
  staffContentHub: (p) => showStaffContentHub(p),
  staffConfigHub: (p) => showStaffConfigHub(p),
  game2048MainPanel: (p) => show2048Menu(p),
  connect4MainPanel: (p) => showConnect4Menu(p),
  codebreakerMainPanel: (p) => showCodebreakerMenu(p),
  staffRoundsMainPanel: (p) => showStaffGamesHubPanel(p),
  coinFlipMainPanel: (p) => showCoinFlipMenu(p),
  ticTacToeMainPanel: (p) => showTicTacToeMenu(p),
  rpsMainPanel: (p) => showRpsMenu(p),
  minesweeperMainPanel: (p) => showMinesweeperMenu(p),
  wordleMainPanel: (p) => showWordleMainPanel(p),
  wordleSinglePlayerPanel: (p, ctx) => showSinglePlayerWordle(p, ctx),
  wordleStaffGamePanel: (p) => showWordleStaffGamePanel(p),
  infoPanel: (p) => showInfoPanel(p),
  profileMainPanel: (p) => showMyStatsPanel(p),
  playerListPanel: (p, ctx) =>
    showPlayerListPanel(p, typeof ctx.page === 'number' ? ctx.page : 1, {
      onBack: typeof ctx.onBack === 'function' ? (ctx.onBack as () => Promise<void>) : undefined,
    }),
  playerManagementPanel: (p, ctx) =>
    showPlayerManagementPanel(p, typeof ctx.page === 'number' ? ctx.page : 1, {
      onBack: typeof ctx.onBack === 'function' ? (ctx.onBack as () => Promise<void>) : undefined,
    }),
  playerActionsPanel: async (p, ctx) => {
    const targetPlayerId = ctx.targetPlayerId as string | undefined;
    if (!targetPlayerId) {
      p.sendMessage('§cMissing target player context.');
      return;
    }
    const targetName = getPlayerNameById(targetPlayerId) || targetPlayerId;
    await showPlayerActionsPanel(p, targetPlayerId, targetName, {
      onBack: typeof ctx.onBack === 'function' ? (ctx.onBack as () => Promise<void>) : undefined,
    });
  },
  reportListPanel: (p) => showReportListPanel(p),
  shopMainPanel: (p, ctx) => {
    const view = ctx.view === 'buy' || ctx.view === 'sell' ? (ctx.view as ShopViewMode) : 'shop';
    return showShopMainPanel(p, view);
  },
  shopBuyOrSellPanel: async (p, ctx) => {
    if (isDefined(ctx.itemKey) && isDefined(ctx.itemData)) {
      const fallbackReturn: ReturnContext = { returnTo: 'main', page: 1 };
      await showBuyOrSellPanel(
        p,
        ctx.itemKey as string,
        ctx.itemData as Parameters<typeof showBuyOrSellPanel>[2],
        isDefined(ctx.returnCtx) ? (ctx.returnCtx as ReturnContext) : fallbackReturn,
      );
    } else {
      await showShopMainPanel(p);
    }
  },
  shopManagementPanel: async (p, ctx) => {
    const { showShopManagementPanel } = await import('@features/economy/shop/ui/adminPanel.js');
    await showShopManagementPanel(p, typeof ctx.page === 'number' ? ctx.page : 1);
  },
  kitManagementPanel: async (p, ctx) => {
    const { showKitManagementPanel } = await import('@features/economy/kit/ui/panel.js');
    await showKitManagementPanel(p, typeof ctx.page === 'number' ? ctx.page : 1);
  },
  dailyRewardsAdminPanel: async (p) => {
    const { showDailyRewardsAdminPanel } = await import('@features/economy/daily/ui/adminPanel.js');
    await showDailyRewardsAdminPanel(p);
  },
  sidebarAdminPanel: async (p) => {
    const { showSidebarAdminPanel } = await import('@features/sidebar/ui/adminPanel.js');
    await showSidebarAdminPanel(p);
  },
  sidebarPlayerPanel: async (p) => {
    const { showPlayerSidebarSettingsPanel } = await import('@features/sidebar/ui/adminPanel.js');
    await showPlayerSidebarSettingsPanel(p);
  },
  rankSystemConfigPanel: async (p) => {
    const { showRankSystemConfigPanel } = await import('@features/ranks/ui/adminPanel.js');
    await showRankSystemConfigPanel(p);
  },
  floatingTextListPanel: async (p) => {
    const { showFloatingTextListPanel } = await import('@features/essentials/floatingText/ui/panel.js');
    await showFloatingTextListPanel(p);
  },
  worldProtectionListPanel: async (p) => {
    const { showWorldProtectionListPanel } = await import('@features/essentials/protection/ui/panel.js');
    await showWorldProtectionListPanel(p);
  },
  landClaimPanel: async (p) => {
    const { showLandClaimPanel } = await import('@features/essentials/protection/landclaim/ui/panel.js');
    await showLandClaimPanel(p);
  },
  warpsAdminPanel: async (p) => {
    const { showWarpsAdminPanel } = await import('@features/teleport/warp/ui/adminPanel.js');
    await showWarpsAdminPanel(p);
  },
  worldBorderAdminPanel: async (p) => {
    const { showWorldBorderAdminPanel } = await import('@features/essentials/worldBorder/ui/panel.js');
    await showWorldBorderAdminPanel(p);
  },
  gameplayPanel: async (p) => {
    const { showGameplayPanel } = await import('@features/gameplay/ui/panel.js');
    await showGameplayPanel(p);
  },
  teamMainPanel: (p) => showTeamMainPanel(p),
  friendMainPanel: (p) => showFriendMainPanel(p),
  bountyListPanel: (p, ctx) => showBountyListPanel(p, ctx),
  moderationPanel: (p) => showModerationPanel(p),
  addWorldProtectionPanel: (p, ctx) => showAddWorldProtectionPanel(p, ctx),
  editWorldProtectionPanel: (p, ctx) => showEditWorldProtectionPanel(p, ctx),
  configCategoryPanel: (p, ctx) => showConfigCategoryPanel(p, ctx),
  configResetPanel: (p) => showConfigResetPanel(p),
  diagnosticsPanel: (p) => showDiagnosticsPanel(p),
};

/**
 * Routes and displays a registered UI panel to a player with debounce protection and history tracking.
 *
 * @param player Target player instance.
 * @param panelId Registered panel identifier.
 * @param context Optional context payload passed to the panel handler.
 * @param options Optional navigation stack options.
 */
export async function showPanel(
  player: mc.Player,
  panelId: string,
  context: Record<string, unknown> = {},
  options?: ShowPanelOptions,
): Promise<void> {
  try {
    if (!isDefined(player) || player.isValid === false) {
      return;
    }

    const now = Date.now();
    const lastOpen = uiOpenState.get(player.id);
    // Debounce rapid duplicate opens of the same panel without dropping legitimate Back/hub navigation.
    if (lastOpen !== undefined && lastOpen.panelId === panelId && now - lastOpen.timestamp < 150) {
      return;
    }
    uiOpenState.set(player.id, { panelId, timestamp: now });

    debugLog(`[UIManager] Routing panel '${panelId}'...`);
    const route = panelRoutes[panelId];
    if (isDefined(route)) {
      const entry = { panelId, context };
      if (
        options?.resetHistory === true ||
        (panelId === 'mainPanel' && options?.pushHistory !== true && options?.replace !== true)
      ) {
        clearNavigationHistory(player.id);
        pushNavigationEntry(player.id, entry);
      } else if (options?.replace === true) {
        replaceTopNavigationEntry(player.id, entry);
      } else {
        pushNavigationEntry(player.id, entry);
      }

      await route(player, context);
      return;
    }

    debugLog(`[UIManager] Panel ${panelId} is not available or not implemented.`);
    player.sendMessage(`§cPanel ${panelId} is not available.`);
  } catch (error: unknown) {
    errorLog(`[UIManager] showPanel failed for panel '${String(panelId)}': ${String(error)}`);
    if (player.isValid !== false) {
      player.sendMessage('§cAn unexpected error occurred while trying to open the UI.');
    }
  }
}

/**
 * Navigates back to the previous panel in the player's history stack, or falls back to a target panel when empty.
 *
 * @param player Target player instance.
 * @param fallbackPanelId Fallback panel ID if no previous entry exists.
 * @param fallbackContext Optional context passed when using the fallback panel.
 */
export async function navigateBack(
  player: mc.Player,
  fallbackPanelId = 'mainPanel',
  fallbackContext: Record<string, unknown> = {},
): Promise<void> {
  if (!isDefined(player) || player.isValid === false) {
    return;
  }

  // Discard the current panel, then inspect/pop the previous panel to display it without re-pushing a duplicate.
  popNavigationEntry(player.id);
  const previous = popNavigationEntry(player.id);
  if (isDefined(previous)) {
    await showPanel(player, previous.panelId, previous.context ?? {}, { pushHistory: true });
    return;
  }

  await showPanel(player, fallbackPanelId, fallbackContext, { replace: true });
}
