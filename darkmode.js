/* Modo escuro do MiCRM (Opções → "Modo escuro no MiCRM"; ligado por defeito — o dark.css aplica-o).
   Além de ligar/desligar, marca com .ca-keepdark os elementos que já são escuros no CRM (fundo cinzento
   escuro: cabeçalhos, a janela da chamada…), para o filtro não os pôr brancos. Só olha para o que vai
   aparecendo na página (poucos ms). */
(() => {
  // ficheiros abertos a partir do CRM (PDF das propostas, imagens…) não são a aplicação: sem modo escuro
  if (document.contentType && document.contentType !== 'text/html') { document.documentElement.classList.add('ca-nodark'); return; }
  let on = true;
  const set = v => { on = v; document.documentElement.classList.toggle('ca-nodark', !v); if (v) scanAll(); else document.querySelectorAll('iframe').forEach(darkIframe); };
  try {
    chrome.storage.local.get('settings', v => set(!(v.settings && v.settings.darkMode === false)));
    chrome.storage.onChanged.addListener(ch => { if (ch.settings) set(!(ch.settings.newValue && ch.settings.newValue.darkMode === false)); });
  } catch (_) {}

  // cinzento escuro "neutro" e opaco (os botões coloridos, como o azul do Next Lead, ficam como estão)
  function isDark(e) {
    const c = getComputedStyle(e).backgroundColor;
    const m = c.match(/[\d.]+/g);
    if (!m) return false;
    const [r, g, b, a = 1] = m.map(Number);
    if (a < 0.6) return false;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 40) return false;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 < 0.3;
  }
  function scan(root) {
    if (!on || !root || root.nodeType !== 1) return;
    if (root.closest('.ca-ui')) return;
    const els = [root, ...root.querySelectorAll('*')];
    for (const e of els) {
      if (e.classList.contains('ca-ui') || e.tagName === 'IFRAME' || e.tagName === 'svg' || e.closest('svg')) continue;
      e.classList.toggle('ca-keepdark', isDark(e));
    }
  }
  function scanAll() { if (document.body) scan(document.body); document.querySelectorAll('iframe').forEach(darkIframe); }

  /* Emails (e outros iframes do próprio CRM): escurece-se o conteúdo por dentro com o mesmo filtro e a
     página não volta a inverter o iframe → fundo escuro, letra clara, imagens normais. Os iframes
     escondidos da extensão (fora do ecrã) ficam de fora. */
  const IFR_CSS = `:root{color-scheme:dark!important;background:#fff!important;filter:invert(.9) hue-rotate(180deg) brightness(1.12)!important}
body{color:#000;background-color:transparent}
img,video,canvas,picture,[style*="background-image"]{filter:invert(.992) hue-rotate(180deg) brightness(1.134)!important}
picture img{filter:none!important}`;
  function darkIframe(f) {
    if (!f || f.tagName !== 'IFRAME') return;
    if (!f.dataset.caIfrHook) { f.dataset.caIfrHook = '1'; f.addEventListener('load', () => darkIframe(f)); }
    if (/-20000px/.test(f.style.left || '')) return; // iframes de trabalho da extensão
    let d = null;
    try { d = f.contentDocument; } catch (_) {}
    if (!d || !d.documentElement) return; // de outro domínio: fica como o Chrome o mostrar
    let st = d.getElementById('ca-dark-ifr');
    if (!on) { if (st) st.remove(); f.classList.remove('ca-ifr'); return; }
    if (!st) {
      st = d.createElement('style');
      st.id = 'ca-dark-ifr';
      st.textContent = IFR_CSS;
      (d.head || d.documentElement).appendChild(st);
    }
    f.classList.add('ca-ifr');
  }

  let pending = new Set(), timer = null;
  const flush = () => {
    timer = null;
    try { if (!chrome.runtime || !chrome.runtime.id) { obs.disconnect(); return; } } catch (_) { obs.disconnect(); return; }
    const list = [...pending]; pending = new Set();
    for (const n of list) if (n.isConnected) {
      scan(n);
      if (n.tagName === 'IFRAME') darkIframe(n); else if (n.querySelectorAll) n.querySelectorAll('iframe').forEach(darkIframe);
    }
  };
  const obs = new MutationObserver(recs => {
    if (!on) return;
    for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1 && !(n.classList && n.classList.contains('ca-ui'))) pending.add(n);
    if (pending.size && !timer) timer = setTimeout(flush, 120);
  });
  const start = () => { scanAll(); obs.observe(document.body, { childList: true, subtree: true }); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
