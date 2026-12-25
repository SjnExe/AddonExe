import type { MenuItem } from '@core/ui/menuRegistry.js';
import { showPanel } from '@core/ui/uiManager.js';

/**
 * Registers default staff dashboard hub categories and sub-items.
 *
 * @param register Registration callback provided by menuRegistry.
 */
export function registerStaffHubMenuItems(register: (item: MenuItem) => void): void {
  // --- STAFF DASHBOARD HUBS ---
  register({
    id: 'staff_mod_hub',
    title: '§l§cModeration Center',
    description: 'Reports, Sanctions & Anti-Cheat',
    icon: 'textures/ui/hammer_l',
    hub: 'staff',
    permissionNode: 'ui.panel.mod',
    order: 10,
    action: async (p) => showPanel(p, 'staffModerationHub'),
  });

  register({
    id: 'staff_player_hub',
    title: '§l§bPlayer Management',
    description: 'Inspect players, ranks & gear',
    icon: 'textures/ui/icon_multiplayer',
    hub: 'staff',
    permissionNode: 'ui.panel.mod',
    order: 20,
    action: async (p) => showPanel(p, 'staffPlayerHub'),
  });

  register({
    id: 'staff_world_hub',
    title: '§l§aWorld & Essentials',
    description: 'Holograms, zones & borders',
    icon: 'textures/ui/icon_recipe_nature',
    hub: 'staff',
    permissionNode: 'ui.panel.admin',
    order: 30,
    action: async (p) => showPanel(p, 'staffWorldHub'),
  });

  register({
    id: 'staff_content_hub',
    title: '§l§dContent Editors',
    description: 'Shop, Kits, Daily & HUD layouts',
    icon: 'textures/ui/book_edit_default',
    hub: 'staff',
    permissionNode: 'ui.panel.admin',
    order: 35,
    action: async (p) => showPanel(p, 'staffContentHub'),
  });

  register({
    id: 'staff_config_hub',
    title: '§l§gAddon Configuration',
    description: 'System Configs, Gameplay & Resets',
    icon: 'textures/ui/settings_glyph_color_2x',
    hub: 'staff',
    permissionNode: 'ui.panel.admin',
    order: 40,
    action: async (p) => showPanel(p, 'staffConfigHub'),
  });

  register({
    id: 'staff_diagnostics',
    title: '§l§eLive Diagnostics',
    description: 'Real-time TPS, timers & world locks',
    icon: 'textures/ui/magnifyingGlass',
    hub: 'staff',
    permissionNode: 'ui.panel.admin',
    order: 50,
    action: async (p) => showPanel(p, 'diagnosticsPanel'),
  });

  // --- STAFF MODERATION SUB-ITEMS ---
  register({
    id: 'mod_reports',
    title: 'Pending Reports',
    description: 'Review and resolve player reports',
    icon: 'textures/ui/WarningGlyph',
    hub: 'staff_moderation',
    permissionNode: 'ui.panel.mod',
    order: 10,
    action: async (p) => showPanel(p, 'reportListPanel'),
  });

  register({
    id: 'mod_anticheat',
    title: 'Anti-Cheat & X-Ray',
    description: 'Checks, bypass, rules & ores',
    icon: 'textures/items/iron_chestplate',
    hub: 'staff_moderation',
    permissionNode: 'ui.panel.admin',
    order: 15,
    action: async (p) => {
      const { showAnticheatAdvancedPanel } = await import('@features/anticheat/ui/adminPanel.js');
      await showAnticheatAdvancedPanel(p, 'moderation');
    },
  });

  register({
    id: 'mod_actions',
    title: 'Punishment Center',
    description: 'Ban, mute, freeze & warn',
    icon: 'textures/ui/hammer_l',
    hub: 'staff_moderation',
    permissionNode: 'ui.panel.mod',
    order: 20,
    action: async (p) => showPanel(p, 'moderationPanel'),
  });

  register({
    id: 'mod_logs',
    title: 'Audit & Chat Logs',
    description: 'Punishment, flag & chat logs',
    icon: 'textures/ui/message',
    hub: 'staff_moderation',
    permissionNode: 'ui.panel.admin',
    order: 25,
    action: async (p) => {
      const { default: logsCommand } = await import('@features/anticheat/commands/logs.js');
      await logsCommand.execute(p, {});
    },
  });

  register({
    id: 'mod_staff_inv',
    title: 'Staff Inventory',
    description: 'Swap Survival & Staff gear',
    icon: 'textures/ui/icon_recipe_equipment',
    hub: 'staff_moderation',
    permissionNode: 'ui.panel.mod',
    order: 28,
    action: async (p) => {
      const { toggleStaffInventory } = await import('@features/moderation/staffInv/manager.js');
      toggleStaffInventory(p);
    },
  });

  // --- STAFF PLAYER SUB-ITEMS ---
  register({
    id: 'staff_player_mgmt',
    title: 'Player Inspector',
    description: 'Stats, inventory & sanctions',
    icon: 'textures/ui/icon_multiplayer',
    hub: 'staff_player',
    permissionNode: 'ui.panel.mod',
    order: 10,
    action: async (p) => showPanel(p, 'playerManagementPanel', { page: 1 }),
  });

  register({
    id: 'staff_rank_mgmt',
    title: 'Ranks & Perms',
    description: 'Edit & grant server ranks',
    icon: 'textures/ui/permissions_member_star',
    hub: 'staff_player',
    permissionNode: 'ui.panel.admin',
    order: 20,
    action: async (p) => showPanel(p, 'rankSystemConfigPanel'),
  });

  // --- STAFF WORLD SUB-ITEMS ---
  register({
    id: 'staff_floating_text',
    title: 'Floating Text',
    description: 'Manage hologram displays',
    icon: 'textures/ui/text_color_paintbrush',
    hub: 'staff_world',
    permissionNode: 'ui.panel.admin',
    order: 10,
    action: async (p) => showPanel(p, 'floatingTextListPanel'),
  });

  register({
    id: 'staff_world_prot',
    title: 'Protection Zones',
    description: 'Manage spawn & 3D zones',
    icon: 'textures/ui/icon_recipe_nature',
    hub: 'staff_world',
    permissionNode: 'ui.panel.admin',
    order: 20,
    action: async (p) => showPanel(p, 'worldProtectionListPanel'),
  });

  register({
    id: 'staff_landclaim',
    title: 'Land Claims',
    description: 'Manage claims & chunk boundaries',
    icon: 'textures/ui/world_glyph',
    hub: 'staff_world',
    permissionNode: 'ui.panel.mod',
    order: 25,
    action: async (p) => showPanel(p, 'landClaimPanel'),
  });

  register({
    id: 'staff_warps_mgmt',
    title: 'Warps Manager',
    description: 'Create & edit server warps',
    icon: 'textures/ui/NetherPortal',
    hub: 'staff_world',
    permissionNode: 'ui.panel.admin',
    order: 30,
    action: async (p) => showPanel(p, 'warpsAdminPanel'),
  });

  register({
    id: 'staff_world_border',
    title: 'World Border',
    description: 'Overworld, Nether & End limits',
    icon: 'textures/blocks/beacon',
    hub: 'staff_world',
    permissionNode: 'ui.panel.admin',
    order: 40,
    action: async (p) => showPanel(p, 'worldBorderAdminPanel'),
  });

  // --- STAFF CONTENT EDITORS SUB-ITEMS ---
  register({
    id: 'staff_shop_admin',
    title: 'Shop Editor',
    description: 'Categories, items & prices',
    icon: 'textures/ui/trade_icon',
    hub: 'staff_content',
    permissionNode: 'ui.panel.admin',
    order: 10,
    action: async (p) => showPanel(p, 'shopManagementPanel', { page: 1 }),
  });

  register({
    id: 'staff_kit_admin',
    title: 'Kit Editor',
    description: 'Create & edit starter and rank kits',
    icon: 'textures/ui/icon_recipe_equipment',
    hub: 'staff_content',
    permissionNode: 'ui.panel.admin',
    order: 20,
    action: async (p) => showPanel(p, 'kitManagementPanel', { page: 1 }),
  });

  register({
    id: 'staff_daily_admin',
    title: 'Daily Rewards Editor',
    description: 'Configure daily login rewards',
    icon: 'textures/ui/gift_square',
    hub: 'staff_content',
    permissionNode: 'ui.panel.admin',
    order: 30,
    action: async (p) => showPanel(p, 'dailyRewardsAdminPanel'),
  });

  register({
    id: 'staff_sidebar_admin',
    title: 'Sidebar & HUD',
    description: 'Scoreboard presets & layout',
    icon: 'textures/items/book_writable',
    hub: 'staff_content',
    permissionNode: 'ui.panel.admin',
    order: 40,
    action: async (p) => showPanel(p, 'sidebarAdminPanel'),
  });

  // --- STAFF CONFIG SUB-ITEMS ---
  register({
    id: 'staff_configs',
    title: 'All System Configs',
    description: 'Browse or search all settings',
    icon: 'textures/ui/icon_setting',
    hub: 'staff_config',
    permissionNode: 'ui.panel.admin',
    order: 10,
    action: async (p) => showPanel(p, 'configCategoryPanel', { page: 1 }),
  });

  register({
    id: 'staff_gameplay_admin',
    title: 'Gameplay & Survival',
    description: 'QoL, VeinMiner & combat rules',
    icon: 'textures/items/iron_sword',
    hub: 'staff_config',
    permissionNode: 'ui.panel.admin',
    order: 20,
    action: async (p) => showPanel(p, 'gameplayPanel'),
  });

  register({
    id: 'staff_danger_zone',
    title: 'Danger Zone & Reset',
    description: 'Factory reset & configuration transfer',
    icon: 'textures/ui/WarningGlyph',
    hub: 'staff_config',
    permissionNode: 'ui.panel.owner',
    order: 30,
    action: async (p) => showPanel(p, 'configResetPanel'),
  });
}
