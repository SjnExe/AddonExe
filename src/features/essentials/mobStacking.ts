import { isDefined } from '@lib/guards.js';

const stackTagPrefix = 'exe_stack:';

/** Configuration for toggleable mob stacking (defaults to disabled). */
export interface MobStackingConfig {
  enabled: boolean;
  maxStackSize: number;
  mergeRadius: number;
}

/** Default mob stacking configuration. */
export const defaultMobStackingConfig: MobStackingConfig = {
  enabled: false,
  maxStackSize: 16,
  mergeRadius: 6,
};

/**
 * Extracts the current stack count from an entity's tags.
 *
 * @param tags Entity tag list.
 * @returns Positive stack count (minimum `1`).
 */
export function parseMobStackCount(tags: string[]): number {
  for (const tag of tags) {
    if (tag.startsWith(stackTagPrefix)) {
      const value = Number(tag.slice(stackTagPrefix.length));
      if (Number.isInteger(value) && value >= 1) {
        return value;
      }
    }
  }
  return 1;
}

/**
 * Formats a plain ASCII + Minecraft color stack nameplate for a mob.
 *
 * @param typeId Entity type identifier.
 * @param count Stack size to display.
 * @returns Formatted nameplate string.
 */
export function formatMobStackLabel(typeId: string, count: number): string {
  const shortName = typeId.includes(':') ? typeId.split(':')[1] : typeId;
  return `§e${count}x §f${shortName}`;
}

/**
 * Computes the merged stack size and overflow when combining two mob stacks.
 *
 * @param targetCount Current stack count of the target mob.
 * @param sourceCount Stack count of the mob being merged in.
 * @param maxStackSize Maximum allowed stack size.
 * @returns Merged stack count and any overflow count.
 */
export function computeMobStackMerge(
  targetCount: number,
  sourceCount: number,
  maxStackSize: number,
): { merged: number; overflow: number } {
  const safeTarget = Number.isInteger(targetCount) && targetCount >= 0 ? targetCount : 0;
  const safeSource = Number.isInteger(sourceCount) && sourceCount >= 0 ? sourceCount : 0;
  if (!Number.isFinite(maxStackSize) || maxStackSize < 1) {
    return { merged: safeTarget, overflow: safeSource };
  }
  const total = safeTarget + safeSource;
  if (total <= maxStackSize) {
    return { merged: total, overflow: 0 };
  }
  return { merged: maxStackSize, overflow: total - maxStackSize };
}

/**
 * Attempts to apply an updated stack tag and nameplate to an entity safely.
 *
 * @param entity Target entity-like object with tag and validity guards.
 * @param newCount Updated stack count.
 * @returns True if the tag update succeeded.
 */
export function applyMobStackTag(
  entity: {
    isValid: boolean;
    typeId: string;
    nameTag?: string;
    getTags: () => string[];
    addTag: (tag: string) => boolean;
    removeTag: (tag: string) => boolean;
  },
  newCount: number,
): boolean {
  if (!isDefined(entity) || !entity.isValid || !Number.isInteger(newCount) || newCount < 1) {
    return false;
  }
  try {
    for (const tag of entity.getTags()) {
      if (tag.startsWith(stackTagPrefix)) {
        entity.removeTag(tag);
      }
    }
    entity.addTag(`${stackTagPrefix}${newCount}`);
    entity.nameTag = newCount > 1 ? formatMobStackLabel(entity.typeId, newCount) : '';
    return true;
  } catch {
    return false;
  }
}
