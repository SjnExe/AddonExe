import { getPlayerFromCache } from '@core/data/playerCache.js';
import { getPlayerIdByName } from '@core/data/playerDataManager.js';
import { getIdTimestamp, kickPlayer, sanitizeString } from '@core/utils/index.js';
import { getFlagLogs, getPunishmentLogs } from '@features/anticheat/logManager.js';
import * as punishmentManager from '@features/moderation/punishmentManager.js';
import * as reportManager from '@features/moderation/reportManager.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { ActionFormBuilder } from '@ui/builders/actionFormBuilder.js';
import { CustomFormBuilder } from '@ui/builders/customFormBuilder.js';

export async function showReportListPanel(player: mc.Player, page: number = 1): Promise<void> {
  const form = new ActionFormBuilder().title('Active Reports');

  const reports = reportManager
    .getAllReports()
    .filter((r) => r.status === 'open' || r.status === 'assigned')
    .toSorted((a, b) => getIdTimestamp(a.id) - getIdTimestamp(b.id));

  form.addPaginatedButtons(
    reports,
    page,
    (report, formBuilder) => {
      const statusColor = report.status === 'assigned' ? '§6' : '§4';
      formBuilder.button(
        `[${statusColor}${report.status.toUpperCase()}§r] ${report.reportedPlayerName}\n§8Reported by: ${report.reporterName}`,
        undefined, // No icon for now, could use a warning icon
        async () => {
          await showReportActionsPanel(player, report.id);
        },
      );
    },
    async (newPage) => {
      await showReportListPanel(player, newPage);
    },
  );

  form.addBackButton(async () => {
    const { showStaffDashboardPanel } = await import('@core/ui/panels/adminPanel.js');
    await showStaffDashboardPanel(player);
  });

  await form.show(player);
}

export async function showReportActionsPanel(player: mc.Player, reportId: string): Promise<void> {
  const targetReport = reportManager.getAllReports().find((r) => r.id === reportId);
  if (!isDefined(targetReport)) {
    player.sendMessage('§cReport not found.');
    await showReportListPanel(player, 1);
    return;
  }

  const bodyText = [
    `§8Report ID: §6${String(targetReport.id)}`,
    `§8Reported Player: §6${targetReport.reportedPlayerName}`,
    `§8Reporter: §6${targetReport.reporterName}`,
    `§8Reason: §6${targetReport.reason}`,
    `§8Status: §6${targetReport.status}`,
    `§8Date: §6${new Date(getIdTimestamp(targetReport.id)).toLocaleString()}`,
  ].join('\n');

  const form = new ActionFormBuilder().title('Report Details').body(bodyText);

  form.button('Assign To Me', 'textures/ui/color_plus', async () => {
    reportManager.assignReport(reportId, player.id);
    player.sendMessage('§2Report assigned to you.');
    await showReportActionsPanel(player, reportId);
  });

  form.button('Manage Player', 'textures/ui/op', async () => {
    const { showPlayerActionsPanel } = await import('@core/ui/panels/playerPanel.js');
    await showPlayerActionsPanel(player, targetReport.reportedPlayerId, targetReport.reportedPlayerName);
  });

  form.button('Resolve', 'textures/ui/realms_green_check', async () => {
    reportManager.resolveReport(reportId);
    player.sendMessage('§2Report marked as resolved.');
    await showReportListPanel(player, 1);
  });

  form.button('Clear', 'textures/ui/trash', async () => {
    reportManager.clearReport(reportId);
    player.sendMessage('§2Report cleared.');
    await showReportListPanel(player, 1);
  });

  form.addBackButton(async () => {
    await showReportListPanel(player, 1);
  });

  await form.show(player);
}

// These functions will replace the action registry entries for moderation actions.

/**
 * Opens the warn reason modal for a target player and issues the warning on submit.
 *
 * @param player Staff player issuing the warning.
 * @param targetPlayerId Target player's unique ID.
 */
