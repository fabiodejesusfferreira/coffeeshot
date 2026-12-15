import { resolveFonts } from './font-embedder';
import { rasterNodeToSvg } from './raster-exporter';
import { textNodeToSvg } from './svg-exporter';
import type { ShapeNodeData, SerializedViewport } from '@/lib/dom-utils';

function shapeNodeToSvg(node: ShapeNodeData): string {
  return `<rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" fill="${node.fill}" rx="${node.borderRadius}" />`;
}

/**
 * Único lugar que decide SVG nativo vs raster embutido por nó (seção 4).
 * Não acessa DOM/canvas — recebe a estrutura intermediária já extraída pelo
 * content script e devolve o SVG mestre como string.
 */
export async function buildMasterSvg(capture: SerializedViewport): Promise<string> {
  const resolved = await resolveFonts(capture.fonts);

  const body = capture.nodes
    .map((node) => {
      switch (node.kind) {
        case 'text':
          return textNodeToSvg(node, resolved.familyFor(node.fontFamily));
        case 'raster':
          return rasterNodeToSvg(node);
        case 'shape':
          return shapeNodeToSvg(node);
      }
    })
    .join('\n');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${capture.width}" height="${capture.height}" viewBox="0 0 ${capture.width} ${capture.height}">`,
    resolved.styleBlock,
    body,
    '</svg>',
  ]
    .filter(Boolean)
    .join('\n');
}
