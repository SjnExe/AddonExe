import { resetConfigSection, updateMultipleConfig } from '@core/config/configManager.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { showPanel } from '@core/ui/uiManager.js';
import { debugLog } from '@core/utils/logger.js';
import { deepClone, getValueFromPath } from '@core/utils/objectUtils.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { ActionFormBuilder } from '@ui/builders/actionFormBuilder.js';
import { CustomFormBuilder } from '@ui/builders/customFormBuilder.js';
import { showConfirmationDialog } from '@ui/components.js';
import { configPanelSchema } from '@ui/configPanelRegistry.js';
import { getSystemDefinition, searchConfigSystems } from '@ui/systemRegistry.js';
import {
  configHandlers as uiConfigHandlers,
  getSystemsByCategory,
  getVisibleCategories,
  getVisibleSystems,
  itemsPerPage,
} from '@ui/uiUtils.js';

const uiConfigHandlerKeys = Object.keys(uiConfigHandlers);
const uiConfigHandlerEntries = Object.entries(uiConfigHandlers);
const systemOptionsCache = ['All Systems', ...uiConfigHandlerKeys];

interface SettingSchema {
  key: string;
  label: string;
  type: string;
  options?: string[];
  configSource?: string;
}

/**
 * Displays the root system configuration category panel with search and danger zone access.
 *
 * @param player Administrative player viewing the configuration.
 * @param context Caller navigation context containing active pagination.
 * @returns Promise that resolves when the panel has been processed.
 */
export async function showConfigCategoryPanel(player: mc.Player, context: Record<string, unknown> = {}): Promise<void> {
  const categories = getVisibleCategories(player);
  const form = new ActionFormBuilder().title('System Configurations');
  form.body('Select a configuration category to fine-tune server settings:');
  const page = (context.page as number) || 1;

  form.button('§l§6Find Configuration\n§r§7Search systems and settings', 'textures/ui/magnifyingGlass', () => {
    void showConfigSearchModal(player, { ...context, page });
  });

  const totalPages = Math.ceil(categories.length / itemsPerPage);
  if (page >= totalPages && hasPermission(player, 'ui.panel.owner')) {
    form.button('§l§4Danger Zone & Backup', 'textures/ui/WarningGlyph', () => {
      void showConfirmationDialog(player, {
        title: 'Danger Zone',
        body: 'Access server reset and config backup/restore parameters?',
        onConfirm: async () => {
          await showConfigResetPanel(player);
        },
        onCancel: async () => {
          await showConfigCategoryPanel(player, { ...context, page });
        },
      });
    });
  }

  form.addPaginatedButtons(
    categories,
    page,
    (cat, f) => {
      if (isDefined(cat)) {
        f.button(cat.title, cat.icon, () => {
          void showConfigCategoryDetailPanel(player, cat.id, { page: 1, categoryPage: page });
        });
      }
    },
    (newPage) => {
      void showConfigCategoryPanel(player, { ...context, page: newPage });
    },
    itemsPerPage,
  );

  form.addBackButton(async () => {
    if (!player.isValid) {
      return;
    }
    await showPanel(player, 'staffConfigHub');
  });

  await form.show(player);
}

/**
 * Displays the detail panel listing all systems belonging to a specific configuration category.
 *
 * @param player Administrative player viewing the systems.
 * @param category Target category identifier.
 * @param context Caller navigation context preserving page numbers.
 * @returns Promise that resolves when the panel has been processed.
 */
