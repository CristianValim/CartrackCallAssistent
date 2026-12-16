/* Leitura e escrita na ficha do lead do MiCRM (crm-pt.karooooo.com). */
(() => {
  const CA = (window.CA = window.CA || {});
  const norm = CA.norm;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // alguns data-testid repetem-se (ex.: market_potential no menu lateral); prefere o que tem o valor do campo
  const q = tid => {
    const all = [...document.querySelectorAll(`[data-testid="${CSS.escape(tid)}"]`)];
    return all.find(e => e.querySelector('[data-testid="field-info"]')) || all[0] || null;
  };
  const leaves = (root, re) => [...root.querySelectorAll('div,span,label,h1,h2,h3')]
    .filter(e => e.childElementCount === 0 && re.test((e.textContent || '').trim()));
  const alnum = s => norm(s).replace(/[^a-z0-9]/g, '');

  async function waitFor(fn, timeout = 3000, step = 100) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      try { const r = fn(); if (r) return r; } catch (_) {}
      await sleep(step);
    }
    return null;
  }

  function leadId() {
    const m = location.pathname.match(/\/lead\/([0-9a-f-]{36})/i);
    return m ? m[1] : null;
  }

  function fieldText(tid) {
    const row = q(tid);
    if (!row) return null;
    const fi = row.querySelector('[data-testid="field-info"]');
    const t = (fi ? fi.innerText || fi.textContent : '').trim();
    return t === '-' ? '' : t;
  }

  function readMetadata() {
    const out = {};
    const root = q('inline-content') || document.body;
    const h = leaves(root, /^metadata$/i)[0];
    if (!h) return out;
    let p = h, box = null;
    for (let i = 0; i < 7 && p; i++) {
      const sib = p.nextElementSibling;
      if (sib && [...sib.children].some(c => c.children.length === 2)) { box = sib; break; }
      p = p.parentElement;
    }
    if (!box) return out;
    for (const c of box.children) {
      if (!c.children.length) continue;
      const k = (c.children[0].textContent || '').trim();
      const v = c.children[1] ? (c.children[1].textContent || '').trim() : '';
      if (k) out[k] = v;
    }
    return out;
  }

  function leadName() {
    const tag = q('record-type-tag');
    if (tag) {
      // o nome do lead está num campo editável (input) ao lado da etiqueta "Lead"
      let p = tag.parentElement;
      for (let i = 0; i < 4 && p; i++) {
        const inp = p.querySelector('input');
        if (inp && inp.value.trim()) return inp.value.trim();
        p = p.parentElement;
      }
      p = tag.parentElement;
      for (let i = 0; i < 4 && p; i++) {
        const t = leaves(p, /\S/).map(e => e.textContent.trim())
          .filter(x => !/^lead$/i.test(x) && x.length > 1);
        if (t.length) return t[0];
        p = p.parentElement;
      }
    }
    const c = q('contact-name');
    const t = c ? c.textContent.trim() : '';
    return t === '-' ? '' : t;
  }

  function leadTypeTrigger() {
    return leaves(document.body, /^(unknown \(select lead type\)|individual|corporate)$/i)
      .find(e => !e.closest('li'));
  }

  function currentLeadType() {
    const t = leadTypeTrigger();
    if (!t) return '';
    return /unknown/i.test(t.textContent) ? '' : t.textContent.trim();
  }

  // telemóvel do cartão de contacto (formato internacional, só dígitos)
  function readPhone() {
    const cards = [...document.querySelectorAll('[data-testid^="card-contact-"]')];
    const txt = cards.map(c => c.innerText || c.textContent).join('\n');
    const all = [...txt.matchAll(/(\(?\+\s*(\d{2,3})\s*\)?)?[\s.-]*((?:\d[\s.-]?){9})/g)];
    let best = null;
    for (const m of all) {
      const num = m[3].replace(/\D/g, '');
      const cc = (m[2] || '351');
      const cand = { full: cc + num, mobile: cc === '351' ? /^9/.test(num) : true, raw: m[0].trim() };
      if (!best || (cand.mobile && !best.mobile)) best = cand;
    }
    return best ? { number: best.full, mobile: best.mobile, raw: best.raw } : null;
  }

  // últimas atividades (chamadas, emails, notas) — usadas pela IA para personalizar o pitch
  function readActivities() {
    return [...document.querySelectorAll('[data-testid="test-id-activity-item-wrapper"]')].slice(0, 6)
      .map(e => (e.innerText || e.textContent || '').replace(/\bShow more\b/g, '').replace(/\s+/g, ' ').trim().slice(0, 700))
      .filter(Boolean);
  }

  // resumo do histórico (cartões do "All Activity" que já estão carregados)
  const MONTHS = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
  function parseCrmDate(s) {
    const m = String(s || '').match(/(\d{1,2}) ([A-Za-z]+) (\d{4}) at (\d{1,2}):(\d{2}) (AM|PM)/i);
    if (!m || MONTHS[m[2].toLowerCase()] == null) return null;
    let h = +m[4] % 12; if (/pm/i.test(m[6])) h += 12;
    return new Date(+m[3], MONTHS[m[2].toLowerCase()], +m[1], h, +m[5]).getTime();
  }
  function readHistory() {
    // cada atividade é um cartão "<tipo>-activity-card" (live-call, email, note…) com o cabeçalho e a data
    const items = [...document.querySelectorAll('[data-testid$="-activity-card"]')];
    const h = { calls: 0, answered: 0, na: 0, emails: 0, notes: 0, proposal: null, last: null, lastCall: null, total: items.length };
    for (const it of items) {
      const type = it.getAttribute('data-testid').replace(/-activity-card$/, '');
      const txt = (it.innerText || '').replace(/\s+/g, ' ');
      const when = parseCrmDate(txt);
      if (/call/i.test(type) || /logged a (live )?call/i.test(txt)) {
        h.calls++;
        if (/\bNot answered\b/i.test(txt)) h.na++; else if (/\bAnswered\b/i.test(txt)) h.answered++;
        if (when && (!h.lastCall || when > h.lastCall)) h.lastCall = when;
      } else if (/email/i.test(type)) h.emails++;
      else if (/note/i.test(type)) h.notes++;
      if (/propost|proposal|quotation|\bquote\b|cota[cç][aã]o|or[cç]amento/i.test(txt) && when && (!h.proposal || when > h.proposal)) h.proposal = when;
      if (when && (!h.last || when > h.last)) h.last = when;
    }
    return h;
  }

  function readAll() {
    return {
      id: leadId(),
      name: leadName(),
      source: fieldText('lead_source') || '',
      campaign: fieldText('lead_campaign') || '',
      leadIn: fieldText('lead_in_date') || '',
      lastActivity: fieldText('last_activity') || '',
      leadType: currentLeadType(),
      distrito: fieldText('distrito') || '',
      concorrencia: fieldText('concorrência') || '',
      company: fieldText('company_name') || '',
      industry: fieldText('industry') || '',
      registration: fieldText('registration_number') || '',
      website: fieldText('website') || '',
      marketPotential: fieldText('market_potential') || '',
      meta: readMetadata(),
      phone: readPhone(),
      contact: (() => { const c = q('contact-name'); const t = c ? c.textContent.trim() : ''; return t === '-' ? '' : t; })(),
      activities: readActivities(),
      history: readHistory(),
      overdue: leaves(document.body, /^overdue$/i).length > 0,
      noActivity: leaves(document.body, /^no activities yet$/i).length > 0
    };
  }

  function waitForLead() {
    return waitFor(() => q('lead-details') && q('lead_campaign'), 15000, 200);
  }

  /* ---------- escrita ---------- */

  function setNative(el, value) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function findEditor(label) {
    const re = new RegExp('^' + escRe(label) + '\\s*:?$', 'i');
    for (const l of leaves(document.body, re)) {
      if (l.closest('[data-testid="field-info"]')) continue;
      let p = l.parentElement;
      for (let i = 0; i < 6 && p; i++) {
        const inputs = p.querySelectorAll('textarea, input[role="combobox"], input[type="text"]');
        if (inputs.length > 1) break;
        const btns = [...p.querySelectorAll('button')].filter(b => b.getAttribute('data-testid') !== 'hover_edit_btn');
        if (inputs.length === 1 && btns.length >= 2) {
          return { box: p, input: inputs[0], save: btns[btns.length - 2], cancel: btns[btns.length - 1] };
        }
        p = p.parentElement;
      }
    }
    return null;
  }

  async function openEditor(tid, label) {
    let ed = findEditor(label);
    if (ed) return ed;
    const row = q(tid);
    if (!row) throw new Error('campo não encontrado na ficha');
    row.scrollIntoView({ block: 'center' });
    await sleep(150);
    const targets = [row, row.parentElement].filter(Boolean);
    for (const el of targets)
      for (const t of ['pointerover', 'mouseover', 'mouseenter', 'mousemove'])
        el.dispatchEvent(new MouseEvent(t, { bubbles: true }));
    const btn = await waitFor(() => {
      for (const el of targets) { const b = el.querySelector('[data-testid="hover_edit_btn"]'); if (b) return b; }
      return null;
    }, 1500);
    if (!btn) throw new Error('não apareceu o botão Edit');
    btn.click();
    ed = await waitFor(() => findEditor(label), 3000);
    if (!ed) throw new Error('o editor do campo não abriu');
    return ed;
  }

  async function commit(ed, tid) {
    await sleep(200);
    if (document.contains(ed.save)) {
      if (ed.save.disabled) await sleep(400);
      if (!ed.save.disabled) ed.save.click();
    }
    await waitFor(() => q(tid), 4000);
    await sleep(500);
  }

  async function cancel(ed) {
    if (ed && document.contains(ed.cancel)) ed.cancel.click();
    await sleep(250);
  }

  async function writeText(tid, label, value, overwrite) {
    const cur = fieldText(tid);
    if (cur === null) return { ok: false, msg: 'campo não encontrado' };
    if (cur && !overwrite) return { ok: true, skipped: true, msg: 'já tinha valor — não substituí' };
    let ed;
    try {
      ed = await openEditor(tid, label);
      ed.input.focus();
      setNative(ed.input, value);
      await commit(ed, tid);
      const now = fieldText(tid) || '';
      if (alnum(now).startsWith(alnum(value).slice(0, 15))) return { ok: true, msg: 'gravado' };
      return { ok: false, msg: 'não confirmei a gravação — verifica o campo' };
    } catch (e) {
      await cancel(ed);
      return { ok: false, msg: e.message };
    }
  }

  async function pickOption(ed, value) {
    const cb = ed.input;
    const ctl = cb.closest('[class*="-control"]') || cb.parentElement;
    ctl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    cb.focus();
    setNative(cb, value);
    const want = norm(value);
    const opt = await waitFor(() => {
      const os = [...document.querySelectorAll('[id*="react-select"][id*="-option-"]')];
      return os.find(o => norm(o.textContent) === want) ||
        os.find(o => norm(o.textContent).startsWith(want)) ||
        os.find(o => norm(o.textContent).includes(want));
    }, 2500);
    if (!opt) return false;
    opt.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    opt.click();
    await sleep(300);
    return true;
  }

  async function writeSelect(tid, label, value, overwrite) {
    const cur = fieldText(tid);
    if (cur === null) return { ok: false, msg: 'campo não encontrado' };
    if (norm(cur) === norm(value)) return { ok: true, skipped: true, msg: 'já estava assim' };
    if (cur && !overwrite) return { ok: true, skipped: true, msg: 'já tinha valor — não substituí' };
    let ed;
    try {
      ed = await openEditor(tid, label);
      if (!(await pickOption(ed, value))) {
        await cancel(ed);
        return { ok: false, msg: `"${value}" não existe na lista do CRM` };
      }
      await commit(ed, tid);
      const now = fieldText(tid) || '';
      if (now && (norm(now).includes(norm(value)) || norm(value).includes(norm(now)))) return { ok: true, msg: 'gravado' };
      return { ok: false, msg: 'não confirmei a gravação — verifica o campo' };
    } catch (e) {
      await cancel(ed);
      return { ok: false, msg: e.message };
    }
  }

  async function writeDate(tid, label, iso, overwrite) {
    const [y, m, d] = iso.split('-');
    const value = `${d}/${m}/${y}`;
    const cur = fieldText(tid);
    if (cur === null) return { ok: false, msg: 'campo não encontrado' };
    if (cur && !overwrite) return { ok: true, skipped: true, msg: 'já tinha valor — não substituí' };
    let ed;
    try {
      ed = await openEditor(tid, label);
      ed.input.focus();
      setNative(ed.input, value);
      ed.input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await commit(ed, tid);
      const now = fieldText(tid) || '';
      if (now) return { ok: true, msg: 'gravado (' + now + ')' };
      return { ok: false, msg: `não aceitou ${value} — preenche à mão` };
    } catch (e) {
      await cancel(ed);
      return { ok: false, msg: e.message };
    }
  }

  async function setLeadType(kind, overwrite) {
    const trg = leadTypeTrigger();
    if (!trg) return { ok: false, msg: 'não encontrei o seletor de tipo' };
    if (norm(trg.textContent) === norm(kind)) return { ok: true, skipped: true, msg: 'já estava' };
    if (!/unknown/i.test(trg.textContent) && !overwrite) return { ok: true, skipped: true, msg: 'já tinha tipo — não substituí' };
    trg.click();
    const li = await waitFor(() => [...document.querySelectorAll('li')].find(l => norm(l.textContent) === norm(kind)), 2000);
    if (!li) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return { ok: false, msg: 'a lista de tipos não abriu' };
    }
    (leaves(li, /\S/)[0] || li).click();
    await sleep(1000);
    const t = leadTypeTrigger();
    if (t && norm(t.textContent) === norm(kind)) return { ok: true, msg: 'gravado' };
    return { ok: false, msg: 'não confirmei — verifica o tipo no topo da ficha' };
  }

  CA.crm = { setNative, readHistory, parseCrmDate, leadId, leadName, readAll, waitForLead, waitFor, sleep, fieldText, writeText, writeSelect, writeDate, setLeadType };
})();
