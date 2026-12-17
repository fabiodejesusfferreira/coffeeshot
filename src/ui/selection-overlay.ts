const OVERLAY_ID = 'coffeeshot-dim-overlay';
const INDICATOR_ID = 'coffeeshot-processing-indicator';
const STYLE_ID = 'coffeeshot-overlay-style';
const HIGHLIGHT_CLASS = 'coffeeshot-element-highlight';

// Guarda contra reentrada: uma chamada repetida antes de `cleanup()` (duplo
// clique no menu/atalho, ou mensagem duplicada) senão acumula listeners e
// overlays sobrepostos. Encerra a ativação anterior antes de abrir a nova —
// vale tanto para o overlay interativo (`activateSelectionOverlay`) quanto
// para os indicadores de processamento (`showProcessingOverlay`), já que os
// dois nunca devem coexistir.
let activeCleanup: (() => void) | null = null;

function injectStyle(): HTMLStyleElement {
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
    .${HIGHLIGHT_CLASS} {
      outline: 2px dashed rgba(255, 255, 255, 0.9) !important;
      box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.25) !important;
      filter: brightness(1.08);
    }
    #${INDICATOR_ID} {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 2147483647;
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: 280px;
      padding: 10px 14px;
      border-radius: 8px;
      background: rgba(17, 17, 17, 0.88);
      color: #fff;
      font: 13px/1.4 -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
    }
    #${INDICATOR_ID} .coffeeshot-spinner {
      flex: none;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 2px solid rgba(255, 255, 255, 0.35);
      border-top-color: #fff;
      animation: coffeeshot-spin 0.8s linear infinite;
    }
    @keyframes coffeeshot-spin {
      to { transform: rotate(360deg); }
    }
  `;
  return style;
}

function createDimOverlay(background: string): HTMLDivElement {
  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;
  Object.assign(overlay.style, {
    position: 'fixed',
    inset: '0',
    background,
    // Nunca bloqueia o clique real no elemento abaixo (modo elemento) nem
    // qualquer interação da página durante o processamento (viewport/página
    // inteira) — é feedback puramente visual.
    pointerEvents: 'none',
    zIndex: '2147483647',
  });
  return overlay;
}

function createIndicator(text: string): HTMLDivElement {
  const indicator = document.createElement('div');
  indicator.id = INDICATOR_ID;
  const spinner = document.createElement('span');
  spinner.className = 'coffeeshot-spinner';
  const label = document.createElement('span');
  label.textContent = text;
  indicator.append(spinner, label);
  return indicator;
}

/**
 * Overlay de seleção (modo elemento, caminho interativo do mode-picker):
 * escurece a tela inteira para confirmar instantaneamente que o modo está
 * ativo (ARCHITECTURE.md seção 7.2, item 1) e destaca o elemento sob o
 * cursor com contorno tracejado branco (item 2). No clique, chama `onSelect`
 * com o elemento — quem chamou decide o que fazer (o content script liga
 * isso a `serializeElement`, o mesmo pipeline do checkpoint 7, sem nenhuma
 * lógica de exportação aqui).
 *
 * O destaque é uma classe aplicada ao próprio elemento sob o cursor via
 * `mouseover`/`mouseout` (não um retângulo overlay separado rastreando
 * `getBoundingClientRect`): mais barato, e `event.target` nos listeners
 * continua sendo sempre o elemento real da página.
 */
export function activateSelectionOverlay(onSelect: (el: HTMLElement) => void): void {
  activeCleanup?.();

  const style = injectStyle();
  const overlay = createDimOverlay('rgba(0, 0, 0, 0.15)');
  document.documentElement.append(style, overlay);

  let highlighted: HTMLElement | null = null;

  function clearHighlight(): void {
    highlighted?.classList.remove(HIGHLIGHT_CLASS);
    highlighted = null;
  }

  function handleMouseOver(event: MouseEvent): void {
    if (!(event.target instanceof HTMLElement) || event.target === highlighted) return;
    clearHighlight();
    highlighted = event.target;
    highlighted.classList.add(HIGHLIGHT_CLASS);
  }

  function handleMouseOut(event: MouseEvent): void {
    if (event.target === highlighted) clearHighlight();
  }

  function handleClick(event: MouseEvent): void {
    // Impede o clique de ativar o comportamento normal da página (seguir
    // link, submeter formulário etc.) enquanto o modo de seleção está ativo.
    event.preventDefault();
    event.stopPropagation();
    const target = event.target;
    cleanup();
    if (target instanceof HTMLElement) onSelect(target);
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      cleanup();
    }
  }

  function cleanup(): void {
    document.removeEventListener('mouseover', handleMouseOver, true);
    document.removeEventListener('mouseout', handleMouseOut, true);
    document.removeEventListener('click', handleClick, true);
    document.removeEventListener('keydown', handleKeyDown, true);
    clearHighlight();
    overlay.remove();
    style.remove();
    if (activeCleanup === cleanup) activeCleanup = null;
  }

  activeCleanup = cleanup;
  document.addEventListener('mouseover', handleMouseOver, true);
  document.addEventListener('mouseout', handleMouseOut, true);
  document.addEventListener('click', handleClick, true);
  document.addEventListener('keydown', handleKeyDown, true);
}

/**
 * Feedback para os modos sem seleção interativa (ARCHITECTURE.md seção 7.2,
 * itens 3 e 3.1): overlay de tela inteira + indicador fixo com spinner,
 * confirmando que a extensão está processando sem exigir interação.
 *
 * "viewport": tingimento escurecido genérico (igual ao modo elemento) e a
 * mensagem "Capturando área visível…".
 * "fullpage": tingimento **verde**, já que o scroll + stitch pode demorar
 * bem mais, e a mensagem exata pedida por Fábio: "Capturando a página com a
 * melhor qualidade possível. Aguarde!" — o chamador mantém o overlay vivo
 * (não chama o cleanup devolvido) durante todo o scroll+stitch, não só no
 * primeiro frame.
 *
 * Retorna a função de limpeza; o chamador é responsável por invocá-la assim
 * que o processamento terminar (sucesso ou erro) para não deixar overlay
 * residual na página.
 */
export function showProcessingOverlay(kind: 'viewport' | 'fullpage'): () => void {
  activeCleanup?.();

  const style = injectStyle();
  const tint = kind === 'fullpage' ? 'rgba(34, 197, 94, 0.18)' : 'rgba(0, 0, 0, 0.15)';
  const text =
    kind === 'fullpage'
      ? 'Capturando a página com a melhor qualidade possível. Aguarde!'
      : 'Capturando área visível…';
  const overlay = createDimOverlay(tint);
  const indicator = createIndicator(text);
  document.documentElement.append(style, overlay, indicator);

  function cleanup(): void {
    overlay.remove();
    indicator.remove();
    style.remove();
    if (activeCleanup === cleanup) activeCleanup = null;
  }

  activeCleanup = cleanup;
  return cleanup;
}
