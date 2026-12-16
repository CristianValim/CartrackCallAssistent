(() => {
  const CA = window.CA;
  const $ = id => document.getElementById(id);
  const get = k => new Promise(r => chrome.storage.local.get(k, r));
  const set = o => new Promise(r => chrome.storage.local.set(o, r));
  let settings = {};
  const pitchToText = a => a.map(st => `## ${st.titulo}\n${st.texto}`).join('\n\n');
  const textToPitch = t => t.split(/^##\s*/m).map(b => b.trim()).filter(Boolean).map(b => {
    const i = b.indexOf('\n');
    return i < 0 ? { titulo: b, texto: '' } : { titulo: b.slice(0, i).trim(), texto: b.slice(i + 1).trim() };
  });
  function flash(id, msg) { $(id).textContent = msg; setTimeout(() => { $(id).textContent = ''; }, 2000); }
  const lines = t => t.split('\n').map(s => s.trim()).filter(Boolean);

  const DEF_TEAM = 'b4c8aa85-08b3-4822-a32c-e2bc15e7dc5c';
  const DEF_CAMP = ['Mercadorias = 50', 'Autocarros = 45', 'Transitários = 40', 'Rent-a-cargo = 40', 'Rent-a-car = 38',
    'Hiring Radar = 35', 'Pronto-socorro = 30', 'Transporte de crianças (acessório) = 12',
    'Transporte de crianças = 22', 'Táxis = 8', '* = 15'].join('\n');
  async function init() {
    const v = await get('settings');
    settings = v.settings || {};
    const s = Object.assign({ nome: 'Cristian Silva', naOutcome: 'Unattended / Did not respond', naNote: 'NA', naWppNote: 'NA - WPP enviado', cbOn: true, cbAm: 10, cbPm: 14 }, settings);
    $('nome').value = s.nome;
    $('naOutcome').value = s.naOutcome; $('naNote').value = s.naNote; $('naWppNote').value = s.naWppNote;
    $('laterOutcome').value = s.laterOutcome || 'Busy / Call back later'; $('laterNote').value = s.laterNote || 'Ocupado, pediu para ligar mais tarde';
    $('cbOn').checked = s.cbOn !== false; $('cbAm').value = s.cbAm; $('cbPm').value = s.cbPm;
    $('leadWatch').checked = s.leadWatch !== false;
    $('darkMode').checked = s.darkMode !== false;
    $('dailyGoal').value = +s.dailyGoal > 0 ? +s.dailyGoal : 60;
    $('queueAutoNext').checked = s.queueAutoNext !== false;
    $('cbRemind').checked = s.cbRemind !== false;
    $('prospectEmail').checked = s.prospectEmail !== false;
    $('leadTeams').value = ((s.leadTeams && s.leadTeams.length) ? s.leadTeams : ['CC - Entrada de Leads', 'CC - Entrada Vision (B2B)', 'CC - Entrada Vision (B2C)']).join('\n');
    $('huntCamp').value = settings.huntCamp || DEF_CAMP;
    $('huntTop').value = +settings.huntTop > 0 ? +settings.huntTop : 30;
    $('huntTeam').value = settings.huntTeam || DEF_TEAM;
    $('wppMode').value = settings.wppMode === 'web' ? 'web' : 'app';
    $('wpp').value = pitchToText((settings.wpp && settings.wpp.length) ? settings.wpp : CA.WPP);
  }

  // botão rápido 🔔/🔕 no topo: liga/desliga os alertas de leads novos já, sem Guardar
  // (é a mesma opção da caixa "Vigiar a Entrada Leads…"; as duas ficam sincronizadas)
  function paintWatch(on) {
    const b = $('watchQuick');
    b.classList.toggle('off', !on);
    b.querySelector('.ic').textContent = on ? '🔔' : '🔕';
    b.querySelector('.st').textContent = on ? 'Ligados' : 'Desligados';
  }
  $('watchQuick').addEventListener('click', async () => {
    const cur = (await get('settings')).settings || {};
    await set({ settings: Object.assign(cur, { leadWatch: cur.leadWatch === false }) });
  });
  get('settings').then(v => paintWatch(((v && v.settings) || {}).leadWatch !== false));
  chrome.storage.onChanged.addListener(ch => {
    if (!ch.settings) return;
    const on = (ch.settings.newValue || {}).leadWatch !== false;
    $('leadWatch').checked = on; paintWatch(on);
  });

  $('wppMode').addEventListener('change', async () => {
    const v = await get('settings');
    settings = Object.assign({}, v.settings || {}, { wppMode: $('wppMode').value });
    await set({ settings });
    flash('okWpp', 'Guardado ✓');
  });
  $('saveWpp').addEventListener('click', async () => {
    const v = await get('settings');
    settings = Object.assign({}, v.settings || {}, { wpp: textToPitch($('wpp').value), wppMode: $('wppMode').value });
    await set({ settings });
    flash('okWpp', 'Mensagens guardadas ✓');
  });
  $('resetWpp').addEventListener('click', async () => {
    const v = await get('settings');
    settings = Object.assign({}, v.settings || {}); delete settings.wpp;
    await set({ settings });
    $('wpp').value = pitchToText(CA.WPP);
    flash('okWpp', 'Repostas as originais ✓');
  });

  $('saveGeral').addEventListener('click', async () => {
    const cur = (await get('settings')).settings || {};
    settings = Object.assign(cur, { nome: $('nome').value.trim() || 'Cristian Silva', naOutcome: $('naOutcome').value.trim() || 'Unattended / Did not respond', naNote: $('naNote').value.trim() || 'NA', naWppNote: $('naWppNote').value.trim() || 'NA - WPP enviado',
      cbOn: $('cbOn').checked, cbAm: parseInt($('cbAm').value, 10) || 10, cbPm: parseInt($('cbPm').value, 10) || 14,
      leadTeams: lines($('leadTeams').value), leadWatch: $('leadWatch').checked, darkMode: $('darkMode').checked, dailyGoal: Math.max(1, parseInt($('dailyGoal').value, 10) || 60), queueAutoNext: $('queueAutoNext').checked, cbRemind: $('cbRemind').checked, prospectEmail: $('prospectEmail').checked,
      laterOutcome: $('laterOutcome').value.trim() || 'Busy / Call back later', laterNote: $('laterNote').value.trim() || 'Ocupado, pediu para ligar mais tarde' });
    await set({ settings });
    flash('okGeral', 'Guardado ✓');
  });

  $('saveHunt').addEventListener('click', async () => {
    const cur = (await get('settings')).settings || {};
    settings = Object.assign(cur, { huntCamp: $('huntCamp').value.trim() || DEF_CAMP, huntTop: Math.max(1, parseInt($('huntTop').value, 10) || 30), huntTeam: $('huntTeam').value.trim() || DEF_TEAM });
    await set({ settings });
    flash('okHunt', 'Guardado ✓');
  });
  $('resetHunt').addEventListener('click', async () => {
    const cur = (await get('settings')).settings || {};
    delete cur.huntCamp; settings = cur;
    await set({ settings });
    $('huntCamp').value = DEF_CAMP;
    flash('okHunt', 'Repostos ✓');
  });

  init();
})();
