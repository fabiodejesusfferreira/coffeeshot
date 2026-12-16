import { browser } from 'wxt/browser';
import { debugLog } from '@/lib/debug-log';
import { onMessage, send } from '@/messaging/bus';
import { renderResultPanel } from '@/ui/result-panel';
import type { CaptureMode, MasterSvgReadyMessage, StartCaptureMessage } from '@/messaging/types';

debugLog('[CoffeeShot] popup carregado');

const RESULT_STORAGE_KEY = 'coffeeshotResult';

const modePicker = document.getElementById('mode-picker');
const resultPanel = document.getElementById('result-panel');

function showResult(result: { svg: string; width: number; height: number }): void {
  if (!modePicker || !resultPanel) return;
  modePicker.hidden = true;
  resultPanel.hidden = false;
  renderResultPanel(resultPanel, result);
}

// Se já existe um SVG mestre pronto de uma captura anterior (ex.: popup
// fechou durante a seleção de elemento e foi reaberto depois), mostra o
// result-panel direto em vez do mode-picker.
void browser.storage.session.get(RESULT_STORAGE_KEY).then((stored) => {
  const result = stored[RESULT_STORAGE_KEY] as { svg: string; width: number; height: number } | undefined;
  if (result) showResult(result);
});

// Cobre o caso em que o popup fica aberto durante toda a captura (ex.: área
// visível): o background empurra o resultado assim que fica pronto.
onMessage((message) => {
  if (message.type !== 'master-svg-ready') return undefined;
  const ready = message as MasterSvgReadyMessage;
  showResult({ svg: ready.svg, width: ready.width, height: ready.height });
  return undefined;
});

document.querySelectorAll<HTMLButtonElement>('button[data-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    const mode = button.dataset.mode as CaptureMode;
    const message: StartCaptureMessage = { v: 1, type: 'start-capture', mode };
    void send(message);
  });
});

// Checkpoint 3 / seção 7.1 da arquitetura: não há deep link confiável para a
// tela de atalhos no Firefox, então cada alvo de build abre o mais próximo
// possível (detectado em build time via import.meta.env.BROWSER, nunca por
// sniffing de navigator.userAgent em runtime).
const shortcutLink = document.getElementById('shortcut-link');
const shortcutHint = document.getElementById('shortcut-hint');
const isFirefox = import.meta.env.BROWSER === 'firefox';

if (isFirefox && shortcutHint) {
  shortcutHint.hidden = false;
  shortcutHint.textContent = 'Abra o menu ⚙ e escolha "Gerenciar atalhos de extensões".';
}

shortcutLink?.addEventListener('click', (event) => {
  event.preventDefault();
  if (isFirefox) {
    void browser.tabs.create({ url: 'about:addons' });
  } else {
    void browser.tabs.create({ url: 'chrome://extensions/shortcuts' });
  }
});
