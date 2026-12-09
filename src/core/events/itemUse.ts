import * as playerDataManager from '@core/data/playerDataManager.js';
import * as mc from '@minecraft/server';

export const eventName = 'itemUse';

async function handleItemUse(event: mc.ItemUseAfterEvent) {
  const { source: player, itemStack } = event;
  if (!player?.isValid || itemStack?.typeId !== 'exe:panel') {
    return;
  }
  try {
    playerDataManager.getOrCreatePlayer(player);
    const { showMainPanel } = await import('@core/ui/panels/mainPanel.js');
    if (!player.isValid) {
      return;
    }
    void showMainPanel(player);
  } catch {
    // Player invalidated concurrently
  }
}

export default handleItemUse;
