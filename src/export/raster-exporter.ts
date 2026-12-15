import type { RasterNodeData } from '@/lib/dom-utils';

/**
 * Nós não vetorizáveis já chegam rasterizados a 3x (o content script é o
 * único lugar com acesso a canvas/DOM da página); aqui só embutimos como
 * `<image>` no sistema de coordenadas lógico do SVG mestre.
 */
export function rasterNodeToSvg(node: RasterNodeData): string {
  return `<image x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" href="${node.dataUrl}" preserveAspectRatio="none" />`;
}
