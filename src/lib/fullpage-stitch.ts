import { send } from '@/messaging/bus';
import type { SerializedViewport } from './dom-utils';

interface CapturedFrame {
  dataUrl: string;
  scrollY: number;
}

function waitForPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Esconde temporariamente todo elemento `position: fixed`/`sticky` antes de
 * capturar um frame — do contrário headers/barras fixas aparecem em todo
 * frame e duplicam no stitch final. Usa `visibility: hidden` (não `display:
 * none`) para não afetar `scrollHeight`/layout. Retorna a função de restauração;
 * o chamador deve chamá-la em `finally` para garantir restauração mesmo se a
 * captura do frame falhar no meio.
 */
function hideFixedAndStickyElements(): () => void {
  const affected: { el: HTMLElement; visibility: string }[] = [];
  document.querySelectorAll<HTMLElement>('body *').forEach((el) => {
    const position = getComputedStyle(el).position;
    if (position === 'fixed' || position === 'sticky') {
      affected.push({ el, visibility: el.style.visibility });
      el.style.visibility = 'hidden';
    }
  });
  return () => {
    for (const { el, visibility } of affected) {
      el.style.visibility = visibility;
    }
  };
}

// Chrome limita tabs.captureVisibleTab a ~2 chamadas/seg (MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND);
// páginas com mais de ~2 viewports de altura estourariam a quota sem espaçamento.
const MIN_CAPTURE_INTERVAL_MS = 550;
const MAX_CAPTURE_ATTEMPTS = 4;

let lastCaptureAt = 0;

function isQuotaError(error: unknown): boolean {
  return error instanceof Error && /MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND|quota/i.test(error.message);
}

async function requestFrame(): Promise<string> {
  const elapsed = Date.now() - lastCaptureAt;
  if (elapsed < MIN_CAPTURE_INTERVAL_MS) {
    await sleep(MIN_CAPTURE_INTERVAL_MS - elapsed);
  }

  for (let attempt = 1; attempt <= MAX_CAPTURE_ATTEMPTS; attempt += 1) {
    try {
      const dataUrl = (await send({ v: 1, type: 'capture-frame' })) as string;
      lastCaptureAt = Date.now();
      return dataUrl;
    } catch (error) {
      lastCaptureAt = Date.now();
      if (!isQuotaError(error) || attempt === MAX_CAPTURE_ATTEMPTS) throw error;
      await sleep(MIN_CAPTURE_INTERVAL_MS * attempt); // backoff: espera mais a cada retry
    }
  }
  throw new Error('requestFrame: número máximo de tentativas excedido');
}

async function loadBitmap(dataUrl: string): Promise<ImageBitmap> {
  const blob = await (await fetch(dataUrl)).blob();
  return createImageBitmap(blob);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error as DOMException);
    reader.readAsDataURL(blob);
  });
}

/**
 * Costura os bitmaps num único canvas, cada um na posição de scroll onde foi
 * capturado. `scale` reconcilia pixels CSS (scrollY, viewportHeight) com os
 * pixels do bitmap (que já vem em devicePixelRatio, igual ao resto do
 * export-pipeline rasteriza nós individuais em escala >1).
 */
// Limite de dimensão de canvas 2D mais conservador entre os navegadores
// suportados (Firefox cai pra 32767, Chromium aceita mais); acima disso o
// navegador recusa silenciosamente ou lança — melhor falhar com uma mensagem
// clara do que gerar um PNG corrompido/vazio numa página extremamente longa.
const MAX_CANVAS_DIMENSION = 32767;