export async function showConfigCategoryDetailPanel(
  player: mc.Player,
  category: string,
  context: Record<string, unknown> = {},
): Promise<void> {
  const title = category === 'Games' ? 'Games System' : `${category} Settings`;
  const form = new ActionFormBuilder().title(title);
  const systems = getSystemsByCategory(player, category);
  const page = (context.page as number) || 1;

  form.addPaginatedButtons(
    systems,
    page,
    (sys, f) => {
      if (isDefined(sys)) {
        f.button(sys.title, sys.icon, () => {
          const systemDef = getSystemDefinition(sys.id);
          const callerContext = { category, page, categoryPage: context.categoryPage ?? 1 };
          if (systemDef && systemDef.showFunction) {
            void systemDef.showFunction(player, callerContext);
          } else if (systemDef && systemDef.isSimpleConfig) {
            void showConfigSystemPanel(player, systemDef.id, callerContext);
          } else {
            player.sendMessage('§cThis system configuration is not available.');
          }
        });
      }
    },
    (newPage) => {
      void showConfigCategoryDetailPanel(player, category, { ...context, page: newPage });
    },
    itemsPerPage,
  );

  form.addBackButton(async () => {
    if (!player.isValid) {
      return;
    }
    await showConfigCategoryPanel(player, { page: (context.categoryPage as number) ?? 1 });
  });

  await form.show(player);
}

/**
 * Displays the configuration form for a specific system, enabling staff to view and edit settings.
 *
 * @param player Administrative player viewing the configuration.
 * @param systemId Subsystem identifier key.
 * @param context Optional caller context for navigation back to category views.
 * @returns Promise that resolves when the form has been processed or closed.
 */
export async function showConfigSystemPanel(
  player: mc.Player,
  systemId: string,
  context: Record<string, unknown> = {},
): Promise<void> {
  await Promise.resolve();

  const returnToCaller = async () => {
    if (!player.isValid) {
      return;
    }
    if (typeof context.onReturn === 'function') {
      await (context.onReturn as (player: mc.Player) => Promise<void>)(player);
    } else if (isNonEmptyString(context.category)) {
      await showConfigCategoryDetailPanel(player, context.category as string, {
        page: context.page ?? 1,
        categoryPage: context.categoryPage ?? 1,
      });
    } else {
      await showConfigCategoryPanel(player, { page: context.page ?? 1 });
    }
  };

  const schema = configPanelSchema.find((c) => c.id === systemId);
  if (!isDefined(schema)) {
    player.sendMessage('§cConfiguration not found.');
    await returnToCaller();
    return;
  }

  const defaultSource = schema.configSource ?? 'main';
  const defaultHandler = uiConfigHandlers[defaultSource];
  if (!isDefined(defaultHandler)) {
    debugLog(`[UI Config] Configuration handler not found for source: ${defaultSource}`);
    player.sendMessage('§cConfiguration handler not found.');
    await returnToCaller();
    return;
  }

  debugLog(
    `[UI Config] Loading config for system: ${systemId} from source: ${defaultSource} | Page: ${typeof context.page === 'number' ? context.page : 1}`,
  );
  const modal = new CustomFormBuilder<Record<string, unknown>>(schema.title).submitButton('Save Settings');
  const validSettings: SettingSchema[] = [];
  const sourceConfigCache = new Map<string, unknown>();

  for (const setting of schema.settings) {
    const source = setting.configSource ?? defaultSource;
    const handler = uiConfigHandlers[source];
    if (!isDefined(handler)) {
      continue;
    }
    let config = sourceConfigCache.get(source);
    if (config === undefined && !sourceConfigCache.has(source)) {
      config = handler.get();
      sourceConfigCache.set(source, config);
    }
    const currentValue = getValueFromPath(config, setting.key);
    if (currentValue === undefined && !setting.key.startsWith('spawn.spawnLocation.')) {
      continue;
    }

    validSettings.push({ ...setting, configSource: source });
    let displayVal: string;
    if (currentValue === undefined) {
      displayVal = '';
    } else if (Array.isArray(currentValue)) {
      displayVal = currentValue.join(', ');
    } else {
      displayVal =
        typeof currentValue === 'string' || typeof currentValue === 'number' || typeof currentValue === 'boolean'
          ? String(currentValue)
          : JSON.stringify(currentValue);
    }

    const controlKey = `${source}:${setting.key}`;
    if (setting.type === 'toggle') {
      modal.toggle(controlKey, setting.label, Boolean(currentValue));
    } else if (setting.type === 'textField') {
      modal.textField(controlKey, setting.label, '', displayVal);
    } else if (setting.options) {
      let idx = setting.options.indexOf(displayVal);
      if (idx === -1 && typeof currentValue === 'number') {
        idx = setting.options.findIndex((opt) => opt.startsWith(`${currentValue}:`));
      }
      modal.dropdown(controlKey, setting.label, setting.options, Math.max(0, idx));
    }
  }

  const res = await modal.show(player);
  if (!player.isValid) {
    return;
  }
  if (!res) {
    await returnToCaller();
    return;
  }

  const updatesBySource: Record<string, SettingSchema[]> = {};
  for (const s of validSettings) {
    const src = s.configSource ?? defaultSource;
    if (!updatesBySource[src]) {
      updatesBySource[src] = [];
    }
    updatesBySource[src]!.push(s);
  }

  let allSaved = true;
  for (const [src, settingsForSource] of Object.entries(updatesBySource)) {
    const handler = uiConfigHandlers[src];
    if (!isDefined(handler)) {
      continue;
    }
    const srcConfig = handler.get() as Record<string, unknown>;
    const updates = _processFormValues(settingsForSource, res, srcConfig);
    debugLog(`[UI Config] Saving updates for source: ${src} - ${JSON.stringify(updates)}`);
    if (!_saveConfigUpdates(handler, src, updates)) {
      allSaved = false;
    }
  }

  player.sendMessage(allSaved ? '§2Configuration saved.' : '§4One or more configuration sections failed to save.');
  await returnToCaller();
}

