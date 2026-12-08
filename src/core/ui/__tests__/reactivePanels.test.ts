import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import * as configManager from '@core/config/configManager.js';
import * as playerDataManager from '@core/data/playerDataManager.js';
import { showDiagnosticsPanel } from '@core/ui/panels/diagnosticsPanel.js';
import { showMandatoryRulesModal } from '@core/ui/panels/serverInfoPanel.js';
import * as sidebarManager from '@features/sidebar/manager.js';
import * as mc from '@minecraft/server';
import * as ui from '@minecraft/server-ui';

import defaultConfig from '../../../config.js';

describe('Reactive CustomForm Panels (26.70)', () => {
  let getConfigSpy: ReturnType<typeof spyOn>;
  let updatePlayerDataSpy: ReturnType<typeof spyOn>;
  let getTpsSpy: ReturnType<typeof spyOn>;
  let runIntervalSpy: ReturnType<typeof spyOn>;
  let clearRunSpy: ReturnType<typeof spyOn>;

  beforeEach(() => {
    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      ...defaultConfig,
      serverInfo: {
        ...defaultConfig.serverInfo,
        requireRulesAcceptance: true,
        rulesVersion: 2,
        rules: ['1. Be respectful.', '2. No griefing.'],
      },
    } as typeof defaultConfig);
    updatePlayerDataSpy = spyOn(playerDataManager, 'updatePlayerData').mockImplementation(() => undefined);
    getTpsSpy = spyOn(sidebarManager, 'getCurrentTps').mockReturnValue({ tps: '20.0', tpsNum: 20.0 });
    runIntervalSpy = spyOn(mc.system, 'runInterval').mockReturnValue(42);
    clearRunSpy = spyOn(mc.system, 'clearRun').mockImplementation(() => {});
  });

  afterEach(() => {
    getConfigSpy.mockRestore();
    updatePlayerDataSpy.mockRestore();
    getTpsSpy.mockRestore();
    runIntervalSpy.mockRestore();
    clearRunSpy.mockRestore();
  });

  it('showDiagnosticsPanel creates live interval and cleans it up when form closes', async () => {
    const player = {
      id: 'admin_1',
      name: 'Admin',
      isValid: true,
    } as unknown as mc.Player;

    runIntervalSpy.mockClear();
    clearRunSpy.mockClear();
    await showDiagnosticsPanel(player);

    expect(runIntervalSpy).toHaveBeenCalledTimes(1);
    expect(clearRunSpy).toHaveBeenCalledWith(42);
  });

  it('showMandatoryRulesModal sets topCloseButtonVisible to false and handles unaccepted toggle', async () => {
    const sendMessage = mock();
    const runCommand = mock();
    const player = {
      id: 'player_1',
      name: 'NewPlayer',
      isValid: true,
      sendMessage,
      runCommand,
    } as unknown as mc.Player;

    // Default CustomForm mock iterates buttons without toggling ObservableBoolean(false)
    // so Accept sets status error and Decline kicks the player.
    const accepted = await showMandatoryRulesModal(player);

    expect(accepted).toBeFalse();
    expect(runCommand).toHaveBeenCalledTimes(1);
    expect(updatePlayerDataSpy).not.toHaveBeenCalled();
  });

  it('showMandatoryRulesModal passes topCloseButtonVisible: false in CustomForm options and persists acceptance', async () => {
    const sendMessage = mock();
    const player = {
      id: 'player_2',
      name: 'AcceptingPlayer',
      isValid: true,
      sendMessage,
    } as unknown as mc.Player;

    let capturedOptions: ui.CustomFormOptions | undefined;
    const toggleSpy = spyOn(ui.CustomForm.prototype, 'toggle').mockImplementation(function (
      this: ui.CustomForm,
      _label: unknown,
      toggled: ui.ObservableBoolean,
    ) {
      toggled.setData(true);
      capturedOptions = (this as unknown as { options?: ui.CustomFormOptions }).options;
      return this;
    });

    const accepted = await showMandatoryRulesModal(player);
    toggleSpy.mockRestore();

    expect(capturedOptions).toEqual({ topCloseButtonVisible: false });
    expect(accepted).toBeTrue();
    expect(updatePlayerDataSpy).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith('§aThank you for accepting the server rules!');
  });
});
