import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { sendMessage } from '@core/utils/messaging.js';
import {
  clearArenaCheckpoints,
  getActivePhysicalEvent,
  getArenaPreset,
  isPhysicalGameType,
  joinPhysicalEvent,
  physicalGameTypes,
  setArenaPoint,
  startPhysicalEvent,
  stopPhysicalEvent,
} from '@features/games/physicalEvents/manager.js';
import { isDefined } from '@lib/guards.js';
import * as mc from '@minecraft/server';

interface EventGameArgs {
  action?: string;
  gameType?: string;
  slot?: string;
}

const eventGameCommand: CustomCommand = {
  name: 'eventgame',
  description: 'Easy staff setup and lifecycle control for in-world physical games.',
  category: 'Games',
  permissionNode: 'cmd.eventgame.mod',
  allowConsole: false,
  parameters: [
    { name: 'action', type: 'string', optional: true },
    { name: 'gameType', type: 'string', optional: true },
    { name: 'slot', type: 'string', optional: true },
  ],
  execute: (executor: CommandExecutor, args: EventGameArgs) => {
    if (!(executor instanceof mc.Player) || !executor.isValid) {
      return;
    }
    const action = (args.action ?? 'status').trim().toLowerCase();
    const gameType = (args.gameType ?? '').trim().toLowerCase();

    if (action === 'list') {
      sendMessage(`§6[EventGame] §eSupported types: §f${physicalGameTypes.join(', ')}`, executor);
      return;
    }

    if (action === 'setup') {
      if (!isPhysicalGameType(gameType)) {
        sendMessage(`§cUnknown game type. Valid: ${physicalGameTypes.join(', ')}`, executor);
        return;
      }
      const slot = (args.slot ?? 'spawn').trim().toLowerCase();
      if (slot === 'clearcheckpoints') {
        clearArenaCheckpoints(gameType);
        sendMessage(`§aCleared checkpoints for §f${gameType}§a.`, executor);
        return;
      }
      if (slot !== 'spawn' && slot !== 'pos1' && slot !== 'pos2' && slot !== 'checkpoint') {
        sendMessage('§cSlot must be one of: spawn, pos1, pos2, checkpoint, clearcheckpoints', executor);
        return;
      }
      const preset = setArenaPoint(gameType, slot, {
        dimensionId: executor.dimension.id,
        x: executor.location.x,
        y: executor.location.y,
        z: executor.location.z,
      });
      const extra = slot === 'checkpoint' ? ` (total: ${preset.checkpoints.length})` : '';
      sendMessage(
        `§aSaved §f${slot}§a for §e${gameType}§a at (${Math.floor(executor.location.x)}, ${Math.floor(executor.location.y)}, ${Math.floor(executor.location.z)})${extra}.`,
        executor,
      );
      return;
    }

    if (action === 'start') {
      if (!isPhysicalGameType(gameType)) {
        sendMessage(`§cUnknown game type. Valid: ${physicalGameTypes.join(', ')}`, executor);
        return;
      }
      const result = startPhysicalEvent(gameType, executor.name);
      if (!result.ok) {
        sendMessage(`§c${result.error ?? 'Could not start event.'}`, executor);
        return;
      }
      mc.world.sendMessage(`§6[Event] §e${executor.name} started §f${gameType}§e! Type §a/eventjoin §eto enter.`);
      return;
    }

    if (action === 'stop') {
      const summary = stopPhysicalEvent();
      if (!isDefined(summary)) {
        sendMessage('§eNo physical event is currently running.', executor);
        return;
      }
      const top = summary.standings
        .slice(0, 3)
        .map((s, idx) => `#${idx + 1} ${s.playerName} (${s.score})`)
        .join(', ');
      mc.world.sendMessage(`§6[Event] §f${summary.type} §eended! ${top ? `Top: ${top}` : 'No participants.'}`);
      return;
    }

    const active = getActivePhysicalEvent();
    if (isDefined(active)) {
      sendMessage(
        `§6[EventGame] §eActive: §f${active.type} §7(Host: ${active.hostName}, Players: ${active.participants.size}, Eliminated: ${active.eliminated.size})`,
        executor,
      );
    } else {
      sendMessage(`§7No physical event running. Use /eventgame setup <type> spawn to configure.`, executor);
    }
  },
};

const eventJoinCommand: CustomCommand = {
  name: 'eventjoin',
  description: 'Joins the currently active physical server event.',
  category: 'Games',
  permissionNode: 'cmd.eventjoin.member',
  allowConsole: false,
  parameters: [],
  execute: (executor: CommandExecutor) => {
    if (!(executor instanceof mc.Player) || !executor.isValid) {
      return;
    }
    const active = getActivePhysicalEvent();
    if (!isDefined(active)) {
      sendMessage('§cNo physical event is currently active.', executor);
      return;
    }
    const joined = joinPhysicalEvent(executor.id, executor.name);
    if (!joined.ok) {
      sendMessage(`§c${joined.error ?? 'Could not join event.'}`, executor);
      return;
    }
    const preset = getArenaPreset(active.type);
    if (isDefined(preset?.spawn)) {
      try {
        const dim = mc.world.getDimension(preset.spawn.dimensionId);
        executor.teleport({ x: preset.spawn.x, y: preset.spawn.y, z: preset.spawn.z }, { dimension: dim });
      } catch (error: unknown) {
        sendMessage(`§eJoined event, but teleport failed: ${String(error)}`, executor);
        return;
      }
    }
    sendMessage(`§aYou joined §f${active.type}§a!`, executor);
  },
};

const eventGameCommands: CustomCommand[] = [eventGameCommand, eventJoinCommand];
export default eventGameCommands;
