// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/messaging/bus', () => ({
  send: vi.fn().mockResolvedValue('data:image/png;base64,AAAA'),
}));

let scrollHeightValue: number;
let scrollYValue: number;

beforeEach(() => {
  scrollYValue = 0;
  scrollHeightValue = 300; // 3 viewports de 100px cada (altura inicial)

  Object.defineProperty(window, 'innerWidth', { value: 100, configurable: true });
  Object.defineProperty(window, 'innerHeight', { value: 100, configurable: true });
  Object.defineProperty(window, 'scrollX', { value: 0, configurable: true });
  Object.defineProperty(window, 'scrollY', { get: () => scrollYValue, configurable: true });
  Object.defineProperty(document.documentElement, 'scrollHeight', {
    get: () => scrollHeightValue,
    configurable: true,
  });

  window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
    cb(0);
    return 0;
  }) as typeof window.requestAnimationFrame;

  window.scrollTo = vi.fn((x: number, y: number) => {
    scrollYValue = Math.min(y, Math.max(scrollHeightValue - 100, 0));
  }) as unknown as typeof window.scrollTo;

  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ blob: () => Promise.resolve(new Blob()) }));
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn().mockResolvedValue({ width: 100, height: 100, close: () => {} }),
  );
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      width: number;
      height: number;
      constructor(w: number, h: number) {
        this.width = w;
        this.height = h;
      }
      getContext() {
        return { drawImage: () => {} };
      }
      convertToBlob() {
        return Promise.resolve(new Blob());
      }
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('captureFullpage — remedição de altura para lazy-load', () => {
  it('cresce totalHeight quando conteúdo lazy aparece durante o scroll, respeitando o teto de 3x', async () => {
    const { captureFullpage } = await import('./fullpage-stitch');

    let scrollCalls = 0;
    const baseScrollTo = window.scrollTo.bind(window);
    window.scrollTo = vi.fn((x: number, y: number) => {
      scrollCalls += 1;
      if (scrollCalls === 1) scrollHeightValue = 1_000_000; // crescimento lazy bem acima do teto
      baseScrollTo(x, y);
    }) as unknown as typeof window.scrollTo;

    const result = await captureFullpage();

    expect(result.height).toBeGreaterThan(300); // recontou e cresceu além da altura inicial
    expect(result.height).toBeLessThanOrEqual(300 * 3); // mas respeitou o teto de segurança
  });

  it('não altera o comportamento quando a altura não muda (sem lazy-load)', async () => {
    const { captureFullpage } = await import('./fullpage-stitch');

    const result = await captureFullpage();

    expect(result.height).toBe(300);
  });
});
