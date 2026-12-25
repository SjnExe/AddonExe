import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';

import * as mainPanel from '@core/ui/panels/mainPanel.js';
import * as mc from '@minecraft/server';
import { MessageFormData } from '@minecraft/server-ui';

import { showConfirmationDialog } from '../components.js';
import { getNavigationDepth } from '../navigation.js';
import { clearPlayerUiTimestamp, navigateBack, showPanel } from '../uiManager.js';

describe('uiManager & components', () => {
  let showMainPanelSpy: ReturnType<typeof spyOn>;
  let showProfileHubSpy: ReturnType<typeof spyOn>;
  let showEconomyHubSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    clearPlayerUiTimestamp('p1');
    showMainPanelSpy = spyOn(mainPanel, 'showMainPanel').mockImplementation(() => Promise.resolve());
    showProfileHubSpy = spyOn(mainPanel, 'showProfileHub').mockImplementation(() => Promise.resolve());
    showEconomyHubSpy = spyOn(mainPanel, 'showEconomyHub').mockImplementation(() => Promise.resolve());
  });

  afterEach(() => {
    clearPlayerUiTimestamp('p1');
    showMainPanelSpy.mockRestore();
    showProfileHubSpy.mockRestore();
    showEconomyHubSpy.mockRestore();
  });

  it('debounces rapid duplicate opens of the same panel', async () => {
    const player = { id: 'p1', isValid: true, sendMessage: () => {} } as unknown as mc.Player;

    await showPanel(player, 'mainPanel');
    await showPanel(player, 'mainPanel');

    expect(showMainPanelSpy).toHaveBeenCalledTimes(1);
  });

  it('allows immediate navigation to a different panel within the debounce window', async () => {
    const player = { id: 'p1', isValid: true, sendMessage: () => {} } as unknown as mc.Player;

    await showPanel(player, 'mainPanel');
    await showPanel(player, 'profileHub');

    expect(showMainPanelSpy).toHaveBeenCalledTimes(1);
    expect(showProfileHubSpy).toHaveBeenCalledTimes(1);
  });

  it('navigates back to the previous panel in history', async () => {
    const player = { id: 'p1', isValid: true, sendMessage: () => {} } as unknown as mc.Player;

    await showPanel(player, 'mainPanel');
    await showPanel(player, 'economyHub');
    await showPanel(player, 'profileHub');
    expect(getNavigationDepth('p1')).toBe(3);

    await navigateBack(player);
    expect(showEconomyHubSpy).toHaveBeenCalledTimes(2);
    expect(showEconomyHubSpy).toHaveBeenNthCalledWith(1, player);
    expect(showEconomyHubSpy).toHaveBeenNthCalledWith(2, player);
    expect(getNavigationDepth('p1')).toBe(2);
  });

  it('resets navigation history when reopening mainPanel', async () => {
    const player = { id: 'p1', isValid: true, sendMessage: () => {} } as unknown as mc.Player;

    await showPanel(player, 'mainPanel');
    await showPanel(player, 'economyHub');
    await showPanel(player, 'profileHub');
    expect(getNavigationDepth('p1')).toBe(3);

    await showPanel(player, 'mainPanel');
    expect(showMainPanelSpy).toHaveBeenCalledTimes(2);
    expect(showMainPanelSpy).toHaveBeenNthCalledWith(2, player);
    expect(getNavigationDepth('p1')).toBe(1);
  });

  it('falls back cleanly when navigateBack is called with empty history', async () => {
    const player = { id: 'p1', isValid: true, sendMessage: () => {} } as unknown as mc.Player;

    await navigateBack(player, 'economyHub');
    expect(showEconomyHubSpy).toHaveBeenCalledTimes(1);
    expect(showEconomyHubSpy).toHaveBeenCalledWith(player);
  });

  it('clears navigation history when clearPlayerUiTimestamp is called', async () => {
    const player = { id: 'p1', isValid: true, sendMessage: () => {} } as unknown as mc.Player;

    await showPanel(player, 'mainPanel');
    await showPanel(player, 'economyHub');
    expect(getNavigationDepth('p1')).toBe(2);

    clearPlayerUiTimestamp('p1');
    expect(getNavigationDepth('p1')).toBe(0);
  });

  it('ignores showPanel for invalid players', async () => {
    const player = { id: 'p1', isValid: false, sendMessage: () => {} } as unknown as mc.Player;

    await showPanel(player, 'mainPanel');

    expect(showMainPanelSpy).not.toHaveBeenCalled();
  });

  it('does not invoke onCancel in showConfirmationDialog when player is invalid', async () => {
    const player = { id: 'p1', isValid: false } as unknown as mc.Player;
    let cancelCalled = false;
    const showSpy = spyOn(MessageFormData.prototype, 'show').mockResolvedValue({
      canceled: true,
    } as never);

    await showConfirmationDialog(player, {
      title: 'Confirm',
      body: 'Proceed?',
      onConfirm: () => {},
      onCancel: () => {
        cancelCalled = true;
      },
    });

    showSpy.mockRestore();
    expect(cancelCalled).toBeFalse();
  });
});