export async function handleWarnPlayer(player: mc.Player, targetPlayerId: string): Promise<void> {
  const target = getPlayerFromCache(targetPlayerId);
  if (!isDefined(target)) {
    player.sendMessage('§4Player is offline.');
    return;
  }

  const form = new CustomFormBuilder<{ reasonRaw: string }>(`Warn ${target.name}`)
    .textField('reasonRaw', 'Warning Reason', 'Enter reason', 'Rule violation')
    .submitButton('Issue Warning');

  const res = await form.show(player);
  if (!player.isValid) {
    return;
  }
  if (!res) {
    return;
  }
  if (!target.isValid) {
    player.sendMessage('§4Player is offline.');
    return;
  }

  const reason = sanitizeString(res.reasonRaw, true);
  const { warnPlayer } = await import('@features/moderation/commands/warn.js');
  if (!player.isValid) {
    return;
  }
  if (!target.isValid) {
    player.sendMessage('§4Player is offline.');
    return;
  }
  warnPlayer(player, target, reason);
}

async function getTargetPlayerData(player: mc.Player, targetPlayerId: string) {
  const { getPlayer } = await import('@core/data/playerDataManager.js');
  if (!player.isValid) {
    return undefined;
  }
  const targetData = getPlayer(targetPlayerId);
  if (!isDefined(targetData)) {
    player.sendMessage('§4Player data not found.');
    return undefined;
  }
  return targetData;
}

/**
 * Displays the kick modal and kicks the target player if online.
 *
 * @param player Administrative player initiating the kick.
 * @param targetPlayerId Target player ID.
 */
export async function handleKickPlayer(player: mc.Player, targetPlayerId: string): Promise<void> {
  const targetData = await getTargetPlayerData(player, targetPlayerId);
  if (!isDefined(targetData)) {
    return;
  }

  const form = new CustomFormBuilder<{ reasonRaw: string }>(`Kick ${targetData.name}`)
    .textField('reasonRaw', 'Reason', 'Enter reason', 'Violation of rules')
    .submitButton('Kick');

  const res = await form.show(player);
  if (!res) {
    return;
  }

  const reason = sanitizeString(res.reasonRaw, true).replaceAll('"', "'");
  const target = getPlayerFromCache(targetPlayerId);
  if (isDefined(target)) {
    const kicked = kickPlayer(target.name, `§4You have been kicked.\nReason: ${reason}`);
    if (kicked) {
      player.sendMessage(`§2Kicked ${targetData.name}.`);
    } else {
      player.sendMessage(`§4Failed to kick ${targetData.name}.`);
    }
  } else {
    player.sendMessage('§4Player is offline.');
  }
}

/**
 * Displays the mute modal and applies a timed mute punishment.
 *
 * @param player Administrative player initiating the mute.
 * @param targetPlayerId Target player ID.
 */
export async function handleMutePlayer(player: mc.Player, targetPlayerId: string): Promise<void> {
  const targetData = await getTargetPlayerData(player, targetPlayerId);
  if (!isDefined(targetData)) {
    return;
  }

  const form = new CustomFormBuilder<{ durationStr: string; reasonRaw: string }>(`Mute ${targetData.name}`)
    .textField('durationStr', 'Duration (minutes)', 'e.g., 60', '60')
    .textField('reasonRaw', 'Reason', 'Enter reason', 'Spam/Toxicity')
    .submitButton('Mute');

  const res = await form.show(player);
  if (!res) {
    return;
  }

  const reason = sanitizeString(res.reasonRaw, true).replaceAll('"', "'");
  const durationMins = Number.parseInt(res.durationStr);

  if (Number.isNaN(durationMins) || durationMins <= 0) {
    player.sendMessage('§4Invalid duration.');
    return;
  }

  const expires = Date.now() + durationMins * 60 * 1000;

  punishmentManager.addPunishment(
    targetPlayerId,
    targetData.name,
    {
      type: 'mute',
      expires,
      reason,
    },
    player.name,
  );

  player.sendMessage(`§2Muted ${targetData.name} for ${durationMins} minutes.`);
  const target = getPlayerFromCache(targetPlayerId);
  if (target) {
    target.sendMessage(`§4You have been muted for ${durationMins} minutes. Reason: ${reason}`);
  }
}

