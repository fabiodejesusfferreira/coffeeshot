import { browser } from 'wxt/browser';
import { runCapture } from '@/capture/capture-controller';
import { send } from '@/messaging/bus';
import type { CaptureFullpageMessage, CaptureMarkedElementMessage } from '@/messaging/types';

const MENU_ELEMENT_ID = 'coffeeshot-capture-element';
const MENU_VIEWPORT_ID = 'coffeeshot-capture-viewport';
const MENU_FULLPAGE_ID = 'coffeeshot-capture-fullpage';

/** Registra os 3 itens do menu de contexto e roteia cada clique para a aba ativa. */
export function registerContextMenus(): void {
  browser.contextMenus.create({
    id: MENU_ELEMENT_ID,
    title: 'CoffeeShot: Capturar este elemento',
    contexts: ['all'],
  });
  browser.contextMenus.create({
    id: MENU_VIEWPORT_ID,
    title: 'CoffeeShot: Capturar área visível',
    contexts: ['all'],
  });
  browser.contextMenus.create({
    id: MENU_FULLPAGE_ID,
    title: 'CoffeeShot: Capturar página inteira',
    contexts: ['all'],
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    const tabId = tab?.id;
    const windowId = tab?.windowId;
    if (tabId === undefined) return;

    switch (info.menuItemId) {
      case MENU_ELEMENT_ID: {
        const message: CaptureMarkedElementMessage = { v: 1, type: 'capture-marked-element' };
        void send(message, tabId);
        break;
      }
      case MENU_VIEWPORT_ID: {
        if (windowId === undefined) return;
        void runCapture('viewport', tabId, windowId);
        break;
      }
      case MENU_FULLPAGE_ID: {
        const message: CaptureFullpageMessage = { v: 1, type: 'capture-fullpage' };
        void send(message, tabId);
        break;
      }
    }
  });
}
