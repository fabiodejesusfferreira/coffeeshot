import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { ROOT, SCHEDULE_START, RESULT_READY_SEL, clearDir, sleep } from './common.mjs';

/** Chromium / Chrome / Brave via Playwright. `BROWSER_BIN` aponta o executável (ex.: /usr/bin/brave-browser). */
export async function launch({ downloadDir }) {
  const ext = path.join(ROOT, '.output', 'chrome-mv3-e2e');
  if (!fs.existsSync(ext)) throw new Error(`Build não encontrado: ${ext} (rode: npm run build:e2e:chrome)`);

  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'coffeeshot-e2e-'));
  fs.mkdirSync(path.join(userData, 'Default'), { recursive: true });
  fs.writeFileSync(
    path.join(userData, 'Default', 'Preferences'),
    JSON.stringify({ download: { default_directory: downloadDir, prompt_for_download: false } }),
  );

  const args = [
    `--disable-extensions-except=${ext}`,
    `--load-extension=${ext}`,
    // Chrome/Brave >=137 ignoram --load-extension sem isso.
    '--disable-features=DisableLoadExtensionCommandLineSwitch',
  ];
  if (process.env.HEADLESS) args.push('--headless=new');

  const context = await chromium.launchPersistentContext(userData, {
    headless: false,
    executablePath: process.env.BROWSER_BIN || undefined,
    chromiumSandbox: !process.env.CS_NO_SANDBOX,
    ignoreDefaultArgs: ['--disable-extensions'],
    acceptDownloads: true,
    downloadsPath: downloadDir,
    viewport: { width: 1000, height: 700 },
    args,
  });

  let sw = context.serviceWorkers()[0];
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
  const extId = new URL(sw.url()).host;
  const popupUrl = `chrome-extension://${extId}/popup.html`;

  let target = null;
  let popup = null;

  return {
    name: 'chromium',
    async reset(url) {
      // Abre as novas abas ANTES de fechar as antigas: fechar a última aba
      // fecha a janela (e o Brave/Chrome encerra o processo).
      const old = context.pages();
      clearDir(downloadDir);
      target = await context.newPage();
      await target.goto(url);
      popup = await context.newPage();
      await popup.goto(popupUrl);
      for (const p of old) await p.close().catch(() => {});
      await target.bringToFront();
    },
    async startCapture(mode) {
      await popup.evaluate(`(${SCHEDULE_START})(${JSON.stringify(mode)})`);
      await target.bringToFront(); // background usa tabs.query({active:true}) => precisa ser a aba alvo
      await sleep(600);
    },
    hoverTarget: (sel) => target.hover(sel),
    clickTarget: (sel) => target.click(sel),
    targetEval: (fn, arg) => target.evaluate(fn, arg),
    async waitResult(timeout = 30000) {
      await popup.waitForSelector(RESULT_READY_SEL, { state: 'attached', timeout });
    },
    async clickExport(format, action) {
      await popup.bringToFront();
      await popup.click(`#result-panel button[data-format="${format}"][data-action="${action}"]`);
    },
    async waitStatus(re, timeout = 15000) {
      await popup.waitForFunction(
        ([src]) => new RegExp(src, 'i').test(document.querySelector('#result-status')?.textContent || ''),
        [re.source],
        { timeout },
      );
    },
    statusText: () => popup.textContent('#result-status'),
    async close() {
      await context.close();
      fs.rmSync(userData, { recursive: true, force: true });
    },
  };
}
