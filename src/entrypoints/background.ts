import { runCapture } from '@/capture/capture-controller';
import { buildMasterSvg } from '@/export/export-pipeline';
import { onMessage, send } from '@/messaging/bus';
import { registerContextMenus } from '@/triggers/context-menu';
import { browser } from 'wxt/browser';
import type { CaptureFullpageMessage, EnterSelectionModeMessage } from '@/messaging/types';
import type { SerializedViewport } from '@/lib/dom-utils';

export default defineBackground(() => {
  registerContextMenus();

  onMessage(async (message, sender) => {
    console.log('[CoffeeShot] background recebeu mensagem', message, 'de', sender.tab?.url);

    if (message.type === 'capture-result') {
      // Checkpoint 5: export-pipeline roda aqui (sem tela de resultado ainda,
      // checkpoint 6) — loga o SVG mestre inteiro para inspeção manual.
      const svg = await buildMasterSvg(message.payload as SerializedViewport);
      console.log('[CoffeeShot] SVG mestre pronto (ainda sem result-panel):');
      console.log(svg);
      return;
    }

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
