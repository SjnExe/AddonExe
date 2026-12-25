import { hasPermission } from '@core/permissions/permissionEngine.js';
import { isFeatureActive } from '@core/services/featureManager.js';
import { registerPlayerHubMenuItems } from '@core/ui/menuItems/playerHubs.js';
import { registerStaffHubMenuItems } from '@core/ui/menuItems/staffHubs.js';
import { isDefined } from '@lib/guards.js';
import * as mc from '@minecraft/server';

/** Supported UI hub identifiers registered in the menu registry. */
export type MenuHubId =
  | 'main'
  | 'economy'
  | 'teleport'
  | 'social'
  | 'games'
  | 'profile'
  | 'staff'
  | 'staff_moderation'
  | 'staff_player'
  | 'staff_world'
  | 'staff_content'
  | 'staff_config';

/** Item definition registered in a UI hub menu. */
export interface MenuItem {
  id: string;
  title: string;
  description?: string;
  icon?: string;
  hub: MenuHubId;
  featureId?: string;
  permissionNode?: string;
  canAccess?: (player: mc.Player) => boolean;
  action: (player: mc.Player) => Promise<void> | void;
  order?: number;
}

const menuRegistry: MenuItem[] = [];
const sortedHubItemsCache = new Map<MenuHubId, MenuItem[]>();

/**
 * Registers a dynamic menu item into the UI menu registry.
 *
 * @param item Menu item definition to register or update.
 */
export function registerMenuItem(item: MenuItem): void {
  const existingIndex = menuRegistry.findIndex((i) => i.id === item.id && i.hub === item.hub);
  if (existingIndex >= 0) {
    menuRegistry[existingIndex] = item;
  } else {
    menuRegistry.push(item);
  }
  sortedHubItemsCache.clear();
}

/**
 * Retrieves all registered menu items for a specific hub that are available to the player.
 *
 * @param hub The target menu hub category.
 * @param player The player requesting the menu view.
 * @returns Sorted list of accessible menu items for the hub.
 */
export function getMenuItemsForHub(hub: MenuHubId, player: mc.Player): MenuItem[] {
  let hubItems = sortedHubItemsCache.get(hub);
  if (!hubItems) {
    hubItems = menuRegistry.filter((item) => item.hub === hub).toSorted((a, b) => (a.order ?? 100) - (b.order ?? 100));
    sortedHubItemsCache.set(hub, hubItems);
  }

  return hubItems.filter((item) => {
    if (isDefined(item.canAccess) && !item.canAccess(player)) {
      return false;
    }
    if (isDefined(item.permissionNode) && !hasPermission(player, item.permissionNode)) {
      return false;
    }
    return true;
  });
}

/** Checks if a menu item is enabled based on its feature state. */
export function isMenuItemActive(item: MenuItem): boolean {
  if (!isDefined(item.featureId)) {
    return true;
  }
  return isFeatureActive(item.featureId);
}

/** Initializes default menu items for all player and staff hubs. */
export function initializeDefaultMenuItems(): void {
  if (menuRegistry.length > 0) {
    return;
  }
  registerPlayerHubMenuItems(registerMenuItem);
  registerStaffHubMenuItems(registerMenuItem);
}

// Auto-initialize defaults
initializeDefaultMenuItems();
