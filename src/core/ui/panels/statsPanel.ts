import { getPlayerNameById, loadPlayerData, setPlayerBalance, updatePlayerData } from '@core/data/playerDataManager.js';
import { showPanel } from '@core/ui/uiManager.js';
import { formatCurrency } from '@core/utils/economy.js';
import * as mc from '@minecraft/server';
import { ActionFormBuilder } from '@ui/builders/actionFormBuilder.js';
import { CustomFormBuilder } from '@ui/builders/customFormBuilder.js';

export async function showStatsPanel(player: mc.Player, targetPlayerId: string): Promise<void> {
  const targetName = getPlayerNameById(targetPlayerId) || targetPlayerId;
  const form = new ActionFormBuilder().title(`Stats: ${targetName}`);

  const targetData = loadPlayerData(targetPlayerId);
  if (!targetData) {
    player.sendMessage(`§cCannot manage stats. Player data not found.`);
    return showPanel(player, 'playerActionsPanel', { targetPlayerId });
  }

  form.button(`Edit Kills\n§7Current: ${targetData.kills}`, 'textures/items/iron_sword', async () => {
    await editStat(player, targetPlayerId, 'kills', targetData.kills);
  });

  form.button(`Edit Deaths\n§7Current: ${targetData.deaths}`, 'textures/items/mourner_pottery_sherd', async () => {
    await editStat(player, targetPlayerId, 'deaths', targetData.deaths);
  });

  form.button(
    `Edit Kill Streak\n§7Current: ${targetData.killStreak ?? 0}`,
    'textures/items/diamond_sword',
    async () => {
      await editStat(player, targetPlayerId, 'killStreak', targetData.killStreak ?? 0);
    },
  );

  form.button(
    `Edit Playtime\n§7Current: ${Math.floor(targetData.totalPlayTime / 60000)} mins`,
    'textures/items/clock_item',
    async () => {
      await editStat(player, targetPlayerId, 'playtime', Math.floor(targetData.totalPlayTime / 60000));
    },
  );

  form.button(`Edit Balance\n§7Current: ${formatCurrency(targetData.balance)}`, 'textures/items/emerald', async () => {
    await editStat(player, targetPlayerId, 'balance', targetData.balance);
  });

  form.addBackButton(async () => {
    await showPanel(player, 'playerActionsPanel', { targetPlayerId });
  });

  await form.show(player);
}

async function editStat(
  player: mc.Player,
  targetPlayerId: string,
  statType: 'kills' | 'deaths' | 'killStreak' | 'playtime' | 'balance',
  currentValue: number,
): Promise<void> {
  const targetName = getPlayerNameById(targetPlayerId) || targetPlayerId;

  const form = new CustomFormBuilder<{ newValue: string }>(`Edit ${statType}`)
    .textField(
      'newValue',
      `Enter new value for ${targetName}'s ${statType}:`,
      String(currentValue),
      String(currentValue),
    )
    .submitButton('Save');

  const res = await form.show(player);
  if (player.isValid === false) {
    return;
  }
  if (!res) {
    return showStatsPanel(player, targetPlayerId);
  }

  const trimmed = res.newValue.trim();
  const newValue = Number(trimmed);
  if (trimmed.length === 0 || !Number.isFinite(newValue) || newValue < 0) {
    player.sendMessage(`§cInvalid amount. Must be a positive number.`);
    return showStatsPanel(player, targetPlayerId);
  }

  if (statType === 'balance') {
    setPlayerBalance(targetPlayerId, newValue);
  } else {
    updatePlayerData(targetPlayerId, (d) => {
      if (statType === 'playtime') {
        d.totalPlayTime = Math.floor(newValue) * 60000;
      } else {
        d[statType] = Math.floor(newValue);
      }
    });
  }
  player.sendMessage(`§aSuccessfully updated ${targetName}'s ${statType} to ${newValue}.`);

  await showStatsPanel(player, targetPlayerId);
}
