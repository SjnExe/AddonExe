import { getConfig } from '@core/config/configManager.js';
import { getEconomyConfig } from '@core/config/configurations.js';
import { SerializedItem, serializeItem } from '@core/data/itemSerializer.js';
import { findPlayerByName, getAllPlayersFromCache, getPlayerFromCache } from '@core/data/playerCache.js';
import { StorageManager } from '@core/data/storageManager.js';
import { hasPermission, invalidatePlayerPermissionCache } from '@core/permissions/permissionEngine.js';
import { serviceLocator } from '@core/services/serviceLocator.js';
import { calculateTaxWithPolicy, formatCurrency } from '@core/utils/economy.js';
import { debugLog, errorLog, infoLog } from '@core/utils/logger.js';
import { isDefined, isNonEmptyString } from '@lib/guards.js';
import * as mc from '@minecraft/server';
import { EntityComponentTypes } from '@minecraft/server';

const playerPropertyPrefix = 'exe:player.';

// Sharded keys
const playerNameIdMapShardPrefix = 'exe:nameIdMap_';
const playerIdNameMapShardPrefix = 'exe:idNameMap_';
const mapShardSize = 200; // Entries per shard - reduced to prevent 32KB overflow

export interface HomeLocation {
  x: number;
  y: number;
  z: number;
  dimensionId: string;
}

export interface PendingInvite {
  teamId: number;
  teamName: string;
  timestamp: number;
}

export interface FriendRequest {
  senderId: string;
  senderName: string;
  timestamp: number;
}

export interface PlayerGameStats {
  minesweeper?: {
    wins: number;
    losses: number;
    currentStreak: number;
    bestStreak: number;
    bestTimes: Partial<Record<'easy' | 'medium' | 'hard', number>>;
  };
  ttt?: { wins: number; losses: number; draws: number };
  rps?: { wins: number; losses: number };
  wordle?: { wins: number; losses: number };
  game2048?: { bestScore: number; bestTile: number; wins: number };
  connect4?: { wins: number; losses: number; draws: number };
  codebreaker?: { wins: number; losses: number };
}

export interface FixedDepositEntry {
  id: string;
  principal: number;
  ratePercent: number;
  createdAt: number;
  maturesAt: number;
  planId: string;
}

export interface PlayerBankData {
  savingsBalance: number;
  ambBalance: number;
  lastCycleAt: number;
  dailyWithdrawDay: string;
  dailyWithdrawCount: number;
  fixedDeposits: FixedDepositEntry[];
}

/** Represents persistent data and offline snapshots stored per player. */
export interface PlayerData {
  name: string;
  ranks: string[];
  rankId: string;
  homes: Record<string, HomeLocation>;
  balance: number;
  bank?: PlayerBankData;
  kitCooldowns: Record<string, number>;
  xrayNotificationsEnabled: boolean;
  lastDeathLocation: HomeLocation | undefined;
  lastLocation: (HomeLocation & { graveId?: string }) | undefined;
  deathNotificationSent: boolean;
  tpaRequestsDisabled: boolean;
  tpaBlockedPlayerIds: string[];
  gameInvitesDisabled?: boolean;
  gameInviteBlockedPlayerIds?: string[];
  announcementsMuted: boolean;
  wordleNotificationsMuted?: boolean;
  teamId: number | undefined;
  teamSettings: { autoTpAccept: boolean };
  pendingInvites: PendingInvite[];
  kills: number;
  deaths: number;
  killStreak: number;
  totalPlayTime: number; // Stored in milliseconds
  sidebarVisible: boolean;
  sidebarLayout?: 'default' | 'right' | 'left' | 'bottom';
  mailbox: SerializedItem[];
  lastDailyClaim: number;
  dailyStreak: number;
  claimedPlaytimeMilestones?: string[];
  starterKitClaimed: boolean;
  rulesAcceptedVersion?: number;
  isVanished: boolean;
  staffInventoryMode?: 'survival' | 'staff';
  staffAutoSwapInventory?: boolean;
  friends?: string[];
  friendRequests?: FriendRequest[];
  friendSettings?: { autoTpAccept: boolean };
  gameStats?: PlayerGameStats;
  offlineInventory?: Record<number, SerializedItem>;
  offlineEquipment?: Partial<Record<mc.EquipmentSlot, SerializedItem>>;
  offlineEnderChest?: Record<number, SerializedItem>;
  pendingInventoryClear?: boolean;
  pendingEnderChestWipe?: boolean;
  pendingOfflineInventorySync?: boolean;
  pendingOfflineEnderChestSync?: boolean;
  pendingOfflineInventoryModifications?: Record<number, SerializedItem | null>;
  pendingOfflineEquipmentModifications?: Partial<Record<mc.EquipmentSlot, SerializedItem | null>>;
  pendingOfflineEnderChestModifications?: Record<number, SerializedItem | null>;
  recoveredEscrowIds?: string[];
  needsSave?: boolean;
}

