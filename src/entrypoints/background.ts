export default defineBackground(() => {
  console.log('[CoffeeShot] background service worker iniciado', { id: browser.runtime.id });
});
