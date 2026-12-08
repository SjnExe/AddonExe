import { getConfig } from '@core/config/configManager.js';
import { getPlayerCount } from '@core/data/playerCache.js';
import { getLockState } from '@core/data/playerDataManager.js';
import { errorLog } from '@core/utils/logger.js';
import { getTimerStats } from '@core/utils/timerManager.js';
import { getCurrentTps } from '@features/sidebar/manager.js';
import { isDefined } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { CustomForm, ObservableBoolean, ObservableString } from '@minecraft/server-ui';

/**
 * Displays a live-updating server diagnostics dashboard using reactive CustomForm observables.
 *
 * @param player Target staff player viewing the dashboard.
 */
export async function showDiagnosticsPanel(player: mc.Player): Promise<void> {
  if (!isDefined(player) || !player.isValid) {
    return;
  }

  const perfText = new ObservableString('');
  const timersText = new ObservableString('');
  const locksText = new ObservableString('');
  const lastUpdatedText = new ObservableString('');
  const paused = new ObservableBoolean(false, { clientWritable: true });

  const refreshMetrics = (force = false): void => {
    if (!force && paused.getData()) {
      return;
    }

    const { tps, tpsNum } = getCurrentTps();
    const tpsColor = tpsNum >= 18 ? '§a' : tpsNum >= 14 ? '§e' : '§c';
    const currentTick = mc.system.currentTick;
    const playersOnline = getPlayerCount();
    const timerStats = getTimerStats();
    const config = getConfig();

    const netherStatus = getLockState('nether') ? '§cLOCKED' : '§aOPEN';
    const endStatus = getLockState('end') ? '§cLOCKED' : '§aOPEN';
    const spawnProtStatus = config.spawnProtection?.enabled ? '§aENABLED' : '§7DISABLED';

    perfText.setData(
      `§7TPS: ${tpsColor}${tps}§r §7/ 20.0\n§7Online Players: §f${playersOnline}\n§7Server Tick: §f${currentTick}`,
    );
    timersText.setData(
      `§7Intervals: §f${timerStats.intervals}   §7Timeouts: §f${timerStats.timeouts}   §7Jobs: §f${timerStats.jobs}`,
    );
    locksText.setData(`§7Nether: ${netherStatus}§r   §7End: ${endStatus}§r\n§7Spawn Protection: ${spawnProtStatus}§r`);
    lastUpdatedText.setData(`§8Last updated at tick ${currentTick}${paused.getData() ? ' (Paused)' : ''}`);
  };

  refreshMetrics(true);

  const form = new CustomForm(player, '§l§eLive Diagnostics', { topCloseButtonVisible: true });
  form
    .header('§l§aServer Performance')
    .label(perfText)
    .divider()
    .header('§l§bScheduler & Timers')
    .label(timersText)
    .divider()
    .header('§l§6Dimension & Protection Status')
    .label(locksText)
    .divider()
    .toggle('Pause Live Updates', paused)
    .label(lastUpdatedText)
    .button('§eRefresh Now', () => {
      refreshMetrics(true);
    })
    .closeButton();

  const intervalId = mc.system.runInterval(() => {
    if (!player.isValid) {
      mc.system.clearRun(intervalId);
      return;
    }
    refreshMetrics(false);
  }, 20);

  try {
    await form.show();
  } catch (error: unknown) {
    errorLog(`[DiagnosticsPanel] Failed to display diagnostics form: ${String(error)}`);
  } finally {
    mc.system.clearRun(intervalId);
  }
}
