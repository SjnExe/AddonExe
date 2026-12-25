import { getConfig, updateMultipleConfig } from '@core/config/configManager.js';
import { updatePlayerData } from '@core/data/playerDataManager.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { showPanel } from '@core/ui/uiManager.js';
import { errorLog } from '@core/utils/logger.js';
import { escapeCommandArg } from '@core/utils/sanitization.js';
import { getHelpfulLinks } from '@features/essentials/helpfulLinksManager.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { CustomForm, DataDrivenScreenClosedReason, ObservableBoolean, ObservableString } from '@minecraft/server-ui';
import { ActionFormBuilder } from '@ui/builders/actionFormBuilder.js';
import { CustomFormBuilder } from '@ui/builders/customFormBuilder.js';

/**
 * Displays the legacy Server Info hub menu linking to stats, rules, and helpful links.
 *
 * @param player Player viewing the info panel.
 * @returns Promise resolving when the form closes.
 */
export async function showInfoPanel(player: mc.Player): Promise<void> {
  const form = new ActionFormBuilder().title('Info');

  form.button('My Stats', 'textures/ui/FriendsIcon', async () => {
    await showPanel(player, 'profileMainPanel');
  });

  form.button('Server Rules', 'textures/items/book_enchanted', async () => {
    await showServerRulesPanel(player, 'info');
  });

  form.button('Helpful Links', 'textures/items/chain', async () => {
    await showHelpfulLinksPanel(player, 'info');
  });

  form.addBackButton(async () => {
    await showPanel(player, 'mainPanel');
  });

  await form.show(player);
}

/**
 * Displays the configured server rules list with an optional admin management button.
 *
 * @param player Player viewing the rules.
 * @param returnTo Originating panel identifier for the Back button.
 * @returns Promise resolving when the form closes.
 */
export async function showServerRulesPanel(player: mc.Player, returnTo: 'profile' | 'info' = 'profile'): Promise<void> {
  const config = getConfig();
  const rules = config.serverInfo.rules;
  const isAdmin = hasPermission(player, 'ui.panel.admin');

  const form = new ActionFormBuilder().grid(1).title('Server Rules');

  if (rules.length === 0) {
    form.body('No rules have been set by the server administrator.');
  } else {
    const rulesText = rules.join('\n\n');
    form.body(`§l§a--- Server Rules ---\n\n§r${rulesText}`);
  }

  if (isAdmin) {
    form.button('§l§6Manage Rules (Admin)', 'textures/ui/book_edit_default', async () => {
      await showRulesAdminPanel(player, 'profile');
    });
  }

  form.addBackButton(async () => {
    await showPanel(player, returnTo === 'info' ? 'infoPanel' : 'profileHub');
  });

  await form.show(player);
}

/**
 * Displays the configured helpful links list with an optional admin management button.
 *
 * @param player Player viewing the links.
 * @param returnTo Originating panel identifier for the Back button.
 * @returns Promise resolving when the form closes.
 */
export async function showHelpfulLinksPanel(
  player: mc.Player,
  returnTo: 'profile' | 'info' = 'profile',
): Promise<void> {
  const links = getHelpfulLinks();
  const isAdmin = hasPermission(player, 'ui.panel.admin');

  const form = new ActionFormBuilder().grid(1).title('Helpful Links');

  if (links.length === 0) {
    form.body('No helpful links have been provided.');
  } else {
    const linksText = links.map((link) => `§l${link.title}§r\n§b${link.url}§r`).join('\n\n');
    form.body(linksText);
  }

  if (isAdmin) {
    form.button('§l§6Manage Links (Admin)', 'textures/ui/book_edit_default', async () => {
      await showHelpfulLinksAdminPanel(player, 'profile');
    });
  }

  form.addBackButton(async () => {
    await showPanel(player, returnTo === 'info' ? 'infoPanel' : 'profileHub');
  });

  await form.show(player);
}

/**
 * Displays the configuration hub for managing server rules, helpful links, and core server info settings.
 *
 * @param player Administrative player opening the hub.
 * @returns Promise resolving when the panel closes.
 */
