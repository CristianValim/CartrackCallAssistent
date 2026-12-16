/* Content script: ponte entre o painel lateral e a ficha do lead no MiCRM. */
(() => {
  const CA = window.CA;
  let last = '';

  // o CRM muda de página sem recarregar: avisa o painel lateral
  const iv = setInterval(() => {
    let ok = false;
    try { ok = !!(chrome.runtime && chrome.runtime.id); } catch (_) {}
    if (!ok) { clearInterval(iv); return; } // extensão atualizada: este código antigo pára
    if (location.href === last) return;
    last = location.href;
    try { chrome.runtime.sendMessage({ type: 'leadChanged', url: last }, () => void chrome.runtime.lastError); } catch (_) {}
  }, 700);

  chrome.runtime.onMessage.addListener((msg, sender, send) => {
    if (!msg || msg.type !== 'crm') return;
    (async () => {
      try {
        let r;
        if (msg.fn === 'readLead') {
          if (!CA.crm.leadId()) { send({ result: null }); return; }
          await CA.crm.waitForLead();
          await CA.crm.sleep(500);
          // espera pelo histórico (cartões de atividade ou "No activities yet") para o resumo
          await CA.crm.waitFor(() => document.querySelector('[data-testid$="-activity-card"]') || /no activities yet/i.test(document.body.innerText || ''), 4000, 200);
          r = CA.crm.readAll();
        } else {
          const f = CA.crm[msg.fn];
          if (typeof f !== 'function') throw new Error('função desconhecida: ' + msg.fn);
          r = await f(...(msg.args || []));
        }
        send({ result: r });
      } catch (e) {
        send({ error: e.message });
      }
    })();
    return true;
  });
})();
