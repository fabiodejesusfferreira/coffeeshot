import type { TextNodeData } from '@/lib/dom-utils';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Regra inegociável da seção 4: texto é sempre <text> real, com o conteúdo
 * textual original, nunca `<path>`/contorno vetorizado.
 */
export function textNodeToSvg(node: TextNodeData, resolvedFontFamily: string): string {
  const baselineY = node.y + node.fontSize * 0.85;
  return `<text x="${node.x}" y="${baselineY}" font-family='${escapeXml(resolvedFontFamily)}' font-size="${node.fontSize}" font-weight="${node.fontWeight}" font-style="${node.fontStyle}" fill="${node.color}">${escapeXml(node.content)}</text>`;
}
