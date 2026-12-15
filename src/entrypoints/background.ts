import { onMessage } from '@/messaging/bus';

export default defineBackground(() => {
  onMessage((message, sender) => {
    console.log('[CoffeeShot] background recebeu mensagem', message, 'de', sender.tab?.url);
  });

  console.log('[CoffeeShot] background service worker iniciado');
});
