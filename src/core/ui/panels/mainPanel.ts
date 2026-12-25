import { getMenuItemsForHub, isMenuItemActive, MenuHubId } from '@core/ui/menuRegistry.js';
import { Player } from '@minecraft/server';
import { ActionFormBuilder } from '@ui/builders/actionFormBuilder.js';

/** Optional display and navigation settings for hub menus. */
export interface HubPanelOptions {
  /** Custom callback executed when the Back button is pressed. */
  onBack?: () => Promise<void>;
}

/**
 * Renders a standard dark theme multi-column category hub menu for a specific hub ID.
 *
 * @param player Player viewing the hub menu.
 * @param hubId Registered menu hub identifier.
 * @param titleText Display title shown in the form header.
 * @param bodyText Optional subtitle description displayed above buttons.
 * @param options Optional navigation overrides.
 * @returns Promise resolving when the form closes.
 */
export async function showHubPanel(
  player: Player,
  hubId: MenuHubId,
  titleText: string,
  bodyText?: string,
  options?: HubPanelOptions,
): Promise<void> {
  const items = getMenuItemsForHub(hubId, player);
  const form = new ActionFormBuilder().grid(2).title(`§l§b${titleText}`);

  if (bodyText) {
    form.body(`§7${bodyText}`);
  }

  for (const item of items) {
    const active = isMenuItemActive(item);
    const buttonText = active
      ? `§l§f${item.title}${item.description ? `\n§r§7${item.description}` : ''}`
      : `§l§7${item.title}\n§r§c[DISABLED]`;

    form.button(buttonText, item.icon, async () => {
      if (!active) {
        player.sendMessage(`§cThe '${item.title}' feature is currently disabled.`);
        await showHubPanel(player, hubId, titleText, bodyText, options);
        return;
      }
      await item.action(player);
    });
  }

  if (hubId !== 'main') {
    form.addBackButton(async () => {
      if (options?.onBack) {
        await options.onBack();
        return;
      }
      await showMainPanel(player);
    });
  }

  await form.show(player);
}

export async function showMainPanel(player: Player): Promise<void> {
  await showHubPanel(player, 'main', 'Main Menu', 'Select a category to explore available options:');
}

export async function showEconomyHub(player: Player): Promise<void> {
  await showHubPanel(player, 'economy', 'Economy & Commerce', 'Access shops, auctions, kits, bounties and transfers:');
}

/**
 * Displays the Travel & Land hub menu.
 *
 * @param player Player viewing the hub.
 * @returns Promise resolving when the form closes.
 */
export async function showTeleportHub(player: Player): Promise<void> {
  await showHubPanel(
    player,
    'teleport',
    'Travel & Land',
    'Access your homes, warps, TPA requests, spawn, RTP, /back, and claims:',
  );
}

/**
 * Displays the Social & Community hub menu.
 *
 * @param player Player viewing the hub.
 * @returns Promise resolving when the form closes.
 */
export async function showSocialHub(player: Player): Promise<void> {
  await showHubPanel(player, 'social', 'Social & Community', 'Manage friends, teams, online players and vote polls:');
}

export async function showGamesHub(player: Player): Promise<void> {
  await showHubPanel(player, 'games', 'Mini-Games Hub', 'Select a game to play:');
}

/**
 * Displays the Profile & Server Info hub menu.
 *
 * @param player Player viewing the hub.
 * @returns Promise resolving when the form closes.
 */
export async function showProfileHub(player: Player): Promise<void> {
  await showHubPanel(
    player,
    'profile',
    'Profile & Server Info',
    'View your stats, ranks, HUD settings, rules and links:',
  );
}
