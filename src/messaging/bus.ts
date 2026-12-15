import { browser } from 'wxt/browser';
import type { CoffeeShotMessage } from './types';

export type MessageHandler = (
  message: CoffeeShotMessage,
  sender: Parameters<Parameters<typeof browser.runtime.onMessage.addListener>[0]>[1],
) => void | Promise<unknown>;

/** Envia uma mensagem do contrato tipado para o background (ou, no background, para a aba ativa). */
export async function send(message: CoffeeShotMessage, tabId?: number): Promise<unknown> {
  if (tabId !== undefined) {
    return browser.tabs.sendMessage(tabId, message);
  }
  return browser.runtime.sendMessage(message);
}

/** Registra um handler tipado para mensagens do contrato CoffeeShot. */
export function onMessage(handler: MessageHandler): void {
  browser.runtime.onMessage.addListener((message, sender) => {
    if (!isCoffeeShotMessage(message)) return undefined;
    return handler(message, sender);
  });
}

/**
 * Único lugar que chama `tabs.captureVisibleTab` (API que só existe no
 * background) — `capture/*` nunca chama `browser.*`/`chrome.*` direto.
 */
export async function captureVisibleTab(windowId: number): Promise<string> {
  return browser.tabs.captureVisibleTab(windowId, { format: 'png' });
}

function isCoffeeShotMessage(message: unknown): message is CoffeeShotMessage {
  return (
    typeof message === 'object' &&
    message !== null &&
    'v' in message &&
    (message as { v: unknown }).v === 1 &&
    'type' in message
  );
}
