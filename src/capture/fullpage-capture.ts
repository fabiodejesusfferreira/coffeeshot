import { send } from '@/messaging/bus';
import type { CaptureFullpageMessage } from '@/messaging/types';

/**
 * Modo 3 (página inteira): só dispara o gatilho de scroll+stitch no content
 * script — o scroll, o pedido de frames e a costura em si rodam lá
 * (`lib/fullpage-stitch.ts`), porque só o content script tem acesso a
 * `window`/`document` da página capturada. Este módulo nunca chama
 * `browser.*`/`chrome.*` direto (mesmo padrão de `element-capture.ts`).
 */
export async function startFullpageCapture(tabId: number): Promise<void> {
  const message: CaptureFullpageMessage = { v: 1, type: 'capture-fullpage' };
  await send(message, tabId);
}
