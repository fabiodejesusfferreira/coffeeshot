// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activateSelectionOverlay, showProcessingOverlay } from './selection-overlay';

function dimOverlay(): HTMLElement | null {
  return document.getElementById('coffeeshot-dim-overlay');
}

function indicator(): HTMLElement | null {
  return document.getElementById('coffeeshot-processing-indicator');
}

describe('activateSelectionOverlay (seção 7.2, itens 1, 2 e 4)', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="a">a</div><div id="b">b</div>';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('escurece a tela inteira assim que o modo de seleção é ativado', () => {
    activateSelectionOverlay(() => {});

    const overlay = dimOverlay();
    expect(overlay).not.toBeNull();
    expect(overlay?.style.pointerEvents).toBe('none');
  });

  it('destaca o elemento sob o cursor e remove o destaque ao sair', () => {
    activateSelectionOverlay(() => {});
    const a = document.getElementById('a')!;
    const b = document.getElementById('b')!;

    a.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(a.className).toContain('coffeeshot-element-highlight');

    a.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(a.className).not.toContain('coffeeshot-element-highlight');
    expect(b.className).toContain('coffeeshot-element-highlight');
  });

  it('clicar no elemento destacado chama onSelect e limpa todo o overlay', () => {
    const onSelect = vi.fn();
    activateSelectionOverlay(onSelect);
    const a = document.getElementById('a')!;

    a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    expect(onSelect).toHaveBeenCalledWith(a);
    expect(dimOverlay()).toBeNull();
    expect(a.className).not.toContain('coffeeshot-element-highlight');
  });

  it('Esc cancela o modo de seleção sem chamar onSelect e sem deixar DOM residual', () => {
    const onSelect = vi.fn();
    activateSelectionOverlay(onSelect);
    document.getElementById('a')!.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(onSelect).not.toHaveBeenCalled();
    expect(dimOverlay()).toBeNull();
    expect(document.getElementById('a')!.className).not.toContain('coffeeshot-element-highlight');
  });

  it('uma segunda ativação encerra a anterior em vez de acumular overlays', () => {
    activateSelectionOverlay(() => {});
    activateSelectionOverlay(() => {});

    expect(document.querySelectorAll('#coffeeshot-dim-overlay')).toHaveLength(1);
  });
});

describe('showProcessingOverlay (seção 7.2, itens 3 e 3.1)', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    document.documentElement.querySelectorAll('#coffeeshot-dim-overlay, #coffeeshot-processing-indicator').forEach((el) => el.remove());
  });

  it('modo viewport usa tingimento escurecido genérico e a mensagem de área visível', () => {
    showProcessingOverlay('viewport');

    expect(dimOverlay()?.style.background).toBe('rgba(0, 0, 0, 0.15)');
    expect(indicator()?.textContent).toContain('Capturando área visível…');
  });

  it('modo página inteira usa tingimento verde e a mensagem exata pedida', () => {
    showProcessingOverlay('fullpage');

    expect(dimOverlay()?.style.background).toBe('rgba(34, 197, 94, 0.18)');
    expect(indicator()?.textContent).toContain(
      'Capturando a página com a melhor qualidade possível. Aguarde!',
    );
  });

  it('a função de limpeza devolvida remove overlay e indicador sem deixar residual', () => {
    const cleanup = showProcessingOverlay('viewport');

    cleanup();

    expect(dimOverlay()).toBeNull();
    expect(indicator()).toBeNull();
  });
});
