import type { CommandModule } from '@core/commands/commandManager.js';

import cmdQuests from '../quests/commands/quests.js';
import cmdGameplay from './gameplay.js';

/** Gameplay mechanics domain slash commands. */
export const gameplayCommands: CommandModule[] = [cmdGameplay, cmdQuests];