export async function showRulesAndLinksConfigHub(player: mc.Player): Promise<void> {
  const form = new ActionFormBuilder()
    .title('Rules & Links Manager')
    .body('Manage server rules and community links displayed to players:')
    .button('Manage Server Rules', 'textures/items/book_enchanted', async () => {
      await showRulesAdminPanel(player, 'config');
    })
    .button('Manage Helpful Links', 'textures/items/chain', async () => {
      await showHelpfulLinksAdminPanel(player, 'config');
    })
    .button('Edit Server Name & Main Links', 'textures/ui/icon_book_writable', async () => {
      const { showConfigSystemPanel } = await import('@core/ui/panels/configPanel.js');
      await showConfigSystemPanel(player, 'general_server', {
        onReturn: async (p: mc.Player) => showRulesAndLinksConfigHub(p),
      });
    });

  form.addBackButton(async () => {
    const { showConfigCategoryDetailPanel } = await import('@core/ui/panels/configPanel.js');
    await showConfigCategoryDetailPanel(player, 'Server & Network');
  });

  await form.show(player);
}

/**
 * Displays the admin panel for adding, editing, and deleting server rules.
 *
 * @param player Admin player instance.
 * @param returnTo Navigation target for the Back button.
 */
export async function showRulesAdminPanel(player: mc.Player, returnTo: 'profile' | 'config' = 'config'): Promise<void> {
  const config = getConfig();
  const rules = [...config.serverInfo.rules];

  const form = new ActionFormBuilder()
    .title('Manage Server Rules')
    .body(`Total Rules: ${rules.length}. Select a rule to edit or delete:`)
    .button('§2+ Add New Rule', 'textures/ui/color_plus', async () => {
      const modal = new CustomFormBuilder<{ text: string }>('Add Server Rule')
        .textField('text', 'Rule Text', `§e${rules.length + 1}. §rNew rule...`, '')
        .submitButton('Add Rule');
      const res = await modal.show(player);
      if (player.isValid === false) {
        return;
      }
      if (res && isNonEmptyString(res.text)) {
        rules.push(res.text.trim());
        updateMultipleConfig({ 'serverInfo.rules': rules });
        player.sendMessage('§aRule added.');
      }
      await showRulesAdminPanel(player, returnTo);
    });

  rules.forEach((ruleText, idx) => {
    const preview = ruleText.length > 36 ? ruleText.slice(0, 36) + '...' : ruleText;
    form.button(`#${idx + 1}: ${preview}`, 'textures/items/book_enchanted', async () => {
      const modal = new CustomFormBuilder<{ text: string; deleteRule: boolean }>(`Edit Rule #${idx + 1}`)
        .textField('text', 'Rule Text', '', ruleText)
        .toggle('deleteRule', '§cDelete this rule', false)
        .submitButton('Save');
      const res = await modal.show(player);
      if (player.isValid === false) {
        return;
      }
      if (res) {
        if (res.deleteRule) {
          rules.splice(idx, 1);
          updateMultipleConfig({ 'serverInfo.rules': rules });
          player.sendMessage('§aRule deleted.');
        } else if (isNonEmptyString(res.text)) {
          rules[idx] = res.text.trim();
          updateMultipleConfig({ 'serverInfo.rules': rules });
          player.sendMessage('§aRule updated.');
        }
      }
      await showRulesAdminPanel(player, returnTo);
    });
  });

  form.addBackButton(async () => {
    if (returnTo === 'profile') {
      await showServerRulesPanel(player);
    } else {
      await showRulesAndLinksConfigHub(player);
    }
  });

  await form.show(player);
}

/**
 * Displays the admin panel for adding, editing, and deleting helpful links.
 *
 * @param player Admin player instance.
 * @param returnTo Navigation target for the Back button.
 */
