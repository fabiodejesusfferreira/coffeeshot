// Uso: node e2e/diagnose-firefox.mjs   (depois de `npm run build:e2e:firefox`)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer, sleep } from './common.mjs';
import { launch } from './harness-firefox.mjs';

const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'coffeeshot-dl-'));
const srv = await startServer();
const h = await launch({ downloadDir: dl });
try {
  await h.reset(srv.url);
  console.log('ponte OK; pedindo captura de elemento...');
  await h.startCapture('element');
  await sleep(2000);
  console.log('overlay na página:', await h.targetEval(() => !!document.getElementById('coffeeshot-selection-highlight')));
} finally {
  await h.close();
  srv.server.close();
}
