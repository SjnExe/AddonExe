import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';

import { StorageManager } from '@core/data/storageManager.js';

import {
  applyMultiplierDecay,
  clearDynamicPricingState,
  getDynamicMultiplier,
  getDynamicPrice,
  recordDynamicTrade,
} from '../shop/dynamicPricing.js';
import {
  getTreasurySnapshot,
  loadTreasuryState,
  mintToTreasury,
  recordTreasuryTax,
  withdrawForEvent,
} from '../treasury/manager.js';

describe('Server Treasury Manager', () => {
  let stored: unknown;
  let saveSpy: ReturnType<typeof spyOn>;
  let loadSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    stored = undefined;
    saveSpy = spyOn(StorageManager.prototype, 'save').mockImplementation((data: unknown) => {
      stored = data;
      return true;
    });
    loadSpy = spyOn(StorageManager.prototype, 'load').mockImplementation(() => stored);
    loadTreasuryState();
  });

  afterEach(() => {
    saveSpy.mockRestore();
    loadSpy.mockRestore();
  });

  it('tracks tax collection, admin minting, and event payouts separately', () => {
    recordTreasuryTax(100, 'Shop tax');
    expect(mintToTreasury(500, 'Admin', 'Season kickoff').ok).toBeTrue();
    expect(withdrawForEvent(250, 'Admin', 'Parkour prize').ok).toBeTrue();
    expect(withdrawForEvent(1000, 'Admin', 'Too big').ok).toBeFalse();

    const snap = getTreasurySnapshot();
    expect(snap.balance).toBe(350);
    expect(snap.totalTaxCollected).toBe(100);
    expect(snap.totalMinted).toBe(500);
    expect(snap.totalEventPayouts).toBe(250);
    expect(snap.entries.length).toBe(3);
  });
});

describe('Dynamic Shop Pricing', () => {
  beforeEach(() => {
    clearDynamicPricingState();
  });

  it('stays neutral when disabled and shifts/decays when enabled', () => {
    const disabledCfg = { enabled: false, minMultiplier: 0.5, maxMultiplier: 2, stepPerUnit: 0.05, decayPerHour: 0.1 };
    expect(recordDynamicTrade('diamond', 'buy', 10, disabledCfg, 0)).toBe(1);
    expect(getDynamicPrice(100, 'diamond', disabledCfg, 0)).toBe(100);

    const enabledCfg = { enabled: true, minMultiplier: 0.5, maxMultiplier: 2, stepPerUnit: 0.05, decayPerHour: 0.2 };
    expect(recordDynamicTrade('diamond', 'buy', 10, enabledCfg, 0)).toBe(1.5);
    expect(getDynamicPrice(100, 'diamond', enabledCfg, 0)).toBe(150);

    // After 1 hour, decays 0.2 toward 1.0 -> 1.3
    expect(getDynamicMultiplier('diamond', enabledCfg, 3_600_000)).toBe(1.3);
    // Backward clock skew must not inflate decay
    expect(getDynamicMultiplier('diamond', enabledCfg, 1_000)).toBe(1.3);
    expect(getDynamicMultiplier('diamond', enabledCfg, 3_600_000)).toBe(1.3);
    // Clamps cleanly at 1.0 when decay overshoots
    expect(applyMultiplierDecay(1.1, 3_600_000, 0.5)).toBe(1);
    expect(applyMultiplierDecay(0.85, 3_600_000, 0.5)).toBe(1);
  });
});
