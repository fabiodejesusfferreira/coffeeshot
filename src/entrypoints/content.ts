import { onMessage } from '@/messaging/bus';

export default defineContentScript({
  matches: ['<all_urls>'],
  main() {
    let markedElement: Element | null = null;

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
          // export-pipeline ainda não existe (checkpoint 3): só provar que o
          // gatilho certo chegou ao content script.
          console.log('[CoffeeShot] entrar em modo de seleção (mode-picker: elemento)');
          break;
        case 'capture-marked-element':
          console.log(
            '[CoffeeShot] capturar elemento marcado (menu de contexto):',
            markedElement,
          );
          break;
        case 'capture-viewport':
          console.log('[CoffeeShot] capturar área visível');
          break;
        case 'capture-fullpage':
          console.log('[CoffeeShot] capturar página inteira');
          break;
      }
    });

    console.log('[CoffeeShot] content script carregado');
  },
});
