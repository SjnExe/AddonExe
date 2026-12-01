import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { getConfig, updateMultipleConfig } from '@core/config/configManager.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import { FlagLog, getFlagLogs, getPunishmentLogs, PunishmentLog } from '@features/anticheat/logManager.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { ActionFormResponse } from '@minecraft/server-ui';
import { ActionFormBuilder } from '@ui/builders/actionFormBuilder.js';
import { CustomFormBuilder } from '@ui/builders/customFormBuilder.js';

interface ChatLog {
  timestamp: number;
  playerName: string;
  message: string;
  rank?: string;
}

interface ChatLogService {
  getAvailableDates: () => string[];
  getChatLogs: (date?: string) => ChatLog[];
}

const logsCommand: CustomCommand = {
  name: 'logs',
  description: 'View punishment, anticheat, and chat logs.',
  category: 'Moderation',
  permissionNode: 'cmd.logs.admin', // Admin only
  execute: async (executor: CommandExecutor) => {
    if (!(executor instanceof mc.Player)) {
      return;
    }
    await showLogsMenu(executor);
  },
};

async function showLogsMenu(player: mc.Player) {
  const form = new ActionFormBuilder()
    .title('Logs Menu')
    .button('Punishment Logs', 'textures/ui/hammer_l')
    .button('Anti-Cheat Flags', 'textures/items/diamond_sword')
    .button('Chat Logs', 'textures/ui/message')
    .button('Settings', 'textures/ui/settings_glyph_color_2x');

  const response = await form.show(player, { wait: true });
  if (!isDefined(response) || response.canceled) {
    return;
  }

  const selection = (response as ActionFormResponse).selection;
  if (selection === 0) {
    await showPunishmentFilter(player);
  }
  if (selection === 1) {
    await showFlagFilter(player);
  }
  if (selection === 2) {
    await showChatFilter(player);
  }
  if (selection === 3) {
    await showLogSettings(player);
  }
}

// --- Punishments ---

async function showPunishmentFilter(player: mc.Player) {
  const types = ['All', 'Ban', 'Mute', 'Kick', 'Warn'];
  const form = new CustomFormBuilder<{ playerName: string; type: string }>('Filter Punishments')
    .textField('playerName', 'Player Name (Optional)', 'Search...')
    .dropdown('type', 'Type', types, 0)
    .submitButton('Filter');

  const res = await form.show(player);
  if (!res) {
    return showLogsMenu(player);
  }

  const nameQuery = res.playerName ?? '';
  const selectedType = res.type;
  const typeFilter = !selectedType || selectedType === 'All' ? undefined : selectedType.toLowerCase();

  await showPunishmentLogs(player, 1, nameQuery, typeFilter);
}

interface PaginatedLogOptions<T> {
  logs: T[];
  titlePrefix: string;
  emptyBody: string;
  detailTitle: string;
  formatButton: (log: T) => string;
  formatDetail: (log: T) => string;
  onBackToFilter: () => Promise<void>;
}

async function showPaginatedLogs<T>(player: mc.Player, options: PaginatedLogOptions<T>, initialPage = 1) {
  const perPage = 10;
  const maxPage = Math.ceil(options.logs.length / perPage) || 1;
  let page = Math.max(1, Math.min(initialPage, maxPage));

  while (true) {
    const form = new ActionFormBuilder().title(`${options.titlePrefix} (${page}/${maxPage})`);
    const slice = options.logs.slice((page - 1) * perPage, page * perPage);

    if (slice.length === 0) {
      form.body(options.emptyBody);
    } else {
      for (const log of slice) {
        form.button(options.formatButton(log));
      }
    }

    const hasPrev = page > 1;
    const hasNext = page < maxPage;
    if (hasPrev) {
      form.button('Previous');
    }
    if (hasNext) {
      form.button('Next');
    }
    form.button('Back to Filter');

    const response = await form.show(player, { wait: true });
    if (!isDefined(response) || response.canceled) {
      return showLogsMenu(player);
    }

    const selection = (response as ActionFormResponse).selection;
    if (!isDefined(selection)) {
      return;
    }

    if (selection < slice.length) {
      const log = slice[selection];
      if (!isDefined(log)) {
        return;
      }
      const detailForm = new ActionFormBuilder()
        .title(options.detailTitle)
        .body(options.formatDetail(log))
        .button('Back');
      await detailForm.show(player, { wait: true });
      continue;
    }

    let index = slice.length;
    if (hasPrev) {
      if (selection === index) {
        page--;
        continue;
      }
      index++;
    }
    if (hasNext && selection === index) {
      page++;
      continue;
    }

    return options.onBackToFilter();
  }
}

async function showPunishmentLogs(player: mc.Player, page: number, nameQuery?: string, typeFilter?: string) {
  let logs = getPunishmentLogs().toSorted((a: PunishmentLog, b: PunishmentLog) => b.timestamp - a.timestamp);

  // Filtering
  if (isNonEmptyString(nameQuery)) {
    const q = nameQuery.toLowerCase();
    logs = logs.filter((l) => l.playerName.toLowerCase().includes(q));
  }
  if (isNonEmptyString(typeFilter)) {
    logs = logs.filter((l) => l.type.toLowerCase() === typeFilter);
  }

  await showPaginatedLogs(
    player,
    {
      logs,
      titlePrefix: 'Punishments',
      emptyBody: 'No logs match your criteria.',
      detailTitle: 'Log Detail',
      formatButton: (log) => `${log.playerName} - ${log.type}\n${new Date(log.timestamp).toLocaleString()}`,
      formatDetail: (log) =>
        `Player: ${log.playerName}\nType: ${log.type}\nReason: ${log.reason}\nAdmin: ${log.adminName}\nDate: ${new Date(log.timestamp).toLocaleString()}\nDuration: ${(isNonEmptyString(log.duration) ? log.duration : undefined) ?? 'N/A'}`,
      onBackToFilter: () => showPunishmentFilter(player),
    },
    page,
  );
}