export async function handleUnmutePlayer(player: mc.Player, targetPlayerId: string): Promise<void> {
  await Promise.resolve();
  const punishment = punishmentManager.getPunishment(targetPlayerId, 'mute');
  if (!isDefined(punishment)) {
    player.sendMessage('§4Player is not muted.');
    return;
  }

  punishmentManager.removePunishment(targetPlayerId, 'mute');
  player.sendMessage(`§2Unmuted player.`);

  const target = getPlayerFromCache(targetPlayerId);
  if (isDefined(target)) {
    target.sendMessage('§2You have been unmuted.');
  }
}

/**
 * Displays the ban modal and applies a temporary or permanent ban.
 *
 * @param player Administrative player initiating the ban.
 * @param targetPlayerId Target player ID.
 */
export async function handleBanPlayer(player: mc.Player, targetPlayerId: string): Promise<void> {
  const targetData = await getTargetPlayerData(player, targetPlayerId);
  if (!isDefined(targetData)) {
    return;
  }

  const form = new CustomFormBuilder<{ durationStr: string; reasonRaw: string }>(`Ban ${targetData.name}`)
    .textField('durationStr', 'Duration (hours, 0 = permanent)', 'e.g., 24', '0')
    .textField('reasonRaw', 'Reason', 'Enter reason', 'Violation of rules')
    .submitButton('Ban');

  const res = await form.show(player);
  if (!res) {
    return;
  }

  const reason = sanitizeString(res.reasonRaw, true).replaceAll('"', "'");
  const durationHours = Number.parseInt(res.durationStr);

  if (Number.isNaN(durationHours) || durationHours < 0) {
    player.sendMessage('§4Invalid duration.');
    return;
  }

  const expires = durationHours === 0 ? Infinity : Date.now() + durationHours * 60 * 60 * 1000;

  punishmentManager.addPunishment(
    targetPlayerId,
    targetData.name,
    {
      type: 'ban',
      expires,
      reason,
    },
    player.name,
  );

  const target = getPlayerFromCache(targetPlayerId);
  if (isDefined(target)) {
    const expiresText = expires === Infinity ? 'Permanent' : new Date(expires).toLocaleString();
    kickPlayer(target.name, `§4You have been banned.\nReason: ${reason}\nExpires: ${expiresText}`);
  }
  player.sendMessage(`§2Banned ${targetData.name}.`);
}

/**
 * Displays the report submission modal for a target player.
 *
 * @param player Player submitting the report.
 * @param targetPlayerId Target player ID.
 */
export async function handleReportPlayer(player: mc.Player, targetPlayerId: string): Promise<void> {
  const targetData = await getTargetPlayerData(player, targetPlayerId);
  if (!isDefined(targetData)) {
    return;
  }

  const form = new CustomFormBuilder<{ reasonRaw: string }>(`Report ${targetData.name}`)
    .textField('reasonRaw', 'Reason', 'Why are you reporting this player?', '')
    .submitButton('Submit Report');

  const res = await form.show(player);
  if (!res) {
    return;
  }

  if (!isNonEmptyString(res.reasonRaw)) {
    player.sendMessage('§4Reason is required.');
    return;
  }
  const reason = sanitizeString(res.reasonRaw, true);

  reportManager.createReport(player, targetPlayerId, targetData.name, reason);
  player.sendMessage('§2Report sent successfully. Admins have been notified.');
}

interface UnpunishFormOptions {
  type: 'ban' | 'mute';
  actionLabel: string;
  pastTense: string;
  adjective: string;
  buttonColor: string;
  buttonIcon: string;
  formatExpiry: (expires: number) => string;
  onUnpunish?: (playerId: string) => void;
  refresh: (player: mc.Player) => Promise<void>;
}

