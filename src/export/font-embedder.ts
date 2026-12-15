import type { FontCandidate } from '@/lib/dom-utils';

/** Teto configurável de fontes embutidas (seção 4.1, item 4). */
const MAX_EMBEDDED_BYTES = 2 * 1024 * 1024;

export interface ResolvedFonts {
  /** Bloco <defs><style> com os @font-face embutidos (vazio se nenhuma fonte coube). */
  styleBlock: string;
  /** Pilha de font-family a usar no <text>: nome embutido + fallback, ou só o fallback genérico. */
  familyFor: (originalFamily: string) => string;
}

function mimeForFontUrl(url: string): string {
  if (url.endsWith('.woff2')) return 'font/woff2';
  if (url.endsWith('.woff')) return 'font/woff';
  if (url.endsWith('.ttf')) return 'font/ttf';
  if (url.endsWith('.otf')) return 'font/otf';
  return 'application/octet-stream';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function sanitizeFontName(family: string): string {
  return `CoffeeShot-${family.replace(/[^a-zA-Z0-9]/g, '')}`;
}

/**
 * Resolve cada fonte usada na captura uma vez: tenta embutir via @font-face
 * base64 (mesma origem ou CORS liberado); cai no fallback de pilha genérica
 * quando a busca falha ou o teto de tamanho (2 MB) estoura — as menos usadas
 * por contagem de caracteres perdem a vaga primeiro.
 */
export async function resolveFonts(candidates: FontCandidate[]): Promise<ResolvedFonts> {
  const embeddedNameFor = new Map<string, string>();
  const fallbackNameFor = new Map<string, string>();
  const styles: string[] = [];
  let totalBytes = 0;

  const byUsage = [...candidates].sort((a, b) => b.charCount - a.charCount);

  for (const candidate of byUsage) {
    fallbackNameFor.set(candidate.family, `"${candidate.family}", ${candidate.category}`);
    if (!candidate.url) continue;

    try {
      const response = await fetch(candidate.url);
      if (!response.ok) continue;

      const buffer = await response.arrayBuffer();
      if (totalBytes + buffer.byteLength > MAX_EMBEDDED_BYTES) continue;
      totalBytes += buffer.byteLength;

      const base64 = arrayBufferToBase64(buffer);
      const embeddedName = sanitizeFontName(candidate.family);
      styles.push(
        `@font-face { font-family: "${embeddedName}"; src: url(data:${mimeForFontUrl(candidate.url)};base64,${base64}); }`,
      );
      embeddedNameFor.set(
        candidate.family,
        `"${embeddedName}", "${candidate.family}", ${candidate.category}`,
      );
    } catch {
      // rede/CORS falhou: mantém o fallback de pilha genérica já registrado acima.
    }
  }

  return {
    styleBlock: styles.length > 0 ? `<defs><style>${styles.join('\n')}</style></defs>` : '',
    familyFor: (family) => embeddedNameFor.get(family) ?? fallbackNameFor.get(family) ?? `"${family}", sans-serif`,
  };
}
