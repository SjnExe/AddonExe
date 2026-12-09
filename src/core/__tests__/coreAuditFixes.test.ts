import { afterEach, beforeEach, describe, expect, it, setSystemTime } from 'bun:test';

import { MockConstructable } from '@core/__tests__/__mocks__/utils.js';
import {
  clearCommandCooldown,
  getRemainingCommandCooldown,
  setCommandCooldown,
} from '@core/commands/cooldownManager.js';
import { initializeConfigManager } from '@core/config/configManager.js';
import { _clearCooldownsForTest, getCooldown, setCooldown } from '@core/data/cooldownManager.js';
import { getWorldDynamicPropertyByteCount, sliceByUtf8Bytes } from '@core/data/storageManager.js';
import {
  hasPermission,
  invalidateAllRankCaches,
  validateRankDefinitionEdits,
} from '@core/permissions/permissionEngine.js';
import { _clearRankManagerForTest, initialize as initializeRankManager } from '@core/permissions/rankManager.js';
import { isFeatureActive } from '@core/services/featureManager.js';
import { parseCurrency, validateCurrencyAmount } from '@core/utils/economy.js';
import { sanitizeString } from '@core/utils/sanitization.js';
import * as mc from '@minecraft/server';

describe('Core Audit Fixes', () => {
  const playerMockConstructor = mc.Player as unknown as MockConstructable<mc.Player>;

  beforeEach(async () => {
    setSystemTime(1_000_000);
    await initializeConfigManager(false);
    initializeRankManager();
    invalidateAllRankCaches();
    _clearCooldownsForTest();
  });

  afterEach(() => {
    setSystemTime();
    _clearRankManagerForTest();
    invalidateAllRankCaches();
    _clearCooldownsForTest();
  });

  it('sliceByUtf8Bytes respects UTF-8 byte budget without splitting multi-byte glyphs or surrogate pairs', () => {
    // Each '\uE100' is 3 bytes in UTF-8, 1 UTF-16 code unit
    const glyphs = '\uE100'.repeat(10); // 30 bytes
    const chunks = sliceByUtf8Bytes(glyphs, 9);
    expect(chunks.length).toBe(4);
    expect(chunks.join('')).toBe(glyphs);
    for (const chunk of chunks) {
      expect(Buffer.byteLength(chunk, 'utf8')).toBeLessThanOrEqual(9);
    }

    // Emoji surrogate pairs (4 UTF-8 bytes, 2 UTF-16 code units)
    const emojis = '🎉'.repeat(5); // 20 bytes
    const emojiChunks = sliceByUtf8Bytes(emojis, 8);
    expect(emojiChunks.length).toBe(3);
    expect(emojiChunks.join('')).toBe(emojis);
  });

  it('clearCommandCooldown without commandName preserves non-command transient cooldowns', () => {
    const playerId = 'p_cooldown_1';
    setCommandCooldown(playerId, 'heal', 30);
    setCooldown(playerId, 'teleport:rtp', 60, false);

    clearCommandCooldown(playerId);

    expect(getRemainingCommandCooldown(playerId, 'heal')).toBe(0);
    expect(getCooldown(playerId, 'teleport:rtp')).toBe(60);
  });

  it('parseCurrency and validateCurrencyAmount support q/Q/s/S suffixes and large amounts >= 1e12', () => {
    expect(parseCurrency('2q')).toBe(2e15);
    expect(parseCurrency('3Q')).toBe(3e18);
    expect(parseCurrency('4s')).toBe(4e21);
    expect(parseCurrency('5S')).toBe(5 * 1e24);
    expect(validateCurrencyAmount('1.5T')).toBe(1.5e12);
    expect(validateCurrencyAmount('2q')).toBe(2e15);
    expect(validateCurrencyAmount('100000000.00005')).toBeUndefined();
  });

  it('getWorldDynamicPropertyByteCount safely returns a non-negative number', () => {
    expect(getWorldDynamicPropertyByteCount()).toBeGreaterThanOrEqual(0);
  });

  it('grants owner permissions when player holds the owner tag', () => {
    const player = new playerMockConstructor('p_owner_tag', 'OwnerTagPlayer');
    Object.defineProperty(player, 'isValid', { value: true, writable: true });
    player.addTag('owner');

    expect(hasPermission(player, 'any.arbitrary.permission')).toBeTrue();
  });

  it('allows admins to add unheld non-restricted permissions to rank deny lists', () => {
    const admin = new playerMockConstructor('p_admin_edit', 'AdminEditor');
    Object.defineProperty(admin, 'isValid', { value: true, writable: true });
    admin.addTag('admin');

    const result = validateRankDefinitionEdits(
      admin,
      {
        id: 'builder',
        priority: 50,
        groups: [],
        allow: [],
        deny: ['custom.feature.use'],
      },
      'builder',
    );
    expect(result.valid).toBeTrue();

    const allowResult = validateRankDefinitionEdits(
      admin,
      {
        id: 'builder',
        priority: 50,
        groups: [],
        allow: ['custom.feature.use'],
        deny: [],
      },
      'builder',
    );
    expect(allowResult.valid).toBeFalse();
  });

  it('sanitizeString strips all color codes including §l/§m/§n via shared helper', () => {
    expect(sanitizeString('§l§m§nBoldStrikeUnderline§r')).toBe('BoldStrikeUnderline');
  });

  it('isFeatureActive evaluates unknown features as true and disabled features as false', () => {
    expect(isFeatureActive('unknown.feature')).toBeTrue();
    expect(isFeatureActive('eco')).toBeFalse();
  });
});