/**
 * Displays the Danger Zone panel for config transfer, full factory reset, and per-category resets.
 *
 * @param player Administrative player viewing the reset menu.
 * @returns Promise resolving when the panel closes.
 */
export async function showConfigResetPanel(player: mc.Player): Promise<void> {
  const form = new ActionFormBuilder()
    .title('Danger Zone')
    .button('Transfer Config', 'textures/ui/refresh_light', () => {
      void showConfigTransferPanel(player);
    })
    .button('§l§4Full Factory Reset', 'textures/ui/WarningGlyph', () => {
      void showConfirmationDialog(player, {
        title: 'Full Factory Reset',
        body: 'Are you absolutely sure you want to reset ALL configurations to default?',
        onConfirm: async () => {
          const res = await resetConfigSection('all', player);
          player.sendMessage(res.success ? `§a${res.message}` : `§c${res.message}`);
        },
        onCancel: async () => {
          await showConfigResetPanel(player);
        },
      });
    });

  const categories = getVisibleCategories(player);
  for (const cat of categories) {
    form.button(`Reset ${cat.title}`, 'textures/ui/refresh', () => {
      void showConfigResetCategoryPanel(player, cat.id);
    });
  }
  form.addBackButton(async () => {
    await showConfigCategoryPanel(player, { page: 1 });
  });
  await form.show(player);
}

/**
 * Displays the reset menu for all systems within a configuration category.
 *
 * @param player Administrative player viewing the category reset panel.
 * @param category Target configuration category identifier.
 * @returns Promise resolving when the panel closes.
 */
export async function showConfigResetCategoryPanel(player: mc.Player, category: string): Promise<void> {
  const form = new ActionFormBuilder().title(`Reset ${category}`);
  const systems = getSystemsByCategory(player, category);

  form.button(`§l§4Reset All ${category}§r`, 'textures/ui/trash', () => {
    void _handleResetCategory(player, category);
  });
  for (const sys of systems) {
    form.button(sys.title, sys.icon, () => {
      void showConfirmationDialog(player, {
        title: `Reset ${sys.title}`,
        body: 'Are you sure?',
        onConfirm: async () => {
          const res = await resetConfigSection(sys.id, player);
          player.sendMessage(res.success ? `§aReset ${sys.title}.` : `§c${res.message}`);
        },
        onCancel: async () => {
          await showConfigResetCategoryPanel(player, category);
        },
      });
    });
  }
  form.addBackButton(async () => {
    await showConfigResetPanel(player);
  });
  await form.show(player);
}

