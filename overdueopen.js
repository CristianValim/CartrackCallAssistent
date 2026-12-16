/* Botão "Abrir atrasadas" na página Minhas Tasks (/tasks):
   abre num separador novo cada lead (ou opportunity) com task em "Overdue" na lista que está à vista
   (respeita os filtros aplicados). A tabela do CRM só desenha as linhas visíveis, por isso o botão
   percorre a tabela com scroll para apanhar todas, e volta a pôr o scroll onde estava.
   O mesmo lead com várias tasks em atraso só abre uma vez.
   Mais de CONFIRM_ABOVE separadores → pede um segundo clique para confirmar. */
(() => {
  if (window.top !== window) return; // não no iframe do contador
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const CONFIRM_ABOVE = 10;
  let busy = false;
  let armed = null; // { urls, until }

  const resetBtn = () => [...document.querySelectorAll('button')].find(b => b.offsetParent && /^reset filters$/i.test((b.innerText || '').trim()));
  const dataRows = () => [...document.querySelectorAll('[role="row"]')].filter(r => !r.querySelector('[role="columnheader"]'));

  function scroller() {
    let el = dataRows()[0];
    while (el && el !== document.body) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 5) return el;
      el = el.parentElement;
    }
    return null;
  }

  const MONTHS = { january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6, august: 7, september: 8, october: 9, november: 10, december: 11 };
  function parseDate(s) {
    const m = String(s || '').match(/(\d{1,2}) ([A-Za-z]+) (\d{4}) at (\d{1,2}):(\d{2}) (AM|PM)/i);
    if (!m || MONTHS[m[2].toLowerCase()] == null) return null;
    let h = +m[4] % 12; if (/pm/i.test(m[6])) h += 12;
    return new Date(+m[3], MONTHS[m[2].toLowerCase()], +m[1], h, +m[5]).getTime();
  }
  // 0 = marketing (Google/Facebook/site… — mais quentes), 1 = outras, 2 = base de dados (DB-IMT, Prospecting)
  function priority(campaign) {
    const c = String(campaign || '');
    if (/^db[-\s]|prosp|imt\b|telemarketing|base de dados/i.test(c)) return 2;
    if (/google|adwords|cpc|facebook|meta|instagram|tiktok|linkedin|website|site|landing|vision|b2b|b2c|organic|referral|digital/i.test(c)) return 0;
    return 1;
  }
  function headerIndex(re) {
    const hs = [...document.querySelectorAll('[role="columnheader"]')];
    return hs.findIndex(h => re.test((h.innerText || '').trim()));
  }

  function collectVisible(map) {
    const iCamp = headerIndex(/^campaign$/i);
    for (const r of dataRows()) {
      if (!/\bOverdue\b/.test(r.innerText || '')) continue;
      const a = [...r.querySelectorAll('a[href]')].find(x => /\/(lead|opportunit[a-z]*)\//i.test(x.getAttribute('href') || ''));
      if (!a) continue;
      const u = new URL(a.href, location.origin);
      const key = u.pathname; // um separador por lead, mesmo com várias tasks
      const cells = [...r.querySelectorAll('[role="cell"],[role="gridcell"]')];
      const campaign = iCamp >= 0 && cells[iCamp] ? (cells[iCamp].innerText || '').trim() : '';
      const due = parseDate(r.innerText);
      const prev = map.get(key);
      if (!prev || (due && (!prev.due || due < prev.due))) {
        map.set(key, { url: u.origin + u.pathname, id: u.pathname.split('/')[2], name: (a.innerText || '').replace(/\s+/g, ' ').trim(), campaign, due, prio: priority(campaign) });
      }
    }
  }
  const sortItems = list => list.sort((x, y) => x.prio - y.prio || (x.due || 0) - (y.due || 0));

  async function collectAll() {
    const map = new Map();
    const sc = scroller();
    if (!sc) { collectVisible(map); return map; }
    const keep = sc.scrollTop;
    const step = Math.max(200, sc.clientHeight - 100);
    sc.scrollTop = 0;
    await sleep(250);
    for (let i = 0; i < 400; i++) {
      collectVisible(map);
      if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 2) break;
      sc.scrollTop += step;
      await sleep(180);
    }
    collectVisible(map);
    sc.scrollTop = keep;
    return map;
  }

  function pager() {
    const m = (document.body.innerText || '').match(/\d+ - (\d+) of (\d+)/);
    return m ? { shown: +m[1], all: +m[2] } : null;
  }

  function toast(msg, err) {
    const t = document.createElement('div'); t.classList.add('ca-ui');
    t.textContent = msg;
    t.style.cssText = `all:initial;position:fixed;right:24px;bottom:24px;z-index:2147483647;background:${err ? '#b03a3a' : '#1f8f4e'};color:#fff;padding:10px 16px;border-radius:8px;font:600 13px system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.4);max-width:420px`;
    document.body.appendChild(t); setTimeout(() => t.remove(), 4500);
  }

  function setLabel(btn, txt) { btn.textContent = txt; }
  const IDLE = '↗ Abrir atrasadas';

  async function onClick(btn) {
    if (busy) return;
    // segundo clique de confirmação
    if (armed && Date.now() < armed.until) {
      const urls = armed.urls; armed = null;
      open(urls, btn);
      return;
    }
    armed = null;
    busy = true;
    setLabel(btn, 'A procurar…');
    try {
      const map = await collectAll();
      const urls = sortItems([...map.values()]).map(v => v.url);
      if (!urls.length) { toast('Não há tasks em Overdue na lista.'); return; }
      const p = pager();
      if (p && p.all > p.shown) toast(`Atenção: a lista mostra ${p.shown} de ${p.all} tasks — só abro as desta página (aumenta o "Show … rows").`, true);
      if (urls.length > CONFIRM_ABOVE) {
        armed = { urls, until: Date.now() + 6000 };
        setLabel(btn, `Abrir ${urls.length} separadores? Clica de novo`);
        btn.style.background = '#c0392b';
        setTimeout(() => { if (armed && armed.urls === urls) { armed = null; resetLook(btn); } }, 6000);
        return;
      }
      open(urls, btn);
    } catch (e) {
      toast('Abrir atrasadas: ' + e.message, true);
    } finally {
      busy = false;
      if (!armed) resetLook(btn);
    }
  }

  function open(urls, btn) {
    let ok = false;
    try { ok = !!(chrome.runtime && chrome.runtime.id); } catch (_) {}
    if (!ok) { toast('A extensão foi atualizada — recarrega esta página (F5) e tenta outra vez.', true); resetLook(btn); return; }
    chrome.runtime.sendMessage({ type: 'openTabs', urls }, res => {
      if (chrome.runtime.lastError || !res || !res.ok) {
        toast('Não consegui abrir os separadores' + (chrome.runtime.lastError ? ': ' + chrome.runtime.lastError.message : ''), true);
      } else {
        toast(`Abri ${res.n} lead${res.n === 1 ? '' : 's'} em atraso noutros separadores.`);
      }
    });
    resetLook(btn);
  }

  function resetLook(btn) {
    setLabel(btn, IDLE);
    btn.style.background = '#f47b20';
  }

  window.CA = window.CA || {};
  window.CA.overdue = { collect: async () => sortItems([...(await collectAll()).values()]), pager };

  async function startQueue(btn) {
    if (busy) return;
    busy = true;
    btn.textContent = 'A preparar…';
    try {
      const items = sortItems([...(await collectAll()).values()]);
      if (!items.length) { toast('Não há tasks em Overdue na lista.'); return; }
      const p = pager();
      if (p && p.all > p.shown) toast(`Atenção: a lista mostra ${p.shown} de ${p.all} tasks — a fila só leva as desta página.`, true);
      const mk = items.filter(i => i.prio === 0).length;
      await new Promise(r => chrome.storage.local.set({ workQueue: { items, idx: 0, started: Date.now() } }, r));
      toast(`Fila com ${items.length} leads${mk ? ` (${mk} de marketing primeiro)` : ''} — a abrir o primeiro…`);
      setTimeout(() => { location.href = items[0].url; }, 600);
    } catch (e) {
      toast('Trabalhar atrasadas: ' + e.message, true);
    } finally {
      busy = false;
      btn.textContent = '▶ Trabalhar atrasadas';
    }
  }

  function inject() {
    if (!location.pathname.startsWith('/tasks')) return;
    const rb = resetBtn();
    if (!rb || rb.parentElement.querySelector('[data-ca-overdue-open]')) return;
    const q = document.createElement('button'); q.classList.add('ca-ui');
    q.type = 'button';
    q.dataset.caWorkQueue = '1';
    q.textContent = '▶ Trabalhar atrasadas';
    q.title = 'Abre os leads em Overdue um a um neste separador (marketing primeiro, depois os mais antigos). Ao gravar o registo de chamada passa para o seguinte.';
    q.style.cssText = 'margin-left:10px;padding:6px 12px;border:0;border-radius:6px;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;white-space:nowrap;background:#1f8f4e';
    q.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); startQueue(q); });
    rb.insertAdjacentElement('afterend', q);
    const btn = document.createElement('button'); btn.classList.add('ca-ui');
    btn.type = 'button';
    btn.dataset.caOverdueOpen = '1';
    btn.title = 'Abre num separador novo cada lead com task em Overdue (da lista com os filtros atuais) — marketing primeiro, depois os mais antigos';
    btn.style.cssText = 'margin-left:10px;padding:6px 12px;border:0;border-radius:6px;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer;white-space:nowrap;background:#f47b20';
    setLabel(btn, IDLE);
    btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); onClick(btn); });
    q.insertAdjacentElement('afterend', btn);
  }

  let timer = null;
  let __iv = null; const __obs = new MutationObserver(() => {
    if (!window.CA.alive()) { __obs.disconnect(); clearInterval(__iv); return; }
    if (timer) return;
    timer = setTimeout(() => { timer = null; inject(); }, 400);
  });
  __obs.observe(document.documentElement, { childList: true, subtree: true });
  inject();
})();
