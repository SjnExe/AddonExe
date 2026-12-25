import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { incrementPlayerBalance } from '@core/data/playerDataManager.js';
import { sendMessage } from '@core/utils/messaging.js';
import {
  claimQuestReward,
  getPlayerQuestStatuses,
  getQuestsConfig,
  unclaimQuestReward,
} from '@features/gameplay/quests/manager.js';
import { isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';

interface QuestsArgs {
  action?: string;
  questId?: string;
}

const questsCommand: CustomCommand = {
  name: 'quests',
  description: 'View or claim configurable daily, weekly, and one-time quests.',
  category: 'Gameplay',
  permissionNode: 'cmd.quests.member',
  allowConsole: false,
  parameters: [
    { name: 'action', type: 'string', optional: true },
    { name: 'questId', type: 'string', optional: true },
  ],
  execute: (executor: CommandExecutor, args: QuestsArgs) => {
    if (!(executor instanceof mc.Player) || !executor.isValid) {
      return;
    }
    if (!getQuestsConfig().enabled) {
      sendMessage('§cQuests and achievements are currently disabled.', executor);
      return;
    }

    const action = (args.action ?? 'list').trim().toLowerCase();
    if (action === 'claim') {
      const questId = args.questId?.trim() ?? '';
      if (!isNonEmptyString(questId)) {
        sendMessage('§cUsage: /quests claim <questId>', executor);
        return;
      }
      const result = claimQuestReward(executor.id, questId);
      if (!result.ok) {
        sendMessage(`§c${result.error ?? 'Could not claim quest.'}`, executor);
        return;
      }
      const reward = result.rewardMoney ?? 0;
      if (reward > 0) {
        const credited = incrementPlayerBalance(executor.id, reward);
        if (!credited) {
          const rolledBack = unclaimQuestReward(executor.id, questId);
          sendMessage(
            rolledBack
              ? `§cFailed to credit reward for quest §b${questId}§c. Please try again later.`
              : `§cFailed to credit reward for quest §b${questId}§c and rollback save is pending retry.`,
            executor,
          );
          return;
        }
      }
      sendMessage(`§aClaimed quest §b${questId}§a reward: §e${reward}`, executor);
      return;
    }

    const statuses = getPlayerQuestStatuses(executor.id);
    if (statuses.length === 0) {
      sendMessage('§eNo quests configured.', executor);
      return;
    }
    const lines = ['§6[Quests & Achievements]§r'];
    for (const { definition, status } of statuses) {
      const tag = status.claimed ? '§8[CLAIMED]' : status.completed ? '§a[READY]' : '§7[IN PROGRESS]';
      lines.push(
        `${tag} §f${definition.name} §7(${definition.scope}) §b${status.progress}/${definition.target} §7Reward: §e${definition.rewardMoney} §7ID: ${definition.id}`,
      );
    }
    sendMessage(lines.join('\n'), executor);
  },
};

export default questsCommand;
