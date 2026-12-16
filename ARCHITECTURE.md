# CoffeeShot — Arquitetura v1

Documento de referência oficial da arquitetura. Qualquer desvio no código deve ser
discutido com o Architect antes de ser mesclado; o Reviewer usa este documento como
critério de aderência.

## 1. Visão geral

Extensão de navegador para capturar prints limitados à página, em três modos:

1. **Elemento selecionado** — usuário entra em "modo seleção", passa o mouse sobre
   elementos (highlight), clica para capturar o subtree escolhido.
2. **Área visível** — captura só o viewport atual.
3. **Página inteira** — captura a página inteira, inclusive o que está fora do
   viewport (scroll + stitch).

Diferencial de produto: internamente, toda captura é sempre construída primeiro
como um **SVG mestre**, composto por:
- Texto, formas, ícones vetoriais e qualquer nó vetorizável → serializados como
  marcação SVG nativa (`<text>`, `<path>`, `<rect>`, fontes incorporadas).
- Imagens raster, `<canvas>`, vídeo e efeitos não vetorizáveis (blur, filtros
  complexos, sombras compostas) → renderizados para bitmap a **3x** de escala
  (equivalente a `devicePixelRatio: 3`) e embutidos como `<image>` dentro do mesmo SVG.

Depois da captura, o usuário escolhe o que fazer com o resultado — **formato**
(PNG ou SVG) × **ação** (copiar ou baixar), 4 combinações possíveis:
- **SVG** → é o SVG mestre em si (texto/formas vetoriais + imagens embutidas),
  copiado ou baixado sem perdas.
- **PNG** → o SVG mestre é rasterizado por inteiro a **3x** no momento da escolha,
  gerando um PNG em boa qualidade; copiado (Clipboard API) ou baixado.

O SVG mestre nunca é descartado antes dessa escolha — ele é a fonte de verdade;
o PNG é sempre derivado dele sob demanda, nunca um caminho de captura separado.

## 2. Decisões já tomadas

- WebExtensions API, **Manifest V3**, base de código única.
- Dois alvos de build: **Firefox** e **Chromium** (Chrome/Edge/Brave), gerados a
  partir do mesmo código-fonte.
- Bundler/framework: **WXT** (wxt.dev).

### Por que WXT

Avaliei três abordagens: (a) Vite + `vite-plugin-web-extension` manual, (b) `crxjs`
(majoritariamente focado em Chromium/MV3), (c) WXT.

Escolhi **WXT** porque:
- É feito especificamente para o problema que temos: uma base única, múltiplos
  manifestos de saída (`wxt build -b firefox`, `wxt build -b chrome`), com geração
  automática do `manifest.json` por alvo a partir de um único `wxt.config.ts`.
- Convenção de `entrypoints/` (background, content scripts, popup) já resolve a
  estrutura de mensageria e permissões por arquivo, sem boilerplate de manifesto manual.
- Suporte nativo a TypeScript, HMR em dev (recarrega a extensão automaticamente),
  e abstrai diferenças de API entre `browser.*` (Firefox) e `chrome.*` (Chromium) via
  `webextension-polyfill` embutido.
- Comunidade ativa e mantido para exatamente esse caso de uso (single codebase,
  dual/multi-browser), reduzindo a superfície de configuração manual que o Dev
  precisaria manter nos dois manifestos.

Se no futuro aparecer uma limitação concreta do WXT (ex.: algum recurso MV3 que ele
não exponha), isso deve ser trazido ao Architect antes de se contornar com hacks.

## 3. Estrutura de pastas

