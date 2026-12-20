import { getConfig, initializeConfigManager } from '@core/config/configManager.js';
import { dataManager, loadPersistentData, saveAllData } from '@core/data/dataManager.js';
import { initializeMigration } from '@core/data/migrationManager.js';
import { initializePlayerCache } from '@core/data/playerCache.js';
import { cleanupPlayerDataManager } from '@core/data/playerDataManager.js';
import { cleanupEventManager, initializeEventManager } from '@core/events/eventManager.js';
import { clearPlayerLeaveHandlers } from '@core/events/playerLeave.js';
import * as rankManager from '@core/permissions/rankManager.js';
import { type FeatureModule, featureRegistry } from '@core/services/featureRegistry.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import { escapeBedrockPercent, reinitializeOnlinePlayers } from '@core/utils/index.js';
import { errorLog, infoLog, setLogLevel } from '@core/utils/logger.js';
import { cleanupTimers } from '@core/utils/timerManager.js';
import { loadCommands } from '@features/commandIndex.js';
import { isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';

const addonVersion = typeof __VERSION__ !== 'undefined' ? __VERSION__ : '0.0.1'; // Current Addon Version
const loadedFeatureModules: { id: string; module: FeatureModule }[] = [];

// Load Commands immediately to register slash commands during startup
loadCommands().catch((error: unknown) => {
  errorLog(`[AddonExe] Failed to load commands: ${String(error)}`);
});

/** Initializes the addon. This function should be called once at startup. */
let percentPatchApplied = false;

function sanitizeChatMessage(message: string | mc.RawMessage): string | mc.RawMessage {
  if (typeof message === 'string') {
    return escapeBedrockPercent(message);
  }
  if (message !== null && typeof message === 'object') {
    const clone: mc.RawMessage = { ...message };
    if (typeof clone.text === 'string') {
      clone.text = escapeBedrockPercent(clone.text);
    }
    if (Array.isArray(clone.rawtext)) {
      clone.rawtext = clone.rawtext.map((part) => sanitizeChatMessage(part) as mc.RawMessage);
    }
    return clone;
  }
  return message;
}

/** Resets the Bedrock percent chat patch flag for isolated unit tests. */
export function _resetPercentPatchForTest(): void {
  percentPatchApplied = false;
}

function installBedrockPercentChatPatch(): void {
  // eslint-disable-next-line @typescript-eslint/unbound-method -- feature-detecting mock on world.sendMessage
  if (percentPatchApplied || 'mockImplementation' in mc.world.sendMessage) {
    return;
  }
  percentPatchApplied = true;
  try {
    // eslint-disable-next-line @typescript-eslint/unbound-method -- intentionally saving original prototype method for monkey-patch
    const origPlayerSend = mc.Player.prototype.sendMessage;
    if (typeof origPlayerSend === 'function') {
      mc.Player.prototype.sendMessage = function (message: Parameters<typeof origPlayerSend>[0]) {
        const safeMsg = Array.isArray(message)
          ? message.map((m) => (typeof m === 'string' ? escapeBedrockPercent(m) : sanitizeChatMessage(m)))
          : sanitizeChatMessage(message as string | mc.RawMessage);
        return origPlayerSend.call(this, safeMsg as Parameters<typeof origPlayerSend>[0]);
      };
    }
    const origWorldSend = mc.world.sendMessage.bind(mc.world);
    if (typeof origWorldSend === 'function') {
      mc.world.sendMessage = (message: Parameters<typeof origWorldSend>[0]) => {
        const safeMsg = Array.isArray(message)
          ? message.map((m) => (typeof m === 'string' ? escapeBedrockPercent(m) : sanitizeChatMessage(m)))
          : sanitizeChatMessage(message as string | mc.RawMessage);
        return origWorldSend(safeMsg as Parameters<typeof origWorldSend>[0]);
      };
    }
  } catch {
    // Ignore if prototype is frozen in mock runtime
  }
}

/** Initializes the addon subsystems, loads features in parallel, and initializes them in dependency order. */
export async function initializeAddon() {
  installBedrockPercentChatPatch();
  infoLog('[AddonExe] Initializing...');

  // Version Check & Migration Flag
  const newVersionStr = addonVersion;
  const lastVersionStr =
    (mc.world.getDynamicProperty('exe:version') as string | undefined) ??
    (mc.world.getDynamicProperty('exe:lastVersion') as string | undefined);

  let isMigration = true;
  if (isNonEmptyString(lastVersionStr)) {
    // Trigger migration if the version string changes at all (Major, Minor, or Patch)
    isMigration = lastVersionStr !== newVersionStr;
  }

  initializePlayerCache();

  await initializeConfigManager(isMigration);

  const config = getConfig();
  setLogLevel(config.logLevel);

  dataManager.initializeDataManager();
  loadPersistentData();
  await initializeMigration(newVersionStr);
  initializeManagers();

  loadedFeatureModules.length = 0;
  const loadResults = await Promise.allSettled(featureRegistry.map((feature) => feature.load()));

  for (let i = 0; i < featureRegistry.length; i++) {
    const feature = featureRegistry[i];
    const result = loadResults[i];
    if (!feature || !result) {
      continue;
    }
    if (result.status === 'rejected') {
      errorLog(`[FeatureRegistry] Failed to load feature '${feature.id}': ${String(result.reason)}`);
      continue;
    }
    const module = result.value;
    loadedFeatureModules.push({ id: feature.id, module });
    try {
      if (module.initialize) {
        await module.initialize(isMigration, feature.subfeatures);
      }
    } catch (error) {
      errorLog(`[FeatureRegistry] Failed to initialize feature '${feature.id}': ${String(error)}`);
    }
  }

  initializeEventManager();

  reinitializeOnlinePlayers();

  infoLog('[AddonExe] Addon initialized successfully.');
}

function initializeManagers() {
  rankManager.initialize();
}

export { updateAllPlayerRanks } from '@core/permissions/rankManager.js';

function cleanupAddon() {
  infoLog('[AddonExe] SCRIPT_UNLOAD detected. Cleaning up timers and events...');
  try {
    saveAllData({ log: true });
  } catch (error) {
    errorLog('[AddonExe] Failed to save data during cleanup:', error);
  }
  for (let i = loadedFeatureModules.length - 1; i >= 0; i--) {
    const entry = loadedFeatureModules[i];
    if (!entry) {
      continue;
    }
    try {
      entry.module.cleanup?.();
    } catch (error) {
      errorLog(`[FeatureRegistry] Failed to clean up feature '${entry.id}': ${String(error)}`);
    }
  }
  loadedFeatureModules.length = 0;
  cleanupPlayerDataManager();
  clearPlayerLeaveHandlers();
  cleanupEventManager();
  serviceLocator.clearServices();
  cleanupTimers();
  infoLog('[AddonExe] Cleanup complete. The script will now unload.');
}

mc.system.runTimeout(() => {
  void (async () => {
    try {
      await initializeAddon();
    } catch (error: unknown) {
      errorLog('[AddonExe] A critical error occurred during addon initialization:');
      if (error instanceof Error) {
        errorLog(`Message: ${error.message}`);
        if (error.stack !== undefined) {
          errorLog(`Stack: ${error.stack}`);
        }
      } else {
        errorLog(`Error: ${String(error)}`);
      }
      mc.world.sendMessage(
        '§l§c[AddonExe] A critical error occurred during startup. Please check the content log for details.',
      );
    }
  })();
}, 0);

mc.system.beforeEvents.shutdown.subscribe(() => {
  cleanupAddon();
});