export async function showHelpfulLinksAdminPanel(
  player: mc.Player,
  returnTo: 'profile' | 'config' = 'config',
): Promise<void> {
  const config = getConfig();
  const links = config.serverInfo.helpfulLinks.map((l) => ({ ...l }));

  const form = new ActionFormBuilder()
    .title('Manage Helpful Links')
    .body(`Total Links: ${links.length}. Select a link to edit or delete:`)
    .button('§2+ Add New Link', 'textures/ui/color_plus', async () => {
      const modal = new CustomFormBuilder<{ title: string; url: string }>('Add Helpful Link')
        .textField('title', 'Link Title', '§9Discord Server', '')
        .textField('url', 'URL', 'https://discord.gg/...', '')
        .submitButton('Add Link');
      const res = await modal.show(player);
      if (player.isValid === false) {
        return;
      }
      if (res && isNonEmptyString(res.title) && isNonEmptyString(res.url)) {
        links.push({ title: res.title.trim(), url: res.url.trim() });
        updateMultipleConfig({ 'serverInfo.helpfulLinks': links });
        player.sendMessage('§aHelpful link added.');
      }
      await showHelpfulLinksAdminPanel(player, returnTo);
    });

  links.forEach((link, idx) => {
    form.button(`${link.title}\n§r§7${link.url}`, 'textures/items/chain', async () => {
      const modal = new CustomFormBuilder<{ title: string; url: string; deleteLink: boolean }>(`Edit Link #${idx + 1}`)
        .textField('title', 'Link Title', '', link.title)
        .textField('url', 'URL', '', link.url)
        .toggle('deleteLink', '§cDelete this link', false)
        .submitButton('Save');
      const res = await modal.show(player);
      if (player.isValid === false) {
        return;
      }
      if (res) {
        if (res.deleteLink) {
          links.splice(idx, 1);
          updateMultipleConfig({ 'serverInfo.helpfulLinks': links });
          player.sendMessage('§aHelpful link deleted.');
        } else if (isNonEmptyString(res.title) && isNonEmptyString(res.url)) {
          links[idx] = { title: res.title.trim(), url: res.url.trim() };
          updateMultipleConfig({ 'serverInfo.helpfulLinks': links });
          player.sendMessage('§aHelpful link updated.');
        }
      }
      await showHelpfulLinksAdminPanel(player, returnTo);
    });
  });

  form.addBackButton(async () => {
    if (returnTo === 'profile') {
      await showHelpfulLinksPanel(player);
    } else {
      await showRulesAndLinksConfigHub(player);
    }
  });

  await form.show(player);
}

/**
 * Resolves the configured server rules version as a positive finite number.
 *
 * @param rulesVersionRaw Raw configured rulesVersion value.
 * @returns Normalized rules version (defaults to 1).
 */
export function getRulesVersion(rulesVersionRaw: unknown): number {
  const parsed = Number(rulesVersionRaw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

/**
 * Displays a mandatory, unclosable server rules acceptance modal using CustomFormOptions.topCloseButtonVisible.
 *
 * @param player Target player joining the server.
 * @param attempt Current retry attempt when the client is busy or dismissed the form.
 * @returns True if the player accepted the rules, false otherwise.
 */
export async function showMandatoryRulesModal(player: mc.Player, attempt = 0): Promise<boolean> {
  if (!isDefined(player) || !player.isValid) {
    return false;
  }

  const config = getConfig();
  const rules = config.serverInfo?.rules ?? [];
  if (rules.length === 0) {
    return true;
  }

  const rulesVersion = getRulesVersion(config.serverInfo?.rulesVersion);
  const accepted = new ObservableBoolean(false, { clientWritable: true });
  const statusText = new ObservableString('');
  let acceptedConfirmed = false;
  let declined = false;

  const form = new CustomForm(player, '§l§6Server Rules', { topCloseButtonVisible: false });
  form
    .header('§l§ePlease read and accept the server rules to continue:')
    .label(rules.join('\n\n'))
    .divider()
    .toggle('I have read and agree to the Server Rules', accepted)
    .label(statusText)
    .button('§l§aAccept & Continue', () => {
      if (!accepted.getData()) {
        statusText.setData('§cYou must enable the agreement toggle before continuing.');
        return;
      }
      acceptedConfirmed = true;
      try {
        form.close();
      } catch {
        // Ignore if already closed
      }
    })
    .button('§cDecline', () => {
      if (acceptedConfirmed) {
        return;
      }
      declined = true;
      try {
        form.close();
      } catch {
        // Ignore if already closed
      }
    });

  try {
    const reason = await form.show();
    if (!player.isValid) {
      return false;
    }

    if (acceptedConfirmed) {
      updatePlayerData(player.id, (d) => {
        d.rulesAcceptedVersion = rulesVersion;
      });
      player.sendMessage('§aThank you for accepting the server rules!');
      return true;
    }

    if (declined) {
      try {
        player.runCommand(`kick "${escapeCommandArg(player.name)}" You must accept the server rules to play.`);
      } catch {
        player.sendMessage('§cYou must accept the server rules to play.');
      }
      return false;
    }

    if (
      (reason === DataDrivenScreenClosedReason.UserBusy || reason === DataDrivenScreenClosedReason.ClientClosed) &&
      attempt < 5
    ) {
      mc.system.runTimeout(() => {
        if (player.isValid) {
          void showMandatoryRulesModal(player, attempt + 1);
        }
      }, 40);
    }
    return false;
  } catch (error: unknown) {
    errorLog(`[ServerRulesModal] Failed to show mandatory rules modal: ${String(error)}`);
    return false;
  }
}
