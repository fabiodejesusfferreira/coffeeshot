import { send } from '@/messaging/bus';
import type { CaptureMarkedElementMessage } from '@/messaging/types';

/**
 * Modo 1 (elemento selecionado), caminho do menu de contexto: manda o content
 * script capturar o elemento que estava sob o cursor. A serialização
 * (`lib/dom-utils.serializeElement`) e o export-pipeline são os mesmos dos
 * outros modos (checkpoint 5/6) — este módulo só dispara a mensagem, nunca
 * duplica lógica de exportação (critério do checkpoint 7).
 */
export async function captureMarkedElement(tabId: number): Promise<void> {
  const message: CaptureMarkedElementMessage = { v: 1, type: 'capture-marked-element' };
  await send(message, tabId);
}
