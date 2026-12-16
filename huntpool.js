/* "🎯 Melhores do Pool" na página Leads do MiCRM.
   Lê TODOS os leads da equipa "CC - Hunting Pool" pela API do próprio CRM (a mesma que a página usa,
   com a tua sessão), dá pontos a cada um e mostra os melhores:
     • tipo de empresa pela campanha (Mercadorias, Autocarros… valem mais; Táxis menos) — Opções;
     • tamanho provável pelo nome (S.A., Grupo, Logística/Internacional > Lda > Unipessoal > nome próprio);
     • chamadas já feitas (nunca ligado vale mais; muito trabalhado vale menos) e estado Validated.
   Escolhes os que queres e "Atribuir a mim" passa-os para o teu nome (como o "Assign to" do CRM);
   depois pode abrir logo os atribuídos em fila (a mesma barra das atrasadas). */
(() => {
  if (window.top !== window) return;
  const CA = (window.CA = window.CA || {});
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: k => new Promise(r => { try { chrome.storage.local.get(k, v => r(v || {})); } catch (_) { r({}); } }),
    set: o => new Promise(r => { try { chrome.storage.local.set(o, () => r()); } catch (_) { r(); } })
  };

  const DEF_TEAM = 'b4c8aa85-08b3-4822-a32c-e2bc15e7dc5c'; // CC - Hunting Pool
  // pontos por campanha (a primeira regra que bater no nome da campanha); muda-se nas Opções
  const DEF_CAMP = [
    'Mercadorias = 50', 'Autocarros = 45', 'Transitários = 40', 'Rent-a-cargo = 40', 'Rent-a-car = 38',
    'Hiring Radar = 35', 'Pronto-socorro = 30', 'Transporte de crianças (acessório) = 12',
    'Transporte de crianças = 22', 'Táxis = 8', '* = 15'
  ].join('\n');
  let cfg = { team: DEF_TEAM, camp: parseCamp(DEF_CAMP), top: 30 };
  function parseCamp(txt) {
    return String(txt || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      const m = l.match(/^(.*?)\s*[=:]\s*(-?\d+)\s*$/);
      return m ? { key: norm(m[1]), pts: +m[2], label: m[1].trim() } : null;
    }).filter(Boolean);
  }
  function applySettings(s) {
    s = s || {};
    cfg = { team: (s.huntTeam || DEF_TEAM).trim(), camp: parseCamp(s.huntCamp || DEF_CAMP), top: +s.huntTop > 0 ? +s.huntTop : 30 };
  }
  store.get('settings').then(v => applySettings(v.settings));
  try { chrome.storage.onChanged.addListener(ch => { if (ch.settings) applySettings(ch.settings.newValue); }); } catch (_) {}

  /* ---------- API do CRM (JSON-RPC em /api, com o token da sessão que o CRM guarda) ---------- */
  function session() {
    const key = Object.keys(localStorage).find(k => /^persist:\d/.test(k));
    let branch = '', me = null;
    try {
      const u = JSON.parse(JSON.parse(localStorage.getItem(key) || '{}').user || '{}');
      branch = (u.selectedBranch && u.selectedBranch.id) || '';
      me = u.user || null;
    } catch (_) {}
    return { token: localStorage.getItem('token') || '', branch, me, version: key ? key.split(':')[1] : '2.1.2' };
  }
  async function rpc(method, params) {
    const s = session();
    if (!s.token) throw new Error('não encontrei a sessão do CRM — recarrega a página (F5)');
    const r = await fetch('/api', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'App-ID': location.hostname, 'App-Version': s.version, 'Login-Source-ID': '1',
        'Client-Timezone': Intl.DateTimeFormat().resolvedOptions().timeZone, Authorization: 'Bearer ' + s.token, 'Branch-ID': s.branch },
      body: JSON.stringify({ crm_client_version: s.version, jsonrpc: '2.0', id: 1, method, params })
    });
    if (!r.ok) throw new Error('o CRM respondeu ' + r.status);
    const j = await r.json();
    if (j.error) throw new Error(j.error.message || ('erro ' + j.error.code));
    return j.result;
  }
  function leadsFilter(team) {
    return { lead_type_id: [], lead_status_id: [], lead_owner_id: [], lead_owner_group_id: [team], additional_owner_id: [], lead_campaign_id: [],
      lead_source_id: [], lead_source_type_id: [], industry_id: [], lead_priority_id: [], close_reason_id: [], last_activity_outcome: [],
      market_potential: null, custom_form_fields: {}, task_assignee_id: [], activity_creator_id: [], activity_type_id: [], activity_outcome_name: [],
      activity_call_status_id: [], activity_mode: '', opportunity_owner_id: [], assignee_id: [], assignment_scope: '', assigned_to_creator: '',
      meeting_user_id: [], meeting_status_id: [], total_calls: null, include_deleted_leads: false };
  }
  async function fetchPool(onProgress) {
    const all = [];
    for (let page = 1; page <= 30; page++) {
      const res = await rpc('v2.crm_get_leads', [{ filter: leadsFilter(cfg.team), page, per_page: 1000, view: 'OPEN',
        required_fields: { standard_fields: ['lead_id, lead_name, company_name, industry_name, lead_address', 'lead_type_name', 'lead_priority_name',
          'lead_status_name', 'lead_in_date', 'lead_owner_name, lead_owner_team_name', 'lead_campaign_name, lead_source_name, lead_source_type_name', 'total_calls'], custom_fields: [] } }]);
      const got = (res && res.leads) || [];
      all.push(...got);
      if (onProgress) onProgress(all.length, res && res.num_results);
      if (!got.length || all.length >= (res.num_results || 0)) break;
    }
    return all;
  }

  /* ---------- pontuação ---------- */
  function campPts(campaign) {
    const c = norm(campaign);
    let star = 0;
    for (const r of cfg.camp) {
      if (r.key === '*') { star = r.pts; continue; }
      if (c.includes(r.key)) return { pts: r.pts, rule: r.label };
    }
    return { pts: star, rule: '' };
  }
  function score(l) {
    const name = norm(l.lead_name || l.company_name);
    const why = [];
    let pts = 0;
    const cp = campPts(l.lead_campaign_name);
    pts += cp.pts;
    // tamanho provável pela forma jurídica e pelo nome
    const isSA = /(^|[\s,.])S\.?\s?A\s*\.?\s*$/.test(name.replace(/[:;\s]+$/, '')) || /\bSOCIEDADE ANONIMA\b/.test(name);
    const isLda = /\bL\s?\.?\s?D\s?\.?\s?A?\b\.?|\bLIMITADA\b/.test(name);
    const isUnip = /\bUNIPESSOAL\b/.test(name);
    const isCoop = /\bC\.?R\.?L\.?$|\bCOOPERATIVA\b/.test(name);
    if (isSA) { pts += 30; why.push(['S.A.', 'g']); }
    else if (isUnip) { pts -= 12; why.push(['Unipessoal', 'r']); }
    else if (isLda) { pts += 8; why.push(['Lda', 'n']); }
    else if (isCoop) { pts += 5; why.push(['Cooperativa', 'n']); }
    else { pts -= 20; why.push(['nome próprio', 'r']); }
    if (/\b(GRUPO|GROUP|HOLDING|SGPS)\b/.test(name)) { pts += 15; why.push(['Grupo', 'g']); }
    if (/LOGISTIC|TRANSITARI|DISTRIBUI|INTERNACION|INTERNATIONAL|EXPRESS|CARGO|FRIGORIF|\bFRIO\b|TRANSPORTS\b|TRUCK|FREIGHT/.test(name)) { pts += 12; why.push(['logística/intern.', 'g']); }
    else if (/TRANSPORT/.test(name)) { pts += 4; }
    if (/\b(RENT|AUTOCARROS|VIAGENS|TURISMO|TOURS|RODOVIARIA|CONSTRU|OBRAS|ENGENHARIA)\b/.test(name)) { pts += 6; why.push(['frota', 'g']); }
    if (/^INDIVIDUAL$/i.test(l.lead_type_name || '')) { pts -= 30; why.push(['particular', 'r']); }
    // histórico
    const calls = parseInt(l.total_calls, 10) || 0;
    if (!calls) { pts += 8; why.push(['nunca ligado', 'g']); }
    else if (calls <= 2) why.push([calls + ' chamada' + (calls > 1 ? 's' : ''), 'n']);
    else if (calls <= 5) { pts -= 10; why.push([calls + ' chamadas', 'r']); }
    else { pts -= 25; why.push([calls + ' chamadas', 'r']); }
    if (/validated/i.test(l.lead_status_name || '')) { pts += 15; why.push(['Validated', 'g']); }
    return { pts, why, calls, campShort: shortCamp(l.lead_campaign_name) };
  }
  const shortCamp = c => String(c || '—').replace(/^DB-IMT\s*-\s*/i, '');

  /* ---------- painel ---------- */
  const S = { leads: [], ts: 0, hidden: new Set(), sel: new Set(), off: new Set(), onlyNew: false, hideSmall: true, q: '', show: 50, busy: false, armed: 0, queue: true };
  store.get(['huntHidden', 'huntPrefs']).then(v => {
    S.hidden = new Set(v.huntHidden || []);
    const p = v.huntPrefs || {};
    if (Array.isArray(p.off)) S.off = new Set(p.off);
    if (typeof p.onlyNew === 'boolean') S.onlyNew = p.onlyNew;
    if (typeof p.hideSmall === 'boolean') S.hideSmall = p.hideSmall;
    if (typeof p.queue === 'boolean') S.queue = p.queue;
  });
  const savePrefs = () => store.set({ huntPrefs: { off: [...S.off], onlyNew: S.onlyNew, hideSmall: S.hideSmall, queue: S.queue } });

  const CSS = `
  #ca-hunt{all:initial;position:fixed;inset:0;z-index:2147483646;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;font:13px system-ui,"Segoe UI",sans-serif;color:#c9d1d9}
  #ca-hunt *{box-sizing:border-box;font-family:inherit}
  #ca-hunt .box{width:min(1180px,96vw);height:min(860px,92vh);background:#161b22;border:1px solid #30363d;border-radius:12px;box-shadow:0 16px 48px rgba(0,0,0,.6);display:flex;flex-direction:column;overflow:hidden}
  #ca-hunt .hd{display:flex;align-items:center;gap:10px;padding:12px 16px;border-bottom:1px solid #30363d}
  #ca-hunt .hd b{font-size:16px;color:#fff}
  #ca-hunt .mut{color:#8b949e;font-size:12px}
  #ca-hunt button{border:1px solid #363b42;background:#21262d;color:#e6edf3;border-radius:7px;padding:5px 11px;font-weight:700;font-size:12.5px;cursor:pointer}
  #ca-hunt button:hover{filter:brightness(1.2)}
  #ca-hunt button:disabled{opacity:.5;cursor:default}
  #ca-hunt .go{background:#1f3a5f;border-color:#2f5b8f;color:#cfe3ff}
  #ca-hunt .hot{background:#f47b20;border-color:#f47b20;color:#fff}
  #ca-hunt .red{background:#b03a3a;border-color:#b03a3a;color:#fff}
  #ca-hunt .fl{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:10px 16px;border-bottom:1px solid #30363d}
  #ca-hunt .chip{border-radius:999px;padding:3px 10px;font-weight:600;font-size:12px}
  #ca-hunt .chip.off{opacity:.4;text-decoration:line-through}
  #ca-hunt label{display:inline-flex;gap:5px;align-items:center;color:#c9d1d9;font-size:12.5px;cursor:pointer;margin-right:8px}
  #ca-hunt input[type=text],#ca-hunt select{background:#0d1117;color:#e6edf3;border:1px solid #30363d;border-radius:7px;padding:5px 8px;font-size:12.5px}
  #ca-hunt .tb{flex:1;overflow:auto}
  #ca-hunt table{width:100%;border-collapse:collapse}
  #ca-hunt th{position:sticky;top:0;background:#1c2129;text-align:left;font-size:11.5px;color:#8b949e;font-weight:700;padding:7px 8px;border-bottom:1px solid #30363d;z-index:1}
  #ca-hunt td{padding:6px 8px;border-bottom:1px solid #21262d;vertical-align:middle;font-size:12.5px}
  #ca-hunt tr:hover td{background:#1c2129}
  #ca-hunt tr.sel td{background:#1f2d40}
  #ca-hunt a{color:#79b8ff;text-decoration:none;font-weight:600}
  #ca-hunt a:hover{text-decoration:underline}
  #ca-hunt .pts{display:inline-block;min-width:34px;text-align:center;border-radius:6px;padding:2px 6px;font-weight:800}
  #ca-hunt .t{display:inline-block;border-radius:5px;padding:1px 6px;margin:1px 3px 1px 0;font-size:11px;font-weight:700;border:1px solid}
  #ca-hunt .t.g{background:#12261a;border-color:#2b5a3a;color:#7ee2a0}
  #ca-hunt .t.r{background:#2d1517;border-color:#5c2629;color:#ff9b94}
  #ca-hunt .t.n{background:#21262d;border-color:#363b42;color:#c9d1d9}
  #ca-hunt .ft{display:flex;align-items:center;gap:10px;padding:10px 16px;border-top:1px solid #30363d}
  #ca-hunt .x{background:none;border:0;color:#8b949e;font-size:15px;padding:2px 6px}
  #ca-hunt .msg{padding:40px;text-align:center;color:#8b949e;font-size:14px}
  #ca-hunt input[type=checkbox]{width:15px;height:15px;accent-color:#f47b20;cursor:pointer}`;

  function toast(msg, err) {
    const t = document.createElement('div'); t.classList.add('ca-ui');
    t.textContent = msg;
    t.style.cssText = `all:initial;position:fixed;right:24px;bottom:24px;z-index:2147483647;background:${err ? '#b03a3a' : '#1f8f4e'};color:#fff;padding:10px 16px;border-radius:8px;font:600 13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4);max-width:460px`;
    document.body.appendChild(t); setTimeout(() => t.remove(), 5000);
  }

  let root = null;
  function openPanel() {
    if (!alive()) { toast('A extensão foi atualizada — recarrega esta página (F5).', true); return; }
    if (root) return;
    root = document.createElement('div'); root.classList.add('ca-ui'); root.id = 'ca-hunt';
    root.innerHTML = `<style>${CSS}</style><div class="box">
      <div class="hd"><b>🎯 Melhores do Hunting Pool</b><span class="mut" data-k="info"></span><span style="flex:1"></span>
        <button data-a="reload" title="Ler outra vez os leads do pool">↻ Atualizar</button><button class="x" data-a="close" title="Fechar (Esc)">✕</button></div>
      <div class="fl" data-k="camps"></div>
      <div class="fl">
        <label><input type="checkbox" data-o="onlyNew"> só nunca ligados</label>
        <label><input type="checkbox" data-o="hideSmall"> esconder nome próprio / unipessoal</label>
        <input type="text" data-o="q" placeholder="Procurar nome…" style="width:200px">
        <span class="mut">Mostrar</span><select data-o="show"><option>50</option><option>100</option><option>200</option><option>500</option></select>
        <span style="flex:1"></span><span class="mut" data-k="hiddenInfo"></span>
      </div>
      <div class="tb" data-k="tb"><div class="msg">A ler os leads do pool…</div></div>
      <div class="ft">
        <button data-a="top" title="Marca os N primeiros da lista (N das Opções)">Selecionar top <span data-k="topN"></span></button>
        <button data-a="none">Limpar seleção</button>
        <span class="mut" data-k="selInfo"></span><span style="flex:1"></span>
        <label title="Depois de atribuir, abre o primeiro e passa ao seguinte quando gravares a chamada (barra em baixo)"><input type="checkbox" data-o="queue"> depois trabalhar em fila</label>
        <button class="hot" data-a="assign" disabled>Atribuir a mim</button>
      </div></div>`;
    document.body.appendChild(root);
    root.querySelector('[data-o="onlyNew"]').checked = S.onlyNew;
    root.querySelector('[data-o="hideSmall"]').checked = S.hideSmall;
    root.querySelector('[data-o="queue"]').checked = S.queue;
    root.querySelector('[data-o="show"]').value = String(S.show);
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', e => { if (e.target.dataset.o === 'q') { S.q = e.target.value; render(); } });
    document.addEventListener('keydown', onKey, true);
    if (S.leads.length && Date.now() - S.ts < 10 * 60 * 1000) render(); else load();
  }
  function closePanel() {
    if (!root) return;
    root.remove(); root = null;
    document.removeEventListener('keydown', onKey, true);
  }
  function onKey(e) { if (e.key === 'Escape' && root) { e.stopPropagation(); closePanel(); } }
  const $k = k => root && root.querySelector(`[data-k="${k}"]`);

  async function load() {
    if (S.busy) return;
    S.busy = true;
    const tb = $k('tb');
    if (tb) tb.innerHTML = '<div class="msg">A ler os leads do pool…</div>';
    try {
      const raw = await fetchPool((n, all) => { const t = $k('tb'); if (t) t.innerHTML = `<div class="msg">A ler os leads do pool… ${n}${all ? ' de ' + all : ''}</div>`; });
      S.leads = raw.map(l => Object.assign({ id: l.lead_id, name: (l.lead_name || l.company_name || '').trim(), campaign: l.lead_campaign_name || '', status: l.lead_status_name || '' }, score(l)))
        .sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
      S.ts = Date.now();
      const ids = new Set(S.leads.map(l => l.id));
      for (const id of [...S.sel]) if (!ids.has(id)) S.sel.delete(id);
      render();
    } catch (e) {
      const t = $k('tb');
      if (t) t.innerHTML = `<div class="msg">Não consegui ler o pool: ${esc(e.message)}</div>`;
    } finally { S.busy = false; }
  }

  function visible() {
    const q = norm(S.q);
    return S.leads.filter(l => !S.hidden.has(l.id) && !S.off.has(l.campShort)
      && (!S.onlyNew || !l.calls)
      && (!S.hideSmall || !l.why.some(w => w[0] === 'nome próprio' || w[0] === 'Unipessoal'))
      && (!q || norm(l.name).includes(q)));
  }
  function ptsColor(p) { return p >= 70 ? ['#12261a', '#7ee2a0'] : p >= 45 ? ['#1f3a5f', '#cfe3ff'] : p >= 20 ? ['#2a2414', '#e3b341'] : ['#2d1517', '#ff9b94']; }

  function render() {
    if (!root) return;
    // campanhas (chips com contagem; clicar esconde/mostra)
    const cnt = new Map();
    for (const l of S.leads) if (!S.hidden.has(l.id)) cnt.set(l.campShort, (cnt.get(l.campShort) || 0) + 1);
    const camps = [...cnt.entries()].sort((a, b) => campPts(b[0]).pts - campPts(a[0]).pts || b[1] - a[1]);
    $k('camps').innerHTML = '<span class="mut" style="margin-right:4px">Campanhas:</span>' + camps.map(([c, n]) =>
      `<button class="chip${S.off.has(c) ? ' off' : ''}" data-camp="${esc(c)}" title="${campPts(c).pts} pts · clica para ${S.off.has(c) ? 'mostrar' : 'esconder'}">${esc(c)} <span class="mut">${n}</span></button>`).join('');
    const hh = new Date(S.ts).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' });
    $k('info').textContent = `${S.leads.length} leads no pool · lidos às ${hh}`;
    $k('hiddenInfo').innerHTML = S.hidden.size ? `${S.hidden.size} posto${S.hidden.size > 1 ? 's' : ''} de lado · <a href="#" data-a="unhide">mostrar</a>` : '';
    $k('topN').textContent = cfg.top;
    const list = visible();
    const rows = list.slice(0, S.show);
    $k('tb').innerHTML = !rows.length ? '<div class="msg">Nenhum lead com estes filtros.</div>' : `<table><thead><tr>
        <th style="width:30px"><input type="checkbox" data-a="all" title="Marcar os que estão à vista"></th><th style="width:52px">Pontos</th><th>Empresa</th><th>Campanha</th><th>Estado</th><th>Porquê</th><th style="width:34px"></th></tr></thead><tbody>
      ${rows.map(l => { const [bg, fg] = ptsColor(l.pts); return `<tr data-id="${l.id}"${S.sel.has(l.id) ? ' class="sel"' : ''}>
        <td><input type="checkbox" data-a="pick"${S.sel.has(l.id) ? ' checked' : ''}></td>
        <td><span class="pts" style="background:${bg};color:${fg}">${l.pts}</span></td>
        <td><a href="/lead/${l.id}" target="_blank" title="Abrir a ficha noutro separador">${esc(l.name)}</a></td>
        <td>${esc(l.campShort)}</td><td>${esc(l.status)}</td>
        <td>${l.why.map(w => `<span class="t ${w[1]}">${esc(w[0])}</span>`).join('')}</td>
        <td><button class="x" data-a="hide" title="Pôr de lado (não volta a aparecer nesta lista)">🚫</button></td></tr>`; }).join('')}
      </tbody></table>${list.length > rows.length ? `<div class="msg" style="padding:14px">+ ${list.length - rows.length} leads abaixo (aumenta o "Mostrar")</div>` : ''}`;
    paintSel();
  }
  function paintSel() {
    if (!root) return;
    const n = S.sel.size;
    $k('selInfo').textContent = n ? `${n} selecionado${n > 1 ? 's' : ''}` : '';
    const b = root.querySelector('[data-a="assign"]');
    b.disabled = !n || S.busy;
    if (!S.armed || Date.now() > S.armed) { b.textContent = n ? `Atribuir ${n} a mim` : 'Atribuir a mim'; b.classList.remove('red'); b.classList.add('hot'); }
  }

  function onChange(e) {
    const t = e.target;
    if (t.dataset.o === 'onlyNew') { S.onlyNew = t.checked; savePrefs(); render(); }
    else if (t.dataset.o === 'hideSmall') { S.hideSmall = t.checked; savePrefs(); render(); }
    else if (t.dataset.o === 'queue') { S.queue = t.checked; savePrefs(); }
    else if (t.dataset.o === 'show') { S.show = +t.value || 50; render(); }
  }

  function onClick(e) {
    const t = e.target;
    if (t === root) { closePanel(); return; }
    const camp = t.closest('[data-camp]');
    if (camp) { const c = camp.dataset.camp; S.off.has(c) ? S.off.delete(c) : S.off.add(c); savePrefs(); render(); return; }
    const a = t.closest('[data-a]');
    if (!a) return;
    const act = a.dataset.a;
    const tr = a.closest('tr[data-id]');
    if (act === 'close') closePanel();
    else if (act === 'reload') load();
    else if (act === 'pick' && tr) { a.checked ? S.sel.add(tr.dataset.id) : S.sel.delete(tr.dataset.id); tr.classList.toggle('sel', a.checked); paintSel(); }
    else if (act === 'all') { const ids = [...root.querySelectorAll('tr[data-id]')].map(r => r.dataset.id); ids.forEach(id => a.checked ? S.sel.add(id) : S.sel.delete(id)); render(); }
    else if (act === 'top') { S.sel = new Set(visible().slice(0, cfg.top).map(l => l.id)); if (S.show < cfg.top) S.show = [50, 100, 200, 500].find(x => x >= cfg.top) || 500; root.querySelector('[data-o="show"]').value = String(S.show); render(); }
    else if (act === 'none') { S.sel.clear(); render(); }
    else if (act === 'hide' && tr) { S.hidden.add(tr.dataset.id); S.sel.delete(tr.dataset.id); store.set({ huntHidden: [...S.hidden].slice(-3000) }); render(); }
    else if (act === 'unhide') { e.preventDefault(); S.hidden.clear(); store.set({ huntHidden: [] }); render(); }
    else if (act === 'assign') assign(a);
  }

  async function assign(btn) {
    const n = S.sel.size;
    if (!n || S.busy) return;
    // segundo clique em 6 s para confirmar
    if (!S.armed || Date.now() > S.armed) {
      S.armed = Date.now() + 6000;
      btn.textContent = `Passar ${n} lead${n > 1 ? 's' : ''} para o teu nome? Clica de novo`;
      btn.classList.remove('hot'); btn.classList.add('red');
      setTimeout(() => { if (S.armed && Date.now() > S.armed) { S.armed = 0; paintSel(); } }, 6100);
      return;
    }
    S.armed = 0;
    const me = session().me;
    if (!me || !me.id) { toast('Não encontrei o teu utilizador na sessão do CRM — recarrega a página (F5).', true); paintSel(); return; }
    const chosen = S.leads.filter(l => S.sel.has(l.id));
    S.busy = true;
    btn.disabled = true;
    let done = 0;
    try {
      for (let i = 0; i < chosen.length; i += 50) {
        const part = chosen.slice(i, i + 50);
        btn.textContent = `A atribuir… ${done}/${chosen.length}`;
        const res = await rpc('crm_reassign_bulk_lead_owner', [{ lead_id: part.map(l => l.id), owner_id: me.id, owner_team_id: null }]);
        if (res && /fail/i.test(res.status || '')) throw new Error((res.error && res.error.message) || 'o CRM recusou a atribuição');
        done += part.length;
      }
    } catch (e) {
      toast(`Atribuir: ${e.message}${done ? ` (${done} já tinham passado)` : ''}`, true);
    }
    // confirma lendo o pool outra vez: os atribuídos já lá não estão
    S.busy = false;
    let moved = chosen;
    try {
      const still = new Set((await fetchPool()).map(l => l.lead_id));
      moved = chosen.filter(l => !still.has(l.id));
      S.leads = S.leads.filter(l => still.has(l.id));
    } catch (_) {}
    S.sel.clear();
    if (!moved.length) { toast('Nenhum lead mudou de dono — verifica no CRM.', true); render(); return; }
    toast(`${moved.length} lead${moved.length > 1 ? 's' : ''} passado${moved.length > 1 ? 's' : ''} para ${me.fullName || 'ti'}.${moved.length < chosen.length ? ` ${chosen.length - moved.length} não mudaram.` : ''}`);
    if (S.queue) {
      const items = moved.map(l => ({ url: location.origin + '/lead/' + l.id, id: l.id, name: l.name, campaign: l.campaign, due: null, prio: 2 }));
      await store.set({ workQueue: { items, idx: 0, started: Date.now(), label: 'Hunting' } });
      closePanel();
      setTimeout(() => { location.href = items[0].url; }, 700);
    } else render();
  }

  /* ---------- botão na página Leads ---------- */
  function inject() {
    if (!location.pathname.startsWith('/leads')) return;
    if (document.querySelector('[data-ca-hunt-btn]')) return;
    const rb = [...document.querySelectorAll('button')].find(b => b.offsetParent && /^reset filters$/i.test((b.innerText || '').trim()));
    if (!rb) return;
    const b = document.createElement('button'); b.classList.add('ca-ui');
    b.type = 'button';
    b.dataset.caHuntBtn = '1';
    b.textContent = '🎯 Melhores do Pool';
    b.title = 'Lê todos os leads do CC - Hunting Pool, ordena-os por interesse (tipo de empresa, tamanho provável, chamadas) e deixa-te passar os melhores para o teu nome';
    b.style.cssText = 'margin-left:10px;padding:6px 12px;border:0;border-radius:6px;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;white-space:nowrap;background:#7a4ad8';
    b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openPanel(); });
    rb.insertAdjacentElement('afterend', b);
  }
  let timer = null, iv = null;
  const obs = new MutationObserver(() => {
    if (!alive()) { obs.disconnect(); clearInterval(iv); return; }
    if (timer) return;
    timer = setTimeout(() => { timer = null; inject(); }, 400);
  });
  obs.observe(document.documentElement, { childList: true, subtree: true });
  iv = setInterval(() => { if (alive()) inject(); }, 3000);
  inject();

  CA.hunt = { score, fetchPool, open: openPanel };
})();