```
coffeeshot/
├── ARCHITECTURE.md
├── wxt.config.ts                 # config WXT: alvos de build, permissões, ícones
├── package.json
├── tsconfig.json
├── public/
│   └── icons/                    # ícones da extensão (16/32/48/128)
└── src/
    ├── entrypoints/
    │   ├── background.ts         # service worker: comandos de atalho, menu de contexto, orquestra captura/exportação,
    │   │                         # guarda sourceTabId por captura, grava resultado em storage.session, abre a aba de resultado
    │   ├── content.ts            # content script: dim overlay + highlight de seleção, rastreio do elemento sob o botão direito, serialização DOM, scroll
    │   ├── popup/
    │   │   ├── index.html
    │   │   └── main.ts           # UI: mode-picker (escolher modo de captura), disparar ação, link "Alterar atalho de teclado"
    │   └── result/
    │       ├── index.html
    │       └── main.ts           # aba própria de pré-visualização: lê o resultado de storage.session, mostra
    │                              # a captura em tamanho real, os 4 botões formato x ação e o botão "Nova captura"
    ├── triggers/
    │   └── context-menu.ts       # registra os 3 itens do menu de contexto e roteia cada clique para o modo certo
    ├── capture/
    │   ├── capture-controller.ts # orquestra os 3 modos, decide estratégia
    │   ├── element-capture.ts    # modo 1: seleção de elemento
    │   ├── viewport-capture.ts   # modo 2: área visível
    │   └── fullpage-capture.ts   # modo 3: página inteira (scroll + stitch)
    ├── export/
    │   ├── export-pipeline.ts    # decide por nó: SVG nativo vs raster 3x
    │   ├── svg-exporter.ts       # DOM -> SVG (texto, formas, ícones)
    │   ├── raster-exporter.ts    # canvas/imagem -> bitmap 3x, embutido como <image>
    │   ├── font-embedder.ts      # resolve @font-face usadas e embute como base64 no SVG
    │   └── png-rasterizer.ts     # SVG mestre -> PNG final a 3x, sob demanda
    ├── messaging/
    │   ├── types.ts              # contrato de mensagens (union discriminada, versionado)
    │   └── bus.ts                # wrapper tipado sobre runtime.sendMessage/onMessage
    ├── ui/
    │   └── selection-overlay.ts  # dim overlay de tela inteira + highlight tracejado do elemento sob o cursor (modo elemento)
    └── lib/
        └── dom-utils.ts          # helpers de serialização/computed style
```

Regra: `capture/*` nunca chama exportação diretamente — sempre devolve uma
estrutura intermediária (DOM subtree + metadata de bounding boxes) para o
`export-pipeline`, que é o único lugar que decide SVG vs raster. Isso mantém os
três modos de captura agnósticos ao formato de saída.

## 4. Pipeline de exportação (o diferencial do produto)

1. `capture-controller` devolve um nó raiz (elemento, viewport ou página) + a
   subtree clonada com estilos computados anexados.
2. `export-pipeline` percorre a subtree e classifica cada nó:
   - **Vetorizável** → texto (`<text>`, com fonte resolvida por `font-embedder`),
     formas com CSS simples (cor sólida, gradiente linear/radial, bordas, border-radius),
     SVGs inline já existentes.
   - **Não vetorizável** → `<img>`, `<canvas>`, `<video>` (frame atual), elementos com
     `filter`/`backdrop-filter`/sombras compostas que não têm equivalente SVG direto.
3. Nós vetorizáveis viram marcação SVG nativa com posição absoluta calculada a
   partir do bounding box original. **Regra inegociável**: texto é sempre
   emitido como elemento `<text>` real (com o conteúdo textual original, não
   glifos), nunca convertido para `<path>`/contorno vetorizado — é isso que
   mantém o SVG selecionável e editável em Illustrator/Inkscape/editor de SVG.
   `svg-exporter` não tem um modo de "converter texto em forma"; se algum caso
   futuro exigir isso, é desvio de arquitetura e passa pelo Architect antes.

### 4.1 Fallback de fonte (`font-embedder`)

Para cada `font-family` computado usado em algum `<text>` capturado:

1. **Tentar embutir** — resolver o arquivo de fonte real (via
   `document.fonts` / `@font-face` da página) e buscar os bytes do arquivo.
   Se a busca for possível (mesma origem, ou CORS liberado pelo host que serve
   a fonte — ex.: Google Fonts libera `access-control-allow-origin: *` nos
   arquivos de fonte), embute como `@font-face` com `src: url(data:...;base64,...)`
   dentro de um único `<defs><style>` no topo do SVG mestre. `font-family` do
   `<text>` aponta para esse nome embutido.
