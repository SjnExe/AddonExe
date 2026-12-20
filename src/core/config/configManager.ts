import * as factoryModule from '@core/config/configManagerFactory.js';
import { ConfigManager } from '@core/config/configManagerFactory.js';
import { deepClone } from '@core/utils/objectUtils.js';
import { isDefined } from '@lib/guards.js';
import * as mc from '@minecraft/server';

import defaultConfig, { type config as Config } from '../../config.js';

const defaultConfigSnapshot = deepClone(defaultConfig);

let mainConfigManager: ConfigManager<typeof Config>;
const updateCallbacks: ((config: typeof Config) => void)[] = [];

/**
 * Registers a listener to be notified when the main server configuration changes.
 *
 * @param callback Callback receiving the updated configuration object.
 * @returns Unsubscribe function to remove the listener.
 */
export function onConfigUpdated(callback: (config: typeof Config) => void): () => void {
  updateCallbacks.push(callback);
  return () => {
    const idx = updateCallbacks.indexOf(callback);
    if (idx !== -1) {
      updateCallbacks.splice(idx, 1);
    }
  };
}

function notifyCallbacks(): void {
  if (isDefined(mainConfigManager)) {
    const config = mainConfigManager.get();
    for (const cb of [...updateCallbacks]) {
      cb(config);
    }
  }
}

/**
 * Initializes the primary configuration manager and asynchronously triggers subsystem loads.
 *
 * @param isMigration Whether this initialization runs as part of a SemVer migration step.
 */
export async function initializeConfigManager(isMigration: boolean): Promise<void> {
  mainConfigManager = factoryModule.default('exe:config:current', defaultConfig, 'Main');
  mainConfigManager.load(isMigration);

  const configs = await import('@core/config/configurations.js');

  await Promise.all([
    configs.loadWorldProtectionConfig(isMigration),
    configs.loadShopConfig(isMigration),
    configs.loadRanksConfig(isMigration),
    configs.loadEconomyConfig(isMigration),
    configs.loadXrayConfig(isMigration),
    configs.loadTeamConfig(isMigration),
    configs.loadFriendConfig(isMigration),
    configs.loadSidebarConfig(isMigration),
    configs.loadAuctionHouseConfig(isMigration),
    configs.loadDailyRewardsConfig(isMigration),
    configs.loadLandClaimConfig(isMigration),
    configs.loadGamesConfig(isMigration),
    configs.loadWordleConfig(isMigration),
    configs.loadGameplayConfig(isMigration),
    configs.loadItemBlacklistConfig(isMigration),
    Promise.resolve().then(() => configs.loadAnticheatConfig(isMigration)),
  ]);
}

export const getConfig = () => {
  if (!isDefined(mainConfigManager)) {
    throw new Error('[ConfigManager] Config manager not initialized.');
  }
  return mainConfigManager.get();
};

/**
 * Updates a single configuration key and notifies listeners if saving succeeds.
 *
 * @param key Dot-notation configuration path.
 * @param value Value to assign.
 * @returns True if the update succeeded (or was handled by a mock), false if saving failed.
 */
export const updateConfig = (key: string, value: unknown): boolean => {
  if (isDefined(mainConfigManager)) {
    const updated = mainConfigManager.update(key, value) as boolean | undefined;
    if (updated === false) {
      return false;
    }
    notifyCallbacks();
    return true;
  }
  return false;
};

/** Reloads the main configuration from persistent storage and notifies listeners. */
export const reloadConfig = () => {
  if (isDefined(mainConfigManager)) {
    mainConfigManager.reload();
    notifyCallbacks();
  }
};

/** Clears or resets the main config manager for test isolation. */
export function _clearMainConfigManagerForTest(): void {
  updateCallbacks.length = 0;
  if (isDefined(mainConfigManager) && typeof mainConfigManager.set === 'function') {
    try {
      mainConfigManager.set(deepClone(defaultConfigSnapshot));
    } catch {
      // Ignore if mock instance does not support set
    }
  }
}

/**
 * Updates multiple configuration keys at once in the main config manager and notifies listeners if saving succeeds.
 *
 * @param updates A dictionary of config keys and their updated values.
 * @returns True if the update succeeded (or was handled by a mock), false if saving failed.
 */
export const updateMultipleConfig = (updates: Record<string, unknown>): boolean => {
  if (isDefined(mainConfigManager)) {
    const updated = mainConfigManager.updateMultiple(updates) as boolean | undefined;
    if (updated === false) {
      return false;
    }
    notifyCallbacks();
    return true;
  }
  return false;
};

/**
 * Resets a configuration section or all configuration data back to default values.
 *
 * @param sectionKey The identifier of the configuration section to reset, or 'all'.
 * @param player Optional player entity requesting the configuration reset.
 * @returns An object indicating whether the reset succeeded and an accompanying user message.
 */
export async function resetConfigSection(
  sectionKey: string,
  player?: mc.Player,
): Promise<{ success: boolean; message: string }> {
  const { configResetRegistry, configResetCallbacks } = await import('@core/config/configurations.js');

  if (sectionKey === 'all') {
    const resetPromises: Promise<void>[] = [];
    if (isDefined(mainConfigManager)) {
      resetPromises.push(mainConfigManager.reset());
    }
    for (const config of Object.values(configResetRegistry)) {
      resetPromises.push(config.reset());
    }
    await Promise.all(resetPromises);
    notifyCallbacks();

    for (const key in configResetCallbacks) {
      const cb = configResetCallbacks[key];
      if (isDefined(cb)) {
        cb(player);
      }
    }
    for (const key in configResetRegistry) {
      const entry = configResetRegistry[key];
      if (isDefined(entry) && isDefined(entry.postResetCallback)) {
        entry.postResetCallback(player);
      }
    }

    return {
      success: true,
      message: 'All configuration settings have been reset to default and systems reloaded.',
    };
  }

  if (isDefined(configResetRegistry[sectionKey])) {
    await configResetRegistry[sectionKey].reset();
    if (isDefined(configResetRegistry[sectionKey].postResetCallback)) {
      configResetRegistry[sectionKey].postResetCallback(player);
    }
    return { success: true, message: `${configResetRegistry[sectionKey].message} and reloaded.` };
  }

  try {
    const configRecord = defaultConfig as Record<string, unknown>;
    if (Object.prototype.hasOwnProperty.call(configRecord, sectionKey)) {
      if (!updateConfig(sectionKey, deepClone(configRecord[sectionKey]))) {
        return {
          success: false,
          message: `Failed to save reset for '${sectionKey}' configuration.`,
        };
      }

      if (isDefined(configResetCallbacks[sectionKey])) {
        configResetCallbacks[sectionKey](player);
        return {
          success: true,
          message: `The '${sectionKey}' configuration has been reset and the system reloaded.`,
        };
      }

      return { success: true, message: `The '${sectionKey}' configuration section has been reset to default.` };
    }
    return { success: false, message: `Configuration section '${sectionKey}' not found.` };
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    return { success: false, message: `Failed to reset configuration section. Error: ${errorMessage}` };
  }
}

export { type config as Config } from '../../config.js';