const activePlayerData = new Map<string, PlayerData>();
const sessionStartTimes = new Map<string, number>();

const playerNameIdMap = new Map<string, string>();
const playerIdNameMap = new Map<string, string>();

/** A flag indicating that the name-to-ID map has changed and needs to be saved. */
export let isNameIdMapDirty = false;

/** Creates a fresh default PlayerData object with isolated mutable collections. */
function createDefaultPlayerData(): Omit<PlayerData, 'name'> {
  return {
    ranks: ['member'],
    rankId: 'member',
    homes: {},
    balance: 0,
    kitCooldowns: {},
    xrayNotificationsEnabled: false,
    lastDeathLocation: undefined,
    lastLocation: undefined,
    deathNotificationSent: true,
    tpaRequestsDisabled: false,
    tpaBlockedPlayerIds: [],
    gameInvitesDisabled: false,
    gameInviteBlockedPlayerIds: [],
    announcementsMuted: false,
    wordleNotificationsMuted: false,
    teamId: undefined,
    teamSettings: { autoTpAccept: false },
    pendingInvites: [],
    kills: 0,
    deaths: 0,
    killStreak: 0,
    totalPlayTime: 0,
    sidebarVisible: true,
    sidebarLayout: 'default',
    mailbox: [],
    lastDailyClaim: 0,
    dailyStreak: 0,
    claimedPlaytimeMilestones: [],
    starterKitClaimed: false,
    isVanished: false,
    friends: [],
    friendRequests: [],
    friendSettings: { autoTpAccept: false },
  };
}

// --- Generic Data Handling ---

/**
 * A generic function to update a player's data. It handles getting the data, running a modification callback, and
 * saving the data. Supports updating offline players by temporarily loading their data.
 *
 * @param playerId The ID of the player to update.
 * @param modificationCallback A callback that receives the player data and modifies it.
 * @returns True if the data was updated and saved (or marked dirty in cache), false otherwise.
 */
export function updatePlayerData(playerId: string, modificationCallback: (pData: PlayerData) => void): boolean {
  let pData = activePlayerData.get(playerId);
  let wasCached = true;

  if (!isDefined(pData)) {
    wasCached = false;
    pData = loadPlayerData(playerId) ?? undefined;
  }

  if (isDefined(pData)) {
    modificationCallback(pData);
    if (wasCached) {
      pData.needsSave = true; // Mark as dirty for auto-save
      return true;
    }
    // For offline players, save immediately and always evict from cache so failed saves aren't masked by cached state
    activePlayerData.set(playerId, pData);
    const saved = savePlayerData(playerId);
    activePlayerData.delete(playerId);
    return saved;
  }
  errorLog(`[PlayerDataManager] Failed to update data for player ${playerId}: Not found.`);
  return false;
}

/** Resets all in-memory caches and state variables. */
export function cleanupPlayerDataManager() {
  activePlayerData.clear();
  sessionStartTimes.clear();
  playerNameIdMap.clear();
  playerIdNameMap.clear();
  pendingPayments.clear();
  isNameIdMapDirty = false;
  debugLog('[PlayerDataManager] All in-memory caches have been cleared.');
}

/** Helper to save a map across multiple dynamic properties (shards) respecting Bedrock's 32KB property limit. */
function saveShardedMap(map: Map<string, string>, prefix: string) {
  const maxShardBytes = 28_000;
  const world = mc.world;
  let shardIndex = 0;
  let currentChunk: [string, string][] = [];
  let estimatedBytes = 2; // '[]'

  const flushChunk = () => {
    if (currentChunk.length === 0) {
      return;
    }
    world.setDynamicProperty(`${prefix}${shardIndex}`, JSON.stringify(currentChunk));
    shardIndex++;
    currentChunk = [];
    estimatedBytes = 2;
  };

  for (const entry of map.entries()) {
    // Conservative worst-case UTF-8 byte estimate (3 bytes per UTF-16 code unit + JSON overhead)
    const entryBytes = (entry[0].length + entry[1].length) * 3 + 12;
    if (
      currentChunk.length > 0 &&
      (currentChunk.length >= mapShardSize || estimatedBytes + entryBytes > maxShardBytes)
    ) {
      flushChunk();
    }
    currentChunk.push(entry);
    estimatedBytes += entryBytes;
  }
  flushChunk();

  // Cleanup stale shards if the map shrank
  let nextIndex = shardIndex;
  while (world.getDynamicProperty(`${prefix}${nextIndex}`) !== undefined) {
    world.setDynamicProperty(`${prefix}${nextIndex}`, undefined);
    nextIndex++;
  }
}

