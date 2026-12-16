import { rasterizeSvgToPng3x } from '@/export/png-rasterizer';
import { onMessage, send } from '@/messaging/bus';
import type {
  ExportAction,
  ExportCopyReadyMessage,
  ExportFormat,
  ExportRequestMessage,
} from '@/messaging/types';

export interface ResultPanelData {
  svg: string;
  width: number;
  height: number;
}

/**
 * Popup pós-captura: 4 combinações formato (PNG/SVG) x ação (copiar/baixar).
 * SVG `download` é resolvido pelo background (`browser.downloads`); PNG
 * (copiar e baixar) é rasterizado e entregue aqui, pois precisa de DOM. `copy` precisa da Clipboard API, que exige um
 * documento focado — por isso o background só prepara os bytes/texto e manda
 * de volta (`export-copy-ready`) para o result-panel efetivar a cópia aqui.
 */
export function renderResultPanel(container: HTMLElement, result: ResultPanelData): void {
  container.innerHTML = `
    <p id="result-status">Captura pronta.</p>
    <button type="button" data-format="svg" data-action="copy">Copiar SVG</button>
    <button type="button" data-format="svg" data-action="download">Baixar SVG</button>
    <button type="button" data-format="png" data-action="copy">Copiar PNG (3x)</button>
    <button type="button" data-format="png" data-action="download">Baixar PNG (3x)</button>
  `;

  const status = container.querySelector<HTMLElement>('#result-status');
  const setStatus = (text: string): void => {
    if (status) status.textContent = text;
  };

  onMessage((message) => {
    if (message.type !== 'export-copy-ready') return undefined;
    void copyReadyData(message).then(
      () => setStatus(`${message.format.toUpperCase()} copiado.`),
      () => setStatus('Falha ao copiar — tente novamente.'),
    );
    return undefined;
  });

  container.querySelectorAll<HTMLButtonElement>('button[data-format]').forEach((button) => {
    button.addEventListener('click', () => {
      const format = button.dataset.format as ExportFormat;
      const action = button.dataset.action as ExportAction;
      setStatus(action === 'copy' ? 'Copiando…' : 'Baixando…');
      if (format === 'png') {
        // Rasterização precisa de DOM: feita aqui, não no background.
        void exportPng(result, action).then(
          () => setStatus(action === 'copy' ? 'PNG copiado.' : 'PNG baixado.'),
          () => setStatus(action === 'copy' ? 'Falha ao copiar — tente novamente.' : 'Falha ao baixar — tente novamente.'),
        );
        return;
      }
      const message: ExportRequestMessage = { v: 1, type: 'export-request', format, action };
      void send(message);
    });
  });
}

async function copyReadyData(message: ExportCopyReadyMessage): Promise<void> {
  await copySvg(message.data);
}

async function exportPng(result: ResultPanelData, action: ExportAction): Promise<void> {
  const png = await rasterizeSvgToPng3x(result.svg, result.width, result.height);
  if (action === 'copy') {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    return;
  }
  const url = URL.createObjectURL(png);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'coffeeshot.png';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function copySvg(svg: string): Promise<void> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ 'image/svg+xml': new Blob([svg], { type: 'image/svg+xml' }) }),
    ]);
  } catch {
    // Nota de compatibilidade (ARCHITECTURE.md seção 9, item 4): ClipboardItem
    // com image/svg+xml não é suportado em todos os navegadores-alvo; cai
    // para copiar o conteúdo do SVG como texto, que sempre funciona.
    await navigator.clipboard.writeText(svg);
  }
}
