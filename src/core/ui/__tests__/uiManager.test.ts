import { afterEach, beforeEach, describe, expect, it, spyOn } from 'bun:test';

import * as mainPanel from '@core/ui/panels/mainPanel.js';
import * as mc from '@minecraft/server';
import { MessageFormData } from '@minecraft/server-ui';

import { showConfirmationDialog } from '../components.js';
import { clearPlayerUiTimestamp, showPanel } from '../uiManager.js';

describe('uiManager & components', () => {
  let showMainPanelSpy: ReturnType<typeof spyOn>;
  let showProfileHubSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    clearPlayerUiTimestamp('p1');
    showMainPanelSpy = spyOn(mainPanel, 'showMainPanel').mockImplementation(() => Promise.resolve());
    showProfileHubSpy = spyOn(mainPanel, 'showProfileHub').mockImplementation(() => Promise.resolve());
  });

  afterEach(() => {
    clearPlayerUiTimestamp('p1');
    showMainPanelSpy.mockRestore();
    showProfileHubSpy.mockRestore();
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