export async function showConfigTransferPanel(player: mc.Player): Promise<void> {
  const form = new ActionFormBuilder()
    .title('Transfer Configs')
    .button('Export Config', 'textures/blocks/structure_block_export', () => {
      void showConfigExportPanel(player);
    })
    .button('Import Config', 'textures/ui/arrow_down', () => {
      void showConfigImportPanel(player);
    });
  form.addBackButton(async () => {
    await showConfigResetPanel(player);
  });
  await form.show(player);
}

/**
 * Displays the modal allowing administrators to export one or all system configurations as JSON.
 *
 * @param player Administrative player exporting configuration data.
 * @returns Promise resolving when the export flow completes.
 */
export async function showConfigExportPanel(player: mc.Player): Promise<void> {
  const modal = new CustomFormBuilder<{ system: string }>('Export Config')
    .dropdown('system', 'Select System', systemOptionsCache)
    .label('§7Select a system above and click Export to generate a copyable JSON backup.')
    .submitButton('Export');
  const res = await modal.show(player);
  if (!player.isValid) {
    return;
  }
  if (!res) {
    return showConfigTransferPanel(player);
  }

  const selectedSystem = res.system;
  let exportData: unknown;
  if (selectedSystem === 'All Systems') {
    const allData: Record<string, unknown> = {};
    for (const [key, handler] of uiConfigHandlerEntries) {
      allData[key] = handler.get();
    }
    exportData = allData;
  } else if (selectedSystem && uiConfigHandlers[selectedSystem]) {
    exportData = uiConfigHandlers[selectedSystem].get();
  }
  await _showExportResultPanel(player, JSON.stringify(exportData ?? {}));
}

async function _showExportResultPanel(player: mc.Player, jsonString: string): Promise<void> {
  const modal = new CustomFormBuilder<{ json: string }>('Export Complete')
    .label('§aData exported as JSON. Copy the text below:')
    .textField('json', 'JSON', '', jsonString)
    .submitButton('Done');
  await modal.show(player);
  if (!player.isValid) {
    return;
  }
  await showConfigTransferPanel(player);
}

/**
 * Displays a modal dialog allowing staff to import configuration JSON into a specific subsystem or all systems.
 *
 * @param player Administrative player importing configuration.
 * @returns Promise that resolves when the import workflow completes.
 */
export async function showConfigImportPanel(player: mc.Player): Promise<void> {
  const modal = new CustomFormBuilder<{ system: string; json: string }>('Import Config')
    .dropdown('system', 'Target', systemOptionsCache)
    .textField('json', 'Paste JSON', '{}')
    .submitButton('Import');
  const res = await modal.show(player);
  if (!player.isValid) {
    return;
  }
  if (!res) {
    return showConfigTransferPanel(player);
  }

  if (isNonEmptyString(res.json)) {
    try {
      const parsed: unknown = JSON.parse(res.json);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        player.sendMessage('§4Invalid JSON format: expected a configuration object.');
        await showConfigTransferPanel(player);
        return;
      }
      const parsedRecord = parsed as Record<string, unknown>;
      if (res.system === 'All Systems') {
        const invalidSections: string[] = [];
        const sectionsToSave: [string, (c: unknown) => boolean | void, unknown][] = [];
        for (const [key, handler] of uiConfigHandlerEntries) {
          if (parsedRecord[key] !== undefined) {
            const section = parsedRecord[key];
            if (!section || typeof section !== 'object' || Array.isArray(section)) {
              invalidSections.push(key);
            } else {
              sectionsToSave.push([key, handler.save, section]);
            }
          }
        }
        if (invalidSections.length > 0) {
          player.sendMessage(`§cImport aborted: invalid section(s): ${invalidSections.join(', ')}.`);
          await showConfigTransferPanel(player);
          return;
        }
        for (const [key, saveHandler, section] of sectionsToSave) {
          const ok = saveHandler(section);
          if (ok === false) {
            invalidSections.push(key);
          }
        }
        if (invalidSections.length > 0) {
          player.sendMessage(`§cImport partially failed for section(s): ${invalidSections.join(', ')}.`);
        } else {
          player.sendMessage('§aImport completed.');
        }
      } else if (res.system && uiConfigHandlers[res.system]) {
        const ok = uiConfigHandlers[res.system]!.save(parsedRecord);
        if (ok === false) {
          player.sendMessage(`§cInvalid configuration format for ${res.system}.`);
          await showConfigTransferPanel(player);
          return;
        }
        player.sendMessage('§aImport completed.');
      }
    } catch {
      player.sendMessage('§4Invalid JSON format.');
    }
  }
  await showConfigTransferPanel(player);
}

