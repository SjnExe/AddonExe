import { isDefined, isNonEmptyString } from '@lib/guards.js';
import { configPanelSchema } from '@ui/configPanelRegistry.js';

/** Represents a registered addon subsystem configuration entry and its presentation handler. */
export interface SystemDefinition {
  /** Unique identifier for the system (used for reset logic). */
  id: string;
  /** Display title for the system button. */
  title: string;
  /** Icon path for the system button. */
  icon: string;
  /** Optional human-readable description for search and previews. */
  description?: string;
  /** The panel ID to open when configured. */
  showFunction?: (
    player: import('@minecraft/server').Player,
    context?: Record<string, unknown>,
  ) => Promise<void> | void;
  configPanelId?: string;
  /** The category of the system. */
  category?: string;
  /** Whether this system is hidden from the main menu. */
  hidden?: boolean;
  /** If true, this system is managed via a standard config schema panel. */
  isSimpleConfig: boolean;
}

let cachedSystemRegistry: SystemDefinition[] | undefined;

async function returnFromConfigContext(
  player: import('@minecraft/server').Player,
  context?: Record<string, unknown>,
): Promise<void> {
  if (!player.isValid) {
    return;
  }
  if (typeof context?.onReturn === 'function') {
    await (context.onReturn as (p: import('@minecraft/server').Player) => Promise<void> | void)(player);
    return;
  }
  const { showConfigCategoryDetailPanel, showConfigCategoryPanel } = await import('@core/ui/panels/configPanel.js');
  if (isNonEmptyString(context?.category)) {
    await showConfigCategoryDetailPanel(player, context.category, context);
    return;
  }
  await showConfigCategoryPanel(player, context);
}

/**
 * Retrieves the registered system definitions for in-game configuration panels.
 *
 * @returns Array of system definitions.
 */
export function getSystemRegistry(): SystemDefinition[] {
  if (isDefined(cachedSystemRegistry)) {
    return cachedSystemRegistry;
  }

  cachedSystemRegistry = [
    // 1. Add simple schema-based systems first
    ...configPanelSchema.map((schema) => {
      const def: SystemDefinition = {
        id: schema.id,
        title: schema.title,
        icon: schema.icon,
        configPanelId: `config_${schema.id}`,
        isSimpleConfig: true,
      };
      if (isNonEmptyString(schema.category)) {
        def.category = schema.category;
      }
      if (schema.hidden === true) {
        def.hidden = schema.hidden;
      }
      if (schema.id === 'sidebar') {
        def.isSimpleConfig = false;
        def.showFunction = async (player, context) => {
          const { showSidebarAdminPanel } = await import('@features/sidebar/ui/adminPanel.js');
          await showSidebarAdminPanel(player, () => returnFromConfigContext(player, context));
        };
      }
      if (schema.id === 'gameplay') {
        def.isSimpleConfig = false;
        def.showFunction = async (player, context) => {
          const { showGameplayPanel } = await import('@features/gameplay/ui/panel.js');
          await showGameplayPanel(player, context as import('@features/gameplay/ui/panel.js').GameplayPanelContext);
        };
      }
      return def;
    }),
    // 2. Add complex custom systems
    {
      id: 'shop',
      title: 'Shop System',
      icon: 'textures/items/emerald',
      showFunction: async (player, context) => {
        const { showShopManagementPanel } = await import('@features/economy/shop/ui/adminPanel.js');
        await showShopManagementPanel(player, 1, () => returnFromConfigContext(player, context));
      },
      category: 'Economy',
      isSimpleConfig: false,
    },

    {
      id: 'kits',
      title: 'Kit System',
      icon: 'textures/ui/icon_recipe_equipment',
      showFunction: async (player, context) => {
        const { showKitManagementPanel } = await import('@features/economy/kit/ui/panel.js');
        await showKitManagementPanel(player, 1, () => returnFromConfigContext(player, context));
      },
      category: 'Economy',
      isSimpleConfig: false,
    },
    {
      id: 'ranks',
      title: 'Rank System',
      icon: 'textures/ui/permissions_member_star.png',
      showFunction: async (player, context) => {
        const { showRankSystemConfigPanel } = await import('@features/ranks/ui/adminPanel.js');
        await showRankSystemConfigPanel(player, () => returnFromConfigContext(player, context));
      },
      category: 'Visuals & UI',
      isSimpleConfig: false,
    },
    {
      id: 'xray_ores',
      title: 'X-Ray Ores',
      icon: 'textures/blocks/diamond_ore',
      showFunction: async (player) => {
        const { showXrayOresPanel } = await import('@features/anticheat/xray/ui/panel.js');
        await showXrayOresPanel(player);
      },
      category: 'Moderation & Rules',
      isSimpleConfig: false,
    },
    {
      id: 'worldProtection',
      title: 'World Protection System',
      icon: 'textures/ui/icon_recipe_nature',
      showFunction: async (player) => {
        const { showWorldProtectionListPanel } = await import('@features/essentials/protection/ui/panel.js');
        await showWorldProtectionListPanel(player);
      },
      category: 'Teleportation & World',
      isSimpleConfig: false,
    },
    {
      id: 'world_border_manager',
      title: 'World Border Manager',
      icon: 'textures/blocks/beacon',
      showFunction: async (player, context) => {
        const { showWorldBorderAdminPanel } = await import('@features/essentials/worldBorder/ui/panel.js');
        await showWorldBorderAdminPanel(player, context);
      },
      category: 'Teleportation & World',
      isSimpleConfig: false,
    },
    {
      id: 'warps_manager',
      title: 'Warps Manager',
      icon: 'textures/ui/NetherPortal',
      showFunction: async (player) => {
        const { showWarpsAdminPanel } = await import('@features/teleport/warp/ui/adminPanel.js');
        await showWarpsAdminPanel(player);
      },
      category: 'Teleportation & World',
      isSimpleConfig: false,
    },
    {
      id: 'rules_and_links',
      title: 'Rules & Helpful Links Editor',
      icon: 'textures/items/book_enchanted',
      showFunction: async (player) => {
        const { showRulesAndLinksConfigHub } = await import('@core/ui/panels/serverInfoPanel.js');
        await showRulesAndLinksConfigHub(player);
      },
      category: 'Server & Network',
      isSimpleConfig: false,
    },
    {
      id: 'daily_rewards_editor',
      title: 'Daily Rewards Tier Editor',
      icon: 'textures/ui/gift_square',
      showFunction: async (player, context) => {
        const { showDailyRewardsAdminPanel } = await import('@features/economy/daily/ui/adminPanel.js');
        await showDailyRewardsAdminPanel(player, () => returnFromConfigContext(player, context));
      },
      category: 'Economy',
      isSimpleConfig: false,
    },
    {
      id: 'mob_money_editor',
      title: 'Mob Kill Rewards & Penalties',
      icon: 'textures/items/iron_sword',
      description:
        'Configure economy money rewards and penalty amounts for killing mobs (e.g. pandas, villagers, hostile mobs).',
      showFunction: async (player, context) => {
        const { showMobMoneyPanel } = await import('@features/economy/ui/mobMoneyPanel.js');
        await showMobMoneyPanel(player, 1, undefined, context);
      },
      category: 'Economy',
      isSimpleConfig: false,
    },
    {
      id: 'anticheat_rules',
      title: 'Anti-Cheat Center',
      icon: 'textures/items/iron_chestplate',
      showFunction: async (player) => {
        const { showAnticheatAdvancedPanel } = await import('@features/anticheat/ui/adminPanel.js');
        await showAnticheatAdvancedPanel(player, 'config');
      },
      category: 'Moderation & Rules',
      isSimpleConfig: false,
    },
  ];

  return cachedSystemRegistry;
}

