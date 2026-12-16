/* Registo de chamada do MiCRM ("New Call Log", aberto ao ligar pelo MicroSIP).
   Acrescenta à janela os botões:
     • NA                → Call status "Not Answered" + outcome "Unattended / Did not respond" + nota "NA" + Save
     • NA – WPP enviado  → o mesmo com a nota "NA - WPP enviado" e abre o WhatsApp Web com a mensagem pronta
     • Atendeu – ligar em: 15 min · 30 min · 1 h · 2 h · 3 h · Amanhã · x h → Call status "Answered" + outcome "Busy / Call back later" + call back + Save
   Disposição: "Atendeu – ligar em:" de ponta a ponta por cima da nota; por baixo os dois NA, metade cada. */
(() => {
  const CA = window.CA;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const MARK = 'caCallLog';
  const DEF = { naOutcome: 'Unattended / Did not respond', naNote: 'NA', naWppNote: 'NA - WPP enviado', cbAm: 10, cbPm: 14, cbOn: true, laterOutcome: 'Busy / Call back later', laterNote: 'Ocupado, pediu para ligar mais tarde' };
  let cfg = Object.assign({}, DEF);
  chrome.storage.local.get('settings', v => applySettings(v.settings));
  chrome.storage.onChanged.addListener(ch => { if (ch.settings) applySettings(ch.settings.newValue); });
  function applySettings(s) {
    s = s || {};
    cfg = {
      naOutcome: s.naOutcome || DEF.naOutcome,
      naNote: s.naNote || DEF.naNote,
      naWppNote: s.naWppNote || DEF.naWppNote,
      laterOutcome: s.laterOutcome || DEF.laterOutcome,
      laterNote: s.laterNote || DEF.laterNote,
      cbAm: Number.isFinite(+s.cbAm) && s.cbAm !== '' && s.cbAm != null ? +s.cbAm : DEF.cbAm,
      cbPm: Number.isFinite(+s.cbPm) && s.cbPm !== '' && s.cbPm != null ? +s.cbPm : DEF.cbPm,
      cbOn: s.cbOn !== false,
      wppMode: s.wppMode === 'web' ? 'web' : 'app',
      wpp: s.wpp,
      nome: s.nome
    };
  }

  async function waitFor(fn, timeout = 3000, step = 100) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) { try { const r = fn(); if (r) return r; } catch (_) {} await sleep(step); }
    return null;
  }
  const btnByText = (root, re) => [...root.querySelectorAll('button')].find(b => re.test((b.innerText || b.textContent || '').trim()));
  const leafByText = (root, re) => [...root.querySelectorAll('div,span,p')].find(e => e.childElementCount === 0 && re.test((e.textContent || '').trim()));

  /* ---------- WhatsApp: monta a mensagem a partir dos modelos das Opções ---------- */
  function wppFallback() {
    const info = CA.crm.readAll();
    if (!info.phone) return null;
    const cls = CA.classify(info);
    const list = (cfg.wpp && cfg.wpp.length) ? cfg.wpp : CA.WPP;
    const t = list[CA.pickWpp(list, info, cls)] || list[0];
    const prof = CA.DEFAULT_PROFILES[cls.profileId] || CA.DEFAULT_PROFILES.p_empresa || {};
    const h = new Date().getHours();
    const nome = cls.prospect ? '[nome]' : ((info.name || '').trim().split(/\s+/)[0] || '[nome]');
    const zona = info.distrito ? ` da zona de ${info.distrito}` : '';
    const text = String(t.texto || '')
      .replace(/\{(alvo|objetivo)\}/g, (m, k) => prof[k] || '')
      .replace(/\{zona\}/g, zona)
      .replace(/\{saudacao\}/g, h < 13 ? 'Bom dia' : h < 20 ? 'Boa tarde' : 'Boa noite')
      .replace(/\{nome\}/g, nome)
      .replace(/\{empresa\}/g, info.company || info.name || '')
      .replace(/\{campanha\}/g, () => CA.campaignInfo(info).label)
      .replace(/\{comercial\}/g, (cfg.nome || 'Cristian Silva'));
    return { number: info.phone.number, text };
  }
  function openWhatsApp() {
    const w = wppFallback();
    if (!w) return false;
    const q = `phone=${w.number}&text=${encodeURIComponent(w.text || '')}`;
    if (cfg.wppMode === 'web') window.open(`https://web.whatsapp.com/send?${q}`, '_blank');
    else { const a = document.createElement('a'); a.href = `whatsapp://send?${q}`; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); }
    return true;
  }

  /* ---------- call back: manhã → 14h do mesmo dia; a partir das 14h → próximo dia útil às 10h ---------- */
  function easter(y) { // algoritmo de Meeus/Jones/Butcher
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25),
      g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4,
      l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451),
      mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(y, mo - 1, da);
  }
  function isHoliday(d) { // feriados nacionais de Portugal
    const md = `${d.getMonth() + 1}-${d.getDate()}`;
    if (['1-1', '4-25', '5-1', '6-10', '8-15', '10-5', '11-1', '12-1', '12-8', '12-25'].includes(md)) return true;
    const e = easter(d.getFullYear());
    const off = n => { const x = new Date(e); x.setDate(x.getDate() + n); return x; };
    return [off(-2), off(60)].some(x => x.getMonth() === d.getMonth() && x.getDate() === d.getDate()); // Sexta-feira Santa, Corpo de Deus
  }
  const isBiz = d => d.getDay() !== 0 && d.getDay() !== 6 && !isHoliday(d);
  function nextCallback(now = new Date()) {
    const at = (d, h) => { const x = new Date(d); x.setHours(h, 0, 0, 0); return x; };
    if (isBiz(now) && now.getHours() < cfg.cbPm) return at(now, cfg.cbPm);
    const d = new Date(now);
    do { d.setDate(d.getDate() + 1); } while (!isBiz(d));
    return at(d, cfg.cbAm);
  }
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const timeLabel = d => `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
  const crmLabel = d => `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}, ${timeLabel(d)}`;
  const DATE_RE = /^\d{1,2} [A-Za-z]{3} \d{4}, \d{1,2}:\d{2} (AM|PM)$/;

  function callbackRow(root) {
    const lab = leafByText(root, /^Schedule a call back$/i);
    let p = lab;
    for (let i = 0; i < 6 && p && p !== root; i++) {
      if ([...p.querySelectorAll('div,span')].some(e => e.childElementCount === 0 && DATE_RE.test((e.textContent || '').trim()))) return p;
      p = p.parentElement;
    }
    return null;
  }

  async function setCallback(root, when) {
    const row = callbackRow(root);
    if (!row) throw new Error('não encontrei o "Schedule a call back"');
    const tog = row.querySelector('input[type="checkbox"]');
    if (tog && !tog.checked) { (tog.closest('label') || tog.parentElement).click(); await sleep(300); }
    const want = crmLabel(when);
    const dateEl = () => [...row.querySelectorAll('div,span')].filter(e => e.childElementCount === 0 && DATE_RE.test((e.textContent || '').trim())).pop();
    if (!dateEl()) throw new Error('não encontrei a data do call back');
    if (dateEl().textContent.trim() === want) return want;
    dateEl().click();
    if (!(await waitFor(() => document.querySelector('.react-datepicker__month'), 2500))) throw new Error('o calendário do call back não abriu');

    // mês
    const ym = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}`;
    for (let i = 0; i < 4; i++) {
      const m = document.querySelector('.react-datepicker__month');
      const cur = ((m && m.getAttribute('aria-label')) || '').match(/\d{4}-\d{2}/);
      if (!cur || cur[0] === ym) break;
      if (cur[0] > ym) break;
      const nx = document.querySelector('.react-datepicker__navigation--next');
      if (!nx) break;
      nx.click(); await sleep(250);
    }
    // dia
    const day = document.querySelector(`.react-datepicker__day--${String(when.getDate()).padStart(3, '0')}:not(.react-datepicker__day--outside-month)`);
    if (!day || /--disabled/.test(day.className)) throw new Error(`não consegui escolher o dia ${when.getDate()}`);
    day.click(); await sleep(300);
    // hora
    const ti = document.querySelector('[data-testid="time-input"]');
    if (!ti) throw new Error('não encontrei o campo da hora');
    const tl = timeLabel(when);
    ti.click(); ti.focus();
    const li = await waitFor(() => [...document.querySelectorAll('li')].find(l => (l.textContent || '').trim() === tl), 2000);
    if (li) { li.click(); await sleep(300); }
    else { CA.crm.setNative(ti, tl); ti.dispatchEvent(new Event('blur', { bubbles: true })); await sleep(300); }
    // aplicar
    const ap = await waitFor(() => [...document.querySelectorAll('button')].find(b => (b.innerText || '').trim() === 'Apply'), 1500);
    if (!ap) throw new Error('não encontrei o botão Apply do calendário');
    ap.click();
    const ok = await waitFor(() => dateEl() && dateEl().textContent.trim() === want, 2500);
    if (!ok) throw new Error(`o call back não ficou em ${want} — corrige à mão antes de gravar`);
    return want;
  }

  const naOpts = note => ({ statusBtn: 'Not Answered', outcome: cfg.naOutcome, note, keepNote: false, when: cfg.cbOn ? nextCallback() : null });
  // arredonda para cima aos 5 min (17:02 + 15 min → 17:20)
  const ceil5 = d => { const x = new Date(d); x.setSeconds(0, 0); x.setMinutes(Math.ceil(x.getMinutes() / 5) * 5); return x; };
  // próximo dia útil à hora da manhã das Opções (por defeito 10h)
  function nextBizMorning(now = new Date()) {
    const n = new Date(now);
    do { n.setDate(n.getDate() + 1); } while (!isBiz(n));
    n.setHours(cfg.cbAm, 0, 0, 0);
    return n;
  }

  /* ---------- janela "New Call Log" ---------- */
  function callLogRoot(ta) {
    let p = ta.parentElement;
    for (let i = 0; i < 16 && p && p !== document.body; i++) {
      const t = p.innerText || '';
      if (/Call status/i.test(t) && btnByText(p, /^Save\b/i)) return p;
      p = p.parentElement;
    }
    return null;
  }

  // opts: { statusBtn: 'Not Answered' | 'Answered', outcome, note, keepNote, when: Date|null }
  async function logCall(root, opts, status) {
    const say = (m, err) => { status.textContent = m; status.style.color = err ? '#ff9d9d' : '#cfd3db'; };
    const noteText = opts.note;
    try {
      // 1. Call status
      const sb = btnByText(root, new RegExp('^' + opts.statusBtn + '$', 'i'));
      if (sb) { sb.click(); await sleep(300); }
      else throw new Error(`não encontrei o botão "${opts.statusBtn}" — escolhe-o à mão`);

      // 2. Outcome
      const want = opts.outcome;
      if (!(root.innerText || '').includes(want)) {
        const trig = await waitFor(() => leafByText(root, /^Select an outcome$/i), 2500);
        if (!trig) throw new Error('não apareceu a lista de outcome');
        trig.click();
        const li = await waitFor(() => [...document.querySelectorAll('li')].find(l => (l.textContent || '').trim().toLowerCase() === want.toLowerCase()), 2500);
        if (!li) throw new Error(`o outcome "${want}" não existe na lista`);
        li.click();
        await sleep(300);
        if (!(root.innerText || '').includes(want)) throw new Error('o outcome não ficou escolhido');
      }

      // 3. Nota (keepNote: se já escreveste uma nota, fica a tua)
      const ta = root.querySelector('textarea[name="note"]') || root.querySelector('textarea');
      if (ta && noteText) {
        const cur = ta.value.trim();
        const val = opts.keepNote ? (cur || noteText) : (cur && cur !== noteText ? `${noteText}\n${cur}` : noteText);
        CA.crm.setNative(ta, val);
        await sleep(200);
      }

      // 4. Call back
      let cbTxt = '';
      const when = opts.when;
      if (when) { say('A marcar o call back…'); cbTxt = await setCallback(root, when); }

      // 5. Save (volta a confirmar o call back, caso o CRM o tenha mudado)
      if (cbTxt) {
        await sleep(400);
        const row = callbackRow(root);
        const cur = row && [...row.querySelectorAll('div,span')].filter(e => e.childElementCount === 0 && DATE_RE.test((e.textContent || '').trim())).pop();
        if (!cur || cur.textContent.trim() !== cbTxt) { say('O CRM mudou o call back — a corrigir…'); cbTxt = await setCallback(root, when); }
      }
      const save = btnByText(root, /^Save\b/i);
      if (!save || save.disabled) throw new Error('o botão Save não está disponível');
      save.click();
      say('A gravar…');
      const closed = await waitFor(() => !document.contains(root) || !root.offsetParent || !btnByText(root, /^Save\b/i), 5000);
      if (!closed) throw new Error('o CRM não fechou a janela — confirma se ficou gravado');
      toastPage(`Gravado: ${opts.outcome}${cbTxt ? ' · call back ' + cbTxt : ''}`);
      return true;
    } catch (e) {
      say('✗ ' + e.message, true);
      return false;
    }
  }

  function toastPage(msg) {
    const t = document.createElement('div'); t.classList.add('ca-ui');
    t.textContent = msg;
    t.style.cssText = 'all:initial;position:fixed;right:24px;bottom:24px;z-index:2147483647;background:#1f8f4e;color:#fff;padding:10px 16px;border-radius:8px;font:600 13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4)';
    document.body.appendChild(t); setTimeout(() => t.remove(), 4000);
  }

  const hover = (el, on, off) => {
    el.addEventListener('mouseenter', () => { el.style.background = on; });
    el.addEventListener('mouseleave', () => { el.style.background = off; });
  };

  function addCallLogBar(ta, root) {
    root.dataset[MARK] = '1';
    ta.dataset[MARK] = '1';
    const bar = document.createElement('div'); bar.classList.add('ca-ui');
    bar.style.cssText = 'all:initial;display:flex;flex-direction:column;gap:8px;width:100%;box-sizing:border-box;margin:4px 0 10px;font:600 13px system-ui,sans-serif';
    const cbInfo = () => cfg.cbOn ? ' · call back ' + crmLabel(nextCallback()) : '';

    // 1.ª linha: "Atendeu, ocupado – ligar em:" de ponta a ponta
    const later = document.createElement('div'); later.classList.add('ca-ui');
    later.style.cssText = 'all:initial;display:flex;flex-wrap:wrap;align-items:center;gap:5px;width:100%;box-sizing:border-box;padding:7px 8px 8px;border-radius:8px;background:#1a202b;border:1px solid #2c3647;font:700 12.5px system-ui,sans-serif;color:#9fb0c9';
    later.title = 'Atendeu: Answered + "' + cfg.laterOutcome + '" + call back e grava (mantém a tua nota)';
    const lab = document.createElement('span'); lab.classList.add('ca-ui');
    lab.textContent = 'Atendeu, ocupado – ligar em:';
    lab.style.cssText = 'all:initial;flex:0 0 100%;margin:0 0 2px 2px;font:600 12px system-ui,sans-serif;color:#8d9bb2;white-space:nowrap';
    later.appendChild(lab);
    const chipCss = 'all:initial;flex:1 1 0;min-width:0;box-sizing:border-box;padding:7px 4px;border-radius:6px;background:#243047;border:1px solid #34445f;color:#d3defa;font:700 12px system-ui,sans-serif;cursor:pointer;text-align:center;white-space:nowrap';
    const laterBtns = [];
    const chip = (label, whenFn) => {
      const b = document.createElement('button'); b.classList.add('ca-ui');
      b.type = 'button'; b.textContent = label; b.style.cssText = chipCss; hover(b, '#2f3f5e', '#243047');
      b.addEventListener('mouseenter', () => { const d = whenFn(); b.title = 'Call back ' + crmLabel(d); });
      b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); logLater(whenFn()); });
      later.appendChild(b); laterBtns.push(b); return b;
    };
    const inMin = m => () => ceil5(new Date(Date.now() + m * 60000));
    chip('15 min', inMin(15));
    chip('30 min', inMin(30));
    chip('1 h', inMin(60));
    chip('2 h', inMin(120));
    chip('3 h', inMin(180));
    chip('Amanhã', () => nextBizMorning());
    // "x horas" à escolha
    const hrs = document.createElement('input'); hrs.classList.add('ca-ui');
    hrs.type = 'number'; hrs.min = '0.25'; hrs.step = '0.5'; hrs.placeholder = 'x';
    hrs.title = 'Daqui a quantas horas (ex.: 4 ou 1.5)';
    hrs.style.cssText = 'all:initial;flex:0 0 40px;width:40px;box-sizing:border-box;padding:6px 4px;border-radius:6px;border:1px solid #34445f;background:#141924;color:#e7ecf5;font:12px system-ui,sans-serif;text-align:center;color-scheme:dark';
    hrs.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); bHrs.click(); } });
    later.appendChild(hrs);
    const bHrs = document.createElement('button'); bHrs.classList.add('ca-ui');
    bHrs.type = 'button'; bHrs.textContent = 'h ✓'; hover(bHrs, '#2f3f5e', '#243047'); bHrs.style.cssText = chipCss.replace('flex:1 1 0', 'flex:0 0 auto').replace('padding:7px 4px', 'padding:7px 9px'); bHrs.title = 'Ligar daqui a x horas';
    bHrs.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();
      const h = parseFloat(String(hrs.value).replace(',', '.'));
      if (!(h > 0) || h > 24 * 14) { status.textContent = 'Escreve quantas horas (ex.: 4 ou 1.5)'; status.style.color = '#ff9d9d'; hrs.focus(); return; }
      logLater(ceil5(new Date(Date.now() + h * 3600e3)));
    });
    later.appendChild(bHrs); laterBtns.push(bHrs);
    bar.appendChild(later);

    // 2.ª linha: NA | NA – WPP enviado (metade cada)
    const naRow = document.createElement('div'); naRow.classList.add('ca-ui');
    naRow.style.cssText = 'all:initial;display:flex;gap:8px;width:100%';
    const mk = (label, [bg, bd, fg, hv], title) => {
      const b = document.createElement('button'); b.classList.add('ca-ui');
      b.type = 'button'; b.textContent = label; b.title = title;
      b.style.cssText = `all:initial;flex:1 1 0;box-sizing:border-box;padding:10px 12px;border-radius:7px;background:${bg};border:1px solid ${bd};color:${fg};font:700 13.5px system-ui,sans-serif;cursor:pointer;text-align:center`;
      hover(b, hv, bg);
      naRow.appendChild(b); return b;
    };
    const bNA = mk('NA', ['#33191b', '#5c2629', '#ff9a9a', '#43201f'], 'Não atendeu: Not Answered + ' + cfg.naOutcome + ' + nota "' + cfg.naNote + '"' + cbInfo() + ' e grava');
    const bWpp = mk('NA – WPP enviado', ['#142a1d', '#22503a', '#7fdca6', '#1a3826'], 'Não atendeu: grava com a nota "' + cfg.naWppNote + '" e abre o WhatsApp com a mensagem');
    bar.appendChild(naRow);

    const status = document.createElement('span'); status.classList.add('ca-ui');
    status.style.cssText = 'all:initial;font:12px system-ui,sans-serif;color:#8d9bb2';
    bar.appendChild(status);
    if (cfg.cbOn) { status.textContent = 'Call back NA: ' + crmLabel(nextCallback()); }

    const lock = on => [bNA, bWpp, ...laterBtns].forEach(b => { b.style.opacity = on ? '.5' : '1'; b.style.pointerEvents = on ? 'none' : 'auto'; });
    bNA.addEventListener('click', async e => {
      e.preventDefault(); e.stopPropagation(); lock(true);
      if (!(await logCall(root, naOpts(cfg.naNote), status))) lock(false);
    });
    bWpp.addEventListener('click', async e => {
      e.preventDefault(); e.stopPropagation(); lock(true);
      // abre já o WhatsApp (o browser só deixa abrir separadores logo a seguir ao clique)
      const opened = openWhatsApp();
      const ok = await logCall(root, naOpts(cfg.naWppNote), status);
      if (!ok) lock(false);
      if (!opened) { status.textContent = (status.textContent ? status.textContent + ' · ' : '') + 'sem telemóvel na ficha para o WhatsApp'; status.style.color = '#ff9d9d'; }
    });
    async function logLater(d) {
      if (!d || isNaN(d)) return;
      lock(true);
      const hh = d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
      const dia = d.toDateString() === new Date().toDateString() ? 'hoje' : d.toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'numeric' });
      const ok = await logCall(root, { statusBtn: 'Answered', outcome: cfg.laterOutcome, note: `${cfg.laterNote} — ${dia} às ${hh}`, keepNote: true, when: d }, status);
      if (!ok) lock(false);
    }
    ta.parentElement.insertBefore(bar, ta);
  }

  function scan() {
    if (!CA.crm.leadId()) return;
    for (const el of document.querySelectorAll('textarea')) {
      if (el.dataset[MARK]) continue;
      if (el.closest('[data-testid="inline-content"]')) continue; // campos da ficha
      const root = callLogRoot(el);
      if (!root) continue; // na live call o "Call status" só aparece depois: volta a ver no próximo scan
      if (!root.dataset[MARK]) addCallLogBar(el, root); else el.dataset[MARK] = '1';
    }
  }

  let timer = null;
  const __obs = new MutationObserver(() => {
    if (!window.CA.alive()) { __obs.disconnect(); clearInterval(__iv); return; }
    if (timer) return;
    timer = setTimeout(() => { timer = null; scan(); }, 300);
  });
  __obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  const __iv = setInterval(() => { if (!window.CA.alive()) { __obs.disconnect(); clearInterval(__iv); return; } scan(); }, 1500);
})();
