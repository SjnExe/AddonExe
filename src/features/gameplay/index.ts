import { getConfig } from '@core/config/configManager.js';
import { registerConfigReset, resetGameplayConfig } from '@core/config/configurations.js';

import { initializeGameplayMechanics, syncGameplayGamerules } from './manager.js';
import { flushQuestState, loadQuestState, setQuestsConfig } from './quests/manager.js';

/** Initializes the gameplay mechanics system (knockback scaling, fall damage prevention, keepInventory, void rescue). */
export function initialize(): void {
  initializeGameplayMechanics();
  const questsCfg = getConfig().quests;
  if (questsCfg) {
    setQuestsConfig(questsCfg);
  }
  loadQuestState();

  registerConfigReset('gameplay', {
    reset: resetGameplayConfig,
    message: 'The Gameplay configuration section has been reset to default.',
    postResetCallback: () => {
      syncGameplayGamerules();
    },
  });
}

/** Flushes pending quest persistence writes on shutdown. */
export function cleanup(): void {
  flushQuestState();
}
