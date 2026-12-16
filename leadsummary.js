/* Resumo do lead na própria ficha do MiCRM, no espaço livre por baixo das tasks
   ("All Open Tasks & Events"): chamadas (atendidas / NA), detalhe das atendidas (data, duração,
   outcome e nota), proposta enviada (pela fase do pipeline e pelo histórico), emails, notas,
   último contacto e há quanto tempo o lead entrou. Atualiza sozinho quando o histórico muda. */
(() => {
  if (window.top !== window) return;
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };
  const MONTHS = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
  function parseCrmDate(s) {
    const m = String(s || '').match(/(\d{1,2}) ([A-Za-z]+) (\d{4}) at (\d{1,2}):(\d{2}) (AM|PM)/i);
    if (!m || MONTHS[m[2].toLowerCase()] == null) return null;
    let h = +m[4] % 12; if (/pm/i.test(m[6])) h += 12;
    return new Date(+m[3], MONTHS[m[2].toLowerCase()], +m[1], h, +m[5]).getTime();
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const dd = ts => { const d = new Date(ts); return `${d.getDate()}/${d.getMonth() + 1}`; };
  const hm = ts => new Date(ts).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
  function ago(ts) {
    const a = new Date(ts); a.setHours(0, 0, 0, 0); const b = new Date(); b.setHours(0, 0, 0, 0);
    const n = Math.round((b - a) / 864e5);
    return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`;
  }
  const NA_CLOSE = 10; // chamadas NA seguidas com que o CRM fecha o lead
  const PROP_RE = /propost|proposal|quotation|\bquote\b|cota[cç][aã]o|or[cç]amento/i;

  // fases do pipeline já alcançadas (as alcançadas têm o mesmo estilo que a primeira, "New")
  function stages() {
    const els = [...document.querySelectorAll('[data-testid="lead-stage-container"] > div')];
    if (!els.length) return { current: '', quoted: false };
    const cls = e => (e.className || '').split(' ').filter(c => !/^(first|normal|last)$/.test(c)).join(' ');
    const done = cls(els[0]);
    const names = els.map(e => (e.innerText || '').trim());
    let cur = 0;
    els.forEach((e, i) => { if (cls(e) === done) cur = i; });
    const qi = names.findIndex(n => /^quoted$/i.test(n));
    return { current: names[cur], quoted: qi >= 0 && cur >= qi };
  }

  /* Cada cartão do histórico vira uma entrada { key, type, when, … }. O CRM só desenha os cartões
     que estão à vista, por isso as entradas acumulam-se por lead:
       • ao abrir a ficha, uma cópia escondida da página (iframe alto) percorre o histórico todo;
       • na página à vista, o que for aparecendo (ex.: a chamada que acabaste de gravar) junta-se. */
  const cache = new Map(); // leadId → { entries: Map, full: bool, scanning: bool }
  function parseCard(c) {
    const type = c.getAttribute('data-testid').replace(/-activity-card$/, '');
    const all = (c.innerText || '').replace(/\s+/g, ' ');
    const when = parseCrmDate(all);
    const body = c.querySelector('[data-testid="test-id-activity-item-wrapper"]');
    const lines = ((body || c).innerText || '').split('\n').map(s => s.trim()).filter(s => s && !/^\d{1,2}:\d{2}(:\d{2})?$/.test(s)); // sem os tempos do leitor de áudio
    const e = { type, when, proposal: PROP_RE.test(all), key: type + '|' + (when || '') + '|' + lines.slice(0, 2).join(' ').slice(0, 60) };
    if (/call/i.test(type)) {
      e.kind = 'call';
      const si = lines.findIndex(l => /^(not )?answered$/i.test(l));
      if (si < 0 || /missing call status/i.test(all)) { e.kind = 'other'; return e; } // chamada a decorrer / sem estado
      e.answered = !/^not/i.test(lines[si]);
      if (e.answered) {
        const rest = lines.slice(si + 1).filter(l => !/^\d{1,2} [A-Za-z]{3} \d{4}, \d{1,2}:\d{2} (AM|PM)$/.test(l)); // "logged a call" traz a data da chamada
        e.dur = rest[0] && /^(\d+h ?)?(\d+m ?)?\d+s$/.test(rest[0]) ? rest.shift() : '';
        e.outcome = rest.shift() || '';
        e.note = rest.join(' ').replace(/\bShow (more|less)\b/g, '').trim();
      }
    } else if (/email/i.test(type)) e.kind = 'email';
    else if (/note/i.test(type)) { e.kind = 'note'; e.note = lines.join(' ').replace(/\bShow (more|less)\b/g, '').trim(); }
    else if (/meeting|whats|sms/i.test(type)) e.kind = 'contact';
    else {
      e.kind = 'other'; // lifecycle, alterações de campos… não contam como contacto
      const lr = all.match(/Lost Reason\s*:\s*(.+?)(?=\s+[A-Z][a-zA-Z ]{2,30}\s*:|$)/);
      if (lr) e.lost = lr[1].trim();
    }
    return e;
  }
  function collect(doc, entries) {
    for (const c of doc.querySelectorAll('[data-testid$="-activity-card"]')) {
      const e = parseCard(c);
      const old = entries.get(e.key);
      // o mesmo cartão pode aparecer recortado ("Show more"): fica a versão com mais texto
      // e a chamada que estava "a decorrer" (sem estado) passa a contar quando o estado aparece
      if (!old || (e.kind === 'call' && old.kind !== 'call') || (e.note || '').length > (old.note || '').length) entries.set(e.key, e);
    }
  }

  // percorre o histórico todo numa cópia escondida da ficha
  async function fullScan(id, st) {
    st.scanning = true;
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-20000px;top:0;width:1400px;height:9000px;visibility:hidden;pointer-events:none;border:0';
    f.setAttribute('aria-hidden', 'true');
    f.src = '/lead/' + id + '?caSum=1';
    document.body.appendChild(f);
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    try {
      let d = null;
      for (let i = 0; i < 100; i++) { // até 20 s para a ficha carregar
        await sleep(200);
        d = f.contentDocument;
        if (d && (d.querySelector('[data-testid$="-activity-card"]') || /no activities yet/i.test(d.body && d.body.innerText || ''))) break;
      }
      if (!d) return;
      await sleep(800);
      collect(d, st.entries);
      const cards = () => [...d.querySelectorAll('[data-testid$="-activity-card"]')];
      const scroller = () => { let el = cards()[0]; while (el && el !== d.body) { if (/(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 5) return el; el = el.parentElement; } return null; };
      let sc = scroller(), same = 0, lastTop = -1;
      for (let i = 0; i < 300 && sc && same < 4; i++) {
        sc.scrollTop += Math.max(300, sc.clientHeight - 200);
        await sleep(350);
        collect(d, st.entries);
        sc = scroller() || sc;
        if (sc.scrollTop === lastTop) same++; else same = 0; // parou de descer (e de carregar mais)
        lastTop = sc.scrollTop;
      }
      st.full = true;
    } catch (_) {
    } finally {
      f.remove();
      st.scanning = false;
    }
  }

  function read(id) {
    let st = cache.get(id);
    if (!st) { st = { entries: new Map(), full: false, scanning: false }; cache.set(id, st); }
    collect(document, st.entries);
    if (!st.full && !st.scanning) fullScan(id, st).then(() => paint());
    const r = { calls: 0, answered: [], na: 0, emails: 0, notes: [], proposal: null, last: null, lost: null, total: st.entries.size, full: st.full, naStreak: 0, streakDone: false };
    const list = [...st.entries.values()].sort((a, b) => (b.when || 0) - (a.when || 0));
    for (const e of list) {
      if (e.proposal && e.when && (!r.proposal || e.when > r.proposal)) r.proposal = e.when;
      if (e.kind !== 'other' && e.when && (!r.last || e.when > r.last)) r.last = e.when;
      if (e.lost && !r.lost) r.lost = e;
      if (e.kind === 'call') {
        r.calls++;
        if (e.answered) { r.answered.push(e); r.streakDone = true; }
        else { r.na++; if (!r.streakDone) r.naStreak++; }
      }
      else if (e.kind === 'email') r.emails++;
      else if (e.kind === 'note' && e.note) r.notes.push(e);
    }
    return r;
  }

  /* Para o email de prospecção (worklist.js): quantas chamadas tinha o lead antes de "before"
     (início da visita à ficha). Espera que o histórico todo esteja lido; null se não deu. */
  window.CA = window.CA || {};
  window.CA.priorCalls = async (id, before, timeout = 15000) => {
    let st = cache.get(id);
    if (!st) { read(id); st = cache.get(id); }
    const t0 = Date.now();
    while (!st.full && Date.now() - t0 < timeout) {
      if (!st.scanning) fullScan(id, st);
      await new Promise(r => setTimeout(r, 300));
    }
    if (!st.full) return null;
    collect(document, st.entries);
    let n = 0;
    for (const e of st.entries.values()) if (/call/i.test(e.type) && (!e.when || e.when < before)) n++;
    return n;
  };

  // já se sabe (sem esperar) que o lead tem chamadas com data antes de "ts"?
  window.CA.knownOldCalls = (id, ts) => {
    const st = cache.get(id);
    if (!st) return false;
    for (const e of st.entries.values()) if (/call/i.test(e.type) && e.when && e.when < ts) return true;
    return false;
  };

  /* Chamada que acabaste de gravar = o cartão de chamada mais recente da ficha (das últimas 3 h).
     Espera até ter estado (durante a chamada o cartão aparece sem estado).
     → { status: 'na' | 'answered', when, firstTag: o CRM marcou "First call" } ou null */
  window.CA.lastCall = async (timeout = 12000) => {
    const t0 = Date.now();
    do {
      const calls = [...document.querySelectorAll('[data-testid$="-activity-card"]')]
        .map(c => ({ c, e: parseCard(c) }))
        .filter(x => /call/i.test(x.e.type) && x.e.when)
        .sort((a, b) => b.e.when - a.e.when);
      const top = calls[0];
      if (top && top.e.when > Date.now() - 3 * 3600e3 && top.e.kind === 'call')
        return { status: top.e.answered ? 'answered' : 'na', when: top.e.when, firstTag: /\bFirst call\b/i.test(top.c.innerText || '') };
      await new Promise(r => setTimeout(r, 300));
    } while (Date.now() - t0 < timeout);
    return null;
  };

  function leadIn() {
    const el = document.querySelector('[data-testid="lead_in_date"]');
    return el ? parseCrmDate(el.innerText || '') : null;
  }

  function html(id) {
    const r = read(id);
    const st = stages();
    const li = leadIn();
    const row = (label, val) => `<div style="all:initial;display:flex;gap:8px;font:12.5px/1.45 system-ui,sans-serif;color:#c9d1d9"><span style="all:initial;flex:0 0 92px;font:12.5px/1.45 system-ui,sans-serif;color:#8b949e">${label}</span><span style="all:initial;flex:1;font:12.5px/1.45 system-ui,sans-serif;color:#e6edf3">${val}</span></div>`;
    const out = [];
    const callTxt = r.calls
      ? `<b>${r.calls}</b> · <span style="color:#56d364">${r.answered.length} atendida${r.answered.length === 1 ? '' : 's'}</span> · <span style="color:#ff7b72">${r.na} NA</span>`
      : 'nenhuma ainda';
    out.push(row('Chamadas', callTxt));
    // NA seguidas desde a última chamada atendida: com 10 o CRM fecha o lead sozinho
    if (r.calls) {
      const n = r.naStreak, left = Math.max(0, NA_CLOSE - n);
      const tail = left === 0 ? 'o lead deve fechar' : left === 1 ? 'fecha na próxima NA' : `fecha após mais ${left} NA`;
      const txt = `${n} de ${NA_CLOSE} · ${tail}`;
      out.push(row('NA seguidas', n >= 7 ? `<span style="color:#ff7b72;font-weight:700">⚠ ${txt}</span>` : n >= 4 ? `<span style="color:#e3b341">${txt}</span>` : txt));
    }
    let prop;
    if (r.proposal) prop = `<span style="color:#e3b341;font-weight:700">Sim — ${dd(r.proposal)} (${ago(r.proposal)})</span>`;
    else if (st.quoted) prop = `<span style="color:#e3b341;font-weight:700">Sim</span> <span style="color:#8b949e">(fase ${esc(st.current)})</span>`;
    else prop = '<span style="color:#8b949e">Não</span>';
    out.push(row('Proposta', prop));
    if (st.current) out.push(row('Fase', esc(st.current)));
    if (r.emails) out.push(row('Emails', String(r.emails)));
    out.push(row('Último contacto', r.last ? `${dd(r.last)} às ${hm(r.last)} (${ago(r.last)})` : '—'));
    if (li) out.push(row('Lead entrou', `${dd(li)} (${ago(li)})`));
    if (r.lost) out.push(row('Já foi perdido', `<span style="color:#ff7b72">${dd(r.lost.when)}/${new Date(r.lost.when).getFullYear() % 100}</span> — ${esc(r.lost.lost.slice(0, 160))}`));

    const det = [];
    for (const a of r.answered.slice(0, 8)) {
      det.push(`<div style="all:initial;display:block;margin-top:6px;padding:6px 8px;border-left:3px solid #238636;background:#0d1117;border-radius:4px;font:12px/1.45 system-ui,sans-serif;color:#c9d1d9">
        <span style="all:initial;font:700 12px system-ui,sans-serif;color:#56d364">✓ ${a.when ? `${dd(a.when)} ${hm(a.when)}` : ''}${a.dur ? ' · ' + esc(a.dur) : ''}</span>
        ${a.outcome ? `<span style="all:initial;font:600 12px system-ui,sans-serif;color:#e6edf3"> · ${esc(a.outcome)}</span>` : ''}
        ${a.note ? `<div style="all:initial;display:block;margin-top:2px;font:12px/1.45 system-ui,sans-serif;color:#b1bac4;white-space:pre-wrap">${esc(a.note.slice(0, 400))}${a.note.length > 400 ? '…' : ''}</div>` : ''}
      </div>`);
    }
    if (r.answered.length > 8) det.push(`<div style="all:initial;display:block;margin-top:4px;font:12px system-ui,sans-serif;color:#8b949e">+ ${r.answered.length - 8} atendidas mais antigas</div>`);
    for (const n of r.notes.slice(0, 3)) {
      det.push(`<div style="all:initial;display:block;margin-top:6px;padding:6px 8px;border-left:3px solid #9e6a03;background:#0d1117;border-radius:4px;font:12px/1.45 system-ui,sans-serif;color:#b1bac4">
        <span style="all:initial;font:700 12px system-ui,sans-serif;color:#e3b341">📝 Nota ${n.when ? dd(n.when) : ''}</span>
        <div style="all:initial;display:block;margin-top:2px;font:12px/1.45 system-ui,sans-serif;color:#b1bac4;white-space:pre-wrap">${esc(n.note.slice(0, 300))}${n.note.length > 300 ? '…' : ''}</div></div>`);
    }
    const state = r.full ? '' : '<span style="all:initial;font:12px system-ui,sans-serif;color:#8b949e"> · a ler o histórico todo…</span>';
    return `<div style="all:initial;display:block;font:700 13px system-ui,sans-serif;color:#fff;margin-bottom:6px">🕘 Resumo do lead${state}</div>
      ${out.join('')}
      ${det.length ? `<div style="all:initial;display:block;margin-top:8px;font:700 12px system-ui,sans-serif;color:#8b949e">Atendidas e notas</div>${det.join('')}` : ''}`;
  }

  function paint() {
    const m = location.pathname.match(/^\/lead\/([0-9a-f-]{36})/i);
    if (!m) { const o = document.getElementById('ca-lead-summary'); if (o) o.remove(); return; }
    const pt = document.querySelector('[data-testid="popup-task"]');
    const list = pt && pt.children[2];
    if (!list) return;
    // espera pelo histórico (cartões ou "No activities yet")
    if (!document.querySelector('[data-testid$="-activity-card"]') && !/no activities yet/i.test(document.body.innerText || '')) return;
    let box = document.getElementById('ca-lead-summary');
    if (box && box.parentElement !== list) { box.remove(); box = null; }
    if (!box) {
      box = document.createElement('div'); box.classList.add('ca-ui');
      box.id = 'ca-lead-summary';
      box.style.cssText = 'all:initial;display:block;align-self:stretch;box-sizing:border-box;margin:10px 12px;padding:10px 12px;border-radius:10px;background:#161b22;border:1px solid #30363d;box-shadow:0 2px 12px rgba(0,0,0,.35)';
      list.appendChild(box);
    } else if (box !== list.lastElementChild) list.appendChild(box); // fica sempre por baixo das tasks
    const h = html(m[1]);
    if (box.dataset.h !== h) { box.dataset.h = h; box.innerHTML = h; }
    fit(box, pt);
  }

  /* O resumo nunca pode empurrar as tasks: fica com a altura que sobra até ao fundo da coluna
     (ou do ecrã) e, se for maior, tem scroll próprio. */
  function fit(box, pt) {
    let sc = box.parentElement, bottom = window.innerHeight;
    while (sc && sc !== document.body) {
      const oy = getComputedStyle(sc).overflowY;
      if (oy === 'auto' || oy === 'scroll' || oy === 'hidden') { bottom = Math.min(bottom, sc.getBoundingClientRect().bottom); break; }
      sc = sc.parentElement;
    }
    // se a coluna desceu por causa do resumo (contentor "overflow:hidden" à volta das tasks), volta ao topo
    for (let p = box.parentElement, i = 0; p && p !== document.body && i < 6; p = p.parentElement, i++) {
      if (p.scrollTop > 0 && getComputedStyle(p).overflowY === 'hidden') p.scrollTop = 0;
    }
    const top = box.getBoundingClientRect().top;
    const max = Math.max(140, Math.floor(bottom - top - 14));
    const want = max + 'px';
    if (box.style.maxHeight !== want) {
      box.style.maxHeight = want;
      box.style.overflowY = 'auto';
      box.style.scrollbarWidth = 'thin';
      box.style.scrollbarColor = '#30363d transparent';
    }
  }
  window.addEventListener('resize', () => { const b = document.getElementById('ca-lead-summary'); const pt = document.querySelector('[data-testid="popup-task"]'); if (b && pt) fit(b, pt); });

  let timer = null;
  const obs = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; if (!alive()) { obs.disconnect(); clearInterval(iv); return; } paint(); }, 500);
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  const iv = setInterval(() => { if (!alive()) { obs.disconnect(); clearInterval(iv); return; } paint(); }, 2000);
  paint();
})();
