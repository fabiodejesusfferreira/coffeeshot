import { send } from '@/messaging/bus';
import type { CaptureMode } from '@/messaging/types';
import { captureViewport, type ViewportCaptureResult, type ViewportMetadata } from './viewport-capture';

/**
 * Orquestra os 3 modos de captura; roda no background (único lugar com acesso
 * a `tabs.captureVisibleTab`). `capture/*` nunca chama exportação diretamente
 * — por enquanto devolve só a estrutura intermediária do modo, sem pipeline.
 */
export async function runCapture(
  mode: CaptureMode,
  tabId: number,
  windowId: number,
): Promise<ViewportCaptureResult | undefined> {
  switch (mode) {
    case 'viewport': {
      const metadata = (await send({ v: 1, type: 'capture-viewport' }, tabId)) as ViewportMetadata;
      const result = await captureViewport(windowId, metadata);
      console.log(
        '[CoffeeShot] viewport capturado (bitmap bruto, sem export-pipeline ainda):',
        { width: result.width, height: result.height, devicePixelRatio: result.devicePixelRatio },
      );
      return result;
    }
    case 'element':
    case 'fullpage':
      console.log(`[CoffeeShot] modo "${mode}" ainda não implementado (próximos checkpoints)`);
      return undefined;
  }
}
