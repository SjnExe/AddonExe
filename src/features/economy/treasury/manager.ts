import { StorageManager } from '@core/data/storageManager.js';
import { isDefined, isNumber } from '@lib/guards.js';

const storage = new StorageManager('exe:treasury');
const maxLedgerEntries = 50;

/** Ledger entry type recorded in the server treasury. */
export type TreasuryEntryType = 'tax' | 'mint' | 'eventPayout' | 'deposit';

/** Single auditable treasury transaction. */
export interface TreasuryEntry {
  type: TreasuryEntryType;
  amount: number;
  actor: string;
  reason: string;
  timestamp: number;
}

/** Persisted snapshot of the server tax vault and minting ledger. */
export interface TreasuryState {
  balance: number;
  totalTaxCollected: number;
  totalMinted: number;
  totalEventPayouts: number;
  entries: TreasuryEntry[];
}

/** Configuration for the server treasury (defaults to disabled). */
export interface TreasuryConfig {
  enabled: boolean;
}

/** Default configuration for the server treasury. */
export const defaultTreasuryConfig: TreasuryConfig = {
  enabled: false,
};

let activeConfig: TreasuryConfig = { ...defaultTreasuryConfig };
let state: TreasuryState = {
  balance: 0,
  totalTaxCollected: 0,
  totalMinted: 0,
  totalEventPayouts: 0,
  entries: [],
};

/**
 * Updates the active treasury configuration.
 *
 * @param config Partial treasury configuration overrides.
 */
export function setTreasuryConfig(config: Partial<TreasuryConfig>): void {
  activeConfig = { ...activeConfig, ...config };
}

/**
 * Returns the active treasury configuration.
 *
 * @returns Active treasury configuration object.
 */
export function getTreasuryConfig(): TreasuryConfig {
  return activeConfig;
}

/** Loads persisted treasury totals and ledger entries from storage. */
export function loadTreasuryState(): void {
  const data = storage.load<TreasuryState>();
  if (isDefined(data) && typeof data === 'object' && isNumber(data.balance)) {
    state = {
      balance: Math.max(0, data.balance),
      totalTaxCollected: isNumber(data.totalTaxCollected) ? Math.max(0, data.totalTaxCollected) : 0,
      totalMinted: isNumber(data.totalMinted) ? Math.max(0, data.totalMinted) : 0,
      totalEventPayouts: isNumber(data.totalEventPayouts) ? Math.max(0, data.totalEventPayouts) : 0,
      entries: Array.isArray(data.entries) ? data.entries.slice(-maxLedgerEntries) : [],
    };
    return;
  }
  state = { balance: 0, totalTaxCollected: 0, totalMinted: 0, totalEventPayouts: 0, entries: [] };
}

/**
 * Persists the current treasury state to storage.
 *
 * @returns True if storage saved successfully.
 */
export function saveTreasuryState(): boolean {
  return storage.save(state);
}

/**
 * Returns a shallow snapshot of the server treasury state.
 *
 * @returns Treasury state copy including recent ledger entries.
 */
export function getTreasurySnapshot(): TreasuryState {
  return { ...state, entries: state.entries.map((entry) => ({ ...entry })) };
}

function appendEntry(type: TreasuryEntryType, amount: number, actor: string, reason: string): void {
  state.entries.push({ type, amount, actor, reason, timestamp: Date.now() });
  if (state.entries.length > maxLedgerEntries) {
    state.entries.splice(0, state.entries.length - maxLedgerEntries);
  }
}

/**
 * Records collected server tax into the treasury vault.
 *
 * @param amount Positive tax amount to record.
 * @param reason Source description for the tax entry.
 */
export function recordTreasuryTax(amount: number, reason: string): void {
  if (!Number.isFinite(amount) || amount <= 0) {
    return;
  }
  state.balance += amount;
  state.totalTaxCollected += amount;
  appendEntry('tax', amount, 'system', reason);
  saveTreasuryState();
}

/**
 * Mints new currency directly into the treasury with full staff attribution.
 *
 * @param amount Positive amount to mint.
 * @param actor Staff member or console name.
 * @param reason Audit reason for minting.
 * @returns Result object indicating success or error message.
 */
export function mintToTreasury(amount: number, actor: string, reason: string): { ok: boolean; error?: string } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Mint amount must be a positive number.' };
  }
  const prevEntries = [...state.entries];
  state.balance += amount;
  state.totalMinted += amount;
  appendEntry('mint', amount, actor, reason);
  if (!saveTreasuryState()) {
    state.balance -= amount;
    state.totalMinted -= amount;
    state.entries = prevEntries;
    return { ok: false, error: 'Failed to persist treasury mint.' };
  }
  return { ok: true };
}

/**
 * Withdraws funds from the treasury for a staff-hosted event payout.
 *
 * @param amount Positive amount to withdraw.
 * @param actor Staff member or console name.
 * @param reason Event or payout description.
 * @returns Result object indicating success or error message.
 */
export function withdrawForEvent(amount: number, actor: string, reason: string): { ok: boolean; error?: string } {
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Withdraw amount must be a positive number.' };
  }
  if (state.balance < amount) {
    return { ok: false, error: `Insufficient treasury balance (${state.balance}).` };
  }
  const prevEntries = [...state.entries];
  state.balance -= amount;
  state.totalEventPayouts += amount;
  appendEntry('eventPayout', amount, actor, reason);
  if (!saveTreasuryState()) {
    state.balance += amount;
    state.totalEventPayouts -= amount;
    state.entries = prevEntries;
    return { ok: false, error: 'Failed to persist treasury withdrawal.' };
  }
  return { ok: true };
}
