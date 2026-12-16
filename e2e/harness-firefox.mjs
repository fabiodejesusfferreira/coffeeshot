import fs from 'node:fs';
import path from 'node:path';
import { Builder, By } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { ROOT, clearDir, poll, sleep } from './common.mjs';

/**
 * Firefox via Selenium/geckodriver (Playwright não instala extensões no Firefox).
 *
 * O geckodriver não controla o popup da extensão (aba moz-extension:// => "privileged
 * scope"; em iframe a página perde storage.session). Por isso, no Firefox os testes falam
 * com o background por uma ponte content script só do build E2E (e2e/bridge), mandando as
 * mesmas mensagens do popup. Cobertura: capturas + baixar SVG. Não cobre o que roda dentro
 * do popup (PNG e copiar) — veja `caps`.
 */
export async function launch({ downloadDir }) {
  const ext = path.join(ROOT, '.output', 'firefox-mv3-e2e');
  if (!fs.existsSync(path.join(ext, 'e2e-bridge.js'))) {
    throw new Error(`Build E2E do Firefox não encontrado/pronto: ${ext} (rode: npm run build:e2e:firefox)`);
  }

  const options = new firefox.Options();
  if (process.env.BROWSER_BIN) options.setBinary(process.env.BROWSER_BIN);
  if (process.env.HEADLESS) options.addArguments('-headless');
  options.windowSize({ width: 1000, height: 800 });
  options
    .setPreference('browser.download.folderList', 2)
    .setPreference('browser.download.dir', downloadDir)
    .setPreference('browser.download.useDownloadDir', true)
    .setPreference('browser.download.alwaysOpenPanel', false)
    .setPreference('browser.helperApps.neverAsk.saveToDisk', 'image/svg+xml,image/png,application/octet-stream');

  const driver = await new Builder().forBrowser('firefox').setFirefoxOptions(options).build();
  await driver.installAddon(ext, true);

  let targetH = null;
  const inTarget = async (fn) => { await driver.switchTo().window(targetH); return fn(); };

  /** Manda `msg` ao background pela ponte e devolve { ok, value, error }. */
  const rpc = (msg) => inTarget(() => driver.executeAsyncScript(`
    const done = arguments[arguments.length - 1];
    const id = Math.random();
    const onMsg = (e) => {
      if (e.data && e.data.__cs_e2e === 'res' && e.data.id === id) { window.removeEventListener('message', onMsg); done(e.data); }
    };
    window.addEventListener('message', onMsg);
    window.postMessage({ __cs_e2e: 'req', id, msg: arguments[0] }, '*');
  `, msg));

  const hasSvgDownload = () => fs.readdirSync(downloadDir).some((n) => !/\.(part|tmp)$/.test(n) && /\.svg/.test(n));

  return {
    name: 'firefox',
    caps: { png: false, copy: false },
    async reset(url) {
      const handles = await driver.getAllWindowHandles();
      targetH = handles[0];
      for (const h of handles.slice(1)) { await driver.switchTo().window(h); await driver.close(); }
      clearDir(downloadDir);
      await driver.switchTo().window(targetH);
      await driver.get(url);
      await poll(
        async () => (await driver.findElements(By.css('html[data-cs-e2e-bridge="1"]'))).length > 0,
        { what: 'ponte de teste (content script e2e-bridge) na página' },
      );
    },
    async startCapture(mode) {
      const r = await rpc({ v: 1, type: 'start-capture', mode });
      if (!r.ok) throw new Error(`start-capture falhou: ${r.error}`);
    },
    hoverTarget: (sel) => inTarget(async () => {
      const el = await driver.findElement(By.css(sel));
      await driver.actions().move({ origin: el }).perform();
    }),
    clickTarget: (sel) => inTarget(async () => {
      const el = await driver.findElement(By.css(sel));
      await driver.actions().move({ origin: el }).click().perform();
    }),
    targetEval: (fn, arg) => inTarget(() => driver.executeScript(`return (${fn})(arguments[0])`, arg)),
    // Sem popup para observar: o "resultado pronto" é detectado em clickExport('svg','download').
    async waitResult() {},
    async clickExport(format, action) {
      if (format !== 'svg' || action !== 'download') {
        throw new Error('Firefox E2E (ponte) só cobre baixar SVG; PNG/copiar rodam no popup.');
      }
      // Antes de a captura terminar o background ignora export-request (sem resultado):
      // repete o pedido até o SVG baixado aparecer.
      await poll(async () => {
        if (hasSvgDownload()) return true;
        const r = await rpc({ v: 1, type: 'export-request', format: 'svg', action: 'download' });
        if (!r.ok) throw new Error(r.error);
        await sleep(700);
        return hasSvgDownload();
      }, { timeout: 60000, interval: 100, what: 'SVG baixado (captura concluída)' });
    },
    async waitStatus() { throw new Error('Firefox E2E (ponte) não cobre copiar.'); },
    async close() { await driver.quit(); },
  };
}
