import { base64ToBlob } from '@/lib/blob-codec';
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
 * `download` é resolvido inteiramente pelo background (`browser.downloads`,
 * sem DOM necessário). `copy` precisa da Clipboard API, que exige um
 * documento focado — por isso o background só prepara os bytes/texto e manda
 * de volta (`export-copy-ready`) para o result-panel efetivar a cópia aqui.
 */
export function renderResultPanel(container: HTMLElement, _result: ResultPanelData): void {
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
      const message: ExportRequestMessage = { v: 1, type: 'export-request', format, action };
      void send(message);
    });
  });
}

async function copyReadyData(message: ExportCopyReadyMessage): Promise<void> {
  if (message.format === 'svg') {
    await copySvg(message.data);
    return;
  }
  await copyPng(message.data);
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

async function copyPng(base64: string): Promise<void> {
  const blob = base64ToBlob(base64, 'image/png');
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}
