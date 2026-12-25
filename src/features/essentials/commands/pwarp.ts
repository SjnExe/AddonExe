import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { getPlayer, incrementPlayerBalance } from '@core/data/playerDataManager.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { sendMessage } from '@core/utils/messaging.js';
import {
  createPlayerWarp,
  deletePlayerWarp,
  getPlayerWarp,
  getPlayerWarpConfig,
  getWarpAverageRating,
  listPlayerWarps,
  ratePlayerWarp,
  recordWarpVisit,
} from '@features/essentials/pwarp/manager.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';

interface PwarpArgs {
  action?: string;
  name?: string;
  extra?: string;
}

const pwarpCommand: CustomCommand = {
  name: 'pwarp',
  description: 'Visit, create, delete, list, or rate player warps.',
  category: 'Essentials',
  permissionNode: 'cmd.pwarp.member',
  allowConsole: false,
  parameters: [
    { name: 'action', type: 'string', optional: true },
    { name: 'name', type: 'string', optional: true },
    { name: 'extra', type: 'string', optional: true },
  ],
  execute: (executor: CommandExecutor, args: PwarpArgs) => {
    if (!(executor instanceof mc.Player) || !executor.isValid) {
      return;
    }
    if (!getPlayerWarpConfig().enabled) {
      sendMessage('§cPlayer warps are currently disabled.', executor);
      return;
    }

    const action = (args.action ?? 'list').trim().toLowerCase();
    const targetName = args.name?.trim() ?? '';

    if (action === 'list') {
      const warps = listPlayerWarps(isNonEmptyString(targetName) ? targetName : undefined);
      if (warps.length === 0) {
        sendMessage('§eNo player warps found.', executor);
        return;
      }
      const lines = ['§6[Player Warps]§r'];
      for (const warp of warps.slice(0, 15)) {
        const avg = getWarpAverageRating(warp);
        const ratingText = avg > 0 ? `${avg}/5` : 'unrated';
        lines.push(
          `§7- §b${warp.name} §7by §f${warp.ownerName} §7[${warp.category}] Fee: §e${warp.visitFee} §7Visits: §f${warp.visits} §7(${ratingText})`,
        );
      }
      sendMessage(lines.join('\n'), executor);
      return;
    }

    if (action === 'set' || action === 'create') {
      if (!isNonEmptyString(targetName)) {
        sendMessage('§cUsage: /pwarp set <name> [fee:category]', executor);
        return;
      }
      const [feeRaw, categoryRaw] = (args.extra ?? '').split(':');
      const parsedFee = feeRaw ? Number(feeRaw) : 0;
      const result = createPlayerWarp({
        name: targetName,
        ownerId: executor.id,
        ownerName: executor.name,
        dimensionId: executor.dimension.id,
        x: executor.location.x,
        y: executor.location.y,
        z: executor.location.z,
        category: categoryRaw,
        visitFee: Number.isFinite(parsedFee) ? parsedFee : 0,
      });
      if (!result.ok || !isDefined(result.warp)) {
        sendMessage(`§c${result.error ?? 'Failed to create warp.'}`, executor);
        return;
      }
      sendMessage(
        `§aCreated player warp §b${result.warp.name}§a (Fee: ${result.warp.visitFee}, Category: ${result.warp.category}).`,
        executor,
      );
      return;
    }

    if (action === 'del' || action === 'delete') {
      if (!isNonEmptyString(targetName)) {
        sendMessage('§cUsage: /pwarp delete <name>', executor);
        return;
      }
      const isStaff = hasPermission(executor, 'group.mod');
      const result = deletePlayerWarp(targetName, executor.id, isStaff);
      sendMessage(result.ok ? `§aDeleted warp "${targetName}".` : `§c${result.error}`, executor);
      return;
    }

    if (action === 'rate') {
      const stars = Number(args.extra);
      if (!isNonEmptyString(targetName) || !Number.isFinite(stars)) {
        sendMessage('§cUsage: /pwarp rate <name> <1-5>', executor);
        return;
      }
      const result = ratePlayerWarp(targetName, executor.id, stars);
      sendMessage(result.ok ? `§aRated "${targetName}"! Average: ${result.average}/5.` : `§c${result.error}`, executor);
      return;
    }

    // Default: treat action as warp name if 'go' was omitted
    const warpName = action === 'go' ? targetName : action;
    const warp = getPlayerWarp(warpName);
    if (!isDefined(warp)) {
      sendMessage(`§cPlayer warp "${warpName}" not found. Use /pwarp list.`, executor);
      return;
    }

    if (warp.visitFee > 0 && warp.ownerId !== executor.id) {
      const balance = getPlayer(executor.id)?.balance ?? 0;
      if (balance < warp.visitFee) {
        sendMessage(`§cYou need ${warp.visitFee} to visit "${warp.name}".`, executor);
        return;
      }
      incrementPlayerBalance(executor.id, -warp.visitFee);
      incrementPlayerBalance(warp.ownerId, warp.visitFee);
    }

    try {
      const dim = mc.world.getDimension(warp.dimensionId);
      executor.teleport({ x: warp.x, y: warp.y, z: warp.z }, { dimension: dim });
      recordWarpVisit(warp.name);
      sendMessage(`§aTeleported to player warp §b${warp.name}§a.`, executor);
    } catch (error: unknown) {
      sendMessage(`§cFailed to teleport to warp: ${String(error)}`, executor);
    }
  },
};

export default pwarpCommand;
