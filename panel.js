/* Assistente de Chamada — interface do painel lateral (side panel) do Chrome.
   Lê e escreve na ficha através do content script (CA.crm é um proxy definido em sidepanel.js). */
(() => {
  const CA = (window.CA = window.CA || {});
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get: k => new Promise(r => chrome.storage.local.get(k, r)),
    set: o => new Promise(r => chrome.storage.local.set(o, r))
  };

  const S = {
    leadId: null, info: null, cls: null, profileId: 'generico', tab: 'origem', form: null, touched: false,
    settings: {}, profiles: {}, drafts: {}, done: {}, collapsed: false,
    applying: false, log: [], applyOff: {}, overwrite: false, watchOn: true
  };
  let host, root;

  const STYLE = `
    .hist{margin:8px 12px 0;padding:7px 10px;border-radius:8px;background:#1b2230;border:1px solid #2a3446;color:#cfd6e4;font-size:12.5px;line-height:1.45}
    .hist b{color:#fff}.hist .na{color:#ff9d9d}.hist .ok{color:#7fd8a0}.hist .pr{color:#ffc27a}
  :host{all:initial}
  *{box-sizing:border-box;font-family:Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  .panel{height:100vh;background:#1b1e25;color:#e7e9ee;display:flex;flex-direction:column;font-size:13px;line-height:1.4}
  .empty{height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;color:#9aa1ad;font-size:13.5px;background:#1b1e25}
  .empty b{color:#e7e9ee;font-size:15px}
  .step{margin-bottom:10px}.step .st{display:flex;align-items:center;font-weight:700;color:#f4a261;font-size:12.5px;margin-bottom:3px}.step .st .copy{margin-left:auto}
  .hd{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #333845}
  .hd .t{font-weight:700;font-size:14px;flex:1}
  .hd .t small{display:block;font-weight:400;color:#9aa1ad;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:220px}
  .ib{background:transparent;border:1px solid #3a4050;color:#cfd3db;border-radius:7px;width:28px;height:28px;cursor:pointer;font-size:14px}
  .ib:hover{background:#2a2f3a}
  .ib.off{opacity:.55}
  .empty .ib{position:absolute;top:10px;right:12px}
  .tabs{display:flex;border-bottom:1px solid #333845}
  .tabs button{flex:1;background:none;border:0;color:#9aa1ad;padding:9px 0;cursor:pointer;font-size:13px;font-weight:600;border-bottom:2px solid transparent}
  .tabs button.on{color:#fff;border-bottom-color:#f47b20}
  .body{flex:1;overflow:auto;padding:12px}
  .card{background:#232731;border:1px solid #333845;border-radius:10px;padding:10px 12px;margin-bottom:10px}
  .card h4{margin:0 0 8px;font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#9aa1ad}
  .row{display:flex;gap:8px;padding:3px 0}
  .row .k{width:84px;flex:none;color:#9aa1ad}
  .row .v{flex:1;min-width:0;word-break:break-word}
  .chip{display:inline-block;padding:1px 8px;border-radius:999px;font-size:11.5px;font-weight:600;background:#343a48;color:#dfe3ea}
  .chip.b2c{background:#2c4a7a;color:#cfe0ff}.chip.b2b{background:#4b2f73;color:#e6d6ff}
  .chip.hot{background:#7a1f1f;color:#ffd5d5}.chip.warm{background:#7a4a14;color:#ffe2bd}.chip.mild{background:#5d5a1f;color:#fff6bf}.chip.cold{background:#2e3c4f;color:#cfe3ff}
  .mut{color:#9aa1ad}.small{font-size:11.5px}
  .alert{background:#3b1d1d;border:1px solid #6b2a2a;color:#ffd0d0;border-radius:8px;padding:7px 10px;margin-bottom:8px}
  .tip{display:flex;gap:6px;padding:3px 0}.tip:before{content:"→";color:#f47b20}
  select,input,textarea{width:100%;background:#161920;color:#e7e9ee;border:1px solid #3a4050;border-radius:7px;padding:6px 8px;font-size:13px}
  textarea{resize:vertical;min-height:54px}
  label.l{display:block;color:#9aa1ad;font-size:12px;margin:10px 0 4px}
  .say{white-space:pre-line;background:#161920;border-left:3px solid #f47b20;border-radius:6px;padding:8px 10px;margin:4px 0 6px}
  .copy{float:right;background:none;border:0;color:#7fb0ff;cursor:pointer;font-size:12px}
  ul.qs{list-style:none;padding:0;margin:0}
  ul.qs li{display:flex;gap:8px;padding:5px 4px;border-radius:6px;cursor:pointer}
  ul.qs li:hover{background:#2a2f3a}
  ul.qs li .bx{width:16px;height:16px;flex:none;border:1.5px solid #59607a;border-radius:4px;margin-top:1px;text-align:center;font-size:11px;line-height:13px}
  ul.qs li.done{color:#7c8392;text-decoration:line-through}
  ul.qs li.done .bx{background:#2f9e5b;border-color:#2f9e5b;color:#fff}
  ul.args{margin:0;padding-left:18px}
  details{border-top:1px solid #333845;padding:6px 0}
  details summary{cursor:pointer;font-weight:600}
  details div{color:#cfd3db;padding:4px 0 2px 14px}
  .opts{display:flex;flex-wrap:wrap;gap:6px}
  .opt{background:#161920;border:1px solid #3a4050;color:#cfd3db;border-radius:999px;padding:4px 10px;cursor:pointer;font-size:12.5px}
  .opt.on{background:#f47b20;border-color:#f47b20;color:#fff}
  .two{display:flex;gap:8px}.two>div{flex:1}
  pre.preview{white-space:pre-wrap;background:#161920;border:1px solid #333845;border-radius:8px;padding:8px;margin:0;font-family:inherit;font-size:12.5px;color:#cfd3db}
  .chk{display:flex;gap:8px;align-items:flex-start;padding:3px 0;cursor:pointer}
  .chk input{width:auto;margin-top:2px}
  .btn{display:block;width:100%;border:0;border-radius:8px;padding:10px;font-weight:700;font-size:13.5px;cursor:pointer;margin-top:8px}
  .btn.pri{background:#f47b20;color:#fff}.btn.pri:disabled{opacity:.6;cursor:wait}
  .btn.sec{background:#2a2f3a;color:#e7e9ee;border:1px solid #3a4050}
  .log div{padding:2px 0;font-size:12.5px}
  .ok{color:#6fdc9a}.err{color:#ff9d9d}.skip{color:#c9b46b}
  .nocopy{-webkit-user-select:none;user-select:none;cursor:default}
  .src a{color:#7fb0ff;text-decoration:none;margin-right:8px}
  .toast{position:fixed;right:20px;bottom:20px;background:#2f9e5b;color:#fff;padding:8px 14px;border-radius:8px;font-weight:600;box-shadow:0 4px 14px rgba(0,0,0,.4)}
  `;

  /* ---------- utilitários ---------- */
  const firstName = n => (n || '').trim().split(/\s+/)[0] || '';
  const empresa = () => (S.info && (S.info.company || S.info.name)) || 'empresa';
  const sr = () => {
    const d = ((S.form && S.form.decisor) || '').split(',')[0].trim();
    if (d) return /^(sr|sra|dr|dra|eng)\b/i.test(d) ? d : 'Sr./Sra. ' + d;
    if (!isP()) { const n = firstName(S.info && S.info.name); if (n) return 'Sr./Sra. ' + n; }
    return 'Sr./Sra. [Nome]';
  };
  const saudacao = () => { const h = new Date().getHours(); return h < 13 ? 'Bom dia' : h < 20 ? 'Boa tarde' : 'Boa noite'; };
  const nomeCliente = () => {
    const d = ((S.form && S.form.decisor) || '').split(',')[0].replace(/^(sr|sra|dr|dra|eng)\.?\s+/i, '').trim();
    if (d) return d.split(/\s+/)[0];
    return (!isP() && firstName(S.info && S.info.name)) || '[nome]';
  };
  const zona = () => { const d = (S.form && S.form.distrito) || (S.info && S.info.distrito) || ''; return d ? ` da zona de ${d}` : ''; };
  const fill = t => String(t || '')
    .replace(/\{(alvo|objetivo|responsavel|realidade)\}/g, (m, k) => ((S.profiles[S.profileId] || {})[k]) || (S.profiles.p_empresa || {})[k] || '')
    .replace(/\{zona\}/g, zona())
    .replace(/\{sr\}/g, sr())
    .replace(/\{produto\}/g, ((S.cls && S.cls.product) || 'localização GPS').toLowerCase())
    .replace(/\{saudacao\}/g, saudacao())
    .replace(/\{nome\}/g, nomeCliente())
    .replace(/\{empresa\}/g, empresa())
    .replace(/\{setor\}/g, (S.cls && S.cls.setor) || 'transportes')
    .replace(/\{campanha\}/g, () => CA.campaignInfo(S.info).label)
    .replace(/\{comercial\}/g, S.settings.nome || 'Cristian Silva').replace(/\s+,/g, ',');
  const isP = () => !!(S.cls && S.cls.prospect);
  // tipo de viatura e distrito já não entram em lado nenhum (estão no CRM)
  const isEmp = () => isP() || !!(S.form && S.form.segmento === 'Empresa');
  const fmtDate = iso => { const [y, m, d] = (iso || '').split('-'); return d ? `${d}/${m}/${y}` : ''; };

  function ageInfo(leadIn) {
    if (!leadIn) return null;
    const d = new Date(leadIn.replace(/\sat\s/i, ' '));
    if (isNaN(d)) return null;
    const h = (Date.now() - d) / 36e5;
    const txt = h < 1 ? `há ${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `há ${Math.round(h)} h` : `há ${Math.round(h / 24)} dias`;
    const heat = h < 1 ? ['Muito quente', 'hot'] : h < 24 ? ['Quente', 'warm'] : h < 72 ? ['Morno', 'mild'] : ['Frio', 'cold'];
    return { txt, heat, hours: h };
  }

  function defaultForm() {
    const i = S.info, c = S.cls, p = S.profiles[c.profileId] || {};
    const nvRaw = i.marketPotential || i.meta['Numero de veículos'] || i.meta['Numero de veiculos'] || '';
    const nv = parseInt(nvRaw, 10);
    let seg = c.segment === 'B2B' ? 'Empresa' : c.segment === 'B2C' ? 'Particular' : '';
    if (i.leadType === 'Corporate') seg = 'Empresa';
    if (i.leadType === 'Individual') seg = 'Particular';
    return {
      segmento: seg, veiculo: p.veiculo || '', marcaModelo: '',
      nVeiculos: isNaN(nv) ? (seg === 'Particular' ? 1 : '') : nv,
      distrito: CA.DISTRITOS.find(d => CA.norm(d) === CA.norm(i.distrito)) || '',
      solucao: i.concorrencia ? 'GPS de outra empresa' : '', concorrencia: i.concorrencia || '', fimContrato: '',
      preocupacoes: [], interesse: '', proximo: '', notas: '', decisor: '', respostas: {}
    };
  }

  function respostasLines() {
    const f = S.form, p = S.profiles[S.profileId] || {}, r = (f.respostas || {})[S.profileId] || {};
    return (p.perguntas || []).map((q, n) => ({ q: CA.splitQ(q), a: (r[n] || '').trim() }))
      .filter(x => x.a).map(x => `${x.q.label}: ${x.a}`);
  }

  // sem cabeçalho (setor/base/empresa), sem tipo de viatura e sem distrito: isso já está no CRM
  function resumoProspect() {
    const f = S.form, L = [];
    if (f.decisor) L.push('Decisor: ' + f.decisor);
    if (f.nVeiculos) L.push(`Frota: ${f.nVeiculos} viatura${f.nVeiculos > 1 ? 's' : ''}`);
    const resp = respostasLines();
    L.push(...resp);
    if (f.preocupacoes && f.preocupacoes.length) L.push('Preocupação: ' + f.preocupacoes.join(', '));
    if (f.solucao) L.push('Solução atual: ' + f.solucao + (f.concorrencia && f.solucao === 'GPS de outra empresa' ? ` — ${f.concorrencia}` : '') + (f.fimContrato ? ` (fim do contrato ${fmtDate(f.fimContrato)})` : ''));
    if (f.interesse) L.push('Interesse: ' + f.interesse);
    if (f.proximo) L.push('Próximo passo: ' + f.proximo);
    if (f.notas) L.push('Notas: ' + f.notas);
    return L.join('\n');
  }

  function resumo() {
    const f = S.form; if (!f) return '';
    if (isP()) return resumoProspect();
    const L = [];
    if (isEmp()) {
      if (f.nVeiculos) L.push(`Frota: ${f.nVeiculos} viatura${f.nVeiculos > 1 ? 's' : ''}`);
    } else {
      const head = [f.segmento, f.marcaModelo, f.nVeiculos > 1 ? `${f.nVeiculos} veículos` : '']
        .filter(Boolean).join(' · ');
      if (head) L.push(head);
    }
    if (f.preocupacoes && f.preocupacoes.length) L.push('Preocupação: ' + f.preocupacoes.join(', '));
    if (f.solucao) L.push('Solução atual: ' + f.solucao + (f.concorrencia && f.solucao === 'GPS de outra empresa' ? ` — ${f.concorrencia}` : '') + (f.fimContrato ? ` (fim do contrato ${fmtDate(f.fimContrato)})` : ''));
    if (f.interesse) L.push('Interesse: ' + f.interesse);
    if (f.proximo) L.push('Próximo passo: ' + f.proximo);
    L.push(...respostasLines());
    if (f.notas) L.push('Notas: ' + f.notas);
    return L.length > 0 || f.notas || f.preocupacoes.length ? L.join('\n') : '';
  }

  function origemTxt() {
    const i = S.info, c = S.cls;
    if (c.prospect) return `Origem: Prospeção · ${i.source || 'base de dados'}${c.base ? ' · base ' + c.base : ''} · setor ${c.setor}`;
    const parts = [`Origem: ${i.source || '—'}${c.network ? ` (${c.network})` : ''}`];
    if (c.keyword) parts.push(`pesquisa "${c.keyword}"`);
    if (c.device) parts.push(c.device);
    if (i.campaign) parts.push(`campanha ${i.campaign}`);
    return parts.join(' · ');
  }

  function nota() {
    const d = new Date();
    const head = `${isP() ? 'Validação (prospeção)' : 'Chamada de qualificação'} — ${d.toLocaleDateString('pt-PT')} ${d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}`;
    return [head, resumo(), isP() ? '' : origemTxt()].filter(Boolean).join('\n');
  }

  function ops() {
    const f = S.form, o = [];
    if (f.nVeiculos) o.push({ k: 'mp', label: `Market Potential → ${f.nVeiculos} viatura${f.nVeiculos > 1 ? 's' : ''}` });
    if (f.solucao === 'GPS de outra empresa' && f.concorrencia) o.push({ k: 'conc', label: `Concorrência → ${f.concorrencia}` });
    if (f.solucao === 'GPS de outra empresa' && f.fimContrato) o.push({ k: 'fim', label: `Fim do contrato → ${fmtDate(f.fimContrato)}` });
    if (resumo()) o.push({ k: 'problem', label: 'Customer problem → texto de validação' });
    o.push({ k: 'remarks', label: 'Remarks → origem do lead (campanha, pesquisa)', def: !!S.settings.remarks });
    if (f.segmento) o.push({ k: 'tipo', label: `Tipo de lead → ${f.segmento === 'Empresa' ? 'Corporate' : 'Individual'}` });
    return o;
  }
  const isOn = op => (op.k in S.applyOff) ? !S.applyOff[op.k] : (op.def !== undefined ? op.def : true);

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch (_) {
      const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
      document.execCommand('copy'); t.remove();
    }
    toast('Copiado');
  }
  function toast(msg) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = msg;
    root.appendChild(el); setTimeout(() => el.remove(), 1600);
  }

  async function saveDraft() {
    if (!S.leadId) return;
    S.drafts[S.leadId] = { form: S.form, profileId: S.profileId, t: Date.now() };
    const ids = Object.keys(S.drafts);
    if (ids.length > 300) ids.sort((a, b) => S.drafts[a].t - S.drafts[b].t).slice(0, ids.length - 300).forEach(id => delete S.drafts[id]);
    await store.set({ drafts: S.drafts });
    publishNote();
  }

  /* ---------- render ---------- */
  function prospectCard() {
    const i = S.info, c = S.cls, p = S.profiles[S.profileId] || {};
    const rows = [
      ['Tipo', '<span class="chip b2b">Prospeção (B2B)</span>'],
      ['Setor', `<b>${esc(c.setor)}</b>`],
      c.base ? ['Base', esc(c.base)] : null,
      ['Empresa', esc(empresa())],
      i.registration ? ['NIF', esc(i.registration)] : null,
      i.industry ? ['Atividade', esc(i.industry)] : null,
      i.marketPotential ? ['Viaturas', esc(i.marketPotential)] : null,
      ['Origem', esc(i.source || '—')],
      i.campaign ? ['Campanha', `<span class="mut small">${esc(i.campaign)}</span>`] : null
    ].filter(Boolean);
    const tips = [p.dica, 'Chamada a frio: o primeiro objetivo é chegar ao decisor e confirmar o n.º de viaturas.'].filter(Boolean);
    return `<div class="card"><h4>Prospeção</h4>
        ${rows.map(([k, v]) => `<div class="row"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('')}
      </div>
      <div class="card"><h4>Dicas para esta chamada</h4>${tips.map(t => `<div class="tip">${esc(fill(t))}</div>`).join('')}</div>`;
  }

  function renderOrigem() {
    const i = S.info, c = S.cls, p = S.profiles[S.profileId] || S.profiles.generico;
    const age = ageInfo(i.leadIn);
    const seg = c.segment === 'B2C' ? '<span class="chip b2c">Particular (B2C)</span>'
      : c.segment === 'B2B' ? '<span class="chip b2b">Empresa (B2B)</span>' : '<span class="chip">Por confirmar</span>';
    const rows = [
      ['Segmento', seg],
      ['Procura', `<b>${esc(c.product)}</b>`],
      c.keyword ? ['Pesquisou', `“${esc(c.keyword)}”${c.match ? ` <span class="mut small">(corresp. ${esc(c.match.toLowerCase())})</span>` : ''}`] : null,
      c.device ? ['Dispositivo', esc(c.device)] : null,
      ['Origem', esc([i.source, c.network].filter(Boolean).join(' · ') || '—')],
      i.campaign ? ['Campanha', `<span class="mut small">${esc(i.campaign)}</span>`] : null,
      (() => { const ci = CA.campaignInfo(i); return ci.from && ci.from !== 'campaign' ? ['Anúncio', `<b>${esc(ci.raw)}</b> <span class="mut small">(${esc(ci.from)})</span>`] : null; })(),
      age ? ['Entrou', `${esc(age.txt)} <span class="chip ${age.heat[1]}">${age.heat[0]}</span>`] : null
    ].filter(Boolean);

    const alerts = [];
    if (i.overdue) alerts.push('Tem uma tarefa de chamada em atraso.');
    if (i.noActivity && age && age.hours > 24) alerts.push(`Lead entrou ${age.txt} e ainda não tem nenhuma atividade.`);

    const tips = [];
    if (c.device === 'Telemóvel') tips.push('Pesquisou no telemóvel: chamada curta e direta. Se não atender, segue por WhatsApp.');
    if (c.device === 'Computador') tips.push('Pesquisou no computador: provavelmente está a comparar — tem a proposta pronta para enviar por email.');
    if (c.intents.includes('Proteção contra roubo')) tips.push('Interesse em roubo: foca nos alertas e na recuperação do veículo.');
    if (c.intents.includes('Está a comparar preços')) tips.push('Está a ver preços: mostra o valor antes do preço e fecha um próximo passo concreto.');
    if (c.match === 'Ampla') tips.push('Pesquisa genérica: confirma logo no início o que procura.');
    if (c.segment === '?') tips.push('Segmento por confirmar: pergunta se é para uso particular ou para empresa.');

    const opt = ([id, pp]) => `<option value="${id}" ${id === S.profileId ? 'selected' : ''}>${esc(pp.nome)}${id === c.profileId ? ' (detetado)' : ''}</option>`;
    const ents = Object.entries(S.profiles);
    const profOpts = `<optgroup label="Prospeção">${ents.filter(e => e[1].tipo === 'prospeccao').map(opt).join('')}</optgroup>` +
      `<optgroup label="Leads de marketing">${ents.filter(e => e[1].tipo !== 'prospeccao').map(opt).join('')}</optgroup>`;

    const qs = (p.perguntas || []).map((t, n) => {
      const on = S.done[S.leadId + ':' + S.profileId + ':' + n];
      return `<li class="${on ? 'done' : ''}" data-act="q" data-n="${n}"><span class="bx">${on ? '✓' : ''}</span><span>${esc(fill(CA.splitQ(t).text))}</span></li>`;
    }).join('');
    const args = (p.argumentos || []).map(t => `<li>${esc(t)}</li>`).join('');
    const objs = (p.objecoes || []).map(t => {
      const [o, r] = String(t).split('=>');
      return `<details><summary>${esc((o || '').trim())}</summary><div>${esc(fill((r || '').trim()))}</div></details>`;
    }).join('');

    // pitch (guião do perfil). Sem opção de copiar.
    const steps = pitchSteps().map(st => `<div class="step"><div class="st">${esc(st.titulo)}</div><div class="say nocopy">${esc(fill(st.texto))}</div></div>`).join('');
    const pitchBody = `<div style="margin-top:2px">${steps}</div>`;

    return `
      ${alerts.map(a => `<div class="alert">⚠ ${esc(a)}</div>`).join('')}
      ${c.prospect ? prospectCard() : `<div class="card"><h4>De onde veio</h4>
        ${rows.map(([k, v]) => `<div class="row"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('')}
      </div>
      ${tips.length ? `<div class="card"><h4>Dicas para esta chamada</h4>${tips.map(t => `<div class="tip">${esc(t)}</div>`).join('')}</div>` : ''}`}
      <div class="card"><h4>Pitch</h4>
        ${pitchBody}
        <label class="l">Guião</label><select data-act="profile">${profOpts}</select>
      </div>
      <div class="card"><h4>Guião</h4>
        <label class="l" style="margin-top:0">${c.prospect ? 'Perguntas de validação' : 'Perguntas de qualificação'} <span class="mut small">(respostas no separador ${c.prospect ? 'Validação' : 'Qualificação'})</span></label>
        <ul class="qs">${qs}</ul>
        <label class="l">Argumentos</label><ul class="args">${args}</ul>
        <label class="l">Objeções</label>${objs || '<div class="mut">—</div>'}
        <label class="l">Fecho <button class="copy" data-act="copy" data-src="fecho">copiar</button></label>
        <div class="say">${esc(fill(p.fecho))}</div>
      </div>
      <button class="btn pri" data-act="tab" data-tab="qualif">${c.prospect ? 'Ir para a validação →' : 'Ir para a qualificação →'}</button>`;
  }

  /* ---------- WhatsApp ---------- */
  function wppList() { return (S.settings.wpp && S.settings.wpp.length) ? S.settings.wpp : CA.WPP; }
  // modelo escolhido pela campanha do lead (Lead Campaign; se for vaga, o adname do Metadata)
  function wppDefaultIdx() { return CA.pickWpp(wppList(), S.info, S.cls); }
  function wppSelect(i, manual) { S.wppIdx = i; S.wppAuto = !manual; const t = wppList()[i]; S.wppText = t ? fill(t.texto) : ''; }
  function renderWpp() {
    if (S.wppIdx == null || S.wppText == null) wppSelect(wppDefaultIdx());
    const ph = S.info.phone;
    const phone = ph ? `<b>+${esc(ph.number)}</b>${ph.mobile ? '' : ' <span class="chip warm">não parece telemóvel</span>'}` : '<span class="err">Sem número na ficha</span>';
    const opts = wppList().map((t, i) => `<button class="opt ${i === S.wppIdx ? 'on' : ''}" data-act="wppT" data-i="${i}">${esc(t.titulo)}</button>`).join('');
    return `<div class="card"><h4>Mensagem de WhatsApp</h4>
        <div class="row"><div class="k">Para</div><div class="v">${phone}</div></div>
        <label class="l">Modelo</label><div class="opts">${opts}</div>
        <label class="l">Texto <span class="mut small">(podes alterar antes de enviar)</span></label>
        <textarea data-f="wppText" style="min-height:260px">${esc(S.wppText)}</textarea>
        <button class="btn pri" data-act="wppOpen" ${ph ? '' : 'disabled'}>${S.settings.wppMode === 'web' ? 'Abrir no WhatsApp Web' : 'Abrir no WhatsApp'}</button>
        <button class="btn sec" data-act="wppCopy">Copiar texto</button>
        <div class="mut small" style="margin-top:6px">Abre a conversa com o texto escrito na aplicação WhatsApp do computador; a mensagem só segue quando carregares em Enviar.</div>
      </div>`;
  }

  function pitchSteps() {
    const own = isP() ? S.settings.pitchProspect : S.settings.pitchMarketing;
    return (own && own.length) ? own : (isP() ? CA.PITCH_PROSPECT : CA.PITCH_MARKETING);
  }

  function chips(field, opts, multi) {
    return `<div class="opts">${opts.map(o => {
      const on = multi ? (S.form[field] || []).includes(o) : S.form[field] === o;
      return `<button class="opt ${on ? 'on' : ''}" data-act="pick" data-f="${field}" data-v="${esc(o)}" data-multi="${multi ? 1 : 0}">${esc(o)}</button>`;
    }).join('')}</div>`;
  }

  function renderQualif() {
    const f = S.form;
    const conc = f.solucao === 'GPS de outra empresa';
    const log = S.log.map(l => `<div class="${l.st === 'ok' ? 'ok' : l.st === 'err' ? 'err' : l.st === 'skip' ? 'skip' : 'mut'}">${l.st === 'ok' ? '✓' : l.st === 'err' ? '✗' : l.st === 'skip' ? '–' : '…'} ${esc(l.label)}${l.msg ? ` <span class="mut">— ${esc(l.msg)}</span>` : ''}</div>`).join('');
    const opsList = ops().map(op => `<label class="chk"><input type="checkbox" data-act="opt" data-k="${op.k}" ${isOn(op) ? 'checked' : ''}><span>${esc(op.label)}</span></label>`).join('');
    const p = S.profiles[S.profileId] || {};
    const resp = (f.respostas || {})[S.profileId] || {};
    const valid = (p.perguntas || []).map((q, n) => {
      const x = CA.splitQ(q);
      return `<label class="l" title="${esc(x.text)}">${esc(x.label)} <span class="mut small">— ${esc(fill(x.text))}</span></label>
        <input data-f="resp" data-i="${n}" value="${esc(resp[n] || '')}">`;
    }).join('');
    return `
      <div class="card"><h4>${isP() ? 'Empresa' : 'Cliente'}</h4>
        ${isP() ? `<div class="two">
            <div><label class="l" style="margin-top:0">Decisor (nome / cargo)</label><input data-f="decisor" value="${esc(f.decisor)}" placeholder="ex.: Sr. Rui, sócio-gerente"></div>
            <div style="flex:.45"><label class="l" style="margin-top:0">N.º viaturas</label><input data-f="nVeiculos" type="number" min="1" value="${esc(f.nVeiculos)}"></div>
          </div>`
        : isEmp() ? `${chips('segmento', ['Particular', 'Empresa'])}
          <label class="l">N.º viaturas <span class="mut small">→ Market Potential</span></label><input data-f="nVeiculos" type="number" min="1" value="${esc(f.nVeiculos)}">`
        : `${chips('segmento', ['Particular', 'Empresa'])}
        <div class="two">
          <div><label class="l">Marca / modelo</label><input data-f="marcaModelo" value="${esc(f.marcaModelo)}" placeholder="ex.: Honda PCX 125"></div>
          <div style="flex:.45"><label class="l">N.º viaturas <span class="mut small">→ Market Potential</span></label><input data-f="nVeiculos" type="number" min="1" value="${esc(f.nVeiculos)}"></div>
        </div>`}
      </div>
      ${valid ? `<div class="card"><h4>${isP() ? 'Validação — ' + esc(S.cls.setor) : 'Respostas ao guião'}</h4>${valid}</div>` : ''}
      <div class="card"><h4>Necessidade</h4>
        <label class="l" style="margin-top:0">O que o preocupa</label>${chips('preocupacoes', CA.PREOCUPACOES, true)}
        <label class="l">Solução atual</label>${chips('solucao', CA.SOLUCAO_ATUAL)}
        ${conc ? `<div class="two">
          <div><label class="l">Qual empresa?</label><input data-f="concorrencia" value="${esc(f.concorrencia)}" placeholder="nome do concorrente"></div>
          <div><label class="l">Fim do contrato</label><input data-f="fimContrato" type="date" value="${esc(f.fimContrato)}"></div></div>` : ''}
        <label class="l">Interesse</label>${chips('interesse', CA.INTERESSE)}
        <label class="l">Próximo passo</label>${chips('proximo', CA.PROXIMO)}
        <label class="l">Notas</label><textarea data-f="notas" placeholder="o que mais disse o cliente">${esc(f.notas)}</textarea>
      </div>
      <div class="card"><h4>Texto de validação</h4><pre class="preview" id="preview">${esc(resumo() || 'Preenche acima para gerar o texto.')}</pre>
        <div class="mut small" style="margin-top:6px">Vai para o Customer problem e para o registo da chamada no CRM.</div></div>
      <div class="card"><h4>Preencher no CRM</h4>
        ${opsList}
        <label class="chk mut"><input type="checkbox" data-act="overwrite" ${S.overwrite ? 'checked' : ''}><span>Substituir campos que já têm valor</span></label>
        <button class="btn pri" data-act="apply" ${S.applying ? 'disabled' : ''}>${S.applying ? 'A preencher…' : 'Preencher no CRM'}</button>
        <button class="btn sec" data-act="copynote">Copiar nota da chamada</button>
        <div class="mut small" style="margin-top:6px">A nota é para colares no botão <b>Note</b> da ficha (Ctrl+V).</div>
        ${log ? `<div class="log" style="margin-top:8px">${log}</div>` : ''}
      </div>
      <button class="btn sec" data-act="reset">Limpar qualificação deste lead</button>`;
  }

  // "3 chamadas (1 atendida, 2 NA) · proposta a 2/12 · último contacto há 6 dias"
  function renderHist() {
    const h = S.info && S.info.history;
    if (!h) return '';
    const dd = ts => { const d = new Date(ts); return `${d.getDate()}/${d.getMonth() + 1}`; };
    const ago = ts => {
      const a = new Date(ts); a.setHours(0, 0, 0, 0); const b = new Date(); b.setHours(0, 0, 0, 0);
      const n = Math.round((b - a) / 864e5);
      return n <= 0 ? 'hoje' : n === 1 ? 'ontem' : `há ${n} dias`;
    };
    const parts = [];
    if (h.calls) {
      const sub = [h.answered ? `<span class="ok">${h.answered} atendida${h.answered === 1 ? '' : 's'}</span>` : '', h.na ? `<span class="na">${h.na} NA</span>` : ''].filter(Boolean).join(', ');
      parts.push(`<b>${h.calls} chamada${h.calls === 1 ? '' : 's'}</b>${sub ? ` (${sub})` : ''}`);
    }
    if (h.emails) parts.push(`${h.emails} email${h.emails === 1 ? '' : 's'}`);
    if (h.proposal) parts.push(`<span class="pr">proposta a ${dd(h.proposal)}</span>`);
    if (h.last) parts.push(`último contacto ${ago(h.last)}`);
    if (!parts.length) return `<div class="hist">🕘 Sem histórico — <b>primeiro contacto</b></div>`;
    return `<div class="hist">🕘 ${parts.join(' · ')}</div>`;
  }

  // alertas de leads novos na Entrada Leads (a mesma opção de Opções → "Vigiar a Entrada Leads…")
  function watchBtn() {
    return S.watchOn
      ? '<button class="ib" data-act="watch" title="Alertas de leads novos: LIGADOS (clica para desligar)">🔔</button>'
      : '<button class="ib off" data-act="watch" title="Alertas de leads novos: DESLIGADOS (clica para ligar)">🔕</button>';
  }
  async function toggleWatch() {
    const cur = (await store.get('settings')).settings || {};
    const on = cur.leadWatch === false;
    await store.set({ settings: Object.assign(cur, { leadWatch: on }) });
    S.watchOn = on; render();
    toast(on ? 'Alertas de leads novos ligados' : 'Alertas de leads novos desligados');
  }

  function render() {
    if (!root) return;
    const wrap = root.querySelector('.wrap');
    const prevBody = root.querySelector('.body');
    const scroll = prevBody ? prevBody.scrollTop : 0;
    if (!S.info) {
      wrap.innerHTML = `<div class="empty" style="position:relative">${watchBtn()}<div style="font-size:34px">📞</div><b>Assistente de Chamada</b><div>${esc(S.msg || 'A ler a ficha…')}</div>
        <button class="btn sec" style="width:auto;padding:8px 16px" data-act="resync">↻ Tentar de novo</button></div>`;
      return;
    }
    wrap.innerHTML = `
      <div class="panel">
        <div class="hd">
          <div class="t">Assistente de Chamada<small>${esc(S.info.name || 'Lead')}</small></div>
          ${watchBtn()}
          <button class="ib" data-act="refresh" title="Voltar a ler a ficha">↻</button>
          <button class="ib" data-act="settings" title="Opções e guiões">⚙</button>
        </div>
        <div class="tabs">
          <button class="${S.tab === 'origem' ? 'on' : ''}" data-act="tab" data-tab="origem">Origem &amp; Guião</button>
          <button class="${S.tab === 'qualif' ? 'on' : ''}" data-act="tab" data-tab="qualif">${S.cls && S.cls.prospect ? 'Validação' : 'Qualificação'}</button>
          <button class="${S.tab === 'wpp' ? 'on' : ''}" data-act="tab" data-tab="wpp">WhatsApp</button>
        </div>
        ${renderHist()}
        <div class="body">${S.tab === 'origem' ? renderOrigem() : S.tab === 'wpp' ? renderWpp() : renderQualif()}</div>
      </div>`;
    const b = root.querySelector('.body');
    if (b) b.scrollTop = scroll;
  }

  /* ---------- eventos ---------- */
  async function onClick(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'resync') { if (CA.resync) CA.resync(true); }
    else if (act === 'wppT') { wppSelect(+el.dataset.i, true); render(); publishNote(); }
    else if (act === 'wppCopy') { copy(S.wppText || ''); }
    else if (act === 'wppOpen') {
      const ph = S.info.phone; if (!ph) return;
      const q = `phone=${ph.number}&text=${encodeURIComponent(S.wppText || '')}`;
      if (S.settings.wppMode === 'web') chrome.tabs.create({ url: `https://web.whatsapp.com/send?${q}` });
      else { const a = document.createElement('a'); a.href = `whatsapp://send?${q}`; document.body.appendChild(a); a.click(); a.remove(); }
    }
    else if (act === 'copypitch') { const st = pitchSteps()[el.dataset.i]; if (st) copy(fill(st.texto)); }
    else if (act === 'tab') { S.tab = el.dataset.tab; render(); const b = root.querySelector('.body'); if (b) b.scrollTop = 0; }
    else if (act === 'refresh') { try { await refreshInfo(); render(); toast('Ficha relida'); } catch (e) { toast(e.message); } }
    else if (act === 'settings') { chrome.runtime.openOptionsPage(); }
    else if (act === 'watch') { await toggleWatch(); }
    else if (act === 'q') { const k = S.leadId + ':' + S.profileId + ':' + el.dataset.n; S.done[k] = !S.done[k]; render(); }
    else if (act === 'copy') { const p = S.profiles[S.profileId]; copy(fill(p[el.dataset.src])); }
    else if (act === 'pick') {
      const f = el.dataset.f, v = el.dataset.v;
      if (el.dataset.multi === '1') {
        const a = S.form[f] || []; S.form[f] = a.includes(v) ? a.filter(x => x !== v) : [...a, v];
      } else S.form[f] = S.form[f] === v ? '' : v;
      S.touched = true; saveDraft(); render();
    }
    else if (act === 'opt') { S.applyOff[el.dataset.k] = !el.checked; }
    else if (act === 'overwrite') { S.overwrite = el.checked; }
    else if (act === 'copynote') { copy(nota()); }
    else if (act === 'apply') { apply(); }
    else if (act === 'reset') {
      if (!confirmInline(el)) return;
      delete S.drafts[S.leadId]; await store.set({ drafts: S.drafts });
      S.form = defaultForm(); S.touched = false; S.log = []; render();
    }
  }

  // confirmação sem diálogos do browser: primeiro clique arma, segundo confirma
  function confirmInline(el) {
    if (el.dataset.armed) return true;
    el.dataset.armed = '1'; el.textContent = 'Clica outra vez para confirmar';
    setTimeout(() => { if (el.isConnected) { delete el.dataset.armed; el.textContent = 'Limpar qualificação deste lead'; } }, 3000);
    return false;
  }

  function onInput(e) {
    const el = e.target;
    if (el.dataset.act === 'profile') {
      S.profileId = el.value; saveDraft(); render(); return;
    }
    const f = el.dataset.f;
    if (!f) return;
    if (f === 'wppText') { S.wppText = el.value; S.wppAuto = false; publishNote(); return; }
    if (f === 'resp') {
      S.form.respostas = S.form.respostas || {};
      const r = (S.form.respostas[S.profileId] = S.form.respostas[S.profileId] || {});
      r[el.dataset.i] = el.value;
      S.touched = true; saveDraft();
      const pv = root.querySelector('#preview');
      if (pv) pv.textContent = resumo() || 'Preenche acima para gerar o texto.';
      return;
    }
    S.form[f] = el.type === 'number' ? (el.value === '' ? '' : parseInt(el.value, 10)) : el.value;
    S.touched = true; saveDraft();
    if (el.tagName === 'SELECT') { render(); return; }
    const pv = root.querySelector('#preview');
    if (pv) pv.textContent = resumo() || 'Preenche acima para gerar o texto.';
  }

  async function apply() {
    if (S.applying) return;
    S.applying = true; S.log = []; render();
    const f = S.form, ow = S.overwrite, crm = CA.crm, id = S.leadId;
    const run = async (label, fn) => {
      S.log.push({ label, st: '…' }); render();
      let r; try { r = await fn(); } catch (e) { r = { ok: false, msg: e.message }; }
      S.log[S.log.length - 1] = { label, st: r.ok ? (r.skipped ? 'skip' : 'ok') : 'err', msg: r.msg }; render();
    };
    for (const op of ops()) {
      if (!isOn(op)) continue;
      if ((await crm.leadId().catch(() => null)) !== id) { S.log.push({ label: 'Mudaste de lead — parei', st: 'err' }); break; }
      if (op.k === 'mp') await run('Market Potential', () => crm.writeText('market_potential', 'Market potential', String(f.nVeiculos), ow));
      if (op.k === 'conc') await run('Concorrência', () => crm.writeSelect('concorrência', 'Concorrência', f.concorrencia, ow));
      if (op.k === 'fim') await run('Fim do contrato', () => crm.writeDate('competitor_contract_end_date', 'Competitor Contract End Date', f.fimContrato, ow));
      if (op.k === 'problem') await run('Customer problem', () => crm.writeText('customer_problem', 'Customer problem', resumo(), ow));
      if (op.k === 'remarks') await run('Remarks', () => crm.writeText('remarks', 'Remarks', origemTxt(), ow));
      if (op.k === 'tipo') await run('Tipo de lead', () => crm.setLeadType(f.segmento === 'Empresa' ? 'Corporate' : 'Individual', ow));
    }
    S.applying = false;
    await refreshInfo(true).catch(() => {});
    render();
  }

  /* ---------- ciclo de vida ---------- */
  function ensureHost() {
    if (host && document.documentElement.contains(host)) return;
    host = document.createElement('div');
    host.id = 'ca-assistente-chamada';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${STYLE}</style><div class="wrap"></div>`;
    document.body.appendChild(host);
    root.addEventListener('click', onClick);
    root.addEventListener('input', onInput);
    root.addEventListener('change', e => { if (e.target.tagName === 'SELECT') onInput(e); });
    // pitch sem cópia
    ['copy', 'cut', 'contextmenu', 'dragstart', 'selectstart'].forEach(ev => root.addEventListener(ev, e => {
      const t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
      if (t && t.closest && t.closest('.nocopy')) e.preventDefault();
    }, true));
  }

  async function loadSettings() {
    const v = await store.get(['settings', 'profiles', 'drafts', 'ui']);
    S.settings = Object.assign({ nome: 'Cristian Silva', overwrite: false, remarks: false }, v.settings || {});
    S.watchOn = S.settings.leadWatch !== false;
    S.profiles = CA.mergeProfiles(v.profiles || {});
    S.drafts = v.drafts || {};
  }

  async function refreshInfo(keepForm) {
    const info = await CA.crm.readAll();
    if (!info || info.id !== S.leadId) return;
    S.info = info;
    const detected = S.cls && S.cls.profileId;
    S.cls = CA.classify(S.info);
    if (S.wppAuto) { S.wppIdx = null; S.wppText = null; }
    if (!S.touched && !keepForm) {
      if (!S.drafts[S.leadId] || !S.drafts[S.leadId].profileId || S.profileId === detected) S.profileId = S.cls.profileId;
      if (!S.drafts[S.leadId]) S.form = defaultForm();
    }
  }

  async function show(id, info) {
    ensureHost();
    await loadSettings();
    const same = S.leadId === id && S.info;
    S.leadId = id; S.log = []; S.applyOff = {}; S.touched = false; S.overwrite = !!S.settings.overwrite;
    if (!same) {
      S.tab = 'origem'; S.wppIdx = null; S.wppText = null;
    }
    S.info = info;
    S.cls = CA.classify(S.info);
    const d = S.drafts[id];
    S.profileId = (d && d.profileId) || S.cls.profileId;
    S.form = d ? Object.assign(defaultForm(), d.form) : defaultForm();
    render(); publishNote();
    // a ficha às vezes termina de carregar depois; volta a ler
    setTimeout(async () => { if (S.leadId === id && !S.applying) { await refreshInfo().catch(() => {}); render(); publishNote(); } }, 1800);
  }

  store.get('settings').then(v => { S.watchOn = ((v && v.settings) || {}).leadWatch !== false; if (root) render(); });
  function hide(msg) { ensureHost(); S.leadId = null; S.info = null; S.msg = msg; render(); }
  function loading() { ensureHost(); if (!S.info) { S.msg = 'A ler a ficha…'; render(); } }

  // o texto de validação atual fica disponível para o registo de chamada (calllog.js, na página do CRM)
  function publishNote() {
    if (!S.leadId || !S.form) return;
    let wtext = S.wppText;
    if (wtext == null) { const t = wppList()[wppDefaultIdx()]; wtext = t ? fill(t.texto) : ''; }
    const wpp = S.info && S.info.phone ? { number: S.info.phone.number, text: wtext } : null;
    store.set({ currentNote: { leadId: S.leadId, text: nota(), wpp, t: Date.now() } });
  }

  chrome.storage.onChanged.addListener(async (ch) => {
    if (ch.settings) {
      const on = (ch.settings.newValue || {}).leadWatch !== false;
      if (on !== S.watchOn) { S.watchOn = on; if (!S.leadId) render(); }
    }
    if (!S.leadId || (!ch.settings && !ch.profiles)) return;
    const v = await store.get(['settings', 'profiles']);
    S.settings = Object.assign({ nome: 'Cristian Silva', overwrite: false, remarks: false }, v.settings || {});
    S.profiles = CA.mergeProfiles(v.profiles || {});
    render(); publishNote();
  });

  CA.panel = { show, hide, loading, isShowing: () => !!S.info, currentLeadId: () => S.leadId };
})();
