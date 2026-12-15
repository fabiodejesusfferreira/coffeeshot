import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Simula o runtime de extensão (popup e background são dois contextos que só
 * se enxergam via mensagem) para provar que o contrato de `messaging/` funciona
 * de ponta a ponta, sem depender de um navegador real.
 */
function installFakeBrowser() {
  const listeners: Array<(message: unknown, sender: unknown) => unknown> = [];
  const fakeBrowser = {
    runtime: {
      id: 'fake-extension-id',
      sendMessage: vi.fn((message: unknown) => {
        for (const listener of listeners) listener(message, { tab: undefined });
        return Promise.resolve(undefined);
      }),
      onMessage: {
        addListener: vi.fn((listener: (message: unknown, sender: unknown) => unknown) => {
          listeners.push(listener);
        }),
      },
    },
    tabs: {
      sendMessage: vi.fn(),
    },
  };
  // @wxt-dev/browser só considera `globalThis.browser` válido se runtime.id existir.
  (globalThis as Record<string, unknown>).browser = fakeBrowser;
  return fakeBrowser;
}

describe('messaging/bus', () => {
  beforeEach(() => {
    vi.resetModules();
    installFakeBrowser();
  });

  it('entrega para o background uma mensagem real enviada pelo popup (start-capture)', async () => {
    const { send, onMessage } = await import('./bus');
    const { v1 } = { v1: 1 as const };

    const received: unknown[] = [];
    onMessage((message) => {
      received.push(message);
    });

    await send({ v: v1, type: 'start-capture', mode: 'viewport' });

    expect(received).toEqual([{ v: 1, type: 'start-capture', mode: 'viewport' }]);
  });

  it('ignora mensagens que não seguem o contrato CoffeeShot (sem v:1)', async () => {
    const fakeBrowser = installFakeBrowser();
    const { onMessage } = await import('./bus');

    const received: unknown[] = [];
    onMessage((message) => {
      received.push(message);
    });

    await fakeBrowser.runtime.sendMessage({ foo: 'bar' });

    expect(received).toEqual([]);
  });
});
