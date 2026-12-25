import { StorageManager } from '@core/data/storageManager.js';
import { isDefined } from '@lib/guards.js';

const storage = new StorageManager('exe:quests');

/** Reset cadence for a quest or achievement. */
export type QuestScope = 'daily' | 'weekly' | 'once';

/** Configurable quest or achievement definition. */
export interface QuestDefinition {
  id: string;
  name: string;
  description: string;
  eventType: string;
  scope: QuestScope;
  target: number;
  rewardMoney: number;
}

/** Per-player progress record for a single quest definition. */
export interface QuestProgress {
  progress: number;
  completed: boolean;
  claimed: boolean;
  periodKey: string;
}

/** Configuration for the quests and achievements module (defaults to disabled). */
export interface QuestsConfig {
  enabled: boolean;
  definitions: QuestDefinition[];
}

/** Default quest configuration with sample daily, weekly, and one-time entries. */
export const defaultQuestsConfig: QuestsConfig = {
  enabled: false,
  definitions: [
    {
      id: 'daily_mine_50',
      name: 'Daily Miner',
      description: 'Break 50 blocks today.',
      eventType: 'blockBreak',
      scope: 'daily',
      target: 50,
      rewardMoney: 150,
    },
    {
      id: 'weekly_hunt_25',
      name: 'Weekly Hunter',
      description: 'Defeat 25 mobs this week.',
      eventType: 'mobKill',
      scope: 'weekly',
      target: 25,
      rewardMoney: 500,
    },
    {
      id: 'ach_first_trade',
      name: 'First Trade',
      description: 'Complete your first trade.',
      eventType: 'tradeComplete',
      scope: 'once',
      target: 1,
      rewardMoney: 250,
    },
  ],
};

let activeConfig: QuestsConfig = { ...defaultQuestsConfig };
const playerQuests = new Map<string, Record<string, QuestProgress>>();

/**
 * Computes the current reset period key for a quest scope.
 *
 * @param scope Quest reset cadence.
 * @param now Current epoch timestamp in milliseconds.
 * @returns Period key string used to detect resets.
 */
export function getQuestPeriodKey(scope: QuestScope, now = Date.now()): string {
  if (scope === 'once') {
    return 'once';
  }
  const date = new Date(now);
  if (scope === 'daily') {
    return `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`;
  }
  const mondayOffsetMs = 3 * 86_400_000;
  const week = Math.floor((now + mondayOffsetMs) / (7 * 86_400_000));
  return `w-${week}`;
}

/**
 * Updates the active quest configuration.
 *
 * @param config Partial quest configuration overrides.
 */
export function setQuestsConfig(config: Partial<QuestsConfig>): void {
  activeConfig = {
    enabled: config.enabled ?? activeConfig.enabled,
    definitions: config.definitions ?? activeConfig.definitions,
  };
}

/**
 * Returns the active quest configuration.
 *
 * @returns Active quests configuration object.
 */
export function getQuestsConfig(): QuestsConfig {
  return activeConfig;
}

let questDirty = false;

/** Loads persisted quest progress from storage. */
export function loadQuestState(): void {
  playerQuests.clear();
  questDirty = false;
  const data = storage.load<Record<string, Record<string, QuestProgress>>>();
  if (!isDefined(data) || typeof data !== 'object') {
    return;
  }
  for (const [playerId, map] of Object.entries(data)) {
    if (isDefined(map) && typeof map === 'object') {
      playerQuests.set(playerId, map);
    }
  }
}

/**
 * Persists quest progress to storage.
 *
 * @returns True if storage saved successfully.
 */
export function saveQuestState(): boolean {
  const saved = storage.save(Object.fromEntries(playerQuests.entries()));
  questDirty = !saved;
  return saved;
}

/**
 * Retries saving quest state when an earlier write failed.
 *
 * @returns True if clean or flushed successfully.
 */
export function flushQuestState(): boolean {
  if (!questDirty) {
    return true;
  }
  return saveQuestState();
}

/**
 * Increments progress for all active quests matching the given event type.
 *
 * @param playerId Player ID whose quests are updated.
 * @param eventType Event identifier (e.g. `blockBreak`, `mobKill`).
 * @param amount Progress increment (default `1`).
 * @param now Current epoch timestamp in milliseconds.
 * @returns Newly completed quest definitions.
 */
