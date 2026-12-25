import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { getGamesConfig } from '@core/config/configurations.js';
import { sendMessage } from '@core/utils/messaging.js';
import {
  ChannelGameType,
  getActiveChannelGame,
  startChannelGame,
  stopChannelGame,
} from '@features/games/channelGames/manager.js';

const validTypes = new Set<ChannelGameType>([
  'reaction',
  'trivia',
  'hangman',
  'wordchain',
  'reverse',
  'hilo',
  'dice',
  'oddoneout',
]);

interface ChannelGameArgs {
  action?: string;
}

const channelGameCommand: CustomCommand = {
  name: 'channelgame',
  description: 'Start, inspect, or stop a GameChat channel game.',
  category: 'Games',
  permissionNode: 'cmd.channelgame.mod',
  allowConsole: true,
  parameters: [{ name: 'action', type: 'string', optional: true }],
  execute: (executor: CommandExecutor, args: ChannelGameArgs) => {
    const action = (args.action ?? 'status').trim().toLowerCase();
    if (action === 'stop') {
      sendMessage(stopChannelGame() ? '§aStopped active channel game.' : '§eNo channel game running.', executor);
      return;
    }
    if (!getGamesConfig().enabled) {
      sendMessage('§cGames are currently disabled.', executor);
      return;
    }
    if (action === 'status') {
      const current = getActiveChannelGame();
      sendMessage(
        current
          ? `§6[ChannelGame] §eActive: §f${current.type} §7- ${current.prompt}`
          : '§7No channel game active. Types: reaction, trivia, hangman, wordchain, reverse, hilo, dice, oddoneout',
        executor,
      );
      return;
    }
    if (!validTypes.has(action as ChannelGameType)) {
      sendMessage(
        '§cUnknown game type. Valid: reaction, trivia, hangman, wordchain, reverse, hilo, dice, oddoneout',
        executor,
      );
      return;
    }
    startChannelGame(action as ChannelGameType);
    sendMessage(`§aStarted GameChat game: §f${action}`, executor);
  },
};

export default channelGameCommand;
