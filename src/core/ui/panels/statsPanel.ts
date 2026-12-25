import { getPlayerNameById, loadPlayerData, setPlayerBalance, updatePlayerData } from '@core/data/playerDataManager.js';
import { showPanel } from '@core/ui/uiManager.js';
import * as mc from '@minecraft/server';
import { CustomForm, ObservableString } from '@minecraft/server-ui';

/** Navigation options for the staff player statistics editor. */
export interface StatsPanelOptions {
  /** Custom callback executed when the Back button is pressed. */
  onBack?: () => Promise<void>;
}

/**
 * Parses a non-negative finite number string.
 *
 * @param raw Raw user input text.
 * @returns Parsed number, or undefined if invalid.
 */
function parseNonNegativeNumber(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return value;
}

/**
 * Displays a unified reactive CustomForm editor for modifying a player's combat, playtime, and balance stats.
 *
 * @param player Staff player editing stats.
 * @param targetPlayerId Target player's unique identifier.
 * @param options Optional navigation context preserving the originating panel.
 */
export async function showStatsPanel(
  player: mc.Player,
  targetPlayerId: string,
  options?: StatsPanelOptions,
): Promise<void> {
  const targetName = getPlayerNameById(targetPlayerId) || targetPlayerId;
  const goBack = async (): Promise<void> => {
    if (!player.isValid) {
      return;
    }
    if (options?.onBack) {
      await options.onBack();
      return;
    }
    await showPanel(player, 'playerActionsPanel', { targetPlayerId });
  };

  const targetData = loadPlayerData(targetPlayerId);
  if (!targetData) {
    player.sendMessage('§cCannot manage stats. Player data not found.');
    await goBack();
    return;
  }

  const killsObs = new ObservableString(String(targetData.kills), { clientWritable: true });
  const deathsObs = new ObservableString(String(targetData.deaths), { clientWritable: true });
  const streakObs = new ObservableString(String(targetData.killStreak ?? 0), { clientWritable: true });
  const playtimeObs = new ObservableString(String(Math.floor(targetData.totalPlayTime / 60000)), {
    clientWritable: true,
  });
  const balanceObs = new ObservableString(String(targetData.balance), { clientWritable: true });
  const statusObs = new ObservableString('');

  let returnToParent = false;

  const form = new CustomForm(player, `§l§bStats: ${targetName}`, { topCloseButtonVisible: true });
  form
    .header('§l§6Combat & Activity')
    .textField('Kills', killsObs, { description: 'Total player kills' })
    .textField('Deaths', deathsObs, { description: 'Total player deaths' })
    .textField('Kill Streak', streakObs, { description: 'Current kill streak' })
    .textField('Playtime (minutes)', playtimeObs, { description: 'Total playtime in whole minutes' })
    .divider()
    .header('§l§aEconomy')
    .textField('Balance', balanceObs, { description: 'Wallet balance' })
    .label(statusObs)
    .button('§l§aSave Changes', () => {
      const kills = parseNonNegativeNumber(killsObs.getData());
      const deaths = parseNonNegativeNumber(deathsObs.getData());
      const killStreak = parseNonNegativeNumber(streakObs.getData());
      const playtimeMins = parseNonNegativeNumber(playtimeObs.getData());
      const balance = parseNonNegativeNumber(balanceObs.getData());

      if (
        kills === undefined ||
        deaths === undefined ||
        killStreak === undefined ||
        playtimeMins === undefined ||
        balance === undefined
      ) {
        statusObs.setData('§cAll fields must be valid non-negative numbers.');
        return;
      }

      setPlayerBalance(targetPlayerId, balance);
      updatePlayerData(targetPlayerId, (d) => {
        d.kills = Math.floor(kills);
        d.deaths = Math.floor(deaths);
        d.killStreak = Math.floor(killStreak);
        d.totalPlayTime = Math.floor(playtimeMins) * 60000;
      });
      player.sendMessage(`§aUpdated stats for ${targetName}.`);
      returnToParent = true;
      try {
        form.close();
      } catch {
        // Ignore if already closed
      }
    })
    .button('§cBack', () => {
      returnToParent = true;
      try {
        form.close();
      } catch {
        // Ignore if already closed
      }
    })
    .closeButton();

  await form.show();

  if (returnToParent && player.isValid) {
    await goBack();
  }
}