export function recordQuestEvent(playerId: string, eventType: string, amount = 1, now = Date.now()): QuestDefinition[] {
  if (!activeConfig.enabled || !Number.isFinite(amount) || amount <= 0) {
    return [];
  }
  const record = playerQuests.get(playerId) ?? {};
  const newlyCompleted: QuestDefinition[] = [];

  let changed = false;
  for (const def of activeConfig.definitions) {
    if (def.eventType !== eventType) {
      continue;
    }
    const periodKey = getQuestPeriodKey(def.scope, now);
    const existing = record[def.id];
    const entry: QuestProgress =
      isDefined(existing) && existing.periodKey === periodKey
        ? existing
        : { progress: 0, completed: false, claimed: false, periodKey };

    if (!entry.completed) {
      const nextProgress = Math.min(def.target, entry.progress + amount);
      if (nextProgress !== entry.progress) {
        changed = true;
      }
      entry.progress = nextProgress;
      if (entry.progress >= def.target) {
        entry.completed = true;
        newlyCompleted.push(def);
      }
      record[def.id] = entry;
    }
  }

  if (changed) {
    playerQuests.set(playerId, record);
    saveQuestState();
  }
  return newlyCompleted;
}

/**
 * Returns all active quest definitions paired with a player's current progress.
 *
 * @param playerId Player ID to inspect.
 * @param now Current epoch timestamp in milliseconds.
 * @returns Array of quest definitions paired with progress status.
 */
export function getPlayerQuestStatuses(
  playerId: string,
  now = Date.now(),
): Array<{ definition: QuestDefinition; status: QuestProgress }> {
  const record = playerQuests.get(playerId) ?? {};
  return activeConfig.definitions.map((definition) => {
    const periodKey = getQuestPeriodKey(definition.scope, now);
    const existing = record[definition.id];
    const status: QuestProgress =
      isDefined(existing) && existing.periodKey === periodKey
        ? existing
        : { progress: 0, completed: false, claimed: false, periodKey };
    return { definition, status };
  });
}

/**
 * Marks a completed quest as claimed and returns the reward amount.
 *
 * @param playerId Player ID claiming the reward.
 * @param questId Quest definition ID.
 * @param now Current epoch timestamp in milliseconds.
 * @returns Claim result with reward amount or error message.
 */
export function claimQuestReward(
  playerId: string,
  questId: string,
  now = Date.now(),
): { ok: boolean; error?: string; rewardMoney?: number } {
  if (!activeConfig.enabled) {
    return { ok: false, error: 'Quests are currently disabled.' };
  }
  const def = activeConfig.definitions.find((q) => q.id === questId);
  if (!isDefined(def)) {
    return { ok: false, error: `Quest "${questId}" not found.` };
  }
  const record = playerQuests.get(playerId) ?? {};
  const periodKey = getQuestPeriodKey(def.scope, now);
  const entry = record[def.id];
  if (!isDefined(entry) || entry.periodKey !== periodKey || !entry.completed) {
    return { ok: false, error: 'Quest is not completed yet.' };
  }
  if (entry.claimed) {
    return { ok: false, error: 'Quest reward already claimed.' };
  }
  entry.claimed = true;
  record[def.id] = entry;
  playerQuests.set(playerId, record);
  if (!saveQuestState()) {
    entry.claimed = false;
    return { ok: false, error: 'Failed to persist quest claim.' };
  }
  return { ok: true, rewardMoney: def.rewardMoney };
}

/**
 * Reverts a quest claim flag if reward payout fails after claiming.
 *
 * @param playerId Player ID whose claim should be reverted.
 * @param questId Quest definition ID.
 * @param now Current epoch timestamp in milliseconds.
 * @returns True if the rollback persisted cleanly.
 */
export function unclaimQuestReward(playerId: string, questId: string, now = Date.now()): boolean {
  const def = activeConfig.definitions.find((q) => q.id === questId);
  const record = playerQuests.get(playerId);
  if (!isDefined(def) || !isDefined(record)) {
    return false;
  }
  const entry = record[def.id];
  if (!isDefined(entry) || entry.periodKey !== getQuestPeriodKey(def.scope, now) || !entry.claimed) {
    return false;
  }
  entry.claimed = false;
  return saveQuestState();
}
