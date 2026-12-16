/* Botão "Nome do lead → contacto" no cabeçalho CONTACTS da ficha do lead.
   Copia o nome do lead (topo da ficha) para o First name / Last name do contacto principal:
   abre o "Contact Details", carrega em "Edit details", preenche e grava. */
(() => {
  const CA = window.CA;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const MARK = 'caContactName';
  const norm = s => (CA.norm ? CA.norm(s) : String(s || '').toLowerCase().trim());

  async function waitFor(fn, timeout = 4000, step = 100) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { const r = fn(); if (r) return r; } catch (_) {} await sleep(step); }
    return null;
  }
  const btnByText = re => [...document.querySelectorAll('button')].find(b => b.offsetParent && re.test((b.innerText || b.textContent || '').trim()));
  const fnameInput = () => document.querySelector('input[name="contactPerson.fname"]');
  const lnameInput = () => document.querySelector('input[name="contactPerson.lname"]');

  // "Sr. Nelson Marco" → { fname: 'Nelson', lname: 'Marco' }
  function splitName(n) {
    const parts = String(n || '').replace(/^(sr|sra|dr|dra|eng)\.?\s+/i, '').trim().split(/\s+/).filter(Boolean);
    return { fname: parts[0] || '', lname: parts.slice(1).join(' ') };
  }

  function primaryCard() { return document.querySelector('[data-testid^="card-contact-"]'); }
  function contactNameNow() {
    const c = primaryCard();
    const el = c && c.querySelector('[data-testid="contact-name"]');
    const t = el ? el.textContent.trim() : '';
    return /^(-|\(no name\))$/i.test(t) ? '' : t;
  }

  async function closeDrawer() {
    const c = btnByText(/^Cancel$/i);
    if (c) { c.click(); await sleep(400); }
  }

  async function updateContact(leadName) {
    const { fname, lname } = splitName(leadName);
    if (!fname) throw new Error('o lead não tem nome');
    const card = primaryCard();
    if (!card) throw new Error('não encontrei o contacto na ficha');
    const nameEl = card.querySelector('[data-testid="contact-name"]') || card;

    // 1. abrir o Contact Details (o cartão reage a mousedown + mouseup, não a click)
    const r = nameEl.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, button: 0, clientX: r.left + 5, clientY: r.top + 5 };
    ['mousedown', 'mouseup', 'click'].forEach(t => nameEl.dispatchEvent(new MouseEvent(t, o)));
    const edit = await waitFor(() => btnByText(/^Edit details$/i), 4000);
    if (!edit) throw new Error('o "Contact Details" não abriu');
    edit.click();

    // 2. preencher
    const fi = await waitFor(fnameInput, 4000);
    const li = lnameInput();
    if (!fi || !li) { await closeDrawer(); throw new Error('não encontrei os campos First name / Last name'); }
    CA.crm.setNative(fi, fname);
    CA.crm.setNative(li, lname);

    // 3. gravar
    const save = await waitFor(() => { const b = btnByText(/^Save$/i); return b && !b.disabled ? b : null; }, 2500);
    if (!save) { await closeDrawer(); throw new Error('o botão Save não ficou ativo'); }
    save.click();
    const done = await waitFor(() => !fnameInput(), 6000);
    if (!done) throw new Error('o CRM não confirmou — verifica o contacto antes de fechar');
    await sleep(300);
    if (btnByText(/^Edit details$/i)) await closeDrawer(); // fecha a janela se ficou aberta em modo de leitura

    const want = `${fname} ${lname}`.trim();
    const ok = await waitFor(() => norm(contactNameNow()) === norm(want), 4000);
    return { want, ok: !!ok };
  }

  function addButton(header) {
    header.dataset[MARK] = '1';
    const b = document.createElement('button'); b.classList.add('ca-ui');
    b.type = 'button';
    b.dataset.caContactBtn = '1';
    const label = '⤵ Nome do lead';
    b.textContent = label;
    b.title = 'Copia o nome do lead para o nome do contacto (First name / Last name) e grava';
    b.style.cssText = 'all:initial;margin-right:8px;padding:3px 9px;border-radius:6px;background:#f47b20;color:#fff;font:600 11.5px system-ui,sans-serif;cursor:pointer;white-space:nowrap';
    let armedTimer = null;
    const reset = (txt, ms = 2500) => { b.textContent = txt; setTimeout(() => { if (b.isConnected) { b.textContent = label; b.style.opacity = '1'; b.style.pointerEvents = 'auto'; delete b.dataset.armed; } }, ms); };

    b.addEventListener('click', async e => {
      e.preventDefault(); e.stopPropagation();
      const leadName = (CA.crm.leadName() || '').trim();
      if (!leadName) { reset('Sem nome no lead'); return; }
      const cur = contactNameNow();
      if (cur && norm(cur) === norm(leadName)) { reset('✓ Já está igual'); return; }
      // se o contacto já tem outro nome, pede um segundo clique
      if (cur && !b.dataset.armed) {
        b.dataset.armed = '1';
        b.textContent = `Substituir "${cur}"? Clica outra vez`;
        clearTimeout(armedTimer);
        armedTimer = setTimeout(() => { if (b.isConnected && b.dataset.armed) { delete b.dataset.armed; b.textContent = label; } }, 3500);
        return;
      }
      clearTimeout(armedTimer);
      b.style.opacity = '.6'; b.style.pointerEvents = 'none'; b.textContent = 'A atualizar…';
      try {
        const r = await updateContact(leadName);
        reset(r.ok ? `✓ ${r.want}` : '⚠ Gravado? Confirma o contacto', 3000);
      } catch (err) {
        reset('✗ ' + err.message, 4000);
      }
    });

    // entra antes do bloco dos botões + e ⋮ (dentro dele empurrava o + para baixo)
    let blk = header.querySelector('button');
    while (blk && blk.parentElement !== header) blk = blk.parentElement;
    b.style.marginLeft = 'auto';
    if (blk) header.insertBefore(b, blk); else header.appendChild(b);
  }

  function scan() {
    if (!CA.crm.leadId()) return;
    const root = document.querySelector('[data-testid="inline-content"]') || document.body;
    const lab = [...root.querySelectorAll('div,span')].find(e => e.childElementCount === 0 && /^contacts$/i.test((e.textContent || '').trim()));
    if (!lab) return;
    let header = lab.parentElement;
    for (let i = 0; i < 4 && header && !header.querySelector('button'); i++) header = header.parentElement;
    if (!header || header.querySelector('[data-ca-contact-btn]')) return;
    addButton(header);
  }

  let timer = null;
  const __obs = new MutationObserver(() => {
    if (!window.CA.alive()) { __obs.disconnect(); clearInterval(__iv); return; }
    if (timer) return;
    timer = setTimeout(() => { timer = null; scan(); }, 300);
  });
  __obs.observe(document.documentElement, { childList: true, subtree: true });
  const __iv = setInterval(() => { if (!window.CA.alive()) { __obs.disconnect(); clearInterval(__iv); return; } scan(); }, 1500);
})();
