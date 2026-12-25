import { isDefined } from '@lib/guards.js';

/** Global configuration for dynamic supply-and-demand shop pricing. */
export interface DynamicPricingConfig {
  enabled: boolean;
  minMultiplier: number;
  maxMultiplier: number;
  stepPerUnit: number;
  decayPerHour: number;
}

/** Default dynamic pricing settings (disabled by default). */
export const defaultDynamicPricingConfig: DynamicPricingConfig = {
  enabled: false,
  minMultiplier: 0.5,
  maxMultiplier: 2.0,
  stepPerUnit: 0.01,
  decayPerHour: 0.1,
};

interface ItemDemandState {
  multiplier: number;
  updatedAt: number;
}

const demandMap = new Map<string, ItemDemandState>();

/** Clears in-memory dynamic pricing state (for tests or reloads). */
export function clearDynamicPricingState(): void {
  demandMap.clear();
}

/**
 * Computes the decayed multiplier drifting back toward `1.0x` based on elapsed time.
 *
 * @param current Current multiplier before decay.
 * @param elapsedMs Elapsed milliseconds since the last update.
 * @param decayPerHour Rate per hour to move back toward `1.0`.
 * @returns Decayed multiplier clamped at `1.0` when crossing neutral.
 */
export function applyMultiplierDecay(current: number, elapsedMs: number, decayPerHour: number): number {
  if (elapsedMs <= 0 || decayPerHour <= 0 || current === 1) {
    return current;
  }
  const delta = (elapsedMs / 3_600_000) * decayPerHour;
  if (current > 1) {
    return Math.max(1, current - delta);
  }
  return Math.min(1, current + delta);
}

/**
 * Returns the active dynamic price multiplier for an item after applying decay.
 *
 * @param itemKey Unique shop item key.
 * @param config Dynamic pricing configuration.
 * @param now Current epoch timestamp in milliseconds.
 * @returns Rounded multiplier within configured bounds.
 */
export function getDynamicMultiplier(
  itemKey: string,
  config: DynamicPricingConfig = defaultDynamicPricingConfig,
  now = Date.now(),
): number {
  if (!config.enabled) {
    return 1;
  }
  const state = demandMap.get(itemKey);
  if (!isDefined(state)) {
    return 1;
  }
  const elapsedMs = now > state.updatedAt ? now - state.updatedAt : 0;
  const decayed = applyMultiplierDecay(state.multiplier, elapsedMs, config.decayPerHour);
  state.multiplier = decayed;
  if (now > state.updatedAt) {
    state.updatedAt = now;
  }
  return Math.round(decayed * 1000) / 1000;
}

/**
 * Records a shop buy or sell transaction, shifting the item's multiplier within configured bounds.
 *
 * @param itemKey Unique shop item key.
 * @param action `'buy'` increases price; `'sell'` decreases price.
 * @param quantity Number of units transacted.
 * @param config Dynamic pricing configuration.
 * @param now Current epoch timestamp in milliseconds.
 * @returns The updated multiplier after the transaction.
 */
export function recordDynamicTrade(
  itemKey: string,
  action: 'buy' | 'sell',
  quantity: number,
  config: DynamicPricingConfig = defaultDynamicPricingConfig,
  now = Date.now(),
): number {
  if (!config.enabled || !Number.isFinite(quantity) || quantity <= 0) {
    return 1;
  }
  const current = getDynamicMultiplier(itemKey, config, now);
  const shift = quantity * config.stepPerUnit * (action === 'buy' ? 1 : -1);
  const next = Math.max(config.minMultiplier, Math.min(config.maxMultiplier, current + shift));
  demandMap.set(itemKey, { multiplier: next, updatedAt: now });
  return Math.round(next * 1000) / 1000;
}

/**
 * Calculates a dynamically adjusted unit price rounded to 2 decimal places.
 *
 * @param basePrice Base unit price before adjustment.
 * @param itemKey Unique shop item key.
 * @param config Dynamic pricing configuration.
 * @param now Current epoch timestamp in milliseconds.
 * @returns Dynamically adjusted unit price.
 */
export function getDynamicPrice(
  basePrice: number,
  itemKey: string,
  config: DynamicPricingConfig = defaultDynamicPricingConfig,
  now = Date.now(),
): number {
  if (!config.enabled || basePrice <= 0) {
    return basePrice;
  }
  const mult = getDynamicMultiplier(itemKey, config, now);
  return Math.max(0.01, Math.round(basePrice * mult * 100) / 100);
}
