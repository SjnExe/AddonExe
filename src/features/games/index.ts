import { getGamesConfig } from '@core/config/configurations.js';
import { registerPlayerLeaveHandler } from '@core/events/playerLeave.js';
import { forfeitBlackjackSession } from '@features/games/blackjack/manager.js';
import { handleChannelGameMessage } from '@features/games/channelGames/manager.js';
import { initializeCodebreaker } from '@features/games/codebreaker/manager.js';
import { initializeCoinFlip } from '@features/games/coinflip/manager.js';
import { initializeConnect4 } from '@features/games/connect4/manager.js';
import { leaveGameChatChannel, registerChannelGameChatInterceptor } from '@features/games/gameChat/manager.js';
import { loadGameLeaderboard } from '@features/games/leaderboard/manager.js';
import { initializeMatchmaking } from '@features/games/matchmakingManager.js';
import { initializeMinesweeper } from '@features/games/minesweeper/manager.js';
import { leavePhysicalEvent, loadPhysicalEvents } from '@features/games/physicalEvents/manager.js';
import { initializeRps } from '@features/games/rps/manager.js';
import { initializeStaffRounds } from '@features/games/staffRounds/manager.js';
import { initializeTicTacToe } from '@features/games/tictactoe/manager.js';
import { clearPlayerWordleConfirmation } from '@features/games/wordle/commands/guess.js';
import { initializeWordleMultiplayer } from '@features/games/wordle/manager.js';

/**
 * Initializes mini-game managers, matchmaking, config resets, and player leave cleanup.
 *
 * @param _isMigration Whether initialization runs during a version migration.
 */
export async function initialize(_isMigration: boolean): Promise<void> {
  const { resetGamesConfig, registerConfigReset, resetWordleConfig } = await import('@core/config/configurations.js');
  registerConfigReset('games', {
    reset: resetGamesConfig,
    message: 'The games configuration section has been reset to default.',
  });

  registerConfigReset('wordle', {
    reset: resetWordleConfig,
    message: 'The wordle configuration section has been reset to default.',
  });

  initializeMatchmaking();
  initializeCoinFlip();
  initializeConnect4();
  initializeCodebreaker();
  initializeStaffRounds();
  initializeTicTacToe();
  initializeRps();
  initializeMinesweeper();
  initializeWordleMultiplayer();
  loadGameLeaderboard();
  loadPhysicalEvents();
  registerChannelGameChatInterceptor((player, text) =>
    getGamesConfig().enabled ? handleChannelGameMessage(player.id, player.name, text) : false,
  );

  registerPlayerLeaveHandler((playerId) => {
    leaveGameChatChannel(playerId);
    clearPlayerWordleConfirmation(playerId);
    forfeitBlackjackSession(playerId);
    leavePhysicalEvent(playerId);
  });
}
