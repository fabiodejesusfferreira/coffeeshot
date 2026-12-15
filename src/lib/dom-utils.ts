export type FontCategory = 'serif' | 'sans-serif' | 'monospace' | 'cursive' | 'fantasy';

export interface TextNodeData {
  kind: 'text';
  content: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontFamily: string;
  fontSize: number;
  fontWeight: string;
  fontStyle: string;
  color: string;
}

export interface RasterNodeData {
  kind: 'raster';
  dataUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ShapeNodeData {
  kind: 'shape';
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  borderRadius: number;
}

export type SerializedNode = TextNodeData | RasterNodeData | ShapeNodeData;

export interface FontCandidate {
  family: string;
  url: string | null;
  category: FontCategory;
  charCount: number;
}

export interface SerializedViewport {
  width: number;
  height: number;
  devicePixelRatio: number;
  nodes: SerializedNode[];
  fonts: FontCandidate[];
}

const GENERIC_CATEGORIES: readonly FontCategory[] = [
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
];

function stripQuotes(value: string): string {
  return value.trim().replace(/^['"]|['"]$/g, '');
}

function primaryFamilyName(fontFamilyStack: string): string {
  const first = fontFamilyStack.split(',')[0];
  return first ? stripQuotes(first) : 'sans-serif';
}

/** Categoria genérica declarada no fim da pilha de fontes (seção 4.1, fallback). */
function detectGenericCategory(fontFamilyStack: string): FontCategory {
  const stack = fontFamilyStack.split(',').map((part) => stripQuotes(part).toLowerCase());
  const last = stack[stack.length - 1];
  const match = GENERIC_CATEGORIES.find((category) => category === last);
  return match ?? 'sans-serif';
}

/** Procura a @font-face que define `family`, só em folhas de estilo acessíveis (mesma origem). */
function findFontFaceUrl(family: string): string | null {
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      continue; // folha de estilo cross-origin: cai no fallback de pilha genérica.
    }

    for (const rule of Array.from(rules)) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const ruleFamily = stripQuotes(rule.style.getPropertyValue('font-family'));
      if (ruleFamily.toLowerCase() !== family.toLowerCase()) continue;

      const src = rule.style.getPropertyValue('src');
      const match = /url\((['"]?)([^'")]+)\1\)/.exec(src);
      if (!match) continue;

      try {
        return new URL(match[2] ?? '', sheet.href ?? document.baseURI).toString();
      } catch {
        return null;
      }
    }
  }
  return null;
}

function rasterizeElement(
  el: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement,
  rect: DOMRect,
  scale: number,
): string {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rect.width * scale));
  canvas.height = Math.max(1, Math.round(rect.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  try {
    ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch {
    // canvas "manchado" por CORS (ex.: <img> cross-origin sem access-control-allow-origin):
    // fallback é embutir a referência original em vez de deixar a imagem ausente.
    return el instanceof HTMLImageElement ? el.src : '';
  }
}

function isVisible(style: CSSStyleDeclaration): boolean {
  return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) !== 0;
}

function intersectsViewport(rect: DOMRect, width: number, height: number): boolean {
  return rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.bottom > 0 && rect.left < width && rect.top < height;
}

/**
 * Percorre o DOM da área visível e devolve a estrutura intermediária que o
 * export-pipeline (no background) transforma no SVG mestre. Classifica cada
 * nó em texto/raster/forma (seção 4) e já rasteriza imagens/canvas/vídeo a 3x
 * aqui, porque só o content script tem acesso ao canvas/DOM da página.
 */
export function serializeViewport(rasterScale = 3): SerializedViewport {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const nodes: SerializedNode[] = [];
  const fontUsage = new Map<string, FontCandidate>();

  for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
    const rect = el.getBoundingClientRect();
    if (!intersectsViewport(rect, width, height)) continue;

    const style = getComputedStyle(el);
    if (!isVisible(style)) continue;

    if (el instanceof HTMLImageElement || el instanceof HTMLCanvasElement || el instanceof HTMLVideoElement) {
      const dataUrl = rasterizeElement(el, rect, rasterScale);
      if (dataUrl) {
        nodes.push({ kind: 'raster', dataUrl, x: rect.left, y: rect.top, width: rect.width, height: rect.height });
      }
      continue;
    }

    const directText = Array.from(el.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? '')
      .join('')
      .trim();

    if (directText) {
      const fontFamilyStack = style.fontFamily;
      const family = primaryFamilyName(fontFamilyStack);
      const existing = fontUsage.get(family);
      if (existing) {
        existing.charCount += directText.length;
      } else {
        fontUsage.set(family, {
          family,
          url: findFontFaceUrl(family),
          category: detectGenericCategory(fontFamilyStack),
          charCount: directText.length,
        });
      }

      nodes.push({
        kind: 'text',
        content: directText,
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
        fontFamily: family,
        fontSize: Number.parseFloat(style.fontSize) || 16,
        fontWeight: style.fontWeight,
        fontStyle: style.fontStyle,
        color: style.color,
      });
      continue;
    }

    const backgroundColor = style.backgroundColor;
    const hasBackground = backgroundColor && backgroundColor !== 'rgba(0, 0, 0, 0)' && backgroundColor !== 'transparent';
    if (hasBackground) {
      nodes.push({
        kind: 'shape',
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
        fill: backgroundColor,
        borderRadius: Number.parseFloat(style.borderRadius) || 0,
      });
    }
  }

  return {
    width,
    height,
    devicePixelRatio: window.devicePixelRatio,
    nodes,
    fonts: Array.from(fontUsage.values()),
  };
}
