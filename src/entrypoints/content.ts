import { debugLog } from '@/lib/debug-log';
import { onMessage, send } from '@/messaging/bus';
import { serializeElement, serializeViewport } from '@/lib/dom-utils';
import { captureFullpage } from '@/lib/fullpage-stitch';
import { activateSelectionOverlay } from '@/ui/selection-overlay';

export default defineContentScript({
  matches: ['<all_urls>'],
  main() {
    let markedElement: Element | null = null;

    // Checkpoint 5: além da metadata (usada pelo bitmap bruto do checkpoint 4),
    // manda pro background a estrutura intermediária (texto/raster/forma +
    // fontes candidatas) que o export-pipeline usa para montar o SVG mestre.
    // A busca dos bytes de fonte (fetch) acontece no background, não aqui.
    function runExportPipelinePreview(): void {
      const payload = serializeViewport();
      void send({ v: 1, type: 'capture-result', payload });
    }

    // Checkpoint 7: mesma mensagem/pipeline do viewport, só muda a origem do
    // nó raiz (serializeElement em vez de serializeViewport) — nenhuma lógica
    // de exportação duplicada aqui, o export-pipeline é o mesmo dos dois modos.
    function runElementExportPipeline(root: Element): void {
      if (!(root instanceof HTMLElement)) return;
      const payload = serializeElement(root);
      void send({ v: 1, type: 'capture-result', payload });
    }

    // Checkpoint 8: scroll + stitch roda em lib/fullpage-stitch.ts (precisa de
    // window/document); aqui só chama e manda o resultado pelo mesmo
    // capture-result/export-pipeline dos outros dois modos.
    async function runFullpageExportPipeline(): Promise<void> {
      const payload = await captureFullpage();
      void send({ v: 1, type: 'capture-result', payload });
    }

    // Guarda o elemento sob o cursor *antes* do navegador abrir o menu nativo,
    // para o "Capturar este elemento" do menu de contexto saber o que capturar.
    document.addEventListener(
      'contextmenu',
      (event) => {
        markedElement = event.target instanceof Element ? event.target : null;
      },
      { capture: true },
    );

    onMessage((message) => {
      switch (message.type) {
        case 'enter-selection-mode':
          // Checkpoint 8.5: overlay interativo (hover highlight + clique) em
          // ui/selection-overlay.ts; ao selecionar, reusa o mesmo
          // runElementExportPipeline do menu de contexto (checkpoint 7) —
          // nenhuma lógica de exportação duplicada.
          debugLog('[CoffeeShot] entrar em modo de seleção (mode-picker: elemento)');
          activateSelectionOverlay(runElementExportPipeline);
          return undefined;
        case 'capture-marked-element':
          debugLog('[CoffeeShot] capturar elemento marcado (menu de contexto):', markedElement);
          if (markedElement) runElementExportPipeline(markedElement);
          return undefined;
        case 'capture-viewport': {
          // devolve a metadata que o background precisa p/ tabs.captureVisibleTab
          // (a captura do bitmap em si só é possível no background).
          debugLog('[CoffeeShot] capturar área visível');
          const metadata = {
            width: window.innerWidth,
            height: window.innerHeight,
            devicePixelRatio: window.devicePixelRatio,
          };
          runExportPipelinePreview();
          return Promise.resolve(metadata);
        }
        case 'capture-fullpage':
          debugLog('[CoffeeShot] capturar página inteira (scroll + stitch)');
          void runFullpageExportPipeline();
          return undefined;
      }
    });

    debugLog('[CoffeeShot] content script carregado');
  },
});
