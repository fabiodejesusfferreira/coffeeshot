// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serializeViewport } from './dom-utils';

function stubFixedRect(): void {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({
    x: 0,
    y: 0,
    left: 0,
    top: 0,
    right: 100,
    bottom: 20,
    width: 100,
    height: 20,
    toJSON() {
      return this;
    },
  } as DOMRect);
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('rasterizeElement (CORS taint)', () => {
  beforeEach(stubFixedRect);

  it('drops the node instead of leaking the raw cross-origin <img src> (P0 item 2)', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => {
        throw new DOMException('tainted canvas', 'SecurityError');
      },
    } as unknown as CanvasRenderingContext2D);

    document.body.innerHTML = '<img src="https://evil.example.com/a&b.png">';
    const result = serializeViewport();

    expect(result.nodes).toHaveLength(0);
    const serialized = JSON.stringify(result.nodes);
    expect(serialized).not.toContain('evil.example.com');
  });
});

describe('serializeViewport (resiliência)', () => {
  beforeEach(stubFixedRect);

  it('ignora um elemento que quebra ao calcular estilo/layout em vez de abortar a captura inteira', () => {
    document.body.innerHTML = '<div id="broken">quebrado</div><p>texto normal</p>';
    const broken = document.getElementById('broken') as HTMLElement;
    broken.getBoundingClientRect = () => {
      throw new Error('layout indisponível (ex.: nó dentro de um iframe que navegou)');
    };

    const result = serializeViewport();

    expect(result.nodes.some((node) => node.kind === 'text' && node.content === 'texto normal')).toBe(true);
  });
});

describe('classifyElement (background + direct text)', () => {
  beforeEach(stubFixedRect);

  it('emits both a shape node and a text node instead of dropping the background (P1 item 7)', () => {
    document.body.innerHTML = '<button style="background-color: rgb(1, 2, 3)">Click</button>';
    const result = serializeViewport();

    expect(result.nodes).toHaveLength(2);
    expect(result.nodes[0]).toMatchObject({ kind: 'shape', fill: 'rgb(1, 2, 3)' });
    expect(result.nodes[1]).toMatchObject({ kind: 'text', content: 'Click' });
  });
});