async function showUnpunishForm(player: mc.Player, options: UnpunishFormOptions): Promise<void> {
  const { getPlayerNameById, loadPlayerData } = await import('@core/data/playerDataManager.js');
  if (!player.isValid) {
    return;
  }
  const activeEntries = punishmentManager.getActivePunishmentsByType(options.type);

  const form = new ActionFormBuilder()
    .title(`${options.actionLabel} Player (${activeEntries.length} Active)`)
    .body(
      `Select a ${options.adjective} player below to ${options.actionLabel.toLowerCase()} immediately, or type a name manually:`,
    )
    .button(
      `§l§6Type Player Name Manually\n§r§7${options.actionLabel} by exact username`,
      'textures/ui/book_edit_default',
      async () => {
        const modal = new CustomFormBuilder<{ name: string }>(`${options.actionLabel} Player by Name`)
          .textField('name', 'Player Name (exact)', `Enter the name of the ${options.adjective} player`, '')
          .submitButton(options.actionLabel);
        const res = await modal.show(player);
        if (!player.isValid) {
          return;
        }
        if (res && isNonEmptyString(res.name.trim())) {
          const targetId = getPlayerIdByName(res.name.trim());
          if (isNonEmptyString(targetId)) {
            punishmentManager.removePunishment(targetId, options.type);
            options.onUnpunish?.(targetId);
            player.sendMessage(`§2${options.pastTense} ${res.name.trim()}.`);
          } else {
            player.sendMessage('§4Player not found in database.');
          }
        }
        await showModerationPanel(player);
      },
    );

  const permanentThreshold = Date.now() + 50 * 365 * 86_400_000;
  for (const entry of activeEntries) {
    const pName = getPlayerNameById(entry.playerId) ?? loadPlayerData(entry.playerId)?.name ?? entry.playerId;
    const expText =
      !Number.isFinite(entry.punishment.expires) ||
      entry.punishment.expires === Infinity ||
      entry.punishment.expires <= 0 ||
      entry.punishment.expires > permanentThreshold
        ? 'Permanent'
        : options.formatExpiry(entry.punishment.expires);
    const label =
      options.type === 'ban'
        ? `§l${options.buttonColor}${pName}§r §8(${expText})\n§7${entry.punishment.reason}`
        : `§l${options.buttonColor}${pName}§r §8(Until ${expText})\n§7${entry.punishment.reason}`;
    form.button(label, options.buttonIcon, async () => {
      punishmentManager.removePunishment(entry.playerId, options.type);
      options.onUnpunish?.(entry.playerId);
      player.sendMessage(`§2${options.pastTense} ${pName}.`);
      await options.refresh(player);
    });
  }

  form.addBackButton(async () => {
    await showModerationPanel(player);
  });

  await form.show(player);
}

/**
 * Displays the unban management form allowing administrators to unban players by selection or name.
 *
 * @param player The administrative player opening the unban menu.
 */
export async function handleUnbanForm(player: mc.Player): Promise<void> {
  await showUnpunishForm(player, {
    type: 'ban',
    actionLabel: 'Unban',
    pastTense: 'Unbanned',
    adjective: 'banned',
    buttonColor: '§c',
    buttonIcon: 'textures/ui/refresh_light',
    formatExpiry: (expires) => new Date(expires).toLocaleDateString(),
    refresh: handleUnbanForm,
  });
}

/**
 * Displays the unmute management form allowing administrators to unmute players by selection or name.
 *
 * @param player The administrative player opening the unmute menu.
 */
export async function handleUnmuteForm(player: mc.Player): Promise<void> {
  await showUnpunishForm(player, {
    type: 'mute',
    actionLabel: 'Unmute',
    pastTense: 'Unmuted',
    adjective: 'muted',
    buttonColor: '§e',
    buttonIcon: 'textures/ui/mute_off',
    formatExpiry: (expires) => new Date(expires).toLocaleTimeString(),
    onUnpunish: (playerId) => {
      const onlineTarget = getPlayerFromCache(playerId);
      if (isDefined(onlineTarget)) {
        onlineTarget.sendMessage('§2You have been unmuted.');
      }
    },
    refresh: handleUnmuteForm,
  });
}

