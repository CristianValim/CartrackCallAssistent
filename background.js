// clicar no ícone da extensão abre o painel lateral
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

// "Abrir atrasadas" (overdueopen.js): abre os leads em separadores novos, por ordem, sem lhes dar foco
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== 'openTabs' || !Array.isArray(msg.urls)) return;
  (async () => {
    let n = 0;
    const base = sender.tab ? sender.tab.index + 1 : undefined;
    for (const url of msg.urls) {
      if (!/^https:\/\/crm-pt\.karooooo\.com\//.test(url)) continue;
      try {
        await chrome.tabs.create({ url, active: false, index: base === undefined ? undefined : base + n, windowId: sender.tab ? sender.tab.windowId : undefined });
        n++;
      } catch (_) {}
    }
    reply({ ok: true, n });
  })();
  return true;
});

// Notificações: leads novos (navfilters.js) e lembretes de call back (worklist.js).
// Botões: "Ligar já" (abre a ficha e carrega no "Call now") · "Abrir ficha".
const CRM = 'https://crm-pt.karooooo.com';
const notify = (nid, title, message, withButtons) => chrome.notifications.create(nid, {
  type: 'basic',
  iconUrl: 'icons/icon128.png',
  title, message,
  contextMessage: 'Cartrack Assistente de Chamada',
  requireInteraction: true,
  priority: 2,
  buttons: withButtons ? [{ title: '📞 Ligar já' }, { title: 'Abrir ficha' }] : undefined
});

chrome.runtime.onMessage.addListener(msg => {
  if (!msg) return;
  if (msg.type === 'newLeads' && Array.isArray(msg.leads)) {
    if (msg.leads.length > 3) {
      notify('ca-lead:leads:' + Date.now(), `${msg.leads.length} leads novos na Entrada Leads`, msg.leads.map(l => l.name).slice(0, 4).join(', ') + '…', false);
    } else {
      for (const l of msg.leads) notify('ca-lead:' + l.id + ':' + Date.now(), 'Lead novo: ' + (l.name || 'sem nome'), l.campaign || 'Entrada Leads', true);
    }
  }
  if (msg.type === 'scheduleCallback' && msg.id && msg.when) {
    chrome.storage.local.get('callbacks', v => {
      const cbs = v.callbacks || {};
      cbs[msg.id] = { name: msg.name || '', when: msg.when, v: 2 }; // v2: só Busy / Call back later e Follow up requested
      // limpa os que já passaram há mais de um dia
      for (const [k, c] of Object.entries(cbs)) if (c.when < Date.now() - 864e5) delete cbs[k];
      chrome.storage.local.set({ callbacks: cbs });
      chrome.alarms.create('cb:' + msg.id, { when: msg.when });
    });
  }
});

chrome.alarms.onAlarm.addListener(a => {
  if (!a.name.startsWith('cb:')) return;
  const id = a.name.slice(3);
  chrome.storage.local.get('callbacks', v => {
    const cbs = v.callbacks || {};
    const c = cbs[id];
    if (!c || c.v !== 2) { if (c) { delete cbs[id]; chrome.storage.local.set({ callbacks: cbs }); } return; }
    const hh = new Date(c.when).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
    notify('ca-lead:' + id + ':' + Date.now(), '⏰ Call back: ' + (c.name || 'lead'), `Ficou combinado ligar às ${hh}.`, true);
    delete cbs[id];
    chrome.storage.local.set({ callbacks: cbs });
  });
});

async function openLead(id, call) {
  let token = '';
  if (call && id !== 'leads') {
    token = crypto.randomUUID();
    await chrome.storage.local.set({ pendingCall: { id, token, ts: Date.now() } });
  }
  const url = id === 'leads' ? CRM + '/leads' : CRM + '/lead/' + id + (token ? '?caCall=' + token : '');
  const tab = await chrome.tabs.create({ url, active: true });
  if (tab && tab.windowId !== undefined) chrome.windows.update(tab.windowId, { focused: true }).catch(() => {});
}
chrome.notifications.onClicked.addListener(nid => {
  if (!nid.startsWith('ca-lead:')) return;
  chrome.notifications.clear(nid);
  openLead(nid.split(':')[1], false);
});
chrome.notifications.onButtonClicked.addListener((nid, i) => {
  if (!nid.startsWith('ca-lead:')) return;
  chrome.notifications.clear(nid);
  openLead(nid.split(':')[1], i === 0);
});

// O Chrome pode apagar os alarmes ao atualizar/recarregar a extensão ou ao reiniciar o browser.
// Os call backs ficam guardados no storage: ao arrancar volta a marcá-los, e avisa logo dos que
// passaram enquanto o Chrome estava fechado (até 12 h de atraso).
function rearmCallbacks() {
  chrome.storage.local.get('callbacks', v => {
    const cbs = v.callbacks || {};
    const now = Date.now();
    let changed = false;
    for (const [id, c] of Object.entries(cbs)) {
      // lembretes antigos (de antes da 1.23.3, incluíam os NA): apagar sem avisar
      if (c.v !== 2) { chrome.alarms.clear('cb:' + id); delete cbs[id]; changed = true; continue; }
      if (c.when > now + 5000) chrome.alarms.create('cb:' + id, { when: c.when });
      else if (c.when > now - 12 * 3600e3) {
        const hh = new Date(c.when).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
        notify('ca-lead:' + id + ':' + now, '⏰ Call back em atraso: ' + (c.name || 'lead'), `Estava combinado ligar às ${hh}.`, true);
        delete cbs[id]; changed = true;
      } else { delete cbs[id]; changed = true; }
    }
    if (changed) chrome.storage.local.set({ callbacks: cbs });
  });
}
chrome.runtime.onStartup.addListener(rearmCallbacks);
chrome.runtime.onInstalled.addListener(rearmCallbacks);
