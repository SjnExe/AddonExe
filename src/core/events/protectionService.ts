import { getConfig } from '@core/config/configManager.js';
import { getWorldProtectionConfig } from '@core/config/configurations.js';
import type { WorldProtectionZone } from '@features/essentials/protection/config.js';
import type { Vector3 } from '@minecraft/server';
import { MinecraftDimensionTypes } from '@minecraft/vanilla-data';

export type ProtectionFlags = {
  preventPvP: boolean;
  preventHostileDamage: boolean;
  preventHostileMobSpawning: boolean;
  preventBlockBreaking: boolean;
  preventBlockPlacing: boolean;
  preventExplosions: boolean;
  preventBlockInteraction: boolean;
  preventItemPickup: boolean;
  preventFallDamage: boolean;
  preventMagicDamage: boolean;
  preventMobGriefing: boolean;
  preventEntityInteraction: boolean;
  preventProjectileUsage: boolean;
};

const defaultFlags: Readonly<ProtectionFlags> = Object.freeze({
  preventPvP: false,
  preventHostileDamage: false,
  preventHostileMobSpawning: false,
  preventBlockBreaking: false,
  preventBlockPlacing: false,
  preventExplosions: false,
  preventBlockInteraction: false,
  preventItemPickup: false,
  preventFallDamage: false,
  preventMagicDamage: false,
  preventMobGriefing: false,
  preventEntityInteraction: false,
  preventProjectileUsage: false,
});

interface CachedZone {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  flags: WorldProtectionZone['flags'];
}

let cachedZonesByDimension: Map<string, CachedZone[]> | undefined;
let cachedZonesRef: WorldProtectionZone[] | undefined;

/** Invalidates the in-memory cache of world protection zones across all dimensions. */
export function invalidateProtectionZoneCache(): void {
  cachedZonesByDimension = undefined;
  cachedZonesRef = undefined;
}

/**
 * Retrieves pre-indexed cached protection zones for a specific dimension.
 *
 * @param zones Current list of world protection zones.
 * @param dimensionId Dimension identifier to filter by.
 * @returns Array of cached zone geometries for the dimension.
 */
function getZonesForDimension(zones: WorldProtectionZone[], dimensionId: string): CachedZone[] {
  if (!cachedZonesByDimension || cachedZonesRef !== zones) {
    cachedZonesByDimension = new Map();
    cachedZonesRef = zones;
    for (const z of zones) {
      let list = cachedZonesByDimension.get(z.dimension);
      if (!list) {
        list = [];
        cachedZonesByDimension.set(z.dimension, list);
      }
      list.push({
        minX: Math.min(z.box.min.x, z.box.max.x),
        minY: Math.min(z.box.min.y, z.box.max.y),
        minZ: Math.min(z.box.min.z, z.box.max.z),
        maxX: Math.max(z.box.min.x, z.box.max.x),
        maxY: Math.max(z.box.min.y, z.box.max.y),
        maxZ: Math.max(z.box.min.z, z.box.max.z),
        flags: z.flags,
      });
    }
  }
  return cachedZonesByDimension.get(dimensionId) ?? [];
}

/**
 * Evaluates active world protection zones and spawn protection bounds for a coordinate.
 *
 * @param location World coordinate to evaluate.
 * @param dimensionId Dimension identifier of the coordinate.
 * @returns Combined active protection flags for the specified location.
 */
