/* Trabalho do dia no MiCRM:
   • Deteta cada "Save" do registo de chamada (dos botões da extensão ou feito à mão) e:
       – conta para o painel "Hoje" (chamadas, atendidas, NA, propostas, objetivo diário);
       – se a chamada foi atendida e ficou com call back marcado, pede ao background um lembrete
         (notificação do Windows à hora do call back, com "Ligar já");
       – se estás a trabalhar a fila de atrasadas e este lead é o atual, abre o seguinte.
   • Barra da fila "Atrasadas 3/51" em baixo, na ficha do lead (← Anterior · Saltar → · ✕ Terminar).
   • Painel "Hoje" na barra de cima do CRM.
   • "Ligar já" (das notificações): abre a ficha com ?caCall=<token de uso único> e carrega no "Call now" da task.
   • Email de prospecção (fila de atrasadas / hunting): na PRIMEIRA chamada ao lead (o histórico do CRM não tem
     nenhuma chamada anterior), só se o call status for "Not Answered" e se o lead tiver email, abre o "Send an email" do próprio CRM já preenchido
     (destinatário, assunto e texto) e fica no lead. NUNCA envia: carregas tu em "Save and Send"; depois de enviado
     passa sozinho ao lead seguinte (ou carregas em "Próximo →"). */
