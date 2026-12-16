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
    // descarta o nó em vez de vazar a URL original crua no SVG (§4 do ARCHITECTURE.md
    // exige conteúdo sempre rasterizado e embutido, nunca referenciado externamente).
    return '';
  }
}

function isVisible(style: CSSStyleDeclaration): boolean {
  return style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) !== 0;
}

/** `rect` em coordenadas de viewport; a região é relativa a `(regionLeft, regionTop)`. */
function intersectsRegion(
  rect: DOMRect,
  regionLeft: number,
  regionTop: number,
  regionWidth: number,
  regionHeight: number,
): boolean {
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    rect.right > regionLeft &&
    rect.bottom > regionTop &&
    rect.left < regionLeft + regionWidth &&
    rect.top < regionTop + regionHeight
  );
}

/**
 * Classifica um elemento em texto/raster/forma (seção 4) e já rasteriza
 * imagens/canvas/vídeo a 3x aqui, porque só o content script tem acesso ao
 * canvas/DOM da página. `originX`/`originY` (coordenadas de viewport) são
 * subtraídos para que os nós saiam relativos à origem da captura (0,0 para
 * viewport, o canto do elemento para captura de elemento).
 */
function classifyElement(
  el: HTMLElement,
  style: CSSStyleDeclaration,
  originX: number,
  originY: number,
  rasterScale: number,
  fontUsage: Map<string, FontCandidate>,
): SerializedNode[] {
  const rect = el.getBoundingClientRect();
  const x = rect.left - originX;
  const y = rect.top - originY;

  if (el instanceof HTMLImageElement || el instanceof HTMLCanvasElement || el instanceof HTMLVideoElement) {
    const dataUrl = rasterizeElement(el, rect, rasterScale);
    if (!dataUrl) return [];
    return [{ kind: 'raster', dataUrl, x, y, width: rect.width, height: rect.height }];
  }

  const nodes: SerializedNode[] = [];

  // Fundo primeiro, texto por cima: um botão/badge com background-color e texto
  // direto como filho precisa dos dois nós, senão o fundo some silenciosamente.
  const backgroundColor = style.backgroundColor;
  const hasBackground = backgroundColor && backgroundColor !== 'rgba(0, 0, 0, 0)' && backgroundColor !== 'transparent';
  if (hasBackground) {
    nodes.push({
      kind: 'shape',
      x,
      y,
      width: rect.width,
      height: rect.height,
      fill: backgroundColor,
      borderRadius: Number.parseFloat(style.borderRadius) || 0,
    });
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
      x,
      y,
      width: rect.width,
      height: rect.height,
      fontFamily: family,
      fontSize: Number.parseFloat(style.fontSize) || 16,
      fontWeight: style.fontWeight,
      fontStyle: style.fontStyle,
      color: style.color,
    });
  }

  return nodes;
}

/**
 * Percorre `elements` (em coordenadas de viewport) e devolve a estrutura
 * intermediária que o export-pipeline (no background) transforma no SVG
 * mestre, recortada para a região `[originX, originY, width, height]`.
 */
function serializeRegion(
  elements: Iterable<HTMLElement>,
  originX: number,
  originY: number,
  width: number,
  height: number,
  rasterScale: number,
): SerializedViewport {
  const nodes: SerializedNode[] = [];
  const fontUsage = new Map<string, FontCandidate>();

  for (const el of elements) {
    try {
      const rect = el.getBoundingClientRect();
      if (!intersectsRegion(rect, originX, originY, width, height)) continue;

      const style = getComputedStyle(el);
      if (!isVisible(style)) continue;

      nodes.push(...classifyElement(el, style, originX, originY, rasterScale, fontUsage));
    } catch {
      // Um elemento com estilo/layout incomum (ex.: dentro de um <iframe> que
      // navegou no meio da captura) não pode derrubar a captura inteira — a
      // página real tem milhares de nós e sempre haverá algum caso extremo;
      // melhor perder esse nó do que deixar o resultado inteiro nunca chegar
      // ao background (sem persistResult, nenhuma das 4 ações teria o que exportar).
      continue;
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

/** Modo 2 (área visível): percorre todo o `document.body` recortado pelo viewport. */
export function serializeViewport(rasterScale = 3): SerializedViewport {
  const width = window.innerWidth;
  const height = window.innerHeight;
  return serializeRegion(document.body.querySelectorAll<HTMLElement>('*'), 0, 0, width, height, rasterScale);
}

/**
 * Modo 1 (elemento selecionado): reusa a mesma classificação/pipeline do
 * viewport (seção 7 do ARCHITECTURE.md, checkpoint 7) — só muda a origem do
 * nó raiz: a região passa a ser o próprio elemento, e as coordenadas saem
 * relativas ao seu canto superior esquerdo em vez do viewport inteiro.
 */
export function serializeElement(root: HTMLElement, rasterScale = 3): SerializedViewport {
  const rect = root.getBoundingClientRect();
  const elements = [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))];
  return serializeRegion(elements, rect.left, rect.top, rect.width, rect.height, rasterScale);
}