2. **Fallback por pilha de fontes** — quando a fonte não puder ser embutida
   (CORS bloqueado, fonte local do sistema sem arquivo acessível, erro de
   rede/licença), o `<text>` recebe `font-family` com a pilha original seguida
   de uma fonte genérica equivalente: `"<nome original>", <categoria-genérica>`
   (`serif`, `sans-serif`, `monospace`, `cursive` ou `fantasy`, conforme a
   categoria detectada via `computedStyle` da página de origem). Assim, quem
   abrir o arquivo sem a fonte original ainda vê um texto no mesmo estilo
   (serifada/não-serifada/monoespaçada), só não pixel-perfect — nunca um
   quadrado de glifo ausente (`tofu`).
3. Cada fonte é resolvida **uma vez por captura** (cache em memória durante o
   `export-pipeline`), mesmo que vários nós de texto usem a mesma família —
   evita embutir o mesmo arquivo em base64 repetidas vezes e inflar o SVG.
4. Limite de tamanho: se o total de fontes embutidas ultrapassar um teto
   configurável (padrão: 2 MB em base64), as fontes excedentes (menos usadas
   por contagem de caracteres) caem para o fallback de pilha genérica em vez
   de embutir — evita SVGs gigantes por causa de famílias com muitos pesos/
   variantes.
5. Nós não vetorizáveis são rasterizados em um `OffscreenCanvas` na escala 3x e
   embutidos como `<image>` em base64, posicionados no mesmo sistema de
   coordenadas do SVG.
6. Resultado: o **SVG mestre**, contendo os dois tipos de conteúdo. É o que fica
   em memória até o usuário escolher o que fazer com ele.
7. O SVG mestre pronto é gravado em `browser.storage.session` (chaveado por um
   `captureId` gerado na hora) e o `background` abre uma **aba própria** com
   `browser.tabs.create({ url: runtime.getURL('result.html?id=' + captureId) })`
   — ver seção 7.2 para o motivo de ser aba e não popup. Nessa aba, o usuário
   escolhe formato × ação:
   - **Copiar SVG** / **Baixar SVG** → usa o SVG mestre direto, sem conversão.
   - **Copiar PNG** / **Baixar PNG** → `png-rasterizer` desenha o SVG mestre
     inteiro num canvas na escala 3x (`canvas.width/height = tamanho_logico * 3`)
     e exporta `canvas.toBlob('image/png')`; esse PNG é o que vai para o
     clipboard ou para o download.
   - Rasterizar para PNG é sempre o último passo, disparado sob demanda — nunca
     parte do caminho de captura em si, para não pagar o custo de rasterização
     quando o usuário só quer o SVG.
   - **Nova captura** → botão sempre visível na aba de resultado, independente
     de já ter copiado/baixado algo. Ver seção 7.2 para o fluxo completo.

## 5. Mensageria (background / content script / popup)

- Contrato único e tipado em `messaging/types.ts` (discriminated union por `type`),
  versionado (`v: 1`) para permitir evolução sem quebrar mensagens antigas em voo.
- `popup` → `background`: comando do usuário ("iniciar captura modo X").
- `background` → `content script` da aba ativa: "entrar em modo de seleção",
  "capturar viewport", "iniciar scroll+stitch".
- `content script` → `background`: dados capturados (subtree serializada, ou lista
  de frames de bitmap para stitch).
- `background` executa o `export-pipeline` (processo mais pesado fica fora do
  content script para não travar a página), grava o SVG mestre em
  `storage.session` sob um `captureId` e guarda o `sourceTabId` (a aba onde a
  captura aconteceu) associado a esse mesmo `captureId`.
- `background` abre a aba de resultado (`entrypoints/result`) passando o
  `captureId` pela query string — a aba lê o conteúdo de `storage.session`,
  nunca via `runtime.sendMessage` (payload de uma página inteira em SVG pode
  ultrapassar limites práticos de mensagem).
- `entrypoints/result` → `background`: comando de formato × ação ("copiar PNG",
  "baixar SVG" etc.). Se for PNG, `background` chama `png-rasterizer` antes de
  copiar/baixar; se for SVG, usa o SVG mestre direto.
- `entrypoints/result` → `background`: comando "nova captura", carregando o
  `sourceTabId` guardado. `background` reativa essa aba (`tabs.update({active:
  true})`) e reenvia para o content script dela a mesma mensagem que o atalho/
  toolbar dispara ("entrar em modo de seleção"), reaproveitando o fluxo descrito
  na seção 7. A aba de resultado então se fecha (`window.close()`).
