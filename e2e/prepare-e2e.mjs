// Uso: node e2e/prepare-e2e.mjs <firefox|chrome>
// Pós-processa o build E2E: copia a ponte de teste e a registra como content script.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './common.mjs';

const browser = process.argv[2];
const out = path.join(ROOT, '.output', `${browser}-mv3-e2e`);
fs.copyFileSync(path.join(ROOT, 'e2e', 'bridge', 'e2e-bridge.js'), path.join(out, 'e2e-bridge.js'));
const mf = path.join(out, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
manifest.content_scripts = [
  ...(manifest.content_scripts || []).filter((c) => !c.js?.includes('e2e-bridge.js')),
  { matches: ['http://127.0.0.1/*'], js: ['e2e-bridge.js'], run_at: 'document_idle' },
];
fs.writeFileSync(mf, JSON.stringify(manifest));
console.log(`e2e-bridge registrada em ${path.relative(ROOT, mf)}`);