/** Helper to load a map from multiple dynamic property shards. */
function loadShardedMap(map: Map<string, string>, shardPrefix: string): void {
  let i = 0;
  const world = mc.world;
  for (;;) {
    const data = world.getDynamicProperty(`${shardPrefix}${i}`) as string | undefined;
    if (!isNonEmptyString(data)) {
      break;
    }
    try {
      const entries = JSON.parse(data) as [string, string][];
      for (let j = 0; j < entries.length; j++) {
        const entry = entries[j];
        if (entry) {
          map.set(entry[0], entry[1]);
        }
      }
    } catch (error) {
      errorLog(`[PlayerDataManager] Failed to load shard ${shardPrefix}${i}: ${String(error)}`);
    }
    i++;
  }
}

/** Saves the player name-to-ID map to a dynamic property. */
export function saveNameIdMap() {
  try {
    saveShardedMap(playerNameIdMap, playerNameIdMapShardPrefix);
    saveShardedMap(playerIdNameMap, playerIdNameMapShardPrefix);

    isNameIdMapDirty = false;
    debugLog('[PlayerDataManager] Saved name-to-ID maps (Sharded).');
  } catch (error: unknown) {
    const stack = error instanceof Error ? error.stack : String(error);
    errorLog(`[PlayerDataManager] Failed to save name-to-ID map: ${stack}`);
  }
}

/** Loads the player name-to-ID and ID-to-name maps from sharded dynamic properties. */
export function loadNameIdMap() {
  try {
    loadShardedMap(playerNameIdMap, playerNameIdMapShardPrefix);
    loadShardedMap(playerIdNameMap, playerIdNameMapShardPrefix);

    debugLog(`[PlayerDataManager] Loaded maps. Name->ID: ${playerNameIdMap.size}, ID->Name: ${playerIdNameMap.size}`);
  } catch (error: unknown) {
    const stack = error instanceof Error ? error.stack : String(error);
    errorLog(`[PlayerDataManager] Failed to load name-to-ID map: ${stack}`);
  }
}

/**
 * Saves a single player's data to a unique dynamic property.
 *
 * @param playerId The ID of the player to save.
 * @returns True if successful, false otherwise.
 */
export function snapshotOnlinePlayerContainers(player: mc.Player, pData: PlayerData): void {
  try {
    if (!player.isValid || pData.staffInventoryMode === 'staff') {
      return;
    }
    const invComp = player.getComponent(EntityComponentTypes.Inventory) as mc.EntityInventoryComponent | undefined;
    if (isDefined(invComp?.container)) {
      const slots: Record<number, SerializedItem> = {};
      for (let i = 0; i < invComp.container.size; i++) {
        const item = invComp.container.getItem(i);
        if (isDefined(item)) {
          slots[i] = serializeItem(item);
        }
      }
      pData.offlineInventory = slots;
    }

    const equipComp = player.getComponent(EntityComponentTypes.Equippable) as mc.EntityEquippableComponent | undefined;
    if (isDefined(equipComp)) {
      const equip: Partial<Record<mc.EquipmentSlot, SerializedItem>> = {};
      const eqSlots = [
        mc.EquipmentSlot.Head,
        mc.EquipmentSlot.Chest,
        mc.EquipmentSlot.Legs,
        mc.EquipmentSlot.Feet,
        mc.EquipmentSlot.Offhand,
      ];
      for (const slot of eqSlots) {
        const eqItem = equipComp.getEquipment(slot);
        if (isDefined(eqItem)) {
          equip[slot] = serializeItem(eqItem);
        }
      }
      pData.offlineEquipment = equip;
    }

    const enderComp = player.getComponent(EntityComponentTypes.EnderInventory) as
      mc.EntityEnderInventoryComponent | undefined;
    if (isDefined(enderComp?.container)) {
      const ecSlots: Record<number, SerializedItem> = {};
      for (let i = 0; i < enderComp.container.size; i++) {
        const item = enderComp.container.getItem(i);
        if (isDefined(item)) {
          ecSlots[i] = serializeItem(item);
        }
      }
      pData.offlineEnderChest = ecSlots;
    }
  } catch {
    // Ignore container snapshot errors in mock/early states
  }
}

/**
 * Persists cached player data to dynamic property storage, optionally capturing container snapshots.
 *
 * @param playerId Entity ID of the target player.
 * @param includeContainers Whether to snapshot and persist inventory and ender chest slots.
 * @returns True if player data was saved successfully, false on error or write failure.
 */
export function savePlayerData(playerId: string, includeContainers = false): boolean {
  if (!activePlayerData.has(playerId)) {
    errorLog(`[PlayerDataManager] Attempted to save data for non-cached player: ${playerId}`);
    return false;
  }
  try {
    const playerData = activePlayerData.get(playerId);
    if (isDefined(playerData)) {
      if (includeContainers) {
        const onlinePlayer = getPlayerFromCache(playerId);
        if (isDefined(onlinePlayer)) {
          snapshotOnlinePlayerContainers(onlinePlayer, playerData);
        }
      }
      // Update Playtime before saving
      const now = Date.now();
      const sessionStart = sessionStartTimes.get(playerId);
      if (isDefined(sessionStart)) {
        const sessionDuration = now - sessionStart;
        playerData.totalPlayTime = playerData.totalPlayTime + sessionDuration;
        // Reset session start to now to avoid double counting if saved multiple times
        sessionStartTimes.set(playerId, now);
      }

      const storage = new StorageManager(`${playerPropertyPrefix}${playerId}`);
      const saved = storage.save(playerData);
      if (saved) {
        playerData.needsSave = false;
      }
      return saved;
    }
  } catch (error: unknown) {
    const stack = error instanceof Error ? error.stack : String(error);
    errorLog(`[PlayerDataManager] Failed to save data for player ${playerId}: ${stack}`);
  }
  return false;
}