- Toda chamada de API de browser passa pelo polyfill do WXT — nunca `chrome.*` ou
  `browser.*` direto nos módulos de `capture/` ou `export/`.

## 6. Build e manifesto dual

- `wxt.config.ts` define permissões, ícones e nome únicos; o WXT gera
  `manifest.json` específico por alvo no momento do build.
- Permissões adicionais exigidas pela aba de resultado: `tabs` (abrir/reativar
  aba, saber o `sourceTabId`) e `storage` (usar `storage.session` para o SVG
  mestre entre `background` e `entrypoints/result`).
- Comandos: `wxt build -b firefox` e `wxt build -b chrome` (Edge/Brave consomem o
  pacote Chromium sem alteração).
- CI (quando configurado pelo DevOps) deve rodar os dois builds e falhar se um dos
  dois não gerar manifesto válido.

## 7. Gatilhos de captura (atalho, menu de contexto, toolbar)

Três formas de acionar a captura, cada uma mapeada para o fluxo que faz mais
sentido dado o contexto que ela já carrega:

1. **Ícone na toolbar** (`action`, MV3) e **atalho de teclado** (`commands`,
   padrão `Alt+Shift+A`) → **mesmo fluxo**: os dois abrem o **mode-picker**
   (popup com os 3 modos: elemento/área visível/página inteira). Nenhum dos
   dois carrega informação de "em cima de qual elemento", então não há como
   pular direto para um modo — faz sentido deixar o usuário escolher.
   - Implementação: o atalho é registrado como o comando reservado
     `_execute_action` no manifest. Isso é literalmente o mesmo evento que um
     clique no ícone da toolbar (é a convenção da própria API de extensões),
     então "mesmo fluxo" sai de graça, sem precisar duplicar lógica de abrir
     popup via `commands.onCommand` manualmente.
2. **Menu de contexto** (botão direito na página) → **pula direto para o modo**,
   porque o botão direito já carrega contexto posicional:
   - "CoffeeShot: Capturar este elemento" — captura direto o elemento que
     estava sob o cursor quando o menu foi aberto.
   - "CoffeeShot: Capturar área visível"
   - "CoffeeShot: Capturar página inteira"
   - Implementação: `content.ts` escuta o evento nativo `contextmenu` *antes*
     do navegador abrir o menu e guarda uma referência temporária ao elemento
     sob o cursor (em memória no content script, não precisa de id exposto no
     DOM). `triggers/context-menu.ts` (no background) registra os 3 itens via
     `contextMenus.create` (permissão `contextMenus`; no Firefox o mesmo
     namespace existe como alias de `menus`, a WXT normaliza isso). No
     `contextMenus.onClicked`, o background manda uma mensagem para a aba
     ativa pedindo "capturar o elemento marcado" ou direto "capturar viewport/
     página inteira" — os três casos reusam o mesmo `capture-controller` e o
     mesmo `export-pipeline`, só a origem do nó raiz muda.
3. Em todos os três gatilhos, a partir do momento em que o modo é decidido
   (pelo mode-picker ou direto pelo menu de contexto), o fluxo de captura →
   exportação → tela de resultado (formato × ação) é idêntico — não existe um
   caminho de exportação "do atalho" diferente do "do menu de contexto".

### 7.1 Atalho customizável — limitação real do MV3 dual e como contornar

A API `commands` do Manifest V3 **não permite que a própria extensão capture
ou redefina combinações de teclas livremente em todas as páginas** — por
design de segurança do browser, só o usuário pode remapear um atalho, e isso
acontece numa tela nativa do navegador, não numa UI que a extensão controla:

- **Chromium** (Chrome/Edge/Brave): `chrome://extensions/shortcuts`.
- **Firefox**: `about:addons` → engrenagem → "Gerenciar atalhos de extensões".

Não existe um jeito confiável de abrir o Firefox direto nessa tela específica
via link programático (ao contrário do Chromium, que aceita abrir
`chrome://extensions/shortcuts` numa nova aba). Decisão: o popup (mode-picker)
tem um link "Alterar atalho de teclado" que:
- No Chromium, abre `chrome://extensions/shortcuts` diretamente numa nova aba.
- No Firefox, abre `about:addons` (o mais próximo possível) com uma instrução
  curta de texto ("abra o menu ⚙ e escolha Gerenciar atalhos de extensões"),
  já que o navegador não expõe deep link para a subtela.
