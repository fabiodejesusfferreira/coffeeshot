import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Servidor HTTP estático p/ a página de teste (content script <all_urls> não roda em file://). */
export function startServer() {
  const dir = path.join(ROOT, 'e2e', 'fixture');
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://x').pathname;
    const file = path.join(dir, pathname === '/' ? 'index.html' : path.basename(pathname));
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'content-type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` })),
  );
}

export async function poll(fn, { timeout = 15000, interval = 150, what = 'condição' } = {}) {
  const t0 = Date.now();
  let lastErr = null;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch (e) {
      lastErr = e;
    }
    if (Date.now() - t0 > timeout) {
      throw new Error(`Timeout esperando ${what}${lastErr ? ` (último erro: ${lastErr.message})` : ''}`);
    }
    await sleep(interval);
  }
}

/**
 * Espera um download concluído em `dir` do tipo `kind` ('svg' | 'png').
 * Identifica pelo conteúdo, não pelo nome: o Playwright (Chromium) salva
 * downloads iniciados por extensões com nome GUID, sem extensão.
 */
export function waitDownload(dir, kind, timeout = 20000) {
  const sniff = {
    svg: (b) => b.subarray(0, 300).toString('utf8').includes('<svg'),
    png: (b) => b.length > 8 && b.readUInt32BE(0) === 0x89504e47,
  }[kind];
  return poll(
    () => {
      for (const n of fs.readdirSync(dir)) {
        if (/\.(crdownload|part|tmp)$/.test(n)) continue;
        const f = path.join(dir, n);
        if (!fs.statSync(f).isFile()) continue;
        if (sniff(fs.readFileSync(f))) return f;
      }
      return null;
    },
    { timeout, what: `download ${kind}` },
  );
}

export function clearDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
}

export function pngSize(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('não é PNG');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** Script rodado no popup: marca o painel anterior como obsoleto e agenda o clique no modo. */
export const SCHEDULE_START = `(mode) => {
  document.querySelector('#result-status')?.setAttribute('data-stale', '1');
  setTimeout(() => document.querySelector('button[data-mode="' + mode + '"]').click(), 400);
}`;
export const RESULT_READY_SEL = '#result-panel:not([hidden]) #result-status:not([data-stale])';
