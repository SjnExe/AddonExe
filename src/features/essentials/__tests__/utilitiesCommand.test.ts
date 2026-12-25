import { afterEach, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';

import { MockConstructable } from '@core/__tests__/__mocks__/utils.js';
import * as configManager from '@core/config/configManager.js';
import { loadEconomyConfig } from '@core/config/configurations.js';
import * as itemSerializer from '@core/data/itemSerializer.js';
import * as playerDataManager from '@core/data/playerDataManager.js';
import * as permissionEngine from '@core/permissions/permissionEngine.js';
import utilitiesCommands, {
  clearPlayerTrashUndo,
  recordTrashedItem,
  restoreLastTrashedItem,
} from '@features/essentials/commands/utilities.js';
import * as mc from '@minecraft/server';
import { EntityComponentTypes, ItemComponentTypes } from '@minecraft/server';
import { MinecraftEnchantmentTypes, MinecraftItemTypes } from '@minecraft/vanilla-data';

const repairCommand = utilitiesCommands.find((c) => c.name === 'repair')!;
const hatCommand = utilitiesCommands.find((c) => c.name === 'hat')!;

describe('repairCommand', () => {
  const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
  let player: mc.Player;
  let equipComponent: any;
  let invComponent: any;
  let mainhandItem: any;
  let mainhandDurability: any;

  beforeEach(async () => {
    await loadEconomyConfig(false);

    player = new PlayerMock('p1', 'Steve');
    player.sendMessage = mock();
    player.playSound = mock();

    mainhandDurability = {
      damage: 50,
      maxDurability: 100,
    };
    mainhandItem = {
      typeId: MinecraftItemTypes.DiamondSword,
      getComponent: mock((type: string) => {
        if (type === ItemComponentTypes.Durability) {
          return mainhandDurability;
        }
        return undefined;
      }),
    };

    const equipmentMap = new Map<string, any>();
    equipmentMap.set(mc.EquipmentSlot.Mainhand, mainhandItem);

    equipComponent = {
      typeId: EntityComponentTypes.Equippable,
      getEquipment: mock((slot: string) => equipmentMap.get(slot)),
      setEquipment: mock((slot: string, item: any) => {
        equipmentMap.set(slot, item);
      }),
    };

    const containerItems = new Map<number, any>();
    invComponent = {
      typeId: EntityComponentTypes.Inventory,
      container: {
        size: 36,
        getItem: mock((slot: number) => containerItems.get(slot)),
        setItem: mock((slot: number, item: any) => {
          containerItems.set(slot, item);
        }),
      },
    };

    player.getComponent = mock((type: string) => {
      if (type === EntityComponentTypes.Equippable) {
        return equipComponent;
      }
      if (type === EntityComponentTypes.Inventory) {
        return invComponent;
      }
      return undefined;
    });

    getConfigSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      playerUtilities: {
        repairEnabled: true,
        repairCost: 10,
      },
    } as any);

    permEngineSpy = spyOn(permissionEngine, 'hasPermission').mockImplementation((_, perm) => {
      return perm === 'cmd.repair.vip' || perm === 'cmd.repair.all.vip';
    });

    getOrCreatePlayerSpy = spyOn(playerDataManager, 'getOrCreatePlayer').mockReturnValue({
      balance: 1000,
    } as any);
    incrementBalanceSpy = spyOn(playerDataManager, 'incrementPlayerBalance').mockImplementation(() => {});
  });

  let getOrCreatePlayerSpy: any;
  let incrementBalanceSpy: any;
  let getConfigSpy: any;
  let permEngineSpy: any;

  afterEach(() => {
    getOrCreatePlayerSpy?.mockRestore();
    incrementBalanceSpy?.mockRestore();
    getConfigSpy?.mockRestore();
    permEngineSpy?.mockRestore();
  });

  it('repairs main hand held item successfully', () => {
    repairCommand.execute(player, {});

    expect(mainhandDurability.damage).toBe(0);
    expect(equipComponent.setEquipment).toHaveBeenCalledWith(mc.EquipmentSlot.Mainhand, mainhandItem);
    expect(player.sendMessage).toHaveBeenCalledWith(expect.stringContaining('Successfully repaired your held item!'));
  });

  it('rejects repair when item does not need repairing', () => {
    mainhandDurability.damage = 0;
    repairCommand.execute(player, {});

    expect(player.sendMessage).toHaveBeenCalledWith(expect.stringContaining('This item does not need repairing.'));
  });

  it('rejects repair when user is not holding an item', () => {
    equipComponent.getEquipment.mockReturnValue(undefined);
    repairCommand.execute(player, {});

    expect(player.sendMessage).toHaveBeenCalledWith(
      expect.stringContaining('You are not holding an item in your main hand.'),
    );
  });

  it('repairs all equipped and inventory gear when scope is all', () => {
    const helmetDurability = { damage: 20 };
    const helmetItem = {
      typeId: MinecraftItemTypes.DiamondHelmet,
      getComponent: mock((type: string) => (type === ItemComponentTypes.Durability ? helmetDurability : undefined)),
    };
    equipComponent.getEquipment.mockImplementation((slot: string) => {
      if (slot === mc.EquipmentSlot.Head) {
        return helmetItem;
      }
      return undefined;
    });

    const chestDurability = { damage: 15 };
    const chestItem = {
      typeId: MinecraftItemTypes.IronChestplate,
      getComponent: mock((type: string) => (type === ItemComponentTypes.Durability ? chestDurability : undefined)),
    };
    invComponent.container.getItem.mockImplementation((slot: number) => {
      if (slot === 4) {
        return chestItem;
      }
      return undefined;
    });

    repairCommand.execute(player, { scope: 'all' });

    expect(helmetDurability.damage).toBe(0);
    expect(chestDurability.damage).toBe(0);
    expect(player.sendMessage).toHaveBeenCalledWith(expect.stringContaining('Successfully repaired §e2§a item(s)!'));
  });

  it('reports when no items need repairing on /repair all', () => {
    equipComponent.getEquipment.mockReturnValue(undefined);
    invComponent.container.getItem.mockReturnValue(undefined);

    repairCommand.execute(player, { scope: 'all' });

    expect(player.sendMessage).toHaveBeenCalledWith(
      expect.stringContaining('None of your equipment or inventory items need repairing.'),
    );
  });

  it('rejects invalid argument with usage prompt', () => {
    repairCommand.execute(player, { scope: 'something_invalid' });

    expect(player.sendMessage).toHaveBeenCalledWith(expect.stringContaining('Invalid argument. Usage: /repair [all]'));
  });

  it('blocks /repair all if player lacks permission', () => {
    spyOn(permissionEngine, 'hasPermission').mockReturnValue(false);

    repairCommand.execute(player, { scope: 'all' });

    expect(player.sendMessage).toHaveBeenCalledWith(
      expect.stringContaining('You do not have permission to use /repair all.'),
    );
  });

  it('blocks /hat when equipped helmet has Curse of Binding', () => {
    getConfigSpy.mockReturnValue({
      playerUtilities: { hatEnabled: true },
    } as any);
    const heldItem = { typeId: MinecraftItemTypes.CarvedPumpkin, amount: 1, clone: () => ({ ...heldItem }) };
    const cursedHelmet = {
      typeId: MinecraftItemTypes.DiamondHelmet,
      getComponent: (type: string) =>
        type === ItemComponentTypes.Enchantable
          ? { hasEnchantment: (id: string) => id === MinecraftEnchantmentTypes.Binding }
          : undefined,
    };
    (player as any).selectedSlotIndex = 0;
    invComponent.container.getItem.mockReturnValue(heldItem);
    equipComponent.getEquipment.mockImplementation((slot: string) =>
      slot === mc.EquipmentSlot.Head ? cursedHelmet : undefined,
    );

    hatCommand.execute(player, {});

    expect(equipComponent.setEquipment).not.toHaveBeenCalled();
    expect(player.sendMessage).toHaveBeenCalledTimes(1);
    expect(player.sendMessage).toHaveBeenCalledWith('§cYou cannot remove a helmet cursed with Binding!');
  });
});