// --- Flags ---

async function showFlagFilter(player: mc.Player) {
  const form = new CustomFormBuilder<{ playerName: string }>('Filter Flags')
    .textField('playerName', 'Player Name (Optional)', 'Search...')
    .submitButton('Filter');

  const res = await form.show(player);
  if (!res) {
    return showLogsMenu(player);
  }

  await showFlagLogs(player, 1, res.playerName ?? '');
}

async function showFlagLogs(player: mc.Player, page: number, nameQuery?: string) {
  let logs = getFlagLogs().toSorted((a: FlagLog, b: FlagLog) => b.timestamp - a.timestamp);

  if (isNonEmptyString(nameQuery)) {
    const q = nameQuery.toLowerCase();
    logs = logs.filter((l) => l.playerName.toLowerCase().includes(q));
  }

  await showPaginatedLogs(
    player,
    {
      logs,
      titlePrefix: 'Flag Logs',
      emptyBody: 'No logs match your criteria.',
      detailTitle: 'Flag Detail',
      formatButton: (log) =>
        `${log.playerName} - ${log.checkName} (VL: ${log.vl})\n${new Date(log.timestamp).toLocaleTimeString()}`,
      formatDetail: (log) =>
        `Player: ${log.playerName}\nCheck: ${log.checkName}\nVL: ${log.vl}\nDetails: ${log.details}\nTime: ${new Date(log.timestamp).toLocaleString()}`,
      onBackToFilter: () => showFlagFilter(player),
    },
    page,
  );
}

// --- Chat ---

export async function showChatFilter(player: mc.Player) {
  const chatLogService = serviceLocator.getService<ChatLogService>('moderation.chatLogs');
  if (!chatLogService) {
    player.sendMessage('§cChat logging service is not available.');
    return showLogsMenu(player);
  }

  const dates = chatLogService.getAvailableDates();
  if (dates.length === 0) {
    player.sendMessage('§cNo chat logs available.');
    return showLogsMenu(player);
  }

  const form = new CustomFormBuilder<{ date: string; playerName: string; keyword: string }>('Filter Chat')
    .dropdown('date', 'Date', dates, 0)
    .textField('playerName', 'Player Name (Optional)', 'Search...')
    .textField('keyword', 'Keyword (Optional)', 'Search message...')
    .submitButton('Filter');

  const res = await form.show(player);
  if (!res) {
    return showLogsMenu(player);
  }

  const date = res.date;
  if (!isNonEmptyString(date)) {
    return;
  }

  await showChatLogs(player, 1, date, res.playerName ?? '', res.keyword ?? '');
}

async function showChatLogs(player: mc.Player, page: number, date: string, nameQuery?: string, keyword?: string) {
  const chatLogService = serviceLocator.getService<ChatLogService>('moderation.chatLogs');
  if (!chatLogService) {
    return showLogsMenu(player);
  }

  let logs = chatLogService.getChatLogs(date).toSorted((a: ChatLog, b: ChatLog) => b.timestamp - a.timestamp);

  if (isNonEmptyString(nameQuery)) {
    const q = nameQuery.toLowerCase();
    logs = logs.filter((l) => l.playerName.toLowerCase().includes(q));
  }
  if (isNonEmptyString(keyword)) {
    const k = keyword.toLowerCase();
    logs = logs.filter((l) => l.message.toLowerCase().includes(k));
  }

  await showPaginatedLogs(
    player,
    {
      logs,
      titlePrefix: `Chat: ${date}`,
      emptyBody: 'No chat logs match your criteria.',
      detailTitle: 'Chat Detail',
      formatButton: (log) => {
        const msg = log.message.length > 20 ? log.message.slice(0, 20) + '...' : log.message;
        return `${log.playerName}: ${msg}\n${new Date(log.timestamp).toLocaleTimeString()}`;
      },
      formatDetail: (log) =>
        `Player: ${log.playerName}\nRank: ${(isNonEmptyString(log.rank) ? log.rank : undefined) ?? 'Default'}\nTime: ${new Date(log.timestamp).toLocaleString()}\n\nMessage:\n${log.message}`,
      onBackToFilter: () => showChatFilter(player),
    },
    page,
  );
}

async function showLogSettings(player: mc.Player) {
  const config = getConfig();
  const chatConfig = config.chat;

  const form = new CustomFormBuilder<{ loggingEnabled: boolean; logExpirationDays: string }>('Log Settings')
    .toggle('loggingEnabled', 'Enable Chat Logging', chatConfig.loggingEnabled)
    .textField('logExpirationDays', 'Chat Log Expiration (Days)', '7', String(chatConfig.logExpirationDays))
    .submitButton('Save Settings');

  const res = await form.show(player);
  if (!res) {
    return showLogsMenu(player);
  }

  const enabled = res.loggingEnabled;
  const daysStr = res.logExpirationDays;

  let days = Number.parseInt(daysStr, 10);
  if (Number.isNaN(days) || days < 1) {
    days = 1;
  }

  updateMultipleConfig({
    'chat.loggingEnabled': enabled,
    'chat.logExpirationDays': days,
  });

  player.sendMessage('§aLog settings updated.');
  return showLogsMenu(player);
}

export default logsCommand;
