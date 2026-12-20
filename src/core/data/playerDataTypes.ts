import type { SerializedItem } from '@core/data/itemSerializer.js';
import type * as mc from '@minecraft/server';

/** Persisted world coordinate with dimension identifier. */
export interface HomeLocation {
  x: number;
  y: number;
  z: number;
  dimensionId: string;
}

/** Pending team invitation stored on a player record. */
export interface PendingInvite {
  teamId: number;
  teamName: string;
  timestamp: number;
}

/** Incoming friend request stored on a player record. */
export interface FriendRequest {
  senderId: string;
  senderName: string;
  timestamp: number;
}

/** Per-player statistics across built-in mini-games. */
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

/** Single fixed-deposit banking entry. */
export interface FixedDepositEntry {
  id: string;
  principal: number;
  ratePercent: number;
  createdAt: number;
  maturesAt: number;
  planId: string;
}

/** Per-player bank account state. */
export interface PlayerBankData {
  savingsBalance: number;
  ambBalance: number;
  lastCycleAt: number;
  dailyWithdrawDay: string;
  dailyWithdrawCount: number;
  fixedDeposits: FixedDepositEntry[];
}

/** Pending confirmation record for a player-to-player payment. */
export interface PendingPayment {
  sourcePlayerId: string;
  targetPlayerId: string;
  amount: number;
  timestamp: number;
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

/**
 * Creates a fresh default `PlayerData` payload with isolated mutable collections.
 *
 * @returns Default player record fields excluding `name`.
 */
export function createDefaultPlayerData(): Omit<PlayerData, 'name'> {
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