describe('trashUndo', () => {
  const PlayerMock = mc.Player as unknown as MockConstructable<mc.Player>;
  const trashCommand = utilitiesCommands.find((c) => c.name === 'trash')!;
  let player: mc.Player;
  let addItemMock: ReturnType<typeof mock>;
  let configSpy: ReturnType<typeof spyOn>;
  let permSpy: ReturnType<typeof spyOn>;

  function makeMockStack(typeId: string, amount: number): mc.ItemStack {
    return {
      typeId,
      amount,
      clone() {
        return makeMockStack(typeId, amount);
      },
    } as unknown as mc.ItemStack;
  }

  beforeEach(() => {
    player = new PlayerMock('p-trash', 'Steve');
    player.isValid = true;
    player.sendMessage = mock();
    player.playSound = mock();

    addItemMock = mock(() => undefined);
    player.getComponent = mock((type: string) => {
      if (type === EntityComponentTypes.Inventory) {
        return { container: { size: 36, addItem: addItemMock } };
      }
      return undefined;
    });

    configSpy = spyOn(configManager, 'getConfig').mockReturnValue({
      playerUtilities: { trashEnabled: true, trashUndoSeconds: 60 },
    } as any);
    permSpy = spyOn(permissionEngine, 'hasPermission').mockReturnValue(true);
  });

  afterEach(() => {
    clearPlayerTrashUndo(player.id);
    configSpy.mockRestore();
    permSpy.mockRestore();
  });

  it('restores the most recently trashed item', () => {
    recordTrashedItem(player.id, makeMockStack(MinecraftItemTypes.Diamond, 5), 'Diamond', 5, 60);
    const res = restoreLastTrashedItem(player);
    expect(res.success).toBe(true);
    expect(res.message).toContain('Restored Diamond x5');
    expect(addItemMock).toHaveBeenCalledTimes(1);
    expect(addItemMock.mock.calls[0]?.[0]).toMatchObject({ typeId: MinecraftItemTypes.Diamond, amount: 5 });
    expect(restoreLastTrashedItem(player).success).toBe(false);
    expect(addItemMock).toHaveBeenCalledTimes(1);
  });

  it('returns error when no undo entries exist or when undoSeconds is 0', () => {
    recordTrashedItem(player.id, makeMockStack(MinecraftItemTypes.Dirt, 1), 'Dirt', 1, 0);
    const res = restoreLastTrashedItem(player);
    expect(res.success).toBe(false);
    expect(res.message).toContain('No recently trashed items');
    expect(addItemMock).toHaveBeenCalledTimes(0);
  });

  it('keeps the item in the undo buffer when inventory is full', () => {
    addItemMock.mockReturnValue(makeMockStack(MinecraftItemTypes.Diamond, 5));
    recordTrashedItem(player.id, makeMockStack(MinecraftItemTypes.Diamond, 5), 'Diamond', 5, 60);

    const first = restoreLastTrashedItem(player);
    expect(first.success).toBe(false);
    expect(first.message).toContain('inventory is full');
    expect(addItemMock).toHaveBeenCalledTimes(1);
    expect(addItemMock.mock.calls[0]?.[0]).toMatchObject({ typeId: MinecraftItemTypes.Diamond, amount: 5 });

    addItemMock.mockReturnValue(undefined);
    const second = restoreLastTrashedItem(player);
    expect(second.success).toBe(true);
    expect(second.message).toContain('Restored Diamond x5');
    expect(addItemMock).toHaveBeenCalledTimes(2);
    expect(addItemMock.mock.calls[1]?.[0]).toMatchObject({ typeId: MinecraftItemTypes.Diamond, amount: 5 });
  });

  it('keeps leftovers in the undo buffer on partial restore', () => {
    addItemMock.mockReturnValue(makeMockStack(MinecraftItemTypes.Diamond, 2));
    recordTrashedItem(player.id, makeMockStack(MinecraftItemTypes.Diamond, 5), 'Diamond', 5, 60);

    const partial = restoreLastTrashedItem(player);
    expect(partial.success).toBe(true);
    expect(partial.message).toContain('Partially restored Diamond x3');
    expect(partial.message).toContain('2 remaining');
    expect(addItemMock).toHaveBeenCalledTimes(1);
    expect(addItemMock.mock.calls[0]?.[0]).toMatchObject({ typeId: MinecraftItemTypes.Diamond, amount: 5 });

    addItemMock.mockReturnValue(undefined);
    const rest = restoreLastTrashedItem(player);
    expect(rest.success).toBe(true);
    expect(rest.message).toContain('Restored Diamond x2');
    expect(addItemMock).toHaveBeenCalledTimes(2);
    expect(addItemMock.mock.calls[1]?.[0]).toMatchObject({ typeId: MinecraftItemTypes.Diamond, amount: 2 });
  });

  it('expires entries past their timeout', () => {
    const nowSpy = spyOn(Date, 'now').mockReturnValue(1_000_000);
    try {
      recordTrashedItem(player.id, makeMockStack(MinecraftItemTypes.Diamond, 1), 'Diamond', 1, 10);
      nowSpy.mockReturnValue(1_011_000);
      const res = restoreLastTrashedItem(player);
      expect(res.success).toBe(false);
      expect(res.message).toContain('No recently trashed items');
      expect(addItemMock).toHaveBeenCalledTimes(0);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('routes /trash undo to restoreLastTrashedItem', async () => {
    recordTrashedItem(player.id, makeMockStack(MinecraftItemTypes.Emerald, 3), 'Emerald', 3, 60);
    await trashCommand.execute(player, { action: 'undo' });
    expect(addItemMock).toHaveBeenCalledTimes(1);
    expect(addItemMock.mock.calls[0]?.[0]).toMatchObject({ typeId: MinecraftItemTypes.Emerald, amount: 3 });
    expect(player.sendMessage).toHaveBeenCalledWith(expect.stringContaining('Restored Emerald x3'));
  });
});
