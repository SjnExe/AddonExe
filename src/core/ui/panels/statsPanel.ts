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

  const initialKills = Math.floor(targetData.kills);
  const initialDeaths = Math.floor(targetData.deaths);
  const initialKillStreak = Math.floor(targetData.killStreak ?? 0);
  const initialPlaytimeMs = targetData.totalPlayTime;
  const initialPlaytimeMins = Math.floor(initialPlaytimeMs / 60000);
  const initialBalance = targetData.balance;

  const killsObs = new ObservableString(String(initialKills), { clientWritable: true });
  const deathsObs = new ObservableString(String(initialDeaths), { clientWritable: true });
  const streakObs = new ObservableString(String(initialKillStreak), { clientWritable: true });
  const playtimeObs = new ObservableString(String(initialPlaytimeMins), { clientWritable: true });
  const balanceObs = new ObservableString(String(initialBalance), { clientWritable: true });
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

      const nextKills = Math.floor(kills);
      const nextDeaths = Math.floor(deaths);
      const nextKillStreak = Math.floor(killStreak);
      const nextPlaytimeMins = Math.floor(playtimeMins);

      const killsChanged = nextKills !== initialKills;
      const deathsChanged = nextDeaths !== initialDeaths;
      const streakChanged = nextKillStreak !== initialKillStreak;
      const playtimeChanged = nextPlaytimeMins !== initialPlaytimeMins;
      const balanceChanged = balance !== initialBalance;

      if (!killsChanged && !deathsChanged && !streakChanged && !playtimeChanged && !balanceChanged) {
        returnToParent = true;
        try {
          form.close();
        } catch {
          // Ignore if already closed
        }
        return;
      }

      const latestData = loadPlayerData(targetPlayerId);
      if (!latestData) {
        statusObs.setData('§cPlayer data is no longer available.');
        return;
      }

      const conflicts: string[] = [];
      if (killsChanged && Math.floor(latestData.kills) !== initialKills) {
        conflicts.push('Kills');
      }
      if (deathsChanged && Math.floor(latestData.deaths) !== initialDeaths) {
        conflicts.push('Deaths');
      }
      if (streakChanged && Math.floor(latestData.killStreak ?? 0) !== initialKillStreak) {
        conflicts.push('Kill Streak');
      }
      if (playtimeChanged && latestData.totalPlayTime !== initialPlaytimeMs) {
        conflicts.push('Playtime');
      }
      if (balanceChanged && latestData.balance !== initialBalance) {
        conflicts.push('Balance');
      }

      if (conflicts.length > 0) {
        statusObs.setData(`§cChanged concurrently: ${conflicts.join(', ')}. Reopen to refresh.`);
        return;
      }

      if (balanceChanged) {
        setPlayerBalance(targetPlayerId, balance);
      }
      if (killsChanged || deathsChanged || streakChanged || playtimeChanged) {
        updatePlayerData(targetPlayerId, (d) => {
          if (killsChanged) {
            d.kills = nextKills;
          }
          if (deathsChanged) {
            d.deaths = nextDeaths;
          }
          if (streakChanged) {
            d.killStreak = nextKillStreak;
          }
          if (playtimeChanged) {
            d.totalPlayTime = nextPlaytimeMins * 60000;
          }
        });
      }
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
