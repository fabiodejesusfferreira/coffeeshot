const HIGHLIGHT_ID = 'coffeeshot-selection-highlight';

// Guarda contra reentrada: uma chamada repetida antes de `cleanup()` (duplo
// clique no menu/atalho, ou mensagem duplicada) senão acumula listeners e
// highlights sobrepostos. Encerra a ativação anterior antes de abrir a nova.
let activeCleanup: (() => void) | null = null;

/**
 * Overlay de seleção (modo 1, caminho interativo do mode-picker): destaca o
 * elemento sob o cursor e, no clique, chama `onSelect` com ele — quem chamou
 * decide o que fazer (o content script liga isso a `serializeElement`, o
 * mesmo pipeline do checkpoint 7, sem nenhuma lógica de exportação aqui).
 *
 * O retângulo de destaque usa `pointer-events: none` de propósito: assim
 * `event.target` nos listeners de `mousemove`/`click` sempre é o elemento
 * real da página, nunca o próprio overlay — não precisa de
 * `document.elementFromPoint` nem de esconder/reexibir o highlight a cada
 * movimento do mouse.
 */
export function activateSelectionOverlay(onSelect: (el: HTMLElement) => void): void {
  activeCleanup?.();

  const highlight = document.createElement('div');
  highlight.id = HIGHLIGHT_ID;
  Object.assign(highlight.style, {
    position: 'fixed',
    zIndex: '2147483647',
    pointerEvents: 'none',
    boxSizing: 'border-box',
    border: '2px solid #6366f1',
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    display: 'none',
  });
  document.documentElement.appendChild(highlight);

  function updateHighlight(el: HTMLElement): void {
    const rect = el.getBoundingClientRect();
    highlight.style.display = 'block';
    highlight.style.left = `${rect.left}px`;
    highlight.style.top = `${rect.top}px`;
    highlight.style.width = `${rect.width}px`;
    highlight.style.height = `${rect.height}px`;
  }

  function handleMouseMove(event: MouseEvent): void {
    if (event.target instanceof HTMLElement) updateHighlight(event.target);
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
    document.removeEventListener('mousemove', handleMouseMove, true);
    document.removeEventListener('click', handleClick, true);
    document.removeEventListener('keydown', handleKeyDown, true);
    highlight.remove();
    if (activeCleanup === cleanup) activeCleanup = null;
  }

  activeCleanup = cleanup;
  document.addEventListener('mousemove', handleMouseMove, true);
  document.addEventListener('click', handleClick, true);
  document.addEventListener('keydown', handleKeyDown, true);
}