/**
 * Synchronously flushes and saves all active players marked as dirty (`needsSave`), and flushes dirty name-to-ID
 * mappings.
 */
export function flushAllActivePlayerData(): void {
  for (const [playerId, data] of activePlayerData.entries()) {
    if (data.needsSave) {
      savePlayerData(playerId);
    }
  }
  if (isNameIdMapDirty) {
    saveNameIdMap();
  }
}

/**
 * Loads a single player's data from their unique dynamic property into the cache.
 *
 * @param playerId The ID of the player to load.
 * @returns The loaded player data, or undefined if not found.
 */
export function loadPlayerData(playerId: string): PlayerData | undefined {
  // Safe Load: If data is already in memory, return it to avoid overwriting with stale disk data.
  if (activePlayerData.has(playerId)) {
    return activePlayerData.get(playerId)!;
  }

  try {
    const storage = new StorageManager(`${playerPropertyPrefix}${playerId}`);
    const loadedData = storage.load<Partial<PlayerData>>();

    if (isDefined(loadedData)) {
      // Merge with fresh defaults to ensure all properties exist without sharing mutable references
      const playerData: PlayerData = {
        name: 'Unknown', // Placeholder, will be updated by getOrCreate
        ...createDefaultPlayerData(),
        ...loadedData,
      };

      activePlayerData.set(playerId, playerData);
      return playerData;
    }
  } catch (error: unknown) {
    const stack = error instanceof Error ? error.stack : String(error);
    errorLog(`[PlayerDataManager] Failed to load data for player ${playerId}: ${stack}`);
  }
  return undefined;
}

/** Updates the name-to-ID map if the player's name has changed. */
function _updateNameMap(player: mc.Player) {
  if (player.isValid === false) {
    return;
  }
  try {
    const playerName = player.name;
    const playerNameLower = playerName.toLowerCase();
    // Update if ID mismatch (name change) OR if ID not in reverse map (init)
    if (playerNameIdMap.get(playerNameLower) !== player.id || !playerIdNameMap.has(player.id)) {
      const oldName = playerIdNameMap.get(player.id);
      if (isNonEmptyString(oldName)) {
        playerNameIdMap.delete(oldName.toLowerCase());
      }
      playerNameIdMap.set(playerNameLower, player.id);
      playerIdNameMap.set(player.id, playerName);
      isNameIdMapDirty = true;
    }
  } catch {
    // Player invalidated concurrently
  }
}

/**
 * Creates a new player data object with default values.
 *
 * @param player Active Minecraft player instance.
 * @returns The newly created player data record.
 */
function _createNewPlayerData(player: mc.Player): PlayerData {
  let playerName = '';
  try {
    if (player.isValid !== false) {
      playerName = player.name;
    }
  } catch {
    // Fall back to stored map
  }
  if (!playerName) {
    playerName = playerIdNameMap.get(player.id) ?? '';
  }
  if (!playerName) {
    throw new Error(`Cannot initialize player data for ${player.id}: player name is unavailable`);
  }
  const config = getConfig();
  const economyConfig = getEconomyConfig();
  const newPlayerData: PlayerData = {
    name: playerName,
    ...createDefaultPlayerData(),
    ranks: [...config.playerDefaults.ranks],
    rankId: config.playerDefaults.rankId,
    balance: economyConfig.startingBalance,
    xrayNotificationsEnabled: config.playerDefaults.xrayNotificationsEnabled,
  };
  activePlayerData.set(player.id, newPlayerData);
  sessionStartTimes.set(player.id, Date.now());
  if (!savePlayerData(player.id)) {
    newPlayerData.needsSave = true;
  }
  return newPlayerData;
}

/**
 * Gets a player's data from the cache, or loads/creates it if it doesn't exist.
 *
 * @param player Active Minecraft player instance.
 * @returns The active or newly initialized player data record.
 */
export function getOrCreatePlayer(player: mc.Player): PlayerData {
  if (!isDefined(player) || player.isValid === false) {
    throw new Error('getOrCreatePlayer called with invalid/undefined player object');
  }
  _updateNameMap(player);

  let pData = activePlayerData.get(player.id);

  if (!isDefined(pData)) {
    pData = loadPlayerData(player.id) ?? undefined;
  }

  if (!isDefined(pData)) {
    return _createNewPlayerData(player);
  }

  // Ensure name in data matches current player name
  try {
    if (pData.name !== player.name) {
      updatePlayerData(player.id, (data) => {
        data.name = player.name;
      });
    }
  } catch {
    // Player invalidated concurrently
  }

  if (!sessionStartTimes.has(player.id)) {
    sessionStartTimes.set(player.id, Date.now());
  }

  return pData;
}

