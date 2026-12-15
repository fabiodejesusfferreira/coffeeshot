import { runCapture } from '@/capture/capture-controller';
import { onMessage, send } from '@/messaging/bus';
import { registerContextMenus } from '@/triggers/context-menu';
import { browser } from 'wxt/browser';
import type { CaptureFullpageMessage, EnterSelectionModeMessage } from '@/messaging/types';

export default defineBackground(() => {
  registerContextMenus();

  onMessage(async (message, sender) => {
    console.log('[CoffeeShot] background recebeu mensagem', message, 'de', sender.tab?.url);

    if (message.type !== 'start-capture') return;

    const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
    const tabId = activeTab?.id;
    const windowId = activeTab?.windowId;
    if (tabId === undefined || windowId === undefined) return;

    switch (message.mode) {
      case 'element': {
        const toSend: EnterSelectionModeMessage = { v: 1, type: 'enter-selection-mode' };
        await send(toSend, tabId);
        break;
      }
      case 'viewport':
        await runCapture('viewport', tabId, windowId);
        break;
      case 'fullpage': {
        const toSend: CaptureFullpageMessage = { v: 1, type: 'capture-fullpage' };
        await send(toSend, tabId);
        break;
      }
    }
  });

  console.log('[CoffeeShot] background service worker iniciado');
});
