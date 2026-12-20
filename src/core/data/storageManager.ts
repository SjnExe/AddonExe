import { errorLog } from '@core/utils/logger.js';
import * as mc from '@minecraft/server';

const chunkSize = 30_000;
const writeGenerations = new Map<string, number>();

function getWriteGeneration(dbName: string): number {
  return writeGenerations.get(dbName) ?? 0;
}

function bumpWriteGeneration(dbName: string): void {
  writeGenerations.set(dbName, getWriteGeneration(dbName) + 1);
}

/**
 * Computes the UTF-8 byte length of a single Unicode code point.
 *
 * @param codePoint Unicode code point value.
 */
function utf8ByteLengthOfCodePoint(codePoint: number): number {
  if (codePoint <= 0x7f) {
    return 1;
  }
  if (codePoint <= 0x7ff) {
    return 2;
  }
  if (codePoint <= 0xffff) {
    return 3;
  }
  return 4;
}

/**
 * Splits a string into chunks where each chunk's UTF-8 byte length does not exceed `maxBytes` without splitting
 * surrogate pairs.
 *
 * @param input Input string to chunk.
 * @param maxBytes Maximum UTF-8 byte budget per chunk.
 * @returns Array of UTF-8 byte-bounded string chunks.
 */
export function sliceByUtf8Bytes(input: string, maxBytes = chunkSize): string[] {
  if (input.length === 0) {
    return [''];
  }
  // Fast path: max 3 UTF-8 bytes per UTF-16 code unit (surrogate pairs are 2 code units = 4 bytes <= 6 bytes).
  if (input.length * 3 <= maxBytes) {
    return [input];
  }

  const shards: string[] = [];
  let sliceStart = 0;
  let currentBytes = 0;
  let i = 0;

  while (i < input.length) {
    const codePoint = input.codePointAt(i)!;
    const charUnits = codePoint > 0xffff ? 2 : 1;
    const charBytes = utf8ByteLengthOfCodePoint(codePoint);

    if (currentBytes + charBytes > maxBytes && i > sliceStart) {
      shards.push(input.slice(sliceStart, i));
      sliceStart = i;
      currentBytes = 0;
    }

    currentBytes += charBytes;
    i += charUnits;
  }

  if (sliceStart < input.length) {
    shards.push(input.slice(sliceStart));
  }

  return shards;
}

/**
 * Returns the total dynamic property byte count currently used on the world, or `0` if unavailable.
 *
 * @returns Total byte count across all world dynamic properties.
 */
export function getWorldDynamicPropertyByteCount(): number {
  if (typeof mc.world?.getDynamicPropertyTotalByteCount === 'function') {
    try {
      return mc.world.getDynamicPropertyTotalByteCount();
    } catch {
      return 0;
    }
  }
  return 0;
}

/** Utility for persisting structured data across dynamic properties with automatic sharding and rollback safety. */
export class StorageManager {
  private readonly dbName: string;

  constructor(dbName: string) {
    this.dbName = dbName;
  }

  private readBackup(): {
    previousMeta: string | number | boolean | mc.Vector3 | undefined;
    backupShards: (string | undefined)[];
    backupGeneration: number;
  } {
    const backupGeneration = getWriteGeneration(this.dbName);
    const previousMeta = mc.world.getDynamicProperty(`${this.dbName}:meta`);
    const backupShards: (string | undefined)[] = [];
    const backupCount = typeof previousMeta === 'number' ? previousMeta : 0;
    for (let i = 0; i < backupCount; i++) {
      backupShards.push(mc.world.getDynamicProperty(`${this.dbName}:${i}`) as string | undefined);
    }
    return { previousMeta, backupShards, backupGeneration };
  }

