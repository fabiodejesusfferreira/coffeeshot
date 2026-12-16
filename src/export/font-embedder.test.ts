import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveFonts } from './font-embedder';
import type { FontCandidate } from '@/lib/dom-utils';

function candidate(overrides: Partial<FontCandidate> = {}): FontCandidate {
  return {
    family: 'Roboto',
    url: 'https://fonts.example.com/roboto.woff2',
    category: 'sans-serif',
    charCount: 10,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('resolveFonts', () => {
  it('embeds a font that fetches successfully, as base64 @font-face', async () => {
    const buffer = new TextEncoder().encode('fake-font-bytes').buffer;
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, arrayBuffer: () => Promise.resolve(buffer) }),
    );

    const resolved = await resolveFonts([candidate()]);

    expect(resolved.styleBlock).toContain('@font-face');
    expect(resolved.styleBlock).toContain('base64,');
    expect(resolved.familyFor('Roboto')).toContain('CoffeeShot-Roboto');
    expect(resolved.familyFor('Roboto')).toContain('"Roboto", sans-serif');
  });

  it('falls back to the generic stack when the fetch fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));

    const resolved = await resolveFonts([candidate()]);

    expect(resolved.styleBlock).toBe('');
    expect(resolved.familyFor('Roboto')).toBe('"Roboto", sans-serif');
  });

  it('falls back to the generic stack when fetch throws (network/CORS)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));

    const resolved = await resolveFonts([candidate()]);

    expect(resolved.styleBlock).toBe('');
    expect(resolved.familyFor('Roboto')).toBe('"Roboto", sans-serif');
  });

  it('skips embedding once the total byte cap is exceeded, keeping the fallback', async () => {
    const hugeBuffer = new ArrayBuffer(3 * 1024 * 1024); // acima do teto de 2 MiB
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, arrayBuffer: () => Promise.resolve(hugeBuffer) }),
    );

    const resolved = await resolveFonts([candidate()]);

    expect(resolved.styleBlock).toBe('');
    expect(resolved.familyFor('Roboto')).toBe('"Roboto", sans-serif');
  });

  it('returns the generic fallback for a candidate with no URL (local/system font)', async () => {
    const resolved = await resolveFonts([candidate({ url: null, family: 'Arial' })]);

    expect(resolved.styleBlock).toBe('');
    expect(resolved.familyFor('Arial')).toBe('"Arial", sans-serif');
  });

  it('fetches every font concurrently instead of one at a time (avoids compounding latency)', async () => {
    const buffer = new TextEncoder().encode('fake-font-bytes').buffer;
    let inFlight = 0;
    let maxInFlight = 0;
    const fetchMock = vi.fn(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((resolve) => setTimeout(resolve, 10));
      inFlight -= 1;
      return { ok: true, arrayBuffer: () => Promise.resolve(buffer.slice(0)) };
    });
    vi.stubGlobal('fetch', fetchMock);

    await resolveFonts([
      candidate({ family: 'Roboto', url: 'https://fonts.example.com/roboto.woff2' }),
      candidate({ family: 'Lato', url: 'https://fonts.example.com/lato.woff2' }),
    ]);

    expect(maxInFlight).toBe(2);
  });

  it('falls back when a font takes too long to fetch, instead of stalling the whole capture', async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal(
        'fetch',
        vi.fn((_url: string, options?: { signal?: AbortSignal }) => {
          return new Promise((_resolve, reject) => {
            options?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          });
        }),
      );

      const pending = resolveFonts([candidate()]);
      await vi.advanceTimersByTimeAsync(3000);
      const resolved = await pending;

      expect(resolved.styleBlock).toBe('');
      expect(resolved.familyFor('Roboto')).toBe('"Roboto", sans-serif');
    } finally {
      vi.useRealTimers();
    }
  });
});
