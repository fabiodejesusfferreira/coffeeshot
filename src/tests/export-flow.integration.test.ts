// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';

/**
 * Reproduz de ponta a ponta o fluxo relatado como quebrado: popup escolhe um
 * modo -> content script serializa -> background monta o SVG mestre -> popup
 * mostra o result-panel -> usuário clica baixar/copiar. Usa os entrypoints
 * reais (background.ts/content.ts), não versões reescritas, para pegar bugs
 * de integração que os testes unitários de cada módulo não veem.
 */
describe('fluxo completo: captura de viewport -> result-panel -> baixar/copiar', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    document.body.innerHTML = '<div>conteúdo da página</div>';
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
      x: 0, y: 0, left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20,
      toJSON() { return this; },
    } as DOMRect);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('baixa o SVG depois de uma captura de viewport', async () => {
    vi.spyOn(fakeBrowser.contextMenus, 'create').mockReturnValue('menu-id');
    vi.spyOn(fakeBrowser.contextMenus.onClicked, 'addListener').mockReturnValue(undefined);

    const backgroundModule = await import('../entrypoints/background');
    const contentModule = await import('../entrypoints/content');

    backgroundModule.default.main?.();
    contentModule.default.main(undefined as never);

    const tab = await fakeBrowser.tabs.create({ url: 'https://example.com', active: true });
    vi.spyOn(fakeBrowser.tabs, 'query').mockImplementation(async () => [tab]);
    // fake-browser não implementa tabs.sendMessage; nesta suíte background e
    // content script rodam no mesmo realm, então redireciona para o mesmo
    // barramento runtime.onMessage que tabs.sendMessage usaria de verdade.
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(
      (async (_tabId: number, message: unknown) => fakeBrowser.runtime.sendMessage(message)) as typeof fakeBrowser.tabs.sendMessage,
    );

    const downloadSpy = vi.spyOn(fakeBrowser.downloads, 'download').mockImplementation(async () => 1);

    await fakeBrowser.runtime.sendMessage({ v: 1, type: 'start-capture', mode: 'viewport' });

    // dá chance às promises encadeadas (serialize -> capture-result -> buildMasterSvg -> persist) de resolver
    await vi.waitFor(async () => {
      const stored = await fakeBrowser.storage.session.get('coffeeshotResult');
      expect(stored.coffeeshotResult).toBeTruthy();
    });

    await fakeBrowser.runtime.sendMessage({ v: 1, type: 'export-request', format: 'svg', action: 'download' });

    expect(downloadSpy).toHaveBeenCalledTimes(1);
    expect(downloadSpy.mock.calls[0]?.[0]).toMatchObject({ filename: 'coffeeshot.svg' });
  });

  it('prepara a cópia do SVG depois de uma captura de viewport', async () => {
    vi.spyOn(fakeBrowser.contextMenus, 'create').mockReturnValue('menu-id');
    vi.spyOn(fakeBrowser.contextMenus.onClicked, 'addListener').mockReturnValue(undefined);

    const backgroundModule = await import('../entrypoints/background');
    const contentModule = await import('../entrypoints/content');

    backgroundModule.default.main?.();
    contentModule.default.main(undefined as never);

    const tab = await fakeBrowser.tabs.create({ url: 'https://example.com', active: true });
    vi.spyOn(fakeBrowser.tabs, 'query').mockImplementation(async () => [tab]);
    vi.spyOn(fakeBrowser.tabs, 'sendMessage').mockImplementation(
      (async (_tabId: number, message: unknown) => fakeBrowser.runtime.sendMessage(message)) as typeof fakeBrowser.tabs.sendMessage,
    );

    const copyReady = vi.fn();
    fakeBrowser.runtime.onMessage.addListener((message: unknown) => {
      if ((message as { type?: string }).type === 'export-copy-ready') copyReady(message);
    });

    await fakeBrowser.runtime.sendMessage({ v: 1, type: 'start-capture', mode: 'viewport' });

    await vi.waitFor(async () => {
      const stored = await fakeBrowser.storage.session.get('coffeeshotResult');
      expect(stored.coffeeshotResult).toBeTruthy();
    });

    await fakeBrowser.runtime.sendMessage({ v: 1, type: 'export-request', format: 'svg', action: 'copy' });

    expect(copyReady).toHaveBeenCalledTimes(1);
    expect(copyReady.mock.calls[0]?.[0]).toMatchObject({ format: 'svg' });
    expect(typeof copyReady.mock.calls[0]?.[0]?.data).toBe('string');
  });
});