async function stitchFrames(frames: CapturedFrame[], viewportWidth: number, totalHeight: number): Promise<string> {
  const first = await loadBitmap(frames[0]!.dataUrl);
  const scale = first.width / viewportWidth || 1;
  const canvasHeight = Math.round(totalHeight * scale);
  if (first.width > MAX_CANVAS_DIMENSION || canvasHeight > MAX_CANVAS_DIMENSION) {
    first.close();
    throw new Error(
      `CoffeeShot: página longa demais para o modo página inteira (canvas ${first.width}x${canvasHeight} excede o limite de ${MAX_CANVAS_DIMENSION}px do navegador).`,
    );
  }
  const canvas = new OffscreenCanvas(first.width, canvasHeight);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    first.close();
    return frames[0]!.dataUrl;
  }

  ctx.drawImage(first, 0, 0);
  first.close();

  for (let i = 1; i < frames.length; i += 1) {
    const frame = frames[i]!;
    const bitmap = await loadBitmap(frame.dataUrl);
    ctx.drawImage(bitmap, 0, Math.round(frame.scrollY * scale));
    bitmap.close();
  }

  const blob = await canvas.convertToBlob({ type: 'image/png' });
  return blobToDataUrl(blob);
}

/**
 * Modo 3 (página inteira): rola a página em incrementos de 1 viewport,
 * pedindo ao background um frame (`tabs.captureVisibleTab`, única API que só
 * existe lá) a cada parada, e costura os bitmaps num único canvas.
 *
 * Usa a posição de scroll *real* (`window.scrollY` depois do clamp do
 * navegador), não um incremento aritmético ingênuo — é isso que evita tanto
 * corte (um pedaço do conteúdo nunca capturado) quanto duplicação (o último
 * frame, perto do fim da página, alinha exatamente com o fundo real em vez de
 * avançar um viewport inteiro para além do conteúdo e repetir o trecho final).
 *
 * Limitação assumida (fora do escopo do "scroll + stitch" descrito na seção
 * 1): só rolagem vertical. Overflow horizontal da página não é stitched — a
 * largura usada é a do viewport, não `scrollWidth`.
 *
 * Lazy-load: `scrollHeight` é remedido a cada parada (conteúdo que só
 * carrega ao rolar aumenta a altura real da página depois da primeira
 * medição). O teto de segurança é 3x a altura inicial — acima disso
 * paramos de crescer o total e tratamos como scroll infinito genuíno
 * (não suportado: ver ARCHITECTURE.md).
 *
 * Escopo assumido: texto não é vetorizado neste modo (o resultado é um único
 * nó raster cobrindo a página inteira) — a seção 5 já antecipa isso ("lista
 * de frames de bitmap para stitch", em vez de "subtree serializada" como nos
 * outros dois modos). Ainda assim o resultado final é um único SVG mestre
 * (um <image> no viewBox da página inteira), satisfazendo o critério do
 * checkpoint 8.
 */
export async function captureFullpage(): Promise<SerializedViewport> {
  const originalScrollX = window.scrollX;
  const originalScrollY = window.scrollY;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const initialHeight = Math.max(document.documentElement.scrollHeight, viewportHeight);
  const maxHeight = initialHeight * 3;
  let totalHeight = initialHeight;

  window.scrollTo(0, 0);
  await waitForPaint();

  const frames: CapturedFrame[] = [];
  let lastScrollY = -1;

  for (;;) {
    const actualScrollY = window.scrollY;
    if (actualScrollY === lastScrollY) break; // scrollTo não moveu nada: página já no fundo.

    const restoreFixedAndSticky = hideFixedAndStickyElements();
    try {
      frames.push({ dataUrl: await requestFrame(), scrollY: actualScrollY });
    } finally {
      restoreFixedAndSticky();
    }
    lastScrollY = actualScrollY;

    const measuredHeight = Math.max(document.documentElement.scrollHeight, viewportHeight);
    totalHeight = Math.min(Math.max(totalHeight, measuredHeight), maxHeight);

    if (actualScrollY + viewportHeight >= totalHeight) break;

    window.scrollTo(0, actualScrollY + viewportHeight);
    await waitForPaint();
  }

  window.scrollTo(originalScrollX, originalScrollY);

  const stitchedDataUrl = await stitchFrames(frames, viewportWidth, totalHeight);

  return {
    width: viewportWidth,
    height: totalHeight,
    devicePixelRatio: window.devicePixelRatio,
    nodes: [{ kind: 'raster', dataUrl: stitchedDataUrl, x: 0, y: 0, width: viewportWidth, height: totalHeight }],
    fonts: [],
  };
}
