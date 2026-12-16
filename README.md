# CoffeeShot

Extensão de navegador (Firefox e Chromium, Manifest V3) que tira prints
limitados à página — elemento selecionado, área visível ou página inteira —
exportando texto/componentes como SVG editável (fontes vetorizadas) e demais
elementos (imagens, canvas, vídeo) em raster a 3x. Ver `ARCHITECTURE.md` para
a arquitetura completa.

## Desenvolvimento

Requer Node >=22 (ver `engines` em `package.json`) — `wxt`/`vite` quebram em
Node <20 (`node:util.parseEnv` ausente) e `vitest`/`rolldown` quebram em Node
<21.7/22 (`node:util.styleText` ausente). Use `nvm use` (ou equivalente) antes
de rodar qualquer script abaixo se o Node padrão da máquina for mais antigo.

```sh
npm install
npm run dev            # Chromium (padrão)
npm run dev:firefox    # Firefox
```

## Verificação

```sh
npm run compile   # tsc --noEmit
npm test          # vitest run
npm run build:firefox
npm run build:chrome
```

## Empacotar para teste manual

```sh
npm run package
```

Gera em `.output/`:
- `coffeeshot-<versão>-chrome.zip`
- `coffeeshot-<versão>-firefox.zip`
- `coffeeshot-<versão>-firefox.xpi` (mesmo conteúdo do zip do Firefox, só
  renomeado — é assim que um `.xpi` funciona)
- `coffeeshot-<versão>-sources.zip` (código-fonte, exigido pela Mozilla ao
  submeter um build não trivial para revisão; não é necessário para teste
  local)

### Instalar manualmente no Chromium (Chrome/Edge/Brave)

1. Abra `chrome://extensions` (ou equivalente no seu navegador).
2. Ative o "Modo do desenvolvedor".
3. Clique em "Carregar sem compactação" e selecione a pasta `.output/chrome-mv3`
   (gerada por `npm run build:chrome` ou `npm run package`) — não o `.zip`,
   que o Chromium não instala diretamente por arrastar.

### Instalar manualmente no Firefox

Opção rápida (não precisa reiniciar nem recarregar a cada teste manual):
1. Abra `about:debugging#/runtime/this-firefox`.
2. Clique em "Carregar extensão temporária..." e selecione qualquer arquivo
   dentro de `.output/firefox-mv3` (ex.: `manifest.json`), ou o próprio
   `.output/coffeeshot-<versão>-firefox.zip`.
3. Fica instalada até o Firefox fechar (extensão temporária, sem assinatura).

Para instalar o `.xpi` de forma mais permanente é preciso ou assiná-lo pela
Mozilla (AMO) ou usar uma build sem a trava de assinatura (Firefox
Developer Edition/Nightly/ESR, com `xpinstall.signatures.required = false`
em `about:config`) e então arrastar o `.xpi` para a janela do navegador.
