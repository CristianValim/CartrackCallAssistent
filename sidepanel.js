/* Painel lateral: acompanha o separador ativo e fala com a ficha do lead. */
(() => {
  const CA = window.CA;
  const CRM = /^https:\/\/crm-pt\.karooooo\.com\//i;
  const LEAD = /^https:\/\/crm-pt\.karooooo\.com\/lead\/[0-9a-f-]{36}/i;
  let tabId = null, lastUrl = '', seq = 0;

  function call(fn, ...args) {
    return new Promise((resolve, reject) => {
      if (tabId == null) return reject(new Error('Sem separador do CRM.'));
      chrome.tabs.sendMessage(tabId, { type: 'crm', fn, args }, r => {
        if (chrome.runtime.lastError) return reject(new Error('A página do CRM não responde — recarrega-a (F5) e tenta de novo.'));
        if (!r) return reject(new Error('Sem resposta da página do CRM.'));
        if (r.error) return reject(new Error(r.error));
        resolve(r.result);
      });
    });
  }
  CA.crm = new Proxy({}, { get: (_, fn) => (...args) => call(String(fn), ...args) });

  async function sync(force) {
    const my = ++seq;
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (my !== seq || !tab) return;
    const url = tab.url || '';
    tabId = tab.id;
    if (!CRM.test(url)) { lastUrl = url; CA.panel.hide('Abre o MiCRM neste separador para usar o assistente.'); return; }
    if (!LEAD.test(url)) { lastUrl = url; CA.panel.hide('Abre a ficha de um lead no MiCRM.'); return; }
    if (!force && url === lastUrl && CA.panel.isShowing()) return;
    lastUrl = url;
    CA.panel.loading();
    try {
      const info = await call('readLead');
      if (my !== seq) return;
      if (!info || !info.id) { CA.panel.hide('Não consegui ler a ficha deste lead.'); return; }
      await CA.panel.show(info.id, info);
    } catch (e) {
      if (my === seq) CA.panel.hide(e.message);
    }
  }
  CA.resync = sync;

  chrome.tabs.onActivated.addListener(() => sync());
  chrome.tabs.onUpdated.addListener((id, ch, tab) => { if (tab.active && (ch.url || ch.status === 'complete')) sync(); });
  chrome.windows.onFocusChanged.addListener(w => { if (w !== chrome.windows.WINDOW_ID_NONE) sync(); });
  chrome.runtime.onMessage.addListener((m, sender) => { if (m && m.type === 'leadChanged' && sender.tab && sender.tab.id === tabId) sync(); });
  sync();
})();
