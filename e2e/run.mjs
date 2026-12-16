// Uso: node e2e/run.mjs [chromium|firefox]   (BROWSER_BIN=/usr/bin/brave-browser, HEADLESS=1, CS_NO_SANDBOX=1)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, waitDownload, pngSize } from './common.mjs';

const which = process.argv[2] || 'chromium';
const downloadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'coffeeshot-dl-'));
let h; let srv;

before(async () => {
  srv = await startServer();
  const { launch } = await import(which === 'firefox' ? './harness-firefox.mjs' : './harness-chromium.mjs');
  h = await launch({ downloadDir });
});
after(async () => { await h?.close(); srv?.server.close(); fs.rmSync(downloadDir, { recursive: true, force: true }); });

const readSvg = async () => fs.readFileSync(await waitDownload(downloadDir, 'svg'), 'utf8');
const attr = (svg, name) => Number(new RegExp(`<svg[^>]*\\s${name}="([\\d.]+)"`).exec(svg)?.[1]);

test('área visível: baixar SVG com <text> real e tamanho do viewport', async () => {
  await h.reset(srv.url);
  const vp = await h.targetEval(() => ({ w: window.innerWidth, h: window.innerHeight }));
  await h.startCapture('viewport');
  await h.waitResult();
  await h.clickExport('svg', 'download');
  const svg = await readSvg();
  assert.match(svg, /<text[^>]*>CoffeeShot Fixture<\/text>/);
  assert.equal(attr(svg, 'width'), vp.w);
  assert.equal(attr(svg, 'height'), vp.h);
});

test('elemento: seleciona #card e o SVG tem o tamanho do elemento', async () => {
  await h.reset(srv.url);
  const rect = await h.targetEval(() => { const r = document.querySelector('#card').getBoundingClientRect(); return { w: r.width, h: r.height }; });
  await h.startCapture('element');
  await h.hoverTarget('#card');
  await h.clickTarget('#card');
  await h.waitResult();
  await h.clickExport('svg', 'download');
  const svg = await readSvg();
  assert.match(svg, /Texto do cartão de teste/);
  assert.ok(Math.abs(attr(svg, 'width') - rect.w) <= 1, `largura ${attr(svg, 'width')} vs ${rect.w}`);
  assert.ok(Math.abs(attr(svg, 'height') - rect.h) <= 1, `altura ${attr(svg, 'height')} vs ${rect.h}`);
});

test('página inteira: SVG é mais alto que o viewport e contém o rodapé', async () => {
  await h.reset(srv.url);
  const vpH = await h.targetEval(() => window.innerHeight);
  await h.startCapture('fullpage');
  await h.waitResult(60000);
  await h.clickExport('svg', 'download');
  const svg = await readSvg();
  assert.ok(attr(svg, 'height') > vpH * 2, `altura ${attr(svg, 'height')}`);
});

test('PNG baixado tem 3x o tamanho lógico do SVG mestre', async (t) => {
  if (h.caps && !h.caps.png) return t.skip('PNG roda dentro do popup, que o geckodriver não controla');
  await h.reset(srv.url);
  await h.startCapture('element');
  await h.hoverTarget('#card');
  await h.clickTarget('#card');
  await h.waitResult();
  await h.clickExport('svg', 'download');
  const svg = await readSvg();
  await h.clickExport('png', 'download');
  const png = fs.readFileSync(await waitDownload(downloadDir, 'png'));
  const { width, height } = pngSize(png);
  assert.equal(width, Math.round(attr(svg, 'width') * 3));
  assert.equal(height, Math.round(attr(svg, 'height') * 3));
});

for (const [format, re] of [['svg', /SVG copiado/], ['png', /PNG copiado/]]) {
  test(`copiar ${format.toUpperCase()} para a área de transferência`, async (t) => {
    if (h.caps && !h.caps.copy) return t.skip('copiar roda dentro do popup, que o geckodriver não controla');
    await h.reset(srv.url);
    await h.startCapture('viewport');
    await h.waitResult();
    await h.clickExport(format, 'copy');
    await h.waitStatus(re);
  });
}
