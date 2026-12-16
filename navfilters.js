/* Separadores da barra de cima do MiCRM com filtro automático:
     • "Minhas Tasks" → Tasks com Owner → Assigned to → o teu nome (Opções → "O teu nome")
     • "Entrada Leads" → Leads com Lead owner → Assigned to → equipas (Opções → "Equipas do botão Leads")
   O CRM não guarda estes filtros, por isso são aplicados em cada clique.
   Ctrl+clique / clique do meio abre a página normal noutro separador, sem filtro. */
(() => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const DEF_TEAMS = ['CC - Entrada de Leads', 'CC - Entrada Vision (B2B)', 'CC - Entrada Vision (B2C)'];
  let nome = 'Cristian Silva';
  let teams = DEF_TEAMS.slice();
  let watchOn = true;
  let running = false;
  // depois de atualizar/recarregar a extensão, o código antigo que ficou na página perde a ligação
  // ao Chrome ("Extension context invalidated"): nesse caso pára tudo em silêncio
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };
  const timers = [];
  function dead() {
    if (alive()) return false;
    while (timers.length) clearInterval(timers.pop());
    if (obs) obs.disconnect();
    return true;
  }
  let obs = null;
  const store = {
    get: k => new Promise(r => { try { chrome.storage.local.get(k, v => r(v || {})); } catch (_) { r({}); } }),
    set: o => new Promise(r => { try { chrome.storage.local.set(o, () => r()); } catch (_) { r(); } })
  };

  function applySettings(s) {
    s = s || {};
    nome = s.nome || 'Cristian Silva';
    teams = (Array.isArray(s.leadTeams) && s.leadTeams.length) ? s.leadTeams : DEF_TEAMS.slice();
    watchOn = s.leadWatch !== false;
  }
  chrome.storage.local.get('settings', v => applySettings(v.settings));
  chrome.storage.onChanged.addListener(ch => { if (ch.settings) applySettings(ch.settings.newValue); });

  const NAV = [
    { href: '/tasks', tag: 'Minhas\u00a0', filter: /^owner:/i, get: () => ({ teams: [], users: [nome] }), title: () => `Tasks com o Owner "${nome}"` },
    { href: '/leads', tag: 'Entrada\u00a0', filter: /^lead owner:/i, get: () => ({ teams, users: [] }), title: () => `Leads de: ${teams.join(', ')}` }
  ];

  async function waitFor(fn, timeout = 6000, step = 120) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { const r = fn(); if (r) return r; } catch (_) {} await sleep(step); }
    return null;
  }
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[()]/g, '').replace(/\s+/g, ' ').trim();
  let D = document; // documento onde se aplica o filtro (a página ou o iframe do contador)
  const filterBtn = re => [...D.querySelectorAll('button')].find(b => b.offsetParent && re.test((b.innerText || '').trim()));
  const labelBy = re => [...D.querySelectorAll('label')].find(l => l.offsetParent && re.test((l.innerText || '').trim()));
  const labelNamed = n => [...D.querySelectorAll('label')].find(l => l.offsetParent && norm(l.innerText) === norm(n));
  const btnBy = re => [...D.querySelectorAll('button')].find(b => b.offsetParent && re.test((b.innerText || '').trim()));
  const searchBox = ph => [...D.querySelectorAll('input')].find(i => i.offsetParent && i.placeholder === ph);
  const setVal = (el, v) => {
    const W = el.ownerDocument.defaultView;
    Object.getOwnPropertyDescriptor(W.HTMLInputElement.prototype, 'value').set.call(el, v);
    el.dispatchEvent(new W.Event('input', { bubbles: true }));
  };
  const isOpen = () => !!labelBy(/^assigned to$/i);

  function toast(msg, err) {
    const t = document.createElement('div'); t.classList.add('ca-ui');
    t.textContent = msg;
    t.style.cssText = `all:initial;position:fixed;right:24px;bottom:24px;z-index:2147483647;background:${err ? '#b03a3a' : '#1f8f4e'};color:#fff;padding:10px 16px;border-radius:8px;font:600 13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4)`;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  }

  // marca uma lista de nomes numa coluna (Search Team / Search User)
  async function tick(ph, names) {
    const box = searchBox(ph);
    if (!box) throw new Error('não apareceu a pesquisa (' + ph + ')');
    for (const n of names) {
      setVal(box, n.replace(/[()]/g, ''));
      let l = await waitFor(() => labelNamed(n), 1500);
      if (!l) { setVal(box, ''); l = await waitFor(() => labelNamed(n), 1500); }
      if (!l) throw new Error(`não encontrei "${n}"`);
      const cb = l.querySelector('input[type="checkbox"]');
      if (cb && !cb.checked) { cb.click(); await sleep(250); }
    }
    setVal(box, '');
    await sleep(300);
  }

  // doc: documento alvo; quiet: sem aviso no ecrã (usado pelo contador). Devolve true/false.
  async function applyFilter(nav, doc, quiet) {
    if (running && !(await waitFor(() => !running, 20000))) return false; // espera pelo contador
    running = true;
    D = doc || document;
    const want = nav.get();
    try {
      const fb = await waitFor(() => filterBtn(nav.filter), 10000);
      if (!fb) throw new Error('não encontrei o filtro');
      await sleep(400); // a página às vezes ainda está a montar a barra de filtros
      for (let i = 0; i < 3 && !isOpen(); i++) { (filterBtn(nav.filter) || fb).click(); await waitFor(isOpen, 1200); }
      if (!isOpen()) throw new Error('o filtro não abriu');

      const un = labelBy(/^unassigned$/i);
      const unCb = un && un.querySelector('input[type="checkbox"]');
      if (unCb && unCb.checked) { unCb.click(); await sleep(300); }
      const aCb = labelBy(/^assigned to$/i).querySelector('input[type="checkbox"]');
      if (aCb && !aCb.checked) { aCb.click(); await sleep(500); }

      // desmarca o que estiver marcado e não faça parte do filtro
      const keep = new Set([...want.teams, ...want.users].map(norm));
      let box = await waitFor(() => searchBox('Search Team'), 2000);
      while (box && !(box.querySelector && [...box.querySelectorAll('button')].some(b => /^apply$/i.test((b.innerText || '').trim())))) box = box.parentElement;
      for (const l of box ? [...box.querySelectorAll('label')].filter(l => l.offsetParent) : []) {
        const t = norm(l.innerText);
        if (!t || /^(select all|unassigned|assigned to)$/.test(t) || /auto select|deactivated/.test(t) || keep.has(t)) continue;
        const cb = l.querySelector('input[type="checkbox"]');
        if (cb && cb.checked) { cb.click(); await sleep(150); }
      }

      if (want.teams.length) await tick('Search Team', want.teams);
      if (want.users.length) await tick('Search User', want.users);

      const apply = btnBy(/^apply$/i);
      if (apply && !apply.disabled) apply.click();
      else { const c = btnBy(/^cancel$/i); if (c) c.click(); } // já estava aplicado
      const ok = await waitFor(() => { const b = filterBtn(nav.filter); return b && /selected/i.test(b.innerText) && !isOpen(); }, 4000);
      if (!ok) throw new Error('não confirmei o filtro — verifica-o');
      return true;
    } catch (e) {
      if (!quiet) toast(nav.tag.replace(/\u00a0/g, ' ').trim() + ': ' + e.message, true);
      return false;
    } finally {
      running = false;
      D = document;
    }
  }

  /* ---------- contador de tasks em atraso ("Minhas Tasks (48)") ----------
     O CRM não dá este número diretamente: abre /tasks num iframe escondido e muito alto (para a tabela
     desenhar todas as linhas), aplica o filtro do Owner e conta as linhas "Overdue".
     O resultado fica no chrome.storage (partilhado entre separadores) e é atualizado de 2 em 2 min,
     depois de cada clique em "Minhas Tasks" e poucos segundos depois de cada "Save" no CRM. */
  const COUNT_EVERY = 2 * 60 * 1000;
  let count = null; // { n, more, ts }
  let counting = false;
  let again = false; // pedido de recontagem que chegou a meio de outra
  chrome.storage.local.get('tasksOverdue', v => { count = v.tasksOverdue || null; paintCount(); });
  chrome.storage.onChanged.addListener(ch => { if (ch.tasksOverdue) { count = ch.tasksOverdue.newValue || null; paintCount(); } });

  function paintCount() {
    const a = navLink('/tasks');
    if (!a) return;
    const lbl = a.querySelector('[data-navigation-tab="label"]');
    if (!lbl) return;
    let b = lbl.querySelector('[data-ca-count]');
    if (!count || count.n == null) { if (b) b.remove(); return; }
    if (!b) {
      b = document.createElement('span'); b.classList.add('ca-ui');
      b.dataset.caCount = '1';
      lbl.appendChild(b);
    }
    const txt = count.n + (count.more ? '+' : '');
    if (b.textContent !== txt) b.textContent = txt;
    b.style.cssText = `display:inline-block;margin-left:6px;min-width:18px;padding:0 6px;border-radius:999px;font-size:11px;line-height:17px;text-align:center;color:#fff;background:${count.n ? '#c0392b' : '#2f9e5b'}`;
    const hh = new Date(count.ts).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
    b.title = `${txt} task${count.n === 1 ? '' : 's'} em atraso · atualizado às ${hh}`;
  }

  async function refreshCount(force) {
    if (dead()) return;
    if (counting) { if (force) again = true; return; }
    if (document.hidden && !force) return;
    if (!force && count && Date.now() - count.ts < COUNT_EVERY) return;
    // um só separador de cada vez
    const lock = (await store.get('tasksCountLock')).tasksCountLock || 0;
    if (Date.now() - lock < 60000) { if (force) setTimeout(() => safeRefresh(true), 15000); return; }
    await store.set({ tasksCountLock: Date.now() });
    counting = true;
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-20000px;top:0;width:1400px;height:12000px;visibility:hidden;pointer-events:none;border:0';
    f.setAttribute('aria-hidden', 'true');
    f.src = '/tasks?caCount=1';
    document.body.appendChild(f);
    try {
      const nav = NAV.find(n => n.href === '/tasks');
      const ready = await waitFor(() => { const d = f.contentDocument; return d && [...d.querySelectorAll('button')].some(b => nav.filter.test((b.innerText || '').trim())); }, 20000);
      if (!ready) return;
      if (!(await applyFilter(nav, f.contentDocument, true))) return;
      const d = f.contentDocument;
      const total = () => { const m = (d.body.innerText || '').match(/\d+ - (\d+) of (\d+)/); return m ? { shown: +m[1], all: +m[2] } : null; };
      const t = await waitFor(() => { const x = total(); return x && x.all < 5000 ? x : null; }, 8000);
      if (!t) return;
      await sleep(1200);
      const rows = [...d.querySelectorAll('[role="row"]')].filter(r => !r.querySelector('[role="columnheader"]'));
      const n = rows.filter(r => /\bOverdue\b/.test(r.innerText || '')).length;
      await store.set({ tasksOverdue: { n, more: t.all > t.shown, ts: Date.now() } });
    } finally {
      f.remove();
      counting = false;
      store.set({ tasksCountLock: 0 });
      if (again) { again = false; setTimeout(() => safeRefresh(true), 1000); }
    }
  }

  /* ---------- vigia da Entrada Leads ----------
     De minuto a minuto abre a Entrada Leads num iframe escondido (com o filtro das equipas), lê os leads
     e compara com os que já viu. Lead novo → notificação do Windows/Chrome (o background trata dela),
     mesmo que estejas noutro separador ou noutra aplicação. Só um separador do MiCRM faz isto de cada vez.
     O endereço com o filtro (…/leads?leadOwners=…) fica guardado depois da primeira vez. */
  const WATCH_EVERY = 60 * 1000;
  let watching = false;
  const teamsKey = () => teams.map(norm).sort().join('|');

  async function readLeads(f) {
    const d = f.contentDocument;
    // espera pela tabela (cabeçalho) e dá tempo às linhas; lista vazia também conta como lida
    const t = await waitFor(() => d.querySelector('[role="columnheader"]'), 15000);
    if (!t) return null;
    await waitFor(() => /\d+ - \d+ of \d+/.test(d.body.innerText || '') || d.querySelector('a[href^="/lead/"]'), 4000);
    await sleep(1200);
    const out = new Map();
    for (const r of [...d.querySelectorAll('[role="row"]')].filter(r => !r.querySelector('[role="columnheader"]'))) {
      const a = r.querySelector('a[href^="/lead/"]');
      if (!a) continue;
      const id = a.getAttribute('href').split('/')[2].split('?')[0];
      const cells = [...r.querySelectorAll('[role="cell"],[role="gridcell"]')].map(c => (c.innerText || '').replace(/\s+/g, ' ').trim());
      out.set(id, { id, name: (a.innerText || cells[1] || '').replace(/\s+/g, ' ').replace(/( -)+$/, '').trim(), campaign: cells[cells.length - 1] || '' });
    }
    return out;
  }

  async function watchLeads() {
    if (dead() || watching || !watchOn) return;
    const st = await store.get(['leadWatchLock', 'leadWatch']);
    if (Date.now() - (st.leadWatchLock || 0) < 50000) return; // outro separador tratou disto há pouco
    await store.set({ leadWatchLock: Date.now() });
    watching = true;
    const w = st.leadWatch && st.leadWatch.key === teamsKey() ? st.leadWatch : { key: teamsKey(), url: null, seen: null };
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-20000px;top:0;width:1400px;height:6000px;visibility:hidden;pointer-events:none;border:0';
    f.setAttribute('aria-hidden', 'true');
    f.src = w.url || '/leads?caWatch=1';
    document.body.appendChild(f);
    try {
      const nav = NAV.find(n => n.href === '/leads');
      const ready = await waitFor(() => { const d = f.contentDocument; return d && [...d.querySelectorAll('button')].some(b => nav.filter.test((b.innerText || '').trim())); }, 20000);
      if (!ready) return;
      if (!w.url) {
        if (!(await applyFilter(nav, f.contentDocument, true))) return;
        await sleep(800);
        const u = f.contentWindow.location;
        if (/leadOwners=/.test(u.search)) w.url = u.pathname + u.search.replace(/[?&]caWatch=1/, '');
      }
      const leads = await readLeads(f);
      if (!leads) return;
      if (!w.seen) { // primeira vez: memoriza o que já lá está, sem avisar
        w.seen = [...leads.keys()];
      } else {
        const seen = new Set(w.seen);
        const novos = [...leads.values()].filter(l => !seen.has(l.id));
        if (novos.length) try { chrome.runtime.sendMessage({ type: 'newLeads', leads: novos }, () => void chrome.runtime.lastError); } catch (_) {}
        // guarda os atuais + os últimos vistos (para um lead que saia e volte não avisar outra vez)
        w.seen = [...new Set([...leads.keys(), ...w.seen])].slice(0, 500);
      }
      await store.set({ leadWatch: w });
    } finally {
      f.remove();
      watching = false;
    }
  }

  /* ---------- separadores da barra de cima ---------- */
  const navLink = href => [...document.querySelectorAll(`a[href="${href}"]`)].find(a => a.querySelector('[data-navigation-tab="label"]'));

  function decorate() {
    for (const nav of NAV) {
      const a = navLink(nav.href);
      if (!a) continue;
      a.title = nav.title();
      const l0 = a.querySelector('[data-navigation-tab="label"]');
      if (l0) l0.style.whiteSpace = 'nowrap';
      if (a.dataset.caNav) continue;
      a.dataset.caNav = nav.href;
      const lbl = a.querySelector('[data-navigation-tab="label"]');
      if (lbl && !lbl.querySelector('[data-ca-nav-tag]')) {
        const tag = document.createElement('span'); tag.classList.add('ca-ui');
        tag.dataset.caNavTag = '1';
        tag.textContent = nav.tag;
        tag.style.cssText = 'color:#f47b20;white-space:nowrap';
        lbl.insertBefore(tag, lbl.firstChild);
      }
    }
  }

  // o clique deixa o CRM navegar normalmente; depois aplica o filtro
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[data-ca-nav]');
    if (!a) return;
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const nav = NAV.find(n => n.href === a.dataset.caNav);
    if (!nav) return;
    if (dead()) return;
    setTimeout(async () => {
      await waitFor(() => location.pathname.startsWith(nav.href), 5000);
      await applyFilter(nav);
      if (nav.href === '/tasks') setTimeout(() => safeRefresh(true), 1500);
    }, 50);
  }, true);

  // o iframe do contador não precisa dos separadores nem do contador
  if (window.top !== window) return;

  let timer = null;
  const safeRefresh = force => { if (!dead()) refreshCount(force).catch(() => {}); };
  obs = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; if (!dead()) { decorate(); paintCount(); } }, 300);
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  timers.push(setInterval(() => { if (!dead()) { decorate(); paintCount(); } }, 2000));
  decorate();
  setTimeout(() => safeRefresh(false), 8000);
  timers.push(setInterval(() => safeRefresh(false), 30 * 1000));
  // depois de gravar algo no CRM (registo de chamada, task…) reconta logo — o clique automático dos
  // botões NA / ligar em… também passa por aqui
  let soon = null;
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('button');
    if (!b || !/^(Save|Complete|Done|Mark as (done|complete))\b/i.test((b.innerText || '').trim())) return;
    clearTimeout(soon);
    soon = setTimeout(() => safeRefresh(true), 4000);
  }, true);
  const safeWatch = () => { if (!dead()) watchLeads().catch(() => { watching = false; }); };
  setTimeout(safeWatch, 5000);
  timers.push(setInterval(safeWatch, WATCH_EVERY));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) safeRefresh(false); });
})();