function _processFormValues(
  validSettings: SettingSchema[],
  formValues: Record<string, unknown>,
  config: Record<string, unknown>,
): Record<string, unknown> {
  const updates: Record<string, unknown> = {};
  validSettings.forEach((setting) => {
    const controlKey = `${setting.configSource ?? 'main'}:${setting.key}`;
    let val = formValues[controlKey] ?? formValues[setting.key];
    const currentValue = getValueFromPath(config, setting.key);
    if (setting.type === 'dropdown' && setting.options) {
      if (typeof val === 'number') {
        val = setting.options[val] ?? val;
      }
      if (typeof currentValue === 'number' && typeof val === 'string') {
        const parsedInt = Number.parseInt(val, 10);
        if (!Number.isNaN(parsedInt)) {
          val = parsedInt;
        }
      }
    } else if (setting.type === 'textField') {
      if (Array.isArray(currentValue)) {
        if (typeof val === 'string') {
          val = val
            .split(',')
            .map((s) => s.trim())
            .filter((s) => s.length > 0);
        } else {
          val = currentValue;
        }
      } else if (typeof currentValue === 'number' || setting.key.startsWith('spawn.spawnLocation.')) {
        if (setting.key.startsWith('spawn.spawnLocation.') && typeof val === 'string' && val.trim() === '') {
          val = undefined;
        } else {
          const parsed = Number.parseFloat(val as string);
          if (!Number.isNaN(parsed)) {
            val = parsed;
          } else {
            val = currentValue;
          }
        }
      } else if (typeof currentValue === 'boolean') {
        val = typeof val === 'string' ? val.trim().toLowerCase() === 'true' : Boolean(val);
      }
    }
    updates[setting.key] = val;
  });
  return updates;
}

/**
 * Applies configuration updates through the appropriate persistence path.
 *
 * For non-main sources without an updateMultiple handler, updates are applied to a detached deep clone before
 * persisting via handler.save, preventing live state mutation.
 *
 * @param handler Configuration getter and update/save delegate.
 * @param configSource Identifier of the configuration subsystem.
 * @param updates Key-value map of dot-path setting updates.
 * @returns True if updates were saved successfully, false otherwise.
 */
function _saveConfigUpdates(
  handler: {
    get: () => unknown;
    updateMultiple?: (u: Record<string, unknown>) => boolean | void;
    save?: (c: unknown) => boolean | void;
  },
  configSource: string,
  updates: Record<string, unknown>,
): boolean {
  if (handler.updateMultiple) {
    return handler.updateMultiple(updates) !== false;
  } else if (configSource === 'main') {
    return (updateMultipleConfig(updates) as unknown) !== false;
  } else {
    const currentConfig = deepClone(handler.get() as Record<string, unknown>);
    for (const [key, value] of Object.entries(updates)) {
      const parts = key.split('.');
      let current = currentConfig;
      for (let i = 0; i < parts.length - 1; i++) {
        const part = parts[i] as string;
        if (!isDefined(current[part])) {
          current[part] = {};
        }
        current = current[part] as Record<string, unknown>;
      }
      const lastPart = parts[parts.length - 1] as string;
      if (isDefined(lastPart)) {
        current[lastPart] = value;
      }
    }
    return handler.save?.(currentConfig) !== false;
  }
}