- A detecção de qual link usar é por alvo de build (WXT expõe o browser alvo
  em tempo de build), não por sniffing de `navigator.userAgent` em runtime.

O padrão `Alt+Shift+A` é declarado em `commands` no manifest de cada alvo;
como os dois browsers podem recusar uma combinação (ex.: já usada por outra
extensão ou pelo próprio SO), isso é tratado pelo próprio navegador — a
extensão não tem como detectar conflito antes, só pode guiar o usuário até a
tela de remapear.

### 7.2 Feedback visual durante a seleção, aba de resultado e "Nova captura"

Ressalva do Fábio ao testar o checkpoint 1: nenhum indício visível de que a
extensão está ativa depois de acionar um gatilho, e a sensação de "demora".
Decisão: a causa raiz não é necessariamente performance — é a ausência total
de feedback entre o clique/atalho e a tela de resultado. A arquitetura resolve
isso em duas pontas (feedback imediato + fluxo de resultado), e deixa
performance real como assunto à parte (ver nota ao final desta seção).

**a) Durante o modo de seleção (qualquer um dos 3 modos), no `content.ts`:**

1. Ao entrar em modo de seleção, o content script injeta um overlay de tela
   inteira (`position: fixed; inset: 0; background: rgba(0,0,0,0.15);
   pointer-events: none; z-index` máximo), confirmando instantaneamente que o
   modo está ativo. `pointer-events: none` garante que ele nunca bloqueia o
   clique real no elemento abaixo.
2. **Modo elemento**: listeners nativos de `mouseover`/`mouseout` em
   `document` (não no overlay) aplicam/removem uma classe no elemento sob o
   cursor com `outline: 2px dashed rgba(255,255,255,0.9)` + leve
   `box-shadow`/`filter: brightness(1.08)` para o destaque branco pedido —
   isso deixa claro, antes do clique, exatamente o que será capturado.
3. **Modo área visível**: não há elemento único para destacar, então o feedback
   é o overlay escurecido genérico mais um pequeno indicador fixo no canto
   ("Capturando área visível…", com spinner simples) — suficiente para
   confirmar que a extensão está processando, sem exigir interação.
3.1. **Modo página inteira** (variação específica, mesmo mecanismo do item 3,
   cor e texto diferentes): durante o scroll suave já existente para montar o
   stitch, o overlay de tela inteira usa tingimento **verde** em vez do
   escurecido genérico (`background: rgba(34, 197, 94, 0.18)` — ou tom
   equivalente, a definir com o Design Lead se/quando houver design system
   formal) em vez de `rgba(0,0,0,0.15)`, somado a um indicador de carregamento
   fixo (spinner + texto) com a mensagem exata: **"Capturando a página com a
   melhor qualidade possível. Aguarde!"**. Esse overlay cobre toda a janela
   visível e acompanha o scroll (`position: fixed`), permanecendo visível do
   início ao fim do processo de stitch — não só no primeiro frame.
4. `Esc` cancela o modo de seleção e remove todo overlay/listener — nenhum
   estado residual na página depois de cancelar.
5. Todo esse overlay é removido assim que a captura é confirmada ou cancelada;
   `selection-overlay.ts` concentra essa lógica para não vazar DOM temporário
   para o resto do content script.

**b) Aba de resultado em vez de popup — motivo:**

Um popup de MV3 fecha sozinho ao perder foco (clicar fora, trocar de aba) e
não tem espaço de tela para mostrar a captura em tamanho real com boa
pré-visualização. Por isso o resultado abre numa **aba própria**
(`entrypoints/result`, fluxo completo na seção 5), que permanece aberta
independente de foco, permite ver a captura em escala real/zoom e cabe os 4
botões de formato × ação com folga.

**c) Botão "Nova captura":**

