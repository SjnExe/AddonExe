import { errorLog } from '@core/utils/logger.js';
import * as mc from '@minecraft/server';

const netherLockKey = 'exe:dimensionLock_nether';
const endLockKey = 'exe:dimensionLock_end';

/**
 * Reads whether travel to the specified dimension is currently locked.
 *
 * @param dimension Dimension key (`'nether'` or `'end'`).
 * @returns True if locked, false otherwise.
 */
export function getLockState(dimension: string): boolean {
  const key = dimension === 'nether' ? netherLockKey : endLockKey;
  try {
    return (mc.world.getDynamicProperty(key) as boolean | undefined) === true;
  } catch {
    return false;
  }
}

/**
 * Persists the lock state for the specified dimension.
 *
 * @param dimension Dimension key (`'nether'` or `'end'`).
 * @param isLocked Whether travel to the dimension should be locked.
 */
export function setLockState(dimension: string, isLocked: boolean): void {
  const key = dimension === 'nether' ? netherLockKey : endLockKey;
  try {
    mc.world.setDynamicProperty(key, isLocked);
  } catch {
    errorLog(`[DimensionLock] Failed to set lock state for ${dimension}.`);
  }
}
