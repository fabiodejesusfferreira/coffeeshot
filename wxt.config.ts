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
    commands: {
      _execute_action: {
        suggested_key: {
          default: 'Alt+Shift+A',
        },
        description: 'Abrir o CoffeeShot',
      },
    },
  },
});