async function _handleResetCategory(player: mc.Player, category: string): Promise<void> {
  await showConfirmationDialog(player, {
    title: `Reset ${category}`,
    body: 'Reset all systems in this category?',
    onConfirm: async () => {
      const systems = getSystemsByCategory(player, category);
      for (const sys of systems) {
        await resetConfigSection(sys.id, player);
      }
      player.sendMessage('§aCategory reset complete.');
    },
    onCancel: async () => {
      await showConfigResetCategoryPanel(player, category);
    },
  });
}

/**
 * Opens a modal allowing administrators to search through available configuration systems.
 *
 * @param player Administrative player initiating the search.
 * @param context Caller navigation context.
 * @returns Promise that resolves when the search has been submitted or dismissed.
 */
export async function showConfigSearchModal(player: mc.Player, context: Record<string, unknown> = {}): Promise<void> {
  const modal = new CustomFormBuilder<{ query: string }>('Find Configuration')
    .textField('query', 'Search Systems & Settings', 'panda, veinminer, tax, death...', '')
    .submitButton('Search');

  const res = await modal.show(player);
  if (!player.isValid) {
    return;
  }
  if (!res || !isNonEmptyString(res.query.trim())) {
    await showConfigCategoryPanel(player, context);
    return;
  }

  await showConfigSearchResultsPanel(player, res.query.trim(), 1, context);
}

/**
 * Displays search results across all visible configuration systems matching the query.
 *
 * @param player Administrative player viewing results.
 * @param query Search query string.
 * @param page Current pagination page.
 * @param context Caller context for returning to the originating menu.
 * @returns Promise that resolves when the panel has been processed.
 */
export async function showConfigSearchResultsPanel(
  player: mc.Player,
  query: string,
  page: number = 1,
  context: Record<string, unknown> = {},
): Promise<void> {
  const visibleSystems = getVisibleSystems(player);
  const results = searchConfigSystems(query, visibleSystems);

  const form = new ActionFormBuilder()
    .title(`Search: "${query}"`)
    .body(
      results.length > 0
        ? `Found §e${results.length}§r matching configuration module(s):`
        : `§cNo configuration modules matched "${query}".§r\nTry searching by feature name (e.g. veinMiner), entity (e.g. panda), or setting keyword.`,
    );

  form.button('§l§6New Search\n§r§7Filter with a different query', 'textures/ui/magnifyingGlass', async () => {
    await showConfigSearchModal(player, context);
  });

  form.addPaginatedButtons(
    results,
    page,
    (sys, f) => {
      if (isDefined(sys)) {
        const catLabel = sys.category ? `§8[${sys.category}] ` : '';
        f.button(`${catLabel}§f${sys.title}\n§r§7Tap to configure`, sys.icon, async () => {
          const systemDef = getSystemDefinition(sys.id);
          const searchCallerContext: Record<string, unknown> = {
            ...context,
            category: sys.category,
            onReturn: async (p: mc.Player) => {
              if (!p.isValid) {
                return;
              }
              await showConfigSearchResultsPanel(p, query, page, context);
            },
          };
          if (systemDef && systemDef.showFunction) {
            await systemDef.showFunction(player, searchCallerContext);
          } else if (systemDef && systemDef.isSimpleConfig) {
            await showConfigSystemPanel(player, systemDef.id, searchCallerContext);
          } else {
            player.sendMessage('§cThis system configuration is not available.');
          }
        });
      }
    },
    async (newPage) => {
      await showConfigSearchResultsPanel(player, query, newPage, context);
    },
    itemsPerPage,
  );

  form.addBackButton(async () => {
    if (!player.isValid) {
      return;
    }
    await showConfigCategoryPanel(player, context);
  });

  await form.show(player);
}
