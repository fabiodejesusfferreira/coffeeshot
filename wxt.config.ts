import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  srcDir: 'src',
  manifestVersion: 3,
  manifest: {
    name: 'CoffeeShot',
    description:
      'Captura prints limitados à página (elemento, área visível ou página inteira), exportando em SVG editável ou PNG 3x.',
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    },
    permissions: ['activeTab', 'contextMenus', 'storage', 'downloads'],
    // Só no build de testes E2E (`npm run build:e2e:*`, via COFFEESHOT_E2E=1): sem clique real no ícone da
    // toolbar o `activeTab` nunca é concedido, e `tabs.captureVisibleTab`
    // (usado pela captura de página inteira) exigiria ele ou `<all_urls>`.
    ...(process.env.COFFEESHOT_E2E === '1'
      ? {
          host_permissions: ['<all_urls>'],
          // Firefox/geckodriver não navegam direto para moz-extension://;
          // a página de teste abre o popup.html via window.open.
          web_accessible_resources: [{ resources: ['popup.html'], matches: ['<all_urls>'] }],
        }
      : {}),
    browser_specific_settings: {
      gecko: {
        id: 'coffeeshot@editoradogomaker.com',
        // CoffeeShot não coleta nem transmite nenhum dado do usuário.
        data_collection_permissions: {
          required: ['none'],
        },
      },
    },
    commands: {
      _execute_action: {
        suggested_key: {
          default: 'Alt+Shift+A',
        },
        description: 'Abrir o CoffeeShot',
      },
    },
  },
  webExt: {
    binaries: {
      chrome: '/usr/bin/brave-browser',
    },
  },
});
