import { afterEach, beforeEach, describe, expect, it, onTestFinished, spyOn } from 'bun:test';

import * as permissionEngine from '@core/permissions/permissionEngine.js';
import * as featureManager from '@core/services/featureManager.js';
import * as playerPanel from '@core/ui/panels/playerPanel.js';

import { getMenuItemsForHub, initializeDefaultMenuItems } from '../menuRegistry.js';

describe('Menu Registry', () => {
  let hasPermissionSpy: ReturnType<typeof spyOn>;
  let isFeatureActiveSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    hasPermissionSpy = spyOn(permissionEngine, 'hasPermission').mockImplementation(
      (_player, node: string) => node === 'ui.panel.admin',
    );
    isFeatureActiveSpy = spyOn(featureManager, 'isFeatureActive').mockReturnValue(true);
    initializeDefaultMenuItems();
  });

  afterEach(() => {
    hasPermissionSpy?.mockRestore();
    isFeatureActiveSpy?.mockRestore();
  });

  it('places vote polls in social hub and ranks in profile hub', () => {
    const player = { id: 'player_1', isValid: true, hasTag: () => false } as never;
    hasPermissionSpy.mockImplementation((_p, node: string) => node !== 'ui.panel.admin');

    const socialItems = getMenuItemsForHub('social', player);
    expect(socialItems.some((i) => i.id === 'soc_vote')).toBeTrue();
    expect(socialItems.some((i) => i.id === 'soc_ranks')).toBeFalse();

    const profileItems = getMenuItemsForHub('profile', player);
    const ranksItem = profileItems.find((i) => i.id === 'profile_ranks');
    expect(ranksItem).toBeDefined();
    expect(ranksItem?.title).toBe('Ranks & Perks');
  });

  it('routes non-admin player profile_ranks action to stats panel rather than admin config panel', async () => {
    const player = { id: 'player_1', isValid: true, hasTag: () => false } as never;
    hasPermissionSpy.mockImplementation((_p, node: string) => node !== 'ui.panel.admin');

    const items = getMenuItemsForHub('profile', player);
    const ranksItem = items.find((i) => i.id === 'profile_ranks');

    expect(ranksItem).toBeDefined();
    if (ranksItem) {
      const showMyStatsPanelSpy = spyOn(playerPanel, 'showMyStatsPanel').mockImplementation(() => Promise.resolve());
      onTestFinished(() => showMyStatsPanelSpy.mockRestore());

      await ranksItem.action(player);
      expect(showMyStatsPanelSpy).toHaveBeenCalledTimes(1);
      expect(showMyStatsPanelSpy).toHaveBeenCalledWith(player);
    }
  });

  it('exposes content editors in staff_content hub for admins', () => {
    const admin = { id: 'admin_1', isValid: true, hasTag: () => true } as never;
    hasPermissionSpy.mockReturnValue(true);

    const contentItems = getMenuItemsForHub('staff_content', admin);
    const ids = contentItems.map((i) => i.id);
    expect(ids).toContain('staff_shop_admin');
    expect(ids).toContain('staff_kit_admin');
    expect(ids).toContain('staff_daily_admin');
    expect(ids).toContain('staff_sidebar_admin');
  });

  it('hides content editors in staff_content hub from non-admins', () => {
    const player = { id: 'player_1', isValid: true, hasTag: () => false } as never;
    hasPermissionSpy.mockImplementation((_p, node: string) => node !== 'ui.panel.admin');

    const contentItems = getMenuItemsForHub('staff_content', player);
    const ids = contentItems.map((i) => i.id);
    expect(ids).not.toContain('staff_shop_admin');
    expect(ids).not.toContain('staff_kit_admin');
    expect(ids).not.toContain('staff_daily_admin');
    expect(ids).not.toContain('staff_sidebar_admin');
  });
});