(() => {
  if (window.top !== window) return;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };
  const store = {
    get: k => new Promise(r => { try { chrome.storage.local.get(k, v => r(v || {})); } catch (_) { r({}); } }),
    set: o => new Promise(r => { try { chrome.storage.local.set(o, () => r()); } catch (_) { r(); } })
  };
  async function waitFor(fn, timeout = 3000, step = 120) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { const r = fn(); if (r) return r; } catch (_) {} await sleep(step); }
    return null;
  }
  const leadIdNow = () => { const m = location.pathname.match(/^\/(?:lead|opportunit[a-z]*)\/([0-9a-f-]{36})/i); return m ? m[1] : null; };
  const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  let cfg = { goal: 60, naOutcome: 'Unattended / Did not respond', remind: true, autoNext: true, prospect: true };
  function applySettings(s) {
    s = s || {};
    cfg = {
      goal: +s.dailyGoal > 0 ? +s.dailyGoal : 60,
      naOutcome: s.naOutcome || 'Unattended / Did not respond',
      remind: s.cbRemind !== false,
      autoNext: s.queueAutoNext !== false,
      prospect: s.prospectEmail !== false
    };
    paintToday();
  }
  store.get('settings').then(v => applySettings(v.settings));
  let stats = null, queue = null;
  store.get(['todayStats', 'workQueue']).then(v => { stats = v.todayStats || null; queue = v.workQueue || null; paintToday(); paintQueue(); });
  try {
    chrome.storage.onChanged.addListener(ch => {
      if (ch.settings) applySettings(ch.settings.newValue);
      if (ch.todayStats) { stats = ch.todayStats.newValue || null; paintToday(); }
      if (ch.workQueue) { queue = ch.workQueue.newValue || null; paintQueue(); }
    });
  } catch (_) {}

  function toast(msg, err) {
    const t = document.createElement('div'); t.classList.add('ca-ui');
    t.textContent = msg;
    t.style.cssText = `all:initial;position:fixed;right:24px;bottom:24px;z-index:2147483647;background:${err ? '#b03a3a' : '#1f8f4e'};color:#fff;padding:10px 16px;border-radius:8px;font:600 13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4);max-width:420px`;
    document.body.appendChild(t); setTimeout(() => t.remove(), 4500);
  }

  /* ---------- estatísticas do dia ---------- */
  function freshStats() { return { day: dayKey(), calls: 0, answered: 0, na: 0, proposals: 0 }; }
  async function bump(fn) {
    const v = await store.get('todayStats');
    let s = v.todayStats;
    if (!s || s.day !== dayKey()) s = freshStats();
    fn(s);
    await store.set({ todayStats: s });
  }

  /* ---------- deteção do Save do registo de chamada ---------- */
  const DATE_RE = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4}), (\d{1,2}):(\d{2}) (AM|PM)$/;
  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  function parseShort(s) {
    const m = String(s || '').trim().match(DATE_RE);
    if (!m || MON[m[2].toLowerCase()] == null) return null;
    let h = +m[4] % 12; if (/pm/i.test(m[6])) h += 12;
    return new Date(+m[3], MON[m[2].toLowerCase()], +m[1], h, +m[5]).getTime();
  }
  const leafByText = (root, re) => [...root.querySelectorAll('div,span,p')].find(e => e.childElementCount === 0 && re.test((e.textContent || '').trim()));

  function callLogRootOf(btn) {
    let p = btn.parentElement;
    for (let i = 0; i < 18 && p && p !== document.body; i++) {
      if (/Call status/i.test(p.innerText || '') && p.querySelector('textarea')) return p;
      p = p.parentElement;
    }
    return null;
  }
  // call status escolhido no registo: depois de escolhido aparece como etiqueta (role="status") ao lado de "Call status"
  function readStatus(root) {
    const lab = [...root.querySelectorAll('div,span,p,label')].find(e => e.childElementCount === 0 && /^Call status$/i.test((e.textContent || '').trim()));
    let p = lab;
    for (let i = 0; i < 5 && p && p !== root; i++) {
      p = p.parentElement;
      const st = p && p.querySelector('[role="status"]');
      if (st) {
        const t = (st.textContent || '').trim();
        if (/^not answered$/i.test(t)) return 'na';
        if (/^answered$/i.test(t)) return 'answered';
      }
    }
    return null;
  }
  function readCallback(root) {
    const lab = leafByText(root, /^Schedule a call back$/i);
    let p = lab;
    for (let i = 0; i < 6 && p && p !== root; i++) {
      const d = [...p.querySelectorAll('div,span')].filter(e => e.childElementCount === 0 && DATE_RE.test((e.textContent || '').trim())).pop();
      if (d) {
        const tog = p.querySelector('input[type="checkbox"]');
        if (tog && !tog.checked) return null;
        return parseShort(d.textContent);
      }
      p = p.parentElement;
    }
    return null;
  }

  async function afterSave(ctx) {
    // espera que a janela feche (se não fechar, o CRM não gravou)
    const closed = await waitFor(() => !document.contains(ctx.root) || !ctx.root.offsetParent, 8000, 80);
    if (!closed) return;
    const txt = ctx.text.toLowerCase();
    // atendida / NA pelo call status do registo ("Answered" / "Not answered"); se não deu para o ler, pelo outcome
    const answered = ctx.status ? ctx.status === 'answered' : !txt.includes(cfg.naOutcome.toLowerCase());
    const quotation = /quotation sent/i.test(ctx.text);
    const proposal = quotation; // só o outcome "Quotation sent" conta como proposta enviada (a nota não conta)

    // email de prospecção: só na fila, só na primeira chamada ao lead, só com call status "Not Answered"
    // (lido no cartão da chamada no histórico) e só se o lead tiver email
    // Verificações rápidas primeiro (não atrasam a fila): outcome de NA e nenhuma chamada antiga já conhecida.
    let prospect = false;
    if (cfg.prospect && !quotation && !answered && ctx.email && ctx.inQueue && window.CA && window.CA.priorCalls && window.CA.lastCall
      && !(window.CA.knownOldCalls && window.CA.knownOldCalls(ctx.leadId, ctx.clickedAt - 15 * 60000))) {
      toast('Primeira chamada? A ver o histórico para o email de prospecção…');
      const last = await window.CA.lastCall(6000).catch(() => null);
      if (last && last.status === 'na') {
        const n = await window.CA.priorCalls(ctx.leadId, last.when, 6000).catch(() => null); // chamadas antes desta
        prospect = (n === 0 || (n === null && last.firstTag)) && leadIdNow() === ctx.leadId;
      }
    }

    // fila primeiro (é o que se vê); as contas e o lembrete vão a seguir
    const queued = advanceQueue(ctx.leadId, quotation ? 'quote' : prospect ? 'email' : null);
    if (prospect) openProspectEmail(ctx.email).then(ok => {
      if (!ok) toast('Não consegui preencher o email de prospecção — abre o Email do CRM à mão ou carrega em "Próximo →".', true);
    });

    await bump(s => {
      s.calls++;
      if (answered) s.answered++; else s.na++;
      if (proposal) s.proposals++;
    });
    // lembrete do call back: só quando o cliente pediu para ligar noutra hora — chamada atendida com outcome
    // "Busy / Call back later" ou "Follow up requested / Need more info" (os call backs do NA não avisam)
    const askedLater = answered && /busy\s*\/?\s*call back later|follow up requested/i.test(ctx.text);
    if (cfg.remind && askedLater && ctx.callback && ctx.callback > Date.now() + 60000) {
      try { chrome.runtime.sendMessage({ type: 'scheduleCallback', id: ctx.leadId, name: ctx.name, when: ctx.callback }, () => void chrome.runtime.lastError); } catch (_) {}
    }
    await queued;
  }

  document.addEventListener('click', e => {
    if (!alive()) return;
    const btn = e.target.closest && e.target.closest('button');
    if (!btn || !/^Save\b/i.test((btn.innerText || '').trim())) return;
    const leadId = leadIdNow();
    if (!leadId) return;
    const root = callLogRootOf(btn);
    if (!root || root.dataset.caSaveSeen) return;
    root.dataset.caSaveSeen = '1';
    setTimeout(() => { if (document.contains(root)) delete root.dataset.caSaveSeen; }, 9000); // se não gravou, pode voltar a tentar
    const name = (window.CA && window.CA.crm && window.CA.crm.leadName && window.CA.crm.leadName()) || document.title;
    const ta = root.querySelector('textarea[name="note"]') || root.querySelector('textarea');
    afterSave({
      root, leadId, name,
      email: leadEmail(),
      status: readStatus(root),
      clickedAt: Date.now(),
      inQueue: posInQueue(leadId) >= 0,
      text: (root.innerText || '').replace(/\s+/g, ' '), // inclui o outcome escolhido (ex.: "Quotation sent")
      note: ta ? ta.value : '',
      callback: readCallback(root)
    }).catch(() => {});
  }, true);

  /* ---------- navegação rápida entre leads ----------
     Muda o endereço e avisa o CRM (popstate), como quando carregas em "voltar": a ficha nova aparece em
     ~1 s em vez de recarregar a página toda. Se o CRM não reagir em 3 s, recarrega normalmente. */
  async function softGo(url) {
    const u = new URL(url, location.origin);
    if (u.pathname === location.pathname) return;
    const oldName = (window.CA && window.CA.crm && window.CA.crm.leadName && window.CA.crm.leadName()) || '';
    try {
      history.pushState(history.state, '', u.pathname + u.search);
      window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
    } catch (_) { location.href = u.href; return; }
    const ok = await waitFor(() => {
      const n = (window.CA && window.CA.crm && window.CA.crm.leadName && window.CA.crm.leadName()) || '';
      return n && n !== oldName && document.querySelector('[data-testid="lead-details"]');
    }, 3000, 100);
    if (!ok) location.href = u.href;
  }

  /* ---------- fila de atrasadas ---------- */
  function posInQueue(id) { return queue && Array.isArray(queue.items) ? queue.items.findIndex(i => i.id === id) : -1; }

  async function go(idx) {
    const v = await store.get('workQueue');
    const q = v.workQueue;
    if (!q || !q.items || !q.items.length) return;
    if (idx >= q.items.length) {
      await store.set({ workQueue: null });
      toast(`Fila terminada — ${q.items.length} leads trabalhados. 🎉`);
      return;
    }
    if (idx < 0) idx = 0;
    q.idx = idx;
    q.hold = null; q.holdKind = null;
    await store.set({ workQueue: q });
    softGo(q.items[idx].url);
  }

  // hold: 'quote' (gravou com "Quotation sent") ou 'email' (email de prospecção aberto) → fica neste lead
  // até carregares em "Próximo →" (com o email, passa sozinho depois do "Save and Send")
  async function advanceQueue(leadId, hold) {
    const v = await store.get('workQueue');
    const q = v.workQueue;
    if (!q || !q.items) return;
    const i = q.items.findIndex(x => x.id === leadId);
    if (i < 0) return;
    if (hold || !cfg.autoNext) {
      q.idx = i; q.hold = leadId; q.holdKind = hold || null;
      await store.set({ workQueue: q });
      toast(hold === 'quote' ? 'Quotation sent — cria e envia a proposta; depois carrega em "Próximo →" na barra.'
        : hold === 'email' ? 'Primeira chamada — email de prospecção aberto. Revê e carrega em "Save and Send".'
        : 'Gravado — carrega em "Próximo →" na barra da fila.');
      return;
    }
    const next = q.items[i + 1];
    if (next) toast(`Próximo (${i + 2}/${q.items.length}): ${next.name}`);
    await sleep(250);
    go(i + 1);
  }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function paintQueue() {
    let bar = document.getElementById('ca-queue-bar');
    const id = leadIdNow();
    if (!queue || !queue.items || !queue.items.length || !id) { if (bar) bar.remove(); return; }
    const pos = posInQueue(id);
    if (!bar) {
      bar = document.createElement('div'); bar.classList.add('ca-ui');
      bar.id = 'ca-queue-bar';
      bar.style.cssText = 'all:initial;position:fixed;left:50%;bottom:14px;transform:translateX(-50%);z-index:2147483646;display:flex;align-items:center;gap:8px;padding:7px 10px 7px 14px;border-radius:10px;background:#161b22;border:1px solid #30363d;box-shadow:0 8px 24px rgba(0,0,0,.55);font:600 13px system-ui,sans-serif;color:#c9d1d9;max-width:90vw';
      bar.addEventListener('click', e => {
        const b = e.target.closest('[data-q]');
        if (!b) return;
        e.preventDefault(); e.stopPropagation();
        const p = posInQueue(leadIdNow());
        const a = b.dataset.q;
        if (a === 'prev') go(Math.max(0, (p < 0 ? queue.idx : p) - 1));
        else if (a === 'next') go((p < 0 ? queue.idx - 1 : p) + 1);
        else if (a === 'back') go(queue.idx || 0);
        else if (a === 'stop') { if (b.dataset.armed) { store.set({ workQueue: null }); toast('Fila terminada.'); } else { b.dataset.armed = '1'; b.textContent = 'Terminar? ✓'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = '✕'; } }, 4000); } }
      });
      document.body.appendChild(bar);
    }
    const n = queue.items.length;
    // [fundo, contorno, texto]
    const PAL = { base: ['#21262d', '#363b42', '#e6edf3'], go: ['#1f3a5f', '#2f5b8f', '#cfe3ff'], hot: ['#3d2410', '#7a4316', '#ffb77a'], stop: ['#2d1517', '#5c2629', '#ff7b72'] };
    const btn = (q, label, title, kind = 'base') => { const [bg, bd, fg] = PAL[kind]; return `<button data-q="${q}" title="${title}" style="all:initial;padding:5px 11px;border-radius:7px;background:${bg};border:1px solid ${bd};color:${fg};font:700 12.5px system-ui,sans-serif;cursor:pointer">${label}</button>`; };
    const key = (queue.label || '') + '|' + pos + '|' + n + '|' + (queue.idx || 0) + '|' + (queue.hold || '') + '|' + (queue.holdKind || '');
    if (bar.dataset.key === key) return;
    bar.dataset.key = key;
    if (pos >= 0) {
      const it = queue.items[pos];
      const tag = it.prio === 0 ? '<span style="all:initial;padding:1px 6px;border-radius:5px;background:#3d2410;border:1px solid #7a4316;color:#ffb77a;font:700 11px system-ui,sans-serif">marketing</span>' : '';
      const held = queue.hold && queue.hold === it.id;
      const hint = held && queue.holdKind === 'email' ? '<span style="all:initial;font:700 12px system-ui,sans-serif;color:#e3b341">✉️ email de prospecção: revê e carrega em "Save and Send"</span>'
        : held ? '<span style="all:initial;font:700 12px system-ui,sans-serif;color:#e3b341">📄 proposta: cria e envia o email, depois →</span>'
        : `<span style="all:initial;font:12px system-ui,sans-serif;color:#8b949e">${cfg.autoNext ? 'ao gravar a chamada passa ao seguinte' : ''}</span>`;
      bar.innerHTML = `<span style="all:initial;font:700 13px system-ui,sans-serif;color:#fff">${esc(queue.label || 'Atrasadas')} ${pos + 1}/${n}</span>${tag}
        ${hint}
        ${btn('prev', '← Anterior', 'Lead anterior da fila')}
        ${btn('next', pos + 1 < n ? (held ? 'Próximo →' : 'Saltar →') : 'Fim ✓', pos + 1 < n ? (held ? 'Abrir o lead seguinte' : 'Passa ao seguinte sem registar') : 'Terminar a fila', held ? 'hot' : 'go')}
        ${btn('stop', '✕', 'Terminar a fila', 'stop')}`;
    } else {
      const cur = queue.items[Math.min(queue.idx || 0, n - 1)];
      bar.innerHTML = `<span style="all:initial;font:600 12.5px system-ui,sans-serif;color:#c9d1d9">Fila ${queue.label ? esc(queue.label) : 'de atrasadas'} em pausa (${Math.min((queue.idx || 0) + 1, n)}/${n})</span>
        ${btn('back', '↩ Voltar: ' + String(cur.name || '').slice(0, 28), 'Abrir o lead atual da fila', 'go')}
        ${btn('stop', '✕', 'Terminar a fila', 'stop')}`;
    }
  }

  /* ---------- email de prospecção (botão Email do CRM → "Send an email") ---------- */
  const PROSPECT_SUBJECT = 'Maior controlo e segurança da sua frota';
  const PROSPECT_BODY = [
    'Gerir uma frota implica desafios constantes: controlar os custos de combustível, garantir uma utilização eficiente das viaturas e prevenir situações de furto ou utilização indevida.',
    'O meu nome é Cristian e represento a Cartrack, empresa especializada em gestão e segurança de frotas.',
    'Através da nossa plataforma de gestão e aplicação móvel, ajudamos empresas a:',
    ['Acompanhar as viaturas em tempo real e consultar os percursos efetuados;',
      'Controlar quilómetros, consumos e comportamentos de condução;',
      'Receber alertas de segurança e detetar utilizações indevidas;',
      'Recuperar viaturas furtadas, com apoio 24h/365 dias e uma taxa de recuperação de mais de 90%.'],
    'Além disso, a instalação é gratuita, realizada por técnicos certificados e adaptada à disponibilidade da sua empresa, sem comprometer a garantia das viaturas.',
    'Faria sentido agendarmos uma breve conversa de 15 minutos para perceber se conseguimos acrescentar valor à gestão da vossa frota?',
    'Terei todo o gosto em apresentar-lhe a solução e perceber as necessidades da vossa operação.',
    'Com os melhores cumprimentos,'
  ];
  const prospectHtml = () => PROSPECT_BODY.map(b => Array.isArray(b)
    ? '<ul>' + b.map(li => `<li>${esc(li)}</li>`).join('') + '</ul>'
    : `<p>${esc(b)}</p><p><br></p>`).join('');

  const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
  // primeiro email dos cartões de contacto da ficha
  function leadEmail() {
    for (const c of document.querySelectorAll('[data-testid^="card-contact-"]')) {
      const m = (c.innerText || c.textContent || '').match(EMAIL_RE);
      if (m) return m[0];
    }
    return '';
  }
  const visible = e => !!e && e.getClientRects().length > 0; // (offsetParent é null em menus position:fixed)
  // elementos com este texto (o mais interior por último; podem ter um ícone svg lá dentro)
  const byText = re => [...document.querySelectorAll('div,span,p,li,a,button,label')].filter(e => re.test((e.textContent || '').trim()));

  async function openProspectEmail(email) {
    try {
      if (document.querySelector('input[placeholder="Enter email title"]')) return false; // já há um email aberto
      const ql = [...document.querySelectorAll('[data-testid="quick-link-item"]')].find(e => /^email$/i.test((e.innerText || '').trim()));
      if (!ql) return false;
      if (!byText(/^Send an email$/i).some(visible)) ql.click();
      const item = await waitFor(() => byText(/^Send an email$/i).filter(visible).pop(), 3000);
      if (!item) return false;
      item.click();
      const title = await waitFor(() => document.querySelector('input[placeholder="Enter email title"]'), 6000);
      if (!title) return false;
      let box = title;
      while (box && box !== document.body && !/Save and Send/i.test(box.innerText || '')) box = box.parentElement;
      if (!box || box === document.body) return false;

      // destinatário: "To" → Add → o email do contacto do cliente
      const toLab = [...box.querySelectorAll('div,span,label')].find(e => e.childElementCount === 0 && /^To$/.test((e.textContent || '').trim()));
      let row = toLab, add = null;
      for (let i = 0; i < 5 && row && !add; i++) { row = row.parentElement; add = row && [...row.querySelectorAll('button')].find(b => /^add$/i.test((b.innerText || '').trim())); }
      if (!add) return false;
      add.click();
      const want = email.toLowerCase();
      const opt = await waitFor(() => {
        const labs = [...document.querySelectorAll('label')].filter(l => visible(l) && l.querySelector('input[type="checkbox"]'));
        return labs.find(l => (l.innerText || '').trim().toLowerCase() === want)
          || labs.find(l => EMAIL_RE.test((l.innerText || '').trim()) && !/\(/.test(l.innerText || '')); // contactos do cliente (os utilizadores vêm como "Nome (email)")
      }, 4000);
      if (!opt) return false;
      const cb = opt.querySelector('input[type="checkbox"]');
      if (!cb.checked) opt.click();
      await sleep(300);
      // fecha a lista de destinatários (clique fora dela, no assunto)
      for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) title.dispatchEvent(new MouseEvent(t, { bubbles: true }));
      title.focus();

      // assunto
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(title, PROSPECT_SUBJECT);
      title.dispatchEvent(new Event('input', { bubbles: true }));
      title.dispatchEvent(new Event('change', { bubbles: true }));

      // corpo: editor TinyMCE (iframe); o texto fica por cima da assinatura que o CRM já põe
      const f = await waitFor(() => box.querySelector('iframe.tox-edit-area__iframe'), 5000);
      if (!f) return false;
      const d = await waitFor(() => { const x = f.contentDocument; return x && x.body && x.body.id === 'tinymce' && x.body.childElementCount > 0 ? x : null; }, 6000);
      if (!d) return false;
      await waitFor(() => d.querySelector('table, img'), 3000); // espera pela assinatura
      await sleep(300);
      if (/Gerir uma frota implica/.test(d.body.textContent || '')) return true;
      d.body.focus();
      const r = d.createRange();
      r.setStart(d.body.firstElementChild || d.body, 0); r.collapse(true);
      const sel = d.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      if (!d.execCommand('insertHTML', false, prospectHtml())) return false;
      return /Gerir uma frota implica/.test(d.body.textContent || '');
    } catch (_) { return false; }
  }

  // depois do "Save and Send" do email de prospecção (e da janela fechar) passa ao lead seguinte
  document.addEventListener('click', e => {
    if (!alive()) return;
    const b = e.target.closest && e.target.closest('button');
    if (!b || !/^Save and Send$/i.test((b.innerText || '').trim())) return;
    const id = leadIdNow();
    if (!id || !cfg.autoNext || !queue || queue.hold !== id || queue.holdKind !== 'email') return;
    (async () => {
      const gone = await waitFor(() => !document.querySelector('input[placeholder="Enter email title"]'), 20000, 200);
      if (!gone) return;
      const v = await store.get('workQueue');
      const q = v.workQueue;
      if (!q || q.hold !== id || q.holdKind !== 'email') return;
      const i = q.items.findIndex(x => x.id === id);
      if (i < 0) return;
      const next = q.items[i + 1];
      toast(next ? `Email enviado. Próximo (${i + 2}/${q.items.length}): ${next.name}` : 'Email enviado.');
      await sleep(600);
      go(i + 1);
    })();
  }, true);

  /* ---------- painel "Hoje" na barra de cima ---------- */
  // fica à esquerda do "+ New Lead" (a lista de separadores do CRM já não tem espaço)
  function todayAnchor() {
    const nl = [...document.querySelectorAll('button,a')].find(b => /^new lead$/i.test((b.innerText || '').trim()));
    let a = nl;
    while (a && a.parentElement && getComputedStyle(a.parentElement).display !== 'flex') a = a.parentElement;
    return a && a.parentElement ? a : null;
  }
  function paintToday() {
    const anchor = todayAnchor();
    if (!anchor) return;
    let el = document.querySelector('[data-ca-today]');
    if (el && el.nextElementSibling !== anchor) { el.remove(); el = null; }
    if (!el) {
      el = document.createElement('span'); el.classList.add('ca-ui');
      el.dataset.caToday = '1';
      el.style.cssText = 'all:initial;display:inline-flex;flex-shrink:0;align-items:center;gap:6px;margin-right:10px;padding:4px 8px;border-radius:8px;background:#161b22;border:1px solid #30363d;font:600 12px system-ui,sans-serif;color:#c9d1d9;white-space:nowrap;align-self:center';
      el.addEventListener('click', e => {
        const b = e.target.closest('[data-p]');
        if (!b) return;
        e.preventDefault(); e.stopPropagation();
        const d = +b.dataset.p;
        bump(s => { s.proposals = Math.max(0, s.proposals + d); });
      });
      anchor.parentElement.insertBefore(el, anchor);
    }
    const s = stats && stats.day === dayKey() ? stats : freshStats();
    const pct = Math.min(100, Math.round(s.calls / cfg.goal * 100));
    const col = pct >= 100 ? '#3fb950' : pct >= 50 ? '#d29922' : '#f85149';
    const key = [s.calls, s.answered, s.na, s.proposals, cfg.goal].join('|');
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    const mini = (p, t) => `<button data-p="${p}" title="${t}" style="all:initial;width:15px;height:15px;line-height:15px;text-align:center;border-radius:4px;background:#21262d;border:1px solid #363b42;color:#e6edf3;font:700 11px system-ui,sans-serif;cursor:pointer">${p > 0 ? '+' : '−'}</button>`;
    el.title = `Hoje: ${s.calls} chamadas de ${cfg.goal} (objetivo nas Opções) · ${s.answered} atendidas · ${s.na} NA · ${s.proposals} propostas.\nContado a cada "Save" do registo de chamada. As propostas contam-se pelo outcome "Quotation sent" ou com o + / −.`;
    el.innerHTML = `<span style="all:initial;font:700 12px system-ui,sans-serif;color:#fff;white-space:nowrap">Hoje</span>
      <span style="all:initial;position:relative;display:inline-block;width:46px;height:6px;border-radius:3px;background:#30363d;overflow:hidden"><span style="all:initial;position:absolute;left:0;top:0;bottom:0;width:${pct}%;background:${col}"></span></span>
      <span style="all:initial;font:700 12px system-ui,sans-serif;color:${col};white-space:nowrap">${s.calls}/${cfg.goal}</span>
      <span style="all:initial;font:600 12px system-ui,sans-serif;color:#56d364;white-space:nowrap">✓ ${s.answered}</span>
      <span style="all:initial;font:600 12px system-ui,sans-serif;color:#ff7b72;white-space:nowrap">NA ${s.na}</span>
      <span style="all:initial;font:600 12px system-ui,sans-serif;color:#e3b341;white-space:nowrap">📄 ${s.proposals}</span>${mini(1, 'Mais uma proposta')}${mini(-1, 'Menos uma proposta')}`;
  }

  /* ---------- "Ligar já" (vindo de uma notificação) ---------- */
  async function autoCall() {
    const u = new URL(location.href);
    const token = u.searchParams.get('caCall');
    if (!token) return;
    u.searchParams.delete('caCall');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    // só liga se o pedido veio da própria extensão (token de uso único, válido 2 min, para esta lead)
    const p = (await store.get('pendingCall')).pendingCall;
    await store.set({ pendingCall: null });
    if (!p || p.token !== token || p.id !== leadIdNow() || Date.now() - p.ts > 120000) return;
    const btn = await waitFor(() => {
      const scope = document.querySelector('[data-testid="popup-task"]') || document;
      return [...scope.querySelectorAll('button')].find(b => b.offsetParent && /^call now$/i.test((b.innerText || '').trim()));
    }, 15000, 250);
    if (btn) { await sleep(500); btn.click(); toast('A ligar pelo "Call now"…'); }
    else toast('Não encontrei o "Call now" nesta ficha — liga pelo número do contacto.', true);
  }

  /* ---------- arranque ---------- */
  let lastPath = '';
  let timer = null;
  const tick = () => {
    if (!alive()) { clearInterval(iv); obs.disconnect(); return; }
    paintToday();
    if (location.pathname !== lastPath) { lastPath = location.pathname; const b = document.getElementById('ca-queue-bar'); if (b) b.dataset.key = ''; }
    paintQueue();
  };
  const obs = new MutationObserver(() => { if (timer) return; timer = setTimeout(() => { timer = null; tick(); }, 400); });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  const iv = setInterval(tick, 1500);
  tick();
  autoCall();
  // o CRM muda de página sem recarregar: volta a ver o ?caCall
  let lastHref = location.href;
  setInterval(() => { if (location.href !== lastHref) { lastHref = location.href; autoCall(); } }, 700);
})();