/**
 * Gets a player's ID from their name via the lookup map.
 *
 * @param playerName The name of the player.
 * @returns The player's ID, or undefined if not found.
 */
export function getPlayerIdByName(playerName: string): string | undefined {
  return playerNameIdMap.get(playerName.toLowerCase());
}

/**
 * Gets a player's name from their ID via the lookup map.
 *
 * @param playerId The ID of the player.
 * @returns The player's name, or undefined if not found.
 */
export function getPlayerNameById(playerId: string): string | undefined {
  return playerIdNameMap.get(playerId);
}

/**
 * Gets a player's data from the in-memory cache.
 *
 * @param playerId
 */
export function getPlayer(playerId: string): PlayerData | undefined {
  return activePlayerData.get(playerId);
}

/**
 * Handles a player leaving the server by removing them from the cache.
 *
 * @param playerId
 */
export function handlePlayerLeave(playerId: string) {
  if (activePlayerData.has(playerId)) {
    savePlayerData(playerId, true);
    activePlayerData.delete(playerId);
    sessionStartTimes.delete(playerId);
    debugLog(`[PlayerDataManager] Unloaded data for player ${playerId} from cache.`);
  }
}

/** Gets all active (online) player data from the cache. */
export function getAllPlayerData(): Map<string, PlayerData> {
  return activePlayerData;
}

/** Gets the map of all known player names and their corresponding IDs. */
export function getAllPlayerNameIdMap(): Map<string, string> {
  return playerNameIdMap;
}

/** Gets a list of all known players with their correct display names. */
export function getAllKnownPlayers(): { id: string; name: string }[] {
  const players: { id: string; name: string }[] = [];
  if (playerIdNameMap.size > 0) {
    for (const [id, name] of playerIdNameMap.entries()) {
      players.push({ id, name });
    }
  } else {
    // Fallback to name map if ID map is empty/not loaded yet
    for (const [name, id] of playerNameIdMap.entries()) {
      players.push({ id, name }); // name is lowercase
    }
  }
  return players;
}

/**
 * Returns a list of online players visible to the observer.
 *
 * @param observer The player viewing the list.
 */
export function getVisiblePlayers(observer: mc.Player): mc.Player[] {
  // Optimization: Use cache
  const allPlayers = getAllPlayersFromCache();

  // Staff (Level <= 2) can see everyone
  if (hasPermission(observer, 'group.mod')) {
    return allPlayers;
  }

  return allPlayers.filter((p) => {
    // Observer is regular player
    // Hide vanished players
    const targetData = getPlayer(p.id);
    return !(isDefined(targetData) && targetData.isVanished);
  });
}

/**
 * Finds a player by name, respecting vanish visibility rules.
 *
 * @param name The name to search for.
 * @param observer The player performing the search.
 * @returns The matching visible mc.Player reference if online and not vanished, otherwise undefined.
 */
export function findVisiblePlayerByName(name: string, observer: mc.Player): mc.Player | undefined {
  const player = findPlayerByName(name);
  if (!isDefined(player) || player.isValid === false) {
    return undefined;
  }
  const pData = getPlayer(player.id);
  if (pData?.isVanished && !hasPermission(observer, 'group.mod')) {
    return undefined;
  }
  return player;
}

// --- Pending Payment Management ---

export interface PendingPayment {
  sourcePlayerId: string;
  targetPlayerId: string;
  amount: number;
  timestamp: number;
}

const pendingPayments = new Map<string, PendingPayment>();

export function createPendingPayment(sourcePlayerId: string, targetPlayerId: string, amount: number) {
  pendingPayments.set(sourcePlayerId, {
    sourcePlayerId,
    targetPlayerId,
    amount,
    timestamp: Date.now(),
  });
}

export function getPendingPayment(sourcePlayerId: string): PendingPayment | undefined {
  return pendingPayments.get(sourcePlayerId);
}

export function clearPendingPayment(sourcePlayerId: string) {
  pendingPayments.delete(sourcePlayerId);
}

export function clearExpiredPayments() {
  const config = getConfig();
  const timeout = config.economy.paymentConfirmationTimeout * 1000; // convert to ms
  const now = Date.now();

  for (const [playerId, payment] of pendingPayments.entries()) {
    if (now - payment.timestamp > timeout) {
      pendingPayments.delete(playerId);
      const player = getPlayerFromCache(playerId);
      if (isDefined(player)) {
        player.sendMessage('§cYour pending payment has expired.');
      }
    }
  }
}

// --- Dimension Lock State Management ---

const netherLockKey = 'exe:dimensionLock_nether';
const endLockKey = 'exe:dimensionLock_end';