  private restoreBackup(
    previousMeta: string | number | boolean | mc.Vector3 | undefined,
    backupShards: (string | undefined)[],
    backupGeneration: number,
  ): boolean {
    if (getWriteGeneration(this.dbName) !== backupGeneration) {
      errorLog(
        `[StorageManager] Skipping rollback for ${this.dbName}: a newer write committed while backup was active.`,
      );
      return false;
    }
    try {
      if (previousMeta !== undefined) {
        mc.world.setDynamicProperty(`${this.dbName}:meta`, previousMeta);
        for (let i = 0; i < backupShards.length; i++) {
          mc.world.setDynamicProperty(`${this.dbName}:${i}`, backupShards[i]);
        }
        let cleanupIdx = backupShards.length;
        while (mc.world.getDynamicProperty(`${this.dbName}:${cleanupIdx}`) !== undefined) {
          mc.world.setDynamicProperty(`${this.dbName}:${cleanupIdx}`, undefined);
          cleanupIdx++;
        }
      } else {
        mc.world.setDynamicProperty(`${this.dbName}:meta`, undefined);
        let cleanupIdx = 0;
        while (mc.world.getDynamicProperty(`${this.dbName}:${cleanupIdx}`) !== undefined) {
          mc.world.setDynamicProperty(`${this.dbName}:${cleanupIdx}`, undefined);
          cleanupIdx++;
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Saves data to dynamic properties, handling sharding if necessary, and reports whether any failure was cleanly
   * rolled back or left storage in an indeterminate state.
   *
   * @param data Data payload to serialize and persist.
   * @returns Save outcome: 'saved', 'rolled_back', or 'indeterminate'.
   */
  saveWithStatus<T>(data: T): 'saved' | 'rolled_back' | 'indeterminate' {
    let previousMeta: string | number | boolean | mc.Vector3 | undefined;
    let backupShards: (string | undefined)[] = [];
    let backupGeneration = 0;
    let backupCompleted = false;
    try {
      const jsonString = JSON.stringify(data);
      const shardPayloads = sliceByUtf8Bytes(jsonString, chunkSize);
      const chunks = shardPayloads.length;

      ({ previousMeta, backupShards, backupGeneration } = this.readBackup());
      backupCompleted = true;

      for (let i = 0; i < chunks; i++) {
        mc.world.setDynamicProperty(`${this.dbName}:${i}`, shardPayloads[i]);
      }

      mc.world.setDynamicProperty(`${this.dbName}:meta`, chunks);
      bumpWriteGeneration(this.dbName);

      let nextIndex = chunks;
      while (mc.world.getDynamicProperty(`${this.dbName}:${nextIndex}`) !== undefined) {
        mc.world.setDynamicProperty(`${this.dbName}:${nextIndex}`, undefined); // Delete
        nextIndex++;
      }

      return 'saved';
    } catch (error) {
      const rolledBack = backupCompleted ? this.restoreBackup(previousMeta, backupShards, backupGeneration) : false;

      const msg = String(error);
      if (!msg.includes('cannot be used in early execution')) {
        errorLog(`[StorageManager] Failed to save ${this.dbName}`, error);
      }
      return rolledBack ? 'rolled_back' : 'indeterminate';
    }
  }

  /**
   * Saves data to dynamic properties, handling sharding if necessary.
   *
   * @param data Data payload to serialize and persist.
   * @returns True if saved successfully, false on error.
   */
  save<T>(data: T): boolean {
    return this.saveWithStatus(data) === 'saved';
  }

  /** Generator version of save for use with mc.system.runJob to avoid lag spikes with large data. */
  *saveJob<T>(data: T): Generator<void, void, void> {
    let previousMeta: string | number | boolean | mc.Vector3 | undefined;
    let backupShards: (string | undefined)[] = [];
    let backupGeneration = 0;
    let backupCompleted = false;
    try {
      const jsonString = JSON.stringify(data);
      yield; // Yield after stringify (heavy op)

      const shardPayloads = sliceByUtf8Bytes(jsonString, chunkSize);
      const chunks = shardPayloads.length;

      ({ previousMeta, backupShards, backupGeneration } = this.readBackup());
      backupCompleted = true;

      for (let i = 0; i < chunks; i++) {
        mc.world.setDynamicProperty(`${this.dbName}:${i}`, shardPayloads[i]);
        if (i % 2 === 0) {
          yield;
        } // Yield every 2 chunks
      }

      // Publish new shard count before cleanup yields so concurrent load() never sees missing shards.
      mc.world.setDynamicProperty(`${this.dbName}:meta`, chunks);
      bumpWriteGeneration(this.dbName);

      // Cleanup old chunks
      let nextIndex = chunks;
      while (mc.world.getDynamicProperty(`${this.dbName}:${nextIndex}`) !== undefined) {
        mc.world.setDynamicProperty(`${this.dbName}:${nextIndex}`, undefined); // Delete
        nextIndex++;
        if (nextIndex % 5 === 0) {
          yield;
        }
      }
    } catch (error) {
      if (backupCompleted) {
        this.restoreBackup(previousMeta, backupShards, backupGeneration);
      }
      const msg = String(error);
      if (!msg.includes('cannot be used in early execution')) {
        errorLog(`[StorageManager] Failed to saveJob ${this.dbName}`, error);
      }
    }
  }

  /** Loads data from dynamic properties, reassembling shards. */
  load<T>(): T | undefined {
    try {
      const meta = mc.world.getDynamicProperty(`${this.dbName}:meta`);
      if (typeof meta !== 'number') {
        // Try legacy single property load if meta missing
        const legacy = mc.world.getDynamicProperty(this.dbName);
        if (typeof legacy === 'string') {
          return JSON.parse(legacy) as T;
        }
        return undefined;
      }

      let fullString = '';
      for (let i = 0; i < meta; i++) {
        const chunk = mc.world.getDynamicProperty(`${this.dbName}:${i}`);
        if (typeof chunk !== 'string') {
          errorLog(`[StorageManager] Corrupt data for ${this.dbName}: Missing chunk ${i}`);
          return undefined;
        }
        fullString += chunk;
      }

      return JSON.parse(fullString) as T;
    } catch (error) {
      const msg = String(error);
      if (!msg.includes('cannot be used in early execution')) {
        errorLog(`[StorageManager] Failed to load ${this.dbName}`, error);
      }
      return undefined;
    }
  }

  /**
   * Update a specific portion of the stored data without replacing it entirely. Only works if the stored data is an
   * object.
   */
  update<T>(partialData: Partial<T>): boolean {
    const currentData = this.load<T>();
    if (currentData && typeof currentData === 'object' && !Array.isArray(currentData)) {
      const updatedData = { ...currentData, ...partialData };
      return this.save(updatedData);
    }
    errorLog(`[StorageManager] Cannot update non-object data for ${this.dbName}`);
    return false;
  }

  /** Deletes all data associated with this storage instance. */
  delete(): void {
    try {
      const meta = mc.world.getDynamicProperty(`${this.dbName}:meta`);
      const chunks = typeof meta === 'number' ? meta : 0;

      for (let i = 0; i < chunks; i++) {
        mc.world.setDynamicProperty(`${this.dbName}:${i}`, undefined);
      }
      // Clean up any orphaned shards beyond meta (or when meta was missing/corrupt)
      let extraIndex = chunks;
      while (mc.world.getDynamicProperty(`${this.dbName}:${extraIndex}`) !== undefined) {
        mc.world.setDynamicProperty(`${this.dbName}:${extraIndex}`, undefined);
        extraIndex++;
      }
      mc.world.setDynamicProperty(`${this.dbName}:meta`, undefined);
      // Try legacy clean up too
      mc.world.setDynamicProperty(this.dbName, undefined);
    } catch (error) {
      errorLog(`[StorageManager] Failed to delete ${this.dbName}`, error);
    }
  }
}