export function getProtectionFlags(location: Vector3, dimensionId: string): ProtectionFlags {
  const worldConfig = getWorldProtectionConfig();
  const spawnConfig = getConfig();
  const dimZones = worldConfig.zones.length > 0 ? getZonesForDimension(worldConfig.zones, dimensionId) : [];
  const hasSpawnProt = Boolean(spawnConfig.spawnProtection?.enabled);
  const globalFlags = worldConfig.globalFlags;
  const hasGlobalProt = Boolean(
    globalFlags && (globalFlags.preventPvP || globalFlags.preventExplosions || globalFlags.preventMobGriefing),
  );

  if (dimZones.length === 0 && !hasSpawnProt && !hasGlobalProt) {
    return defaultFlags as ProtectionFlags;
  }

  let activeFlags: ProtectionFlags | undefined;
  if (hasGlobalProt && globalFlags) {
    activeFlags = { ...defaultFlags };
    activeFlags.preventPvP = Boolean(globalFlags.preventPvP);
    activeFlags.preventExplosions = Boolean(globalFlags.preventExplosions);
    activeFlags.preventMobGriefing = Boolean(globalFlags.preventMobGriefing);
  }
  const lx = location.x;
  const ly = location.y;
  const lz = location.z;

  function mergeProtectionFlags(target: ProtectionFlags, source: Partial<ProtectionFlags>): void {
    target.preventPvP = target.preventPvP || Boolean(source.preventPvP);
    target.preventHostileDamage = target.preventHostileDamage || Boolean(source.preventHostileDamage);
    target.preventHostileMobSpawning = target.preventHostileMobSpawning || Boolean(source.preventHostileMobSpawning);
    target.preventBlockBreaking = target.preventBlockBreaking || Boolean(source.preventBlockBreaking);
    target.preventBlockPlacing = target.preventBlockPlacing || Boolean(source.preventBlockPlacing);
    target.preventExplosions = target.preventExplosions || Boolean(source.preventExplosions);
    target.preventBlockInteraction = target.preventBlockInteraction || Boolean(source.preventBlockInteraction);
    target.preventItemPickup = target.preventItemPickup || Boolean(source.preventItemPickup);
    target.preventFallDamage = target.preventFallDamage || Boolean(source.preventFallDamage);
    target.preventMagicDamage = target.preventMagicDamage || Boolean(source.preventMagicDamage);
    target.preventMobGriefing = target.preventMobGriefing || Boolean(source.preventMobGriefing);
    target.preventEntityInteraction = target.preventEntityInteraction || Boolean(source.preventEntityInteraction);
    target.preventProjectileUsage = target.preventProjectileUsage || Boolean(source.preventProjectileUsage);
  }

  // 1. Check World Protection Zones (pre-normalized bounds, O(1) dimension bucket)
  for (let i = 0; i < dimZones.length; i++) {
    const zone = dimZones[i]!;
    if (
      lx >= zone.minX &&
      lx <= zone.maxX &&
      ly >= zone.minY &&
      ly <= zone.maxY &&
      lz >= zone.minZ &&
      lz <= zone.maxZ
    ) {
      activeFlags ??= { ...defaultFlags };
      mergeProtectionFlags(activeFlags, zone.flags);
    }
  }

  // 2. Check Spawn Protection Zone
  if (hasSpawnProt) {
    const spawnLoc = spawnConfig.spawn.spawnLocation;
    const x = Number(spawnLoc.x);
    const z = Number(spawnLoc.z);

    if (!Number.isNaN(x) && !Number.isNaN(z)) {
      const spawnDimension = spawnLoc.dimensionId || MinecraftDimensionTypes.Overworld;
      if (dimensionId === spawnDimension) {
        const radius = Number(spawnConfig.spawnProtection.protectionRadius) || 0;
        const minSpawnX = x - radius;
        const maxSpawnX = x + radius;
        const minSpawnZ = z - radius;
        const maxSpawnZ = z + radius;

        if (lx >= minSpawnX && lx <= maxSpawnX && ly >= -64 && ly <= 320 && lz >= minSpawnZ && lz <= maxSpawnZ) {
          activeFlags ??= { ...defaultFlags };
          mergeProtectionFlags(activeFlags, spawnConfig.spawnProtection);
        }
      }
    }
  }

  return activeFlags ?? (defaultFlags as ProtectionFlags);
}

/**
 * Checks if a given coordinate lies within the server's configured spawn protection boundary.
 *
 * @param location Vector3 location to check.
 * @param dimensionId Dimension identifier of the location.
 * @returns True if inside spawn protection radius, false otherwise.
 */
export function isLocationInSpawn(location: Vector3, dimensionId: string): boolean {
  const config = getConfig();
  if (config?.spawnProtection?.enabled !== true) {
    return false;
  }
  const spawnLoc = config.spawn?.spawnLocation;
  if (!spawnLoc) {
    return false;
  }
  const x = Number(spawnLoc.x);
  const z = Number(spawnLoc.z);
  if (Number.isNaN(x) || Number.isNaN(z)) {
    return false;
  }
  const spawnDimension = spawnLoc.dimensionId || MinecraftDimensionTypes.Overworld;
  if (dimensionId !== spawnDimension) {
    return false;
  }
  const radius = Number(config.spawnProtection.protectionRadius) || 0;
  return location.x >= x - radius && location.x <= x + radius && location.z >= z - radius && location.z <= z + radius;
}