export function getLockState(dimension: string): boolean {
  const key = dimension === 'nether' ? netherLockKey : endLockKey;
  try {
    return (mc.world.getDynamicProperty(key) as boolean | undefined) === true;
  } catch {
    return false;
  }
}

export function setLockState(dimension: string, isLocked: boolean) {
  const key = dimension === 'nether' ? netherLockKey : endLockKey;
  try {
    mc.world.setDynamicProperty(key, isLocked);
  } catch {
    errorLog(`[DimensionLock] Failed to set lock state for ${dimension}.`);
  }
}

// --- Data Modification Wrappers ---

export function setPlayerRank(playerId: string, rankId: string) {
  updatePlayerData(playerId, (pData) => {
    pData.rankId = rankId;
  });
  invalidatePlayerPermissionCache(playerId);
}

export function setPlayerRanks(playerId: string, ranks: string[]) {
  updatePlayerData(playerId, (pData) => {
    pData.ranks = ranks;
  });
  invalidatePlayerPermissionCache(playerId);
}

export function setPlayerAnnouncementsMuted(playerId: string, isMuted: boolean) {
  updatePlayerData(playerId, (pData) => {
    pData.announcementsMuted = isMuted;
  });
}

export function setTpaRequestsDisabled(playerId: string, isDisabled: boolean) {
  updatePlayerData(playerId, (pData) => {
    pData.tpaRequestsDisabled = isDisabled;
  });
}

export function addTpaBlockedPlayer(playerId: string, blockedPlayerId: string) {
  updatePlayerData(playerId, (pData) => {
    if (!pData.tpaBlockedPlayerIds.includes(blockedPlayerId)) {
      pData.tpaBlockedPlayerIds.push(blockedPlayerId);
    }
  });
}

export function removeTpaBlockedPlayer(playerId: string, unblockedPlayerId: string) {
  updatePlayerData(playerId, (pData) => {
    pData.tpaBlockedPlayerIds = pData.tpaBlockedPlayerIds.filter((id) => id !== unblockedPlayerId);
  });
}

export function setPlayerHome(playerId: string, homeName: string, location: HomeLocation) {
  updatePlayerData(playerId, (pData) => {
    pData.homes[homeName] = location;
  });
}

export function deletePlayerHome(playerId: string, homeName: string) {
  updatePlayerData(playerId, (pData) => {
    delete pData.homes[homeName];
  });
}

/**
 * Sets a player's economy balance within configured bounds and updates the leaderboard service if available.
 *
 * @param playerId Unique player identifier.
 * @param newBalance Target balance value to clamp and persist.
 */
export function setPlayerBalance(playerId: string, newBalance: number) {
  const economyConfig = getEconomyConfig();
  const min = economyConfig.minBalance;
  const max = economyConfig.maxBalance;

  updatePlayerData(playerId, (pData) => {
    const clampedBalance = Math.max(min, Math.min(newBalance, max));
    const oldBal = pData.balance;
    // Strict 2-decimal precision
    pData.balance = Number.parseFloat(clampedBalance.toFixed(2));
    if (economyConfig.logToConsole) {
      infoLog(`[Economy] Set balance for ${pData.name}: ${oldBal} -> ${pData.balance}`);
    }
    serviceLocator.getService('economy.leaderboard')?.updateAndSaveLeaderboard?.(playerId, pData.name, pData.balance);
  });
}

/**
 * Adjusts a player's balance by `amount`, clamped to configured min/max limits.
 *
 * @param playerId Player identifier.
 * @param amount Signed currency delta.
 * @param idempotencyKey Optional receipt key persisted in player data to prevent duplicate application on retry.
 * @returns True if the player balance was updated and saved (or marked dirty), false otherwise.
 */
/**
 * Atomically adjusts a player's balance and reports both success and the actual clamped delta applied.
 *
 * @param playerId Player identifier.
 * @param amount Signed currency delta.
 * @param idempotencyKey Optional receipt key persisted in player data to prevent duplicate application on retry.
 * @returns Object with `success` flag and `appliedDelta` actually added/subtracted after clamping.
 */