Sempre visível na aba de resultado, independente de já ter copiado/baixado
algo. Ao clicar, dispara o comando "nova captura" descrito na seção 5: a aba
original (`sourceTabId`) é reativada e entra direto em modo de seleção (o
mesmo overlay do item **a**), sem precisar o usuário acionar atalho/menu/
toolbar de novo; a aba de resultado se fecha sozinha.

**Nota sobre a "demora" relatada**: se, depois do overlay de feedback acima
estar implementado, o tempo entre clique e overlay aparecer continuar
perceptível, isso é um problema de performance de implementação (ex.: custo de
injeção do content script, ou do `export-pipeline` bloqueando antes de
mostrar o overlay) — não uma lacuna de arquitetura — e cabe ao Reviewer/Dev
investigar como débito técnico separado, fora do escopo desta decisão.

## 8. Como o Architect acompanha o progresso

Checkpoints obrigatórios, nesta ordem, cada um revisado antes de liberar o próximo:

1. **Scaffold** — projeto WXT inicializado, `wxt.config.ts` compila os dois
   manifestos vazios (popup placeholder). *Critério: `wxt build -b firefox` e
   `wxt build -b chrome` rodam sem erro.*
2. **Mensageria** — contrato de `messaging/types.ts` fechado e `bus.ts` funcional
   entre os três contextos (prova: popup consegue mandar um comando fake e
   background loga o recebimento). *Critério: nenhum módulo chama `chrome.*`/
   `browser.*` fora de `lib`/`messaging`.*
3. **Gatilhos de entrada** — atalho (`commands`, `_execute_action`, padrão
   `Alt+Shift+A`), menu de contexto (`triggers/context-menu.ts`, 3 itens) e
   ícone da toolbar (`action`) registrados nos dois manifestos.
   *Critério: os 3 itens do menu de contexto aparecem e cada um dispara a
   mensagem certa (elemento marcado / viewport / página inteira), mesmo sem o
   `export-pipeline` pronto ainda (pode só logar qual modo foi pedido); atalho
   e clique no ícone abrem o mesmo popup; link "Alterar atalho de teclado"
   abre a tela nativa certa em cada alvo de build.*
4. **Feedback visual de seleção** — overlay de tela escurecida + highlight
   tracejado/branco no elemento sob o cursor (modo elemento), indicador fixo
   de "Capturando área visível…" (modo viewport), e no modo página inteira o
   tingimento **verde** + mensagem "Capturando a página com a melhor qualidade
   possível. Aguarde!" acompanhando o scroll suave existente (ver seção 7.2,
   item 3.1). `Esc` cancela e limpa em todos os modos.
   *Critério: overlay aparece em menos de ~100ms após o gatilho (percepção
   imediata de "a extensão está ativa"); nenhum DOM/listener residual fica na
   página depois de cancelar ou concluir; o overlay nunca bloqueia o clique
   real no elemento (checar `pointer-events`); no modo página inteira, o
   tingimento verde e a mensagem de loading permanecem visíveis durante todo o
   scroll+stitch (não somem no meio do processo) e a cor/mensagem batem
   exatamente com o texto especificado por Fábio.*
5. **Captura de viewport** (o modo mais simples) — devolve bitmap bruto.
   *Critério: captura devolve imagem, sem ainda passar pelo pipeline SVG.*
6. **Pipeline de exportação em cima do viewport** — primeira prova do
   diferencial (texto vira SVG, imagem vira raster 3x embutido).
   *Critério: abrir o SVG mestre num editor de SVG (Inkscape/Illustrator ou
   inspeção de DOM do arquivo) e confirmar que todo texto é `<text>` real —
   selecionável, editável, com o conteúdo textual original no DOM do SVG,
   nunca `<path>`; imagem embutida deve estar em resolução 3x, não 1x; testar
   os dois caminhos de fonte (uma família embutível com `@font-face` base64 e
   uma indisponível para embutir, confirmando que cai na pilha de fallback
   genérica em vez de ficar sem texto/tofu).*
