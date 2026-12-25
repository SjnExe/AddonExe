import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { getGamesConfig } from '@core/config/configurations.js';
import { sendMessage } from '@core/utils/messaging.js';
import { getGameLeaderboard } from '@features/games/leaderboard/manager.js';
import { isNonEmptyString } from '@lib/guards.js';

interface GameTopArgs {
  game?: string;
}

const gametopCommand: CustomCommand = {
  name: 'gametop',
  description: 'Shows the cross-game or per-game leaderboard.',
  category: 'Games',
  permissionNode: 'cmd.gametop.member',
  allowConsole: true,
  parameters: [{ name: 'game', type: 'string', optional: true }],
  execute: (executor: CommandExecutor, args: GameTopArgs) => {
    if (!getGamesConfig().enabled) {
      sendMessage('§cGames are currently disabled.', executor);
      return;
    }
    const gameFilter = args.game?.trim() || undefined;
    const rows = getGameLeaderboard(gameFilter, 10);
    if (rows.length === 0) {
      sendMessage('§eNo game leaderboard entries yet.', executor);
      return;
    }
    const header = isNonEmptyString(gameFilter) ? `§6[GameTop: ${gameFilter}]§r` : '§6[GameTop: All Games]§r';
    const lines = [header];
    rows.forEach((entry, index) => {
      lines.push(
        `§7#${index + 1} §f${entry.playerName} §7- Pts: §e${entry.points} §7W: §a${entry.wins} §7L: §c${entry.losses}`,
      );
    });
    sendMessage(lines.join('\n'), executor);
  },
};

export default gametopCommand;
