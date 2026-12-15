import { browser } from 'wxt/browser';
import { send } from '@/messaging/bus';
import type { CaptureMode, StartCaptureMessage } from '@/messaging/types';

console.log('[CoffeeShot] popup carregado');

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
