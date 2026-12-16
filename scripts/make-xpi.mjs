import { readdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';

// WXT só gera .zip (mesmo formato de um .xpi, que é um zip renomeado). Este
// script copia o zip do Firefox para .xpi depois do build/zip, para o
// checkpoint 9 do ARCHITECTURE.md ("zip/xpi dos dois alvos gerados e
// instaláveis manualmente para teste") ficar satisfeito sem reimplementar o
// empacotamento do WXT.
const outputDir = '.output';

const firefoxZip = readdirSync(outputDir).find((name) => name.endsWith('-firefox.zip'));
if (!firefoxZip) {
  console.error(
    `[CoffeeShot] zip do Firefox não encontrado em ${outputDir}/ — rode "npm run zip:firefox" antes deste script.`,
  );
  process.exit(1);
}

const xpiName = firefoxZip.replace(/\.zip$/, '.xpi');
copyFileSync(join(outputDir, firefoxZip), join(outputDir, xpiName));
console.log(`[CoffeeShot] .xpi gerado: ${outputDir}/${xpiName}`);