export async function showPlayerModerationHistoryPanel(
  player: mc.Player,
  targetName: string,
  targetPlayerId?: string,
): Promise<void> {
  const query = targetName.trim().toLowerCase();
  const punishments = getPunishmentLogs()
    .filter((l) => l.playerName.toLowerCase() === query)
    .toSorted((a, b) => b.timestamp - a.timestamp);
  const flags = getFlagLogs()
    .filter((l) => l.playerName.toLowerCase() === query)
    .toSorted((a, b) => b.timestamp - a.timestamp);

  const activeBan = isNonEmptyString(targetPlayerId)
    ? punishmentManager.getPunishment(targetPlayerId, 'ban')
    : undefined;
  const activeMute = isNonEmptyString(targetPlayerId)
    ? punishmentManager.getPunishment(targetPlayerId, 'mute')
    : undefined;

  const lines: string[] = [
    `§7Target: §e${targetName}`,
    `§7Active Ban: ${activeBan ? `§cYES (${activeBan.reason})` : '§aNone'} §8| §7Active Mute: ${activeMute ? `§eYES (${activeMute.reason})` : '§aNone'}`,
    `§7Past Sanctions: §f${punishments.length} §8| §7Anti-Cheat Flags: §f${flags.length}`,
    '',
  ];

  if (punishments.length === 0 && flags.length === 0) {
    lines.push('§aNo recorded punishments or anti-cheat flags.');
  } else {
    for (const p of punishments.slice(0, 8)) {
      const dateStr = new Date(p.timestamp).toLocaleDateString();
      lines.push(`§c[${p.type.toUpperCase()}] §7(${dateStr}) by §f${p.adminName}§7: §e${p.reason}`);
    }
    for (const f of flags.slice(0, 6)) {
      const timeStr = new Date(f.timestamp).toLocaleTimeString();
      lines.push(`§d[FLAG: ${f.checkName} VL:${f.vl}] §7(${timeStr}): §f${f.details}`);
    }
  }

  const form = new ActionFormBuilder().grid(1).title(`History: ${targetName}`).body(lines.join('\n'));

  if (isDefined(activeBan) && isNonEmptyString(targetPlayerId)) {
    form.button('§2Revoke Active Ban', 'textures/ui/refresh_light', async () => {
      punishmentManager.removePunishment(targetPlayerId, 'ban');
      player.sendMessage(`§aUnbanned ${targetName}.`);
      await showPlayerModerationHistoryPanel(player, targetName, targetPlayerId);
    });
  }

  if (isDefined(activeMute) && isNonEmptyString(targetPlayerId)) {
    form.button('§2Revoke Active Mute', 'textures/ui/mute_off', async () => {
      punishmentManager.removePunishment(targetPlayerId, 'mute');
      player.sendMessage(`§aUnmuted ${targetName}.`);
      await showPlayerModerationHistoryPanel(player, targetName, targetPlayerId);
    });
  }

  form.addBackButton(async () => {
    if (isNonEmptyString(targetPlayerId)) {
      const { showPlayerActionsPanel } = await import('@core/ui/panels/playerPanel.js');
      await showPlayerActionsPanel(player, targetPlayerId, targetName);
    } else {
      await showModerationPanel(player);
    }
  });

  await form.show(player);
}

export async function showModerationPanel(player: mc.Player): Promise<void> {
  const form = new ActionFormBuilder().title('Moderation Tools');

  form.button('§l§fPlayer Moderation\n§r§7Inspect, warn & punish', 'textures/ui/WarningGlyph', async () => {
    const { showPlayerManagementPanel } = await import('@core/ui/panels/playerPanel.js');
    await showPlayerManagementPanel(player);
  });

  form.button(
    '§l§eLookup Player History\n§r§7View sanctions & AC flags',
    'textures/ui/icon_book_writable',
    async () => {
      const modal = new CustomFormBuilder<{ name: string }>('Player History Lookup')
        .textField('name', 'Player Name', 'Enter username', '')
        .submitButton('Search History');
      const res = await modal.show(player);
      if (res && isNonEmptyString(res.name.trim())) {
        const targetId = getPlayerIdByName(res.name.trim());
        await showPlayerModerationHistoryPanel(player, res.name.trim(), targetId);
        return;
      }
      await showModerationPanel(player);
    },
  );

  form.button('Unban Player', 'textures/ui/refresh_light', async () => {
    await handleUnbanForm(player);
  });

  form.button('Unmute Player', 'textures/ui/mute_off', async () => {
    await handleUnmuteForm(player);
  });

  form.addBackButton(async () => {
    const { showStaffDashboardPanel } = await import('@core/ui/panels/adminPanel.js');
    await showStaffDashboardPanel(player);
  });

  await form.show(player);
}
