# Testes E2E (Chromium/Brave e Firefox)

Automatizam a extensão de verdade: abrem o navegador com a extensão carregada,
disparam captura (área visível, elemento, página inteira) e exportação
(baixar/copiar SVG/PNG) e verificam o resultado.

```sh
npm install
npx playwright-core --version   # só confere; não precisa baixar navegador se usar BROWSER_BIN

# Chromium / Chrome / Brave (Playwright)
BROWSER_BIN=/usr/bin/brave-browser npm run test:e2e:chromium

# Firefox (Selenium + geckodriver; o Selenium Manager baixa o geckodriver sozinho)
npm run test:e2e:firefox
```

Variáveis: `BROWSER_BIN` (executável), `HEADLESS=1`, `CS_NO_SANDBOX=1` (CI/root).

Notas:
- Os testes usam um build próprio (`.output/*-mv3-e2e`, via `COFFEESHOT_E2E=1`)
  que só adiciona `host_permissions: <all_urls>`; sem isso `captureVisibleTab`
  exigiria um clique real no ícone (`activeTab`).
- **Chromium/Brave:** o popup é aberto como aba (`popup.html`) e controlado de verdade;
  o clique no modo é agendado antes de voltar à aba alvo, porque o background usa
  `tabs.query({active:true})`. Cobre capturas, baixar/copiar SVG e PNG.
- **Firefox:** o geckodriver não controla o popup (aba `moz-extension://` => "privileged
  scope"; em iframe a página perde `storage.session`). Por isso o build E2E do Firefox
  ganha uma ponte (`e2e/bridge/e2e-bridge.js`, injetada por `e2e/prepare-e2e.mjs`) que manda
  ao background as mesmas mensagens do popup. Cobre as 3 capturas e baixar SVG; PNG e
  copiar (que rodam no popup) ficam como *skipped* e devem ser conferidos à mão.
- O menu de contexto nativo e o atalho `Alt+Shift+A` não são automatizáveis.
