export default defineContentScript({
  matches: ['<all_urls>'],
  main() {
    console.log('[CoffeeShot] content script carregado');
  },
});
