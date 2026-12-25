import { CommandExecutor, CustomCommand } from '@commands/commandManager.js';
import { sendMessage } from '@core/utils/messaging.js';
import { isDefined, isNumber } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

const defaultResultLimit = 5;
const maxResultLimit = 15;

/** Aggregated snapshot of loaded entity counts grouped by type and chunk coordinate. */
export interface LagProfilerReport {
  dimensionId: string;
  totalEntities: number;
  topEntityTypes: Array<{ typeId: string; count: number }>;
  topChunks: Array<{ chunkKey: string; chunkX: number; chunkZ: number; count: number }>;
}

/**
 * Collects an on-demand snapshot of loaded entity counts grouped by entity type and chunk coordinate.
 *
 * Note: Bedrock Script API does not expose native C++ chunk tick timings.
 *
 * @param dimensionId Target dimension identifier.
 * @param limit Maximum number of entries in each top list.
 * @returns Aggregated entity and chunk count report.
 */
export function collectLagProfile(dimensionId: string, limit = defaultResultLimit): LagProfilerReport {
  const normalizedLimit = Number.isFinite(limit) ? Math.floor(limit) : defaultResultLimit;
  const safeLimit = Math.max(1, Math.min(maxResultLimit, normalizedLimit));
  const dimension = mc.world.getDimension(dimensionId);
  const entities = dimension.getEntities();

  const typeCounts = new Map<string, number>();
  const chunkCounts = new Map<string, { chunkX: number; chunkZ: number; count: number }>();
  let validEntities = 0;

  for (const entity of entities) {
    if (!entity.isValid) {
      continue;
    }
    validEntities += 1;
    typeCounts.set(entity.typeId, (typeCounts.get(entity.typeId) ?? 0) + 1);

    const chunkX = Math.floor(entity.location.x / 16);
    const chunkZ = Math.floor(entity.location.z / 16);
    const chunkKey = `${chunkX},${chunkZ}`;
    const existing = chunkCounts.get(chunkKey);
    if (isDefined(existing)) {
      existing.count += 1;
    } else {
      chunkCounts.set(chunkKey, { chunkX, chunkZ, count: 1 });
    }
  }

  const topEntityTypes = [...typeCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, safeLimit)
    .map(([typeId, count]) => ({ typeId, count }));

  const topChunks = [...chunkCounts.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, safeLimit)
    .map(([chunkKey, data]) => ({ chunkKey, ...data }));

  return {
    dimensionId,
    totalEntities: validEntities,
    topEntityTypes,
    topChunks,
  };
}

interface LagProfilerArgs {
  dimension?: string;
  limit?: number;
}

const lagProfilerCommand: CustomCommand = {
  name: 'lagprofiler',
  description: 'Runs an on-demand entity and chunk count snapshot to diagnose lag hotspots.',
  category: 'Moderation',
  permissionNode: 'cmd.lagprofiler.admin',
  allowConsole: true,
  parameters: [
    { name: 'dimension', type: 'string', optional: true },
    { name: 'limit', type: 'int', optional: true },
  ],
  execute: (executor: CommandExecutor, args: LagProfilerArgs) => {
    const dimId =
      args.dimension?.trim() ||
      (executor instanceof mc.Player && executor.isValid ? executor.dimension.id : undefined) ||
      MinecraftDimensionTypes.Overworld;
    const limit = isNumber(args.limit) ? args.limit : defaultResultLimit;

    let report: LagProfilerReport;
    try {
      report = collectLagProfile(dimId, limit);
    } catch (error: unknown) {
      sendMessage(`§cFailed to profile dimension "${dimId}": ${String(error)}`, executor);
      return;
    }

    const lines: string[] = [
      `§6[LagProfiler] §e${report.dimensionId} §7(Total loaded entities: §f${report.totalEntities}§7)`,
      '§7Note: Native C++ chunk tick times are unavailable in Script API.',
      '§eTop Entity Types:',
    ];

    if (report.topEntityTypes.length === 0) {
      lines.push('§7  (none)');
    } else {
      for (const entry of report.topEntityTypes) {
        lines.push(`§7  - §f${entry.typeId}§7: §b${entry.count}`);
      }
    }

    lines.push('§eTop Chunks (chunkX, chunkZ):');
    if (report.topChunks.length === 0) {
      lines.push('§7  (none)');
    } else {
      for (const entry of report.topChunks) {
        const blockX = entry.chunkX * 16 + 8;
        const blockZ = entry.chunkZ * 16 + 8;
        lines.push(`§7  - §f(${entry.chunkX}, ${entry.chunkZ})§7 [~${blockX}, ${blockZ}]: §b${entry.count}`);
      }
    }

    sendMessage(lines.join('\n'), executor);
  },
};

export default lagProfilerCommand;