export function incrementPlayerBalanceWithDelta(
  playerId: string,
  amount: number,
  idempotencyKey?: string,
): { success: boolean; appliedDelta: number } {
  if (!Number.isFinite(amount)) {
    return { success: false, appliedDelta: 0 };
  }
  const economyConfig = getEconomyConfig();
  const min = economyConfig.minBalance;
  const max = economyConfig.maxBalance;
  let appliedDelta = 0;

  const ok = updatePlayerData(playerId, (pData) => {
    if (isNonEmptyString(idempotencyKey) && pData.recoveredEscrowIds?.includes(idempotencyKey)) {
      return;
    }
    // Ensure current balance is treated as a number to prevent string concatenation or NaN issues
    const currentBal = Number(pData.balance);
    const safeBal = Number.isNaN(currentBal) ? 0 : currentBal;
    const potentialBalance = safeBal + amount;
    const clampedBalance = Math.max(min, Math.min(potentialBalance, max));
    const nextBalance = Number.parseFloat(clampedBalance.toFixed(2));
    appliedDelta = Number.parseFloat((nextBalance - safeBal).toFixed(2));
    pData.balance = nextBalance;

    // Only mark idempotencyKey when full requested amount was applied (or negative charge)
    if (isNonEmptyString(idempotencyKey) && (amount <= 0 || Math.abs(appliedDelta - amount) <= 0.001)) {
      pData.recoveredEscrowIds = [...(pData.recoveredEscrowIds ?? []), idempotencyKey].slice(-64);
    }
    if (economyConfig.logToConsole) {
      infoLog(
        `[Economy] Updating balance for ${pData.name}. Old: ${safeBal}, Change: ${amount}, Applied: ${appliedDelta}, New: ${pData.balance}`,
      );
    }
    serviceLocator.getService('economy.leaderboard')?.updateAndSaveLeaderboard?.(playerId, pData.name, pData.balance);
  });

  return { success: ok, appliedDelta: ok ? appliedDelta : 0 };
}

/**
 * Atomically adjusts a player's balance and returns whether the update succeeded.
 *
 * @param playerId Player identifier.
 * @param amount Signed currency delta.
 * @param idempotencyKey Optional receipt key to prevent duplicate application on retry.
 * @returns True if the player balance was updated and saved (or marked dirty), false otherwise.
 */
export function incrementPlayerBalance(playerId: string, amount: number, idempotencyKey?: string): boolean {
  return incrementPlayerBalanceWithDelta(playerId, amount, idempotencyKey).success;
}

export function setKitCooldown(playerId: string, kitName: string, timestamp: number) {
  updatePlayerData(playerId, (pData) => {
    pData.kitCooldowns[kitName] = timestamp;
  });
}

export function setPlayerXrayNotifications(playerId: string, status: boolean) {
  updatePlayerData(playerId, (pData) => {
    pData.xrayNotificationsEnabled = status;
  });
}

export function setPlayerLastDeathLocation(playerId: string, location: HomeLocation | undefined) {
  updatePlayerData(playerId, (pData) => {
    pData.lastDeathLocation = location;
    if (isDefined(location)) {
      pData.deathNotificationSent = false;
    }
  });
}

/**
 * Updates a player's stored last location for `/back`.
 *
 * @param playerId Player identifier.
 * @param location Last location coordinates and optional grave ID, or undefined to clear.
 */
export function setPlayerLastLocation(playerId: string, location: (HomeLocation & { graveId?: string }) | undefined) {
  updatePlayerData(playerId, (pData) => {
    pData.lastLocation = location;
  });
}

export function setDeathNotificationSent(playerId: string, status: boolean) {
  updatePlayerData(playerId, (pData) => {
    pData.deathNotificationSent = status;
  });
}

// --- Economy Specific Logic ---

export function getBalance(playerId: string): number | undefined {
  const pData = getPlayer(playerId);
  return (isDefined(pData) ? pData.balance : undefined) ?? undefined;
}

/**
 * Transfers currency from one player to another, applying configured tax and balance limits.
 *
 * @param sourcePlayerId Sender player ID.
 * @param targetPlayerId Recipient player ID.
 * @param amount Positive transfer amount.
 * @returns Transfer result containing success flag and status message.
 */
