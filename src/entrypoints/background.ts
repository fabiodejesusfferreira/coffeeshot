import { startFullpageCapture } from '@/capture/fullpage-capture';
import { buildMasterSvg } from '@/export/export-pipeline';
import { rasterizeSvgToPng3x } from '@/export/png-rasterizer';
import { base64ToDataUrl, blobToBase64 } from '@/lib/blob-codec';
import { debugLog } from '@/lib/debug-log';
import { captureVisibleTab, onMessage, send } from '@/messaging/bus';
import { registerContextMenus } from '@/triggers/context-menu';
import { browser } from 'wxt/browser';
import type {
  CaptureViewportMessage,
  EnterSelectionModeMessage,
  ExportCopyReadyMessage,
  ExportRequestMessage,
  MasterSvgReadyMessage,
} from '@/messaging/types';
import type { SerializedViewport } from '@/lib/dom-utils';

interface CoffeeShotResult {
  svg: string;
  width: number;
  height: number;
}

const RESULT_STORAGE_KEY = 'coffeeshotResult';

async function persistResult(result: CoffeeShotResult): Promise<void> {
  await browser.storage.session.set({ [RESULT_STORAGE_KEY]: result });
}

async function notifyPopupResultReady(result: CoffeeShotResult): Promise<void> {
  const toSend: MasterSvgReadyMessage = {
    v: 1,
    type: 'master-svg-ready',
    svg: result.svg,
    width: result.width,
    height: result.height,
  };
  // Popup pode estar fechado (ex.: captura de elemento, onde o popup fecha
  // para o usuário interagir com a página) — sem listener, isso rejeita;
  // o result-panel também lê `storage.session` ao abrir, então ignoramos.
  try {
    await send(toSend);
  } catch {
    // sem popup aberto agora; result-panel pega o resultado via storage.session
  }
}

async function getCurrentResult(): Promise<CoffeeShotResult | null> {
  const stored = await browser.storage.session.get(RESULT_STORAGE_KEY);
  return (stored[RESULT_STORAGE_KEY] as CoffeeShotResult | undefined) ?? null;
}

async function handleExportRequest(message: ExportRequestMessage): Promise<void> {
  const result = await getCurrentResult();
  if (!result) return;

  if (message.format === 'svg') {
    if (message.action === 'download') {
      const dataUrl = base64ToDataUrl(await blobToBase64(new Blob([result.svg])), 'image/svg+xml');
      await browser.downloads.download({ url: dataUrl, filename: 'coffeeshot.svg', saveAs: false });
      return;
    }
    const toSend: ExportCopyReadyMessage = {
      v: 1,
      type: 'export-copy-ready',
      format: 'svg',
      data: result.svg,
    };
    try {
      await send(toSend);
    } catch {
      // popup fechado antes de confirmar a cópia — nada a fazer sem documento focado
    }
    return;
  }

  const png = await rasterizeSvgToPng3x(result.svg, result.width, result.height);
  const base64 = await blobToBase64(png);

  if (message.action === 'download') {
    await browser.downloads.download({
      url: base64ToDataUrl(base64, 'image/png'),
      filename: 'coffeeshot.png',
      saveAs: false,
    });
    return;
  }

  const toSend: ExportCopyReadyMessage = { v: 1, type: 'export-copy-ready', format: 'png', data: base64 };
  try {
    await send(toSend);
  } catch {
    // popup fechado antes de confirmar a cópia — nada a fazer sem documento focado
  }
}

export default defineBackground(() => {
  registerContextMenus();

  onMessage(async (message, sender) => {
    debugLog('[CoffeeShot] background recebeu mensagem', message, 'de', sender.tab?.url);

    if (message.type === 'capture-result') {
      const svg = await buildMasterSvg(message.payload as SerializedViewport);
      const { width, height } = message.payload as SerializedViewport;
      const result: CoffeeShotResult = { svg, width, height };
      await persistResult(result);
      await notifyPopupResultReady(result);
      return;
    }

    if (message.type === 'export-request') {
      await handleExportRequest(message);
      return;
    }

    if (message.type === 'capture-frame') {
      const windowId = sender.tab?.windowId;
      if (windowId === undefined) return undefined;
      return captureVisibleTab(windowId);
    }

    if (message.type !== 'start-capture') return;

    // Nova captura começando: descarta o resultado anterior para o popup não
    // reabrir mostrando um SVG mestre que não corresponde mais à captura atual.
    await browser.storage.session.remove(RESULT_STORAGE_KEY);

    const [activeTab] = await browser.tabs.query({ active: true, currentWindow: true });
    const tabId = activeTab?.id;
    if (tabId === undefined) return;

    switch (message.mode) {
      case 'element': {
        const toSend: EnterSelectionModeMessage = { v: 1, type: 'enter-selection-mode' };
        await send(toSend, tabId);
        break;
      }
      case 'viewport': {
        const toSend: CaptureViewportMessage = { v: 1, type: 'capture-viewport' };
        await send(toSend, tabId);
        break;
      }
      case 'fullpage':
        await startFullpageCapture(tabId);
        break;
    }
  });

  debugLog('[CoffeeShot] background service worker iniciado');
});
