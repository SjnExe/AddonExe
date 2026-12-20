import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import * as factoryModule from '@core/config/configManagerFactory.js';
import * as anticheatConfigLoader from '@core/config/configurations.js';

const mockConfigManagerInstance = {
  load: mock(),
  get: mock(),
  update: mock(),
  updateMultiple: mock(),
  reload: mock(),
  reset: mock(),
  set: mock(),
  save: mock(),
};
const mockFactory = mock(() => mockConfigManagerInstance);

const { initializeConfigManager, getConfig, updateConfig, updateMultipleConfig, reloadConfig, onConfigUpdated } =
  await import('@core/config/configManager.js');

describe('ConfigManager', () => {
  let loadAnticheatSpy: any;
  let getAnticheatSpy: any;
  let saveAnticheatSpy: any;
  let factorySpy: any;

  beforeEach(async () => {
    factorySpy = spyOn(factoryModule, 'default').mockImplementation(mockFactory as any);
    loadAnticheatSpy = spyOn(anticheatConfigLoader, 'loadAnticheatConfig').mockImplementation(() => {});
    getAnticheatSpy = spyOn(anticheatConfigLoader, 'getAnticheatConfig').mockReturnValue({} as any);
    saveAnticheatSpy = spyOn(anticheatConfigLoader, 'saveAnticheatConfig').mockImplementation(() => {});

    mockConfigManagerInstance.load.mockClear();
    mockConfigManagerInstance.get.mockClear();
    mockConfigManagerInstance.update.mockClear();
    mockConfigManagerInstance.updateMultiple.mockClear();
    mockConfigManagerInstance.reload.mockClear();
    mockFactory.mockClear();
    await initializeConfigManager(false);
  });

  afterEach(async () => {
    factorySpy?.mockRestore();
    loadAnticheatSpy?.mockRestore();
    getAnticheatSpy?.mockRestore();
    saveAnticheatSpy?.mockRestore();

    // Restore real mainConfigManager instance so subsequent test files receive a real config manager
    await initializeConfigManager(false);
  });

  it('initializeConfigManager should load config and create manager', async () => {
    await initializeConfigManager(false);
    expect(mockFactory).toHaveBeenCalled();
    expect(mockConfigManagerInstance.load).toHaveBeenCalledWith(false);
  });

  it('getConfig should return config from manager', () => {
    const mockConfig = { test: true };
    mockConfigManagerInstance.get.mockReturnValue(mockConfig);

    expect(getConfig()).toBe(mockConfig as any);
  });

  it('updateConfig should update manager and notify listeners', () => {
    const callback = mock();
    onConfigUpdated(callback);

    const mockConfig = { updated: true };
    mockConfigManagerInstance.get.mockReturnValue(mockConfig);

    updateConfig('key', 'value');
    expect(mockConfigManagerInstance.update).toHaveBeenCalledTimes(1);
    expect(mockConfigManagerInstance.update).toHaveBeenCalledWith('key', 'value');
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(mockConfig);
  });

  it('updateMultipleConfig should return false and skip listeners when saving fails', () => {
    const callback = mock();
    onConfigUpdated(callback);
    mockConfigManagerInstance.updateMultiple.mockReturnValueOnce(false);

    const ok = updateMultipleConfig({ a: 1, b: 2 });
    expect(ok).toBe(false);
    expect(mockConfigManagerInstance.updateMultiple).toHaveBeenCalledTimes(1);
    expect(mockConfigManagerInstance.updateMultiple).toHaveBeenCalledWith({ a: 1, b: 2 });
    expect(callback).not.toHaveBeenCalled();
  });

  it('updateMultipleConfig should return true and notify listeners on success', () => {
    const callback = mock();
    onConfigUpdated(callback);
    const mockConfig = { batch: true };
    mockConfigManagerInstance.get.mockReturnValue(mockConfig);
    mockConfigManagerInstance.updateMultiple.mockReturnValueOnce(true);

    const ok = updateMultipleConfig({ a: 1 });
    expect(ok).toBe(true);
    expect(mockConfigManagerInstance.updateMultiple).toHaveBeenCalledTimes(1);
    expect(mockConfigManagerInstance.updateMultiple).toHaveBeenCalledWith({ a: 1 });
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(mockConfig);
  });

  it('reloadConfig should notify listeners after reloading', () => {
    const callback = mock();
    onConfigUpdated(callback);
    const oldConfig = { reloaded: false };
    const reloadedConfig = { reloaded: true };
    let currentConfig = oldConfig;
    mockConfigManagerInstance.get.mockImplementation(() => currentConfig);
    mockConfigManagerInstance.reload.mockImplementationOnce(() => {
      currentConfig = reloadedConfig;
    });

    reloadConfig();
    expect(mockConfigManagerInstance.reload).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledTimes(1);
    expect(callback).toHaveBeenCalledWith(reloadedConfig);
  });
});