export function getSystemDefinition(id: string): SystemDefinition | undefined {
  return getSystemRegistry().find((s) => s.id === id);
}

let cachedSchemaCorpus: Map<string, string> | undefined;

function getSchemaCorpus(): Map<string, string> {
  if (cachedSchemaCorpus !== undefined) {
    return cachedSchemaCorpus;
  }
  const map = new Map<string, string>();
  for (const cat of configPanelSchema) {
    const parts: string[] = [cat.id, cat.title];
    if (cat.category) {
      parts.push(cat.category);
    }
    for (const setting of cat.settings) {
      parts.push(setting.key, setting.label);
      if (setting.description) {
        parts.push(setting.description);
      }
    }
    map.set(cat.id, parts.join(' ').toLowerCase());
  }
  cachedSchemaCorpus = map;
  return map;
}

const systemCorpusCache = new WeakMap<SystemDefinition, string>();

function getSystemCorpus(sys: SystemDefinition): string {
  let cached = systemCorpusCache.get(sys);
  if (cached !== undefined) {
    return cached;
  }
  const schemaMap = getSchemaCorpus();
  const schemaCorpus = schemaMap.get(sys.id) ?? '';
  cached = `${sys.id} ${sys.title} ${sys.category ?? ''} ${sys.description ?? ''} ${schemaCorpus}`.toLowerCase();
  systemCorpusCache.set(sys, cached);
  return cached;
}

/**
 * Searches the system registry and config schema settings for systems matching a query string. Matches against system
 * titles, IDs, descriptions, categories, and contained setting keys/labels.
 *
 * @param query The search query string.
 * @param availableSystems Optional array of system definitions to search within (defaults to all registry systems).
 * @returns Array of system definitions matching the search query.
 */
export function searchConfigSystems(
  query: string,
  availableSystems: SystemDefinition[] = getSystemRegistry(),
): SystemDefinition[] {
  const trimmed = query.trim().toLowerCase();
  if (trimmed.length === 0) {
    return [];
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);

  return availableSystems.filter((sys) => {
    if (sys.hidden === true) {
      return false;
    }
    const corpus = getSystemCorpus(sys);

    if (corpus.includes(trimmed)) {
      return true;
    }

    return tokens.every((token) => corpus.includes(token));
  });
}
