import * as mc from '@minecraft/server';

import { showHubPanel } from './mainPanel.js';

export {
  showFloatingTextActionPanel,
  showFloatingTextCreatePanel,
  showFloatingTextEditPanel,
  showFloatingTextListPanel,
  showPlaceholdersPanel,
} from '@features/essentials/floatingText/ui/panel.js';

export async function showStaffDashboardPanel(player: mc.Player): Promise<void> {
  await showHubPanel(player, 'staff', 'Staff Dashboard', 'Select a staff management module:');
}

/**
 * Displays the Staff Moderation Center hub.
 *
 * @param player Staff player viewing the hub.
 * @returns Promise resolving when the form closes.
 */
export async function showStaffModerationHub(player: mc.Player): Promise<void> {
  await showHubPanel(
    player,
    'staff_moderation',
    'Moderation Center',
    'Manage player reports, punishments & anti-cheat:',
    { onBack: () => showStaffDashboardPanel(player) },
  );
}

/**
 * Displays the Staff Player Management hub.
 *
 * @param player Staff player viewing the hub.
 * @returns Promise resolving when the form closes.
 */
export async function showStaffPlayerHub(player: mc.Player): Promise<void> {
  await showHubPanel(
    player,
    'staff_player',
    'Player Management',
    'Inspect active players, manage ranks & player data:',
    { onBack: () => showStaffDashboardPanel(player) },
  );
}

/**
 * Displays the Staff World & Essentials hub.
 *
 * @param player Staff player viewing the hub.
 * @returns Promise resolving when the form closes.
 */
export async function showStaffWorldHub(player: mc.Player): Promise<void> {
  await showHubPanel(
    player,
    'staff_world',
    'World & Essentials',
    'Manage floating text holograms and world protection zones:',
    { onBack: () => showStaffDashboardPanel(player) },
  );
}

/**
 * Displays the Staff Content Editors hub.
 *
 * @param player Staff player viewing the hub.
 * @returns Promise resolving when the form closes.
 */
export async function showStaffContentHub(player: mc.Player): Promise<void> {
  await showHubPanel(player, 'staff_content', 'Content Editors', 'Edit shops, kits, daily rewards & HUD layouts:', {
    onBack: () => showStaffDashboardPanel(player),
  });
}

/**
 * Displays the Staff Addon Configuration hub.
 *
 * @param player Staff player viewing the hub.
 * @returns Promise resolving when the form closes.
 */
export async function showStaffConfigHub(player: mc.Player): Promise<void> {
  await showHubPanel(
    player,
    'staff_config',
    'Addon Configuration',
    'Configure addon systems, gameplay rules & resets:',
    { onBack: () => showStaffDashboardPanel(player) },
  );
}
