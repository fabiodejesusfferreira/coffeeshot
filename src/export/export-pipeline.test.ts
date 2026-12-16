import { describe, expect, it } from 'vitest';
import { buildMasterSvg } from './export-pipeline';
import type { SerializedViewport } from '@/lib/dom-utils';

describe('buildMasterSvg', () => {
  it('builds one svg covering all three node kinds in document order, with no font fetch', async () => {
    const capture: SerializedViewport = {
      width: 200,
      height: 100,
      devicePixelRatio: 1,
      fonts: [],
      nodes: [
        { kind: 'shape', x: 0, y: 0, width: 50, height: 20, fill: 'rgb(1, 2, 3)', borderRadius: 4 },
        {
          kind: 'text',
          content: 'hi',
          x: 5,
          y: 15,
          width: 40,
          height: 12,
          fontFamily: 'Arial',
          fontSize: 12,
          fontWeight: '400',
          fontStyle: 'normal',
          color: '#000',
        },
        { kind: 'raster', dataUrl: 'data:image/png;base64,abc', x: 10, y: 30, width: 60, height: 40 },
      ],
    };

    const svg = await buildMasterSvg(capture);

    expect(svg).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"');
    expect(svg).toContain('<rect');
    expect(svg).toContain('<text');
    expect(svg).toContain('<image');
    const shapeIndex = svg.indexOf('<rect');
    const textIndex = svg.indexOf('<text');
    const imageIndex = svg.indexOf('<image');
    expect(shapeIndex).toBeLessThan(textIndex);
    expect(textIndex).toBeLessThan(imageIndex);
  });

  it('omits the style block entirely when no font gets embedded', async () => {
    const capture: SerializedViewport = {
      width: 10,
      height: 10,
      devicePixelRatio: 1,
      fonts: [{ family: 'Arial', url: null, category: 'sans-serif', charCount: 1 }],
      nodes: [],
    };

    const svg = await buildMasterSvg(capture);

    expect(svg).not.toContain('<defs>');
  });
});
