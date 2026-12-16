import { describe, expect, it } from 'vitest';
import { textNodeToSvg } from './svg-exporter';
import type { TextNodeData } from '@/lib/dom-utils';

function textNode(overrides: Partial<TextNodeData> = {}): TextNodeData {
  return {
    kind: 'text',
    content: 'hi',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    fontFamily: 'Arial',
    fontSize: 12,
    fontWeight: '400',
    fontStyle: 'normal',
    color: '#000',
    ...overrides,
  };
}

describe('textNodeToSvg (font-family escaping, P0 item 4)', () => {
  it('escapes a single quote in font-family so it cannot break out of the attribute', () => {
    const malicious = `'/><script>alert(1)</script><text font-family='`;
    const svg = textNodeToSvg(textNode(), malicious);

    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&apos;');
  });

  it('still renders a normal font-family (entity-escaped, decodes back to the original value)', () => {
    const svg = textNodeToSvg(textNode(), '"Arial", sans-serif');
    expect(svg).toContain(`font-family='&quot;Arial&quot;, sans-serif'`);
  });

  it('escapes text content as before (regression guard)', () => {
    const svg = textNodeToSvg(textNode({ content: '<b>&"\'' }), 'Arial');
    expect(svg).toContain('&lt;b&gt;&amp;&quot;&apos;');
  });
});