7. **Aba de resultado (formato × ação + Nova captura)** — `entrypoints/result`
   abre em aba própria via `tabs.create`, lê o SVG mestre de `storage.session`,
   oferece as 4 combinações (copiar/baixar × PNG/SVG), `png-rasterizer`
   implementado, e o botão "Nova captura" funcional.
   *Critério: SVG copiado/baixado é bit-a-bit o SVG mestre (nenhuma conversão);
   PNG copiado/baixado está nitidamente em 3x (comparar dimensões em pixel do
   PNG com o tamanho lógico capturado × 3); escolher PNG não deve exigir
   recapturar nem alterar o SVG mestre em memória; a aba abre automaticamente
   sem exigir clique extra do usuário; "Nova captura" reativa a aba de origem
   e entra em modo de seleção sem precisar acionar atalho/menu/toolbar de novo,
   e fecha a aba de resultado sozinha.*
8. **Captura de elemento** — reusa o pipeline do passo 6 trocando só a origem do
   nó raiz; aqui o item "Capturar este elemento" do menu de contexto (passo 3)
   passa a produzir o SVG de verdade, não só logar. *Critério: nenhuma lógica
   de exportação duplicada em `element-capture.ts`.*
9. **Página inteira (scroll + stitch)** — critério mais arriscado tecnicamente.
   *Critério: nenhuma duplicação de conteúdo nem corte entre frames do stitch;
   ainda produz um único SVG mestre.*
10. **Build dual-alvo final + empacotamento** — `.zip`/`.xpi` dos dois alvos
    gerados e instaláveis manualmente para teste.

Em cada checkpoint, o Architect verifica:
- O módulo entregue está na pasta prevista (sem lógica de exportação vazando para
  `capture/`, sem chamadas de browser API fora de `lib`/`messaging`).
- O contrato de mensagens não foi alterado de forma incompatível sem aviso.
- O pipeline SVG/raster 3x continua sendo a única fonte de verdade de formato de
  saída (não surgiu um segundo caminho de exportação).

Quando o Reviewer encontrar um problema de código, ele traz ao Architect; o
Architect decide se é desvio de arquitetura (volta para este documento) ou apenas
ajuste de implementação (Reviewer resolve direto com o Dev).

## 9. Decisões assumidas por falta de resposta (podem ser revertidas)

Estas são lacunas reais que, para não travar o início do desenvolvimento, foram
resolvidas com um padrão razoável. Qualquer uma pode ser trocada depois — basta
avisar o Architect antes do checkpoint relevante.

1. **Navegadores mínimos suportados**: Firefox ESR atual e versão corrente
   (Firefox ≥ 115), Chromium-based com suporte a Manifest V3 (Chrome/Edge/Brave
   ≥ 109). Não há suporte planejado a navegadores sem MV3.
2. **PDFs e iframes cross-origin**: fora do escopo da v1. Iframes *same-origin*
   são suportados (o content script consegue acessar o DOM); iframes
   *cross-origin* e o visualizador nativo de PDF do navegador são tratados como
   conteúdo opaco — a captura cai para raster simples dessa área, sem
   vetorização de texto. Documentar essa limitação na UI.
3. **Edição do print antes de salvar**: fora do escopo da v1 (captura direta →
   exportação → salvar). A arquitetura deixa um ponto de extensão no popup
   (`ui/`) para um editor ser plugado depois, sem precisar tocar em `capture/`
   ou `export/`.
4. **Onde salvar o resultado — atualizado**: decisão de produto confirmada por
   Fábio substitui o "e" automático do rascunho anterior. Após a captura, o
   usuário escolhe explicitamente **formato** (PNG ou SVG) × **ação** (copiar
   ou baixar) na `result-panel` — 4 combinações, nenhuma delas automática ou
   combinada. PNG é sempre o SVG mestre rasterizado a 3x sob demanda (nunca um
   segundo caminho de captura); copiar usa a Clipboard API (imagem para PNG,
   texto/SVG para SVG — ver nota de compatibilidade abaixo); baixar gera
   `.png` ou `.svg` conforme a escolha.
   - **Nota de compatibilidade**: `ClipboardItem` com MIME `image/svg+xml`
     não é suportado em todos os navegadores-alvo; se a cópia de SVG via
     Clipboard API falhar em tempo de execução, o fallback é copiar o SVG como
     texto (o conteúdo do arquivo), que sempre funciona. Isso não muda a
     arquitetura, é um detalhe de implementação do `result-panel`.

Se Fábio quiser mudar algum desses quatro pontos, é só avisar — nenhum checkpoint
além do 1 depende irreversivelmente deles.