export function transfer(
  sourcePlayerId: string,
  targetPlayerId: string,
  amount: number,
): { success: boolean; message: string } {
  if (sourcePlayerId === targetPlayerId) {
    return { success: false, message: 'You cannot transfer money to yourself.' };
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, message: 'Transfer amount must be positive.' };
  }

  // 1. Get Source Data
  const sourceData = getPlayer(sourcePlayerId);
  if (!isDefined(sourceData)) {
    return { success: false, message: 'Could not find your player data.' };
  }

  const currentSourceBal = Number(sourceData.balance);
  if (Number.isNaN(currentSourceBal) || currentSourceBal < amount) {
    return { success: false, message: 'You do not have enough money for this transaction.' };
  }

  // 2. Get Target Data (Load if offline)
  // Check if target is already cached to decide if we should unload later
  const targetIsCached = activePlayerData.has(targetPlayerId);
  let targetData = activePlayerData.get(targetPlayerId);

  if (!isDefined(targetData)) {
    targetData = loadPlayerData(targetPlayerId);
  }

  if (!isDefined(targetData)) {
    return { success: false, message: "Could not find the target player's data." };
  }

  const economyConfig = getEconomyConfig();
  const max = economyConfig.maxBalance;
  const currentTargetBal = Number(targetData.balance);
  const safeTargetBal = Number.isNaN(currentTargetBal) ? 0 : currentTargetBal;

  const taxPolicy = economyConfig.transferTax;
  const { tax, netAmount } = isDefined(taxPolicy)
    ? calculateTaxWithPolicy(amount, taxPolicy)
    : { tax: 0, netAmount: amount };
  if (netAmount <= 0) {
    if (!targetIsCached) {
      activePlayerData.delete(targetPlayerId);
    }
    return { success: false, message: 'Transfer amount is too small after tax.' };
  }

  if (safeTargetBal + netAmount > max) {
    if (!targetIsCached) {
      activePlayerData.delete(targetPlayerId);
    }
    return {
      success: false,
      message: `Transfer failed. The target player cannot hold more than ${formatCurrency(max)}.`,
    };
  }

  // 3. Execute Transaction (Atomic In-Memory with configurable Transfer Tax)
  try {
    const newSourceBal = Number.parseFloat((currentSourceBal - amount).toFixed(2));
    const newTargetBal = Number.parseFloat((safeTargetBal + netAmount).toFixed(2));

    // Apply Source
    sourceData.balance = newSourceBal;
    sourceData.needsSave = true;

    // Force Save Source (Transaction Safety)
    if (!savePlayerData(sourcePlayerId)) {
      sourceData.balance = currentSourceBal;
      if (!targetIsCached) {
        activePlayerData.delete(targetPlayerId);
      }
      return { success: false, message: 'Transfer failed: could not save sender balance.' };
    }

    // Apply Target
    targetData.balance = newTargetBal;

    let targetSaved = false;
    if (targetIsCached) {
      targetData.needsSave = true;
      targetSaved = savePlayerData(targetPlayerId);
    } else {
      activePlayerData.set(targetPlayerId, targetData);
      targetSaved = savePlayerData(targetPlayerId);
      if (targetSaved) {
        activePlayerData.delete(targetPlayerId);
        debugLog(`[Economy] Unloaded offline target ${targetPlayerId} after transfer.`);
      }
    }

    if (!targetSaved) {
      targetData.balance = safeTargetBal;
      if (!targetIsCached) {
        activePlayerData.delete(targetPlayerId);
      }
      sourceData.balance = currentSourceBal;
      sourceData.needsSave = true;
      savePlayerData(sourcePlayerId);
      return { success: false, message: 'Transfer failed: could not save recipient balance.' };
    }

    serviceLocator
      .getService('economy.leaderboard')
      ?.updateAndSaveLeaderboard?.(sourcePlayerId, sourceData.name, sourceData.balance);
    serviceLocator
      .getService('economy.leaderboard')
      ?.updateAndSaveLeaderboard?.(targetPlayerId, targetData.name, targetData.balance);

    if (economyConfig.logToConsole) {
      infoLog(
        `[Economy] Transfer: ${sourceData.name} -> ${targetData.name} ($${amount}). New Bals: ${newSourceBal} / ${newTargetBal}`,
      );
    }

    const taxMsg = tax > 0 ? ` (Tax: ${formatCurrency(tax)}, Received: ${formatCurrency(netAmount)})` : '';
    return { success: true, message: `Transfer successful.${taxMsg}` };
  } catch (error) {
    errorLog(`[Economy] Transfer transaction error: ${String(error)}`);
    return { success: false, message: 'An internal error occurred during transfer.' };
  }
}

// --- Stats Management ---

export function incrementKillCount(playerId: string) {
  updatePlayerData(playerId, (pData) => {
    pData.kills = (pData.kills || 0) + 1;
  });
}

export function incrementDeathCount(playerId: string) {
  updatePlayerData(playerId, (pData) => {
    pData.deaths = (pData.deaths || 0) + 1;
  });
}

export function incrementKillStreak(playerId: string) {
  updatePlayerData(playerId, (pData) => {
    pData.killStreak = (pData.killStreak || 0) + 1;
  });
}

export function resetKillStreak(playerId: string) {
  updatePlayerData(playerId, (pData) => {
    pData.killStreak = 0;
  });
}

/** Gets the total playtime in milliseconds (historical + current session). */
export function getPlayTime(playerId: string): number {
  const pData = getPlayer(playerId);
  if (!isDefined(pData)) {
    return 0;
  }

  let currentSessionTime = 0;
  const start = sessionStartTimes.get(playerId);
  if (isDefined(start)) {
    currentSessionTime = Date.now() - start;
  }

  return pData.totalPlayTime + currentSessionTime;
}

export function setSidebarVisible(playerId: string, visible: boolean) {
  updatePlayerData(playerId, (pData) => {
    pData.sidebarVisible = visible;
  });
}

export function getSidebarVisible(playerId: string): boolean {
  const pData = getPlayer(playerId);
  return (isDefined(pData) ? pData.sidebarVisible : undefined) ?? false;
}

export function setSidebarLayout(playerId: string, layout: 'default' | 'right' | 'left' | 'bottom') {
  updatePlayerData(playerId, (pData) => {
    pData.sidebarLayout = layout;
  });
}

export function getSidebarLayout(playerId: string): 'default' | 'right' | 'left' | 'bottom' {
  const pData = getPlayer(playerId);
  return (isDefined(pData) ? pData.sidebarLayout : undefined) ?? 'default';
}
