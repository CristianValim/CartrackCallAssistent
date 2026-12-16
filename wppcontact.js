/* Botão verde de conversa ao lado de cada número de telefone nos cartões de contacto da ficha.
   Abre a conversa com esse número no WhatsApp do computador (ou no WhatsApp Web,
   se nas Opções estiver "Abrir em: WhatsApp Web"). Não escreve nem envia nada. */
(() => {
  let mode = 'app';
  chrome.storage.local.get('settings', v => { mode = (v.settings && v.settings.wppMode) === 'web' ? 'web' : 'app'; });
  chrome.storage.onChanged.addListener(ch => { if (ch.settings) mode = (ch.settings.newValue && ch.settings.newValue.wppMode) === 'web' ? 'web' : 'app'; });

  // ícone genérico de conversa (balão com telefone)
  const ICON = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="#fff" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 2a8 8 0 1 1-4.1 14.9l-.3-.2-2.9.8.8-2.8-.2-.3A8 8 0 0 1 12 4zm-3.2 3.8c-.2 0-.5 0-.7.3-.3.3-1 1-1 2.3s1 2.7 1.2 2.9c.1.2 2 3.1 4.9 4.3 2.4 1 2.9.8 3.4.7.5 0 1.7-.7 1.9-1.4.2-.7.2-1.2.2-1.4l-.3-.2-2-1c-.3-.1-.5-.1-.7.2l-.9 1.1c-.2.2-.3.2-.6.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5h-.5z"/></svg>';

  // "Mobile | (+351) 912434504" → { number: '351912434504', mobile: true }
  function parse(txt) {
    const m = String(txt || '').match(/(?:\(?\+\s*(\d{1,3})\s*\)?)?[\s.-]*((?:\d[\s.-]?){6,14})/);
    if (!m) return null;
    const num = m[2].replace(/\D/g, '');
    const cc = m[1] || '351';
    return { number: cc + num, mobile: cc === '351' ? /^9/.test(num) : true };
  }

  function open(number) {
    if (mode === 'web') { window.open(`https://web.whatsapp.com/send?phone=${number}`, '_blank'); return; }
    const a = document.createElement('a');
    a.href = `whatsapp://send?phone=${number}`;
    a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
  }

  function addButton(leaf) {
    const ph = parse(leaf.textContent);
    if (!ph) return;
    leaf.dataset.caWpp = '1';
    const b = document.createElement('span'); b.classList.add('ca-ui');
    b.dataset.caWppBtn = '1';
    b.setAttribute('role', 'button');
    b.tabIndex = 0;
    b.title = `Abrir conversa no WhatsApp com +${ph.number}` + (ph.mobile ? '' : ' (não parece telemóvel)');
    b.innerHTML = ICON;
    b.style.cssText = `all:initial;display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;margin:0 6px;border-radius:50%;background:#1f8f4e;cursor:pointer;flex:none;vertical-align:middle;opacity:${ph.mobile ? 1 : .55}`;
    // o cartão abre o "Contact Details" com mousedown/mouseup: não deixar o clique chegar lá
    ['mousedown', 'mouseup', 'pointerdown', 'pointerup'].forEach(t => b.addEventListener(t, e => e.stopPropagation()));
    const go = e => { e.preventDefault(); e.stopPropagation(); open(ph.number); };
    b.addEventListener('click', go);
    b.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') go(e); });
    leaf.insertAdjacentElement('afterend', b);
  }

  function scan() {
    for (const card of document.querySelectorAll('[data-testid^="card-contact-"]')) {
      for (const leaf of card.querySelectorAll('div,span')) {
        if (leaf.childElementCount || leaf.dataset.caWpp) continue;
        if (!/\(\+\s*\d{1,3}\)\s*\d/.test(leaf.textContent || '')) continue;
        if (leaf.nextElementSibling && leaf.nextElementSibling.dataset && leaf.nextElementSibling.dataset.caWppBtn) continue;
        addButton(leaf);
      }
    }
  }

  let timer = null;
  const __obs = new MutationObserver(() => {
    if (!window.CA.alive()) { __obs.disconnect(); clearInterval(__iv); return; }
    if (timer) return;
    timer = setTimeout(() => { timer = null; scan(); }, 300);
  });
  __obs.observe(document.documentElement, { childList: true, subtree: true });
  const __iv = setInterval(() => { if (!window.CA.alive()) { __obs.disconnect(); clearInterval(__iv); return; } scan(); }, 1500);
  scan();
})();
