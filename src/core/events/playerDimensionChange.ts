import { getConfig } from '@core/config/configManager.js';
import { getLockState } from '@core/data/playerDataManager.js';
import { hasPermission } from '@core/permissions/permissionEngine.js';
import { debugLog, errorLog } from '@core/utils/logger.js';
import { addGrace } from '@features/anticheat/core/graceManager.js';
import { findSafeLocation, teleportPlayerWithTransition } from '@features/teleport/utils.js';
import { isDefined } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

export const eventName = 'playerDimensionChange';

function getLockMessage(dimensionId: 'nether' | 'end', source?: mc.PlayerDimensionChangeSource): string {
  switch (source) {
    case mc.PlayerDimensionChangeSource?.TeleportCommand:
      return `§cThe ${dimensionId} dimension is currently locked. Teleport blocked.`;
    case mc.PlayerDimensionChangeSource?.PlayerRespawn:
      return `§cThe ${dimensionId} dimension is currently locked. Returned to safety.`;
    default:
      return `§cThe ${dimensionId} dimension is currently locked.`;
  }
}

function handlePlayerDimensionChange(event: mc.PlayerDimensionChangeAfterEvent) {
  const { player, toDimension, fromLocation, fromDimension, source } = event;
  if (!isDefined(player) || !player.isValid) {
    return;
  }
  addGrace(player.id, 'dimension_change', 3500);
  const config = getConfig();

  let dimensionId: 'nether' | 'end' | undefined;
  if (toDimension.id === MinecraftDimensionTypes.Nether) {
    dimensionId = 'nether';
  } else if (toDimension.id === MinecraftDimensionTypes.TheEnd) {
    dimensionId = 'end';
  } else {
    return;
  }

  const isLocked = getLockState(dimensionId);
  if (!isLocked) {
    return;
  }

  if (config.dimensionLock.allowAdminBypass) {
    if (hasPermission(player, 'group.admin')) {
      debugLog(
        `[DimensionLock] Allowing admin ${player.name} to enter locked ${dimensionId} dimension (source: ${String(source ?? 'unknown')}).`,
      );
      return;
    }
  }

  try {
    const returnLocation = findSafeLocation(fromDimension, fromLocation) ?? fromLocation;
    teleportPlayerWithTransition(player, returnLocation, { dimension: fromDimension });
    player.sendMessage(getLockMessage(dimensionId, source));
  } catch (error: unknown) {
    const stack = error instanceof Error ? error.stack : String(error);
    const playerName = player.isValid ? player.name : 'Unknown';
    errorLog(`[DimensionLock] Failed to teleport player ${playerName} from locked dimension: ${stack}`);
  }
}

export default handlePlayerDimensionChange;
