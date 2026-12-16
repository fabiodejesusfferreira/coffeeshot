// Content script SÓ do build de testes E2E (injetado por e2e/prepare-e2e.mjs).
// Motivo: no Firefox o geckodriver não controla o popup (nem como aba, nem em iframe:
// ali a página perde storage.session). Esta ponte deixa o teste mandar ao background
// as mesmas mensagens que o popup manda (start-capture, export-request).
(() => {
  const api = globalThis.browser || globalThis.chrome;
  window.addEventListener('message', async (ev) => {
    const d = ev.data;
    if (ev.source !== window || !d || d.__cs_e2e !== 'req') return;
    let res;
    try {
      res = { ok: true, value: await api.runtime.sendMessage(d.msg) };
    } catch (e) {
      res = { ok: false, error: String((e && e.message) || e) };
    }
    window.postMessage({ __cs_e2e: 'res', id: d.id, ok: res.ok, value: res.value ?? null, error: res.error }, '*');
  });
  document.documentElement.dataset.csE2eBridge = '1';
})();
