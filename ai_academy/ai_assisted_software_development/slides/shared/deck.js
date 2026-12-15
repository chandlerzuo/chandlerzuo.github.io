/*
 * deck.js: initializes reveal.js with the course defaults and wires viz.js
 * steppers to slide changes and keyboard shortcuts.
 *
 * Load order in each deck: reveal.js, plugins, viz.js, deck.js, then the deck's
 * own <script> that creates visualizations (inside Deck.ready(() => { ... })
 * or directly; both work).
 */
(function () {
  'use strict';
  const here = document.currentScript && document.currentScript.src;
  const base = here ? new URL('.', here) : new URL('../shared/', location.href);
  const katexBase = new URL('../vendor/katex', base).href;

  const readyFns = [];
  let isReady = false;
  window.Deck = {
    ready(fn) { if (isReady) fn(); else readyFns.push(fn); },
  };

  const plugins = [];
  if (window.RevealHighlight) plugins.push(RevealHighlight);
  if (window.RevealNotes) plugins.push(RevealNotes);
  if (window.RevealZoom) plugins.push(RevealZoom);
  if (window.RevealMath && RevealMath.KaTeX) plugins.push(RevealMath.KaTeX);

  // Footer with the deck title (from <body data-footer="...">)
  const footerText = document.body.getAttribute('data-footer');
  if (footerText) {
    const f = document.createElement('div');
    f.className = 'deck-footer';
    f.textContent = footerText;
    document.body.append(f);
  }

  // Language switch: decks come in sets, index.html (English), index.zh.html, index.es.html.
  (function () {
    const m = location.pathname.match(/\/index(\.[a-z]{2})?\.html$/) || (location.pathname.endsWith('/') ? [] : null);
    if (!m) return;
    const l = (document.documentElement.lang || 'en').toLowerCase();
    const cur = /^zh-(hant|tw|hk|mo)/.test(l) ? 'zh-hant' : l.slice(0, 2);
    const langs = [['en', 'English', 'index.html'], ['zh', '简体中文', 'index.zh.html'], ['zh-hant', '繁體中文', 'index.zh-hant.html'], ['es', 'Español', 'index.es.html']];
    const box = document.createElement('div');
    box.className = 'lang-switch';
    box.style.cssText = 'position:fixed;top:10px;right:14px;z-index:30;display:flex;gap:6px;opacity:.7';
    box.onmouseenter = () => { box.style.opacity = 1; };
    box.onmouseleave = () => { box.style.opacity = .7; };
    for (const [code, name, file] of langs) {
      if (code === cur) continue;
      const a = document.createElement('a');
      a.textContent = name;
      a.href = file + location.hash;
      a.hreflang = { zh: 'zh-Hans', 'zh-hant': 'zh-Hant' }[code] || code;
      a.style.cssText = 'font:600 13px/1 system-ui,sans-serif;color:#555;background:rgba(255,255,255,.85);border:1px solid #ccc;border-radius:6px;padding:5px 9px;text-decoration:none';
      box.append(a);
    }
    document.body.append(box);
  })();

  // Copyright watermark on every slide (also in ?print-pdf) and on every graph.
  const WM = '© 2026 Chandler Zuo';
  function markSlides() {
    document.querySelectorAll('.reveal .slides section').forEach((sec) => {
      if (sec.querySelector(':scope > section') || sec.querySelector(':scope > .wm-slide')) return; // stacks: mark the leaves
      const d = document.createElement('div');
      d.className = 'wm-slide'; d.setAttribute('aria-hidden', 'true'); const hl = (document.documentElement.lang || 'en').toLowerCase();
      d.textContent = WM + ' · ' + (/^zh-(hant|tw|hk|mo)/.test(hl) ? '保留所有權利' : hl.startsWith('zh') ? '保留所有权利' : hl.startsWith('es') ? 'Todos los derechos reservados' : 'All rights reserved');
      d.style.cssText = 'position:absolute;left:50%;top:694px;transform:translateX(-50%);white-space:nowrap;font:700 15px/1 system-ui,sans-serif;color:#64748b;opacity:.6;pointer-events:none;user-select:none;letter-spacing:.02em;z-index:5;text-shadow:0 0 3px #fff';
      sec.append(d);
    });
  }
  function markGraphs() {
    document.querySelectorAll('.reveal .slides svg[viewBox]').forEach((svg) => {
      if (svg.querySelector(':scope > .wm')) return;
      const vb = svg.viewBox.baseVal; if (!vb || vb.width < 120 || vb.height < 60) return;
      const fs = Math.max(9, Math.min(16, vb.width * 0.022));
      const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      t.setAttribute('x', vb.x + vb.width - fs * 0.5); t.setAttribute('y', vb.y + vb.height - fs * 0.4);
      t.setAttribute('text-anchor', 'end'); t.setAttribute('font-size', fs.toFixed(1)); t.setAttribute('class', 'wm'); t.setAttribute('aria-hidden', 'true');
      t.setAttribute('style', 'fill:#64748b;fill-opacity:.6;font-weight:700;font-family:system-ui,sans-serif;pointer-events:none;user-select:none;stroke:#fff;stroke-opacity:.6;stroke-width:3px;paint-order:stroke');
      t.textContent = WM;
      svg.append(t);
    });
  }
  window.Deck.watermark = () => { markSlides(); markGraphs(); };

  const vizKeys = {
    221: () => { const v = Viz.current(Reveal.getCurrentSlide()); if (v) { v.pause(); v.step(1); } }, // ]
    219: () => { const v = Viz.current(Reveal.getCurrentSlide()); if (v) { v.pause(); v.step(-1); } }, // [
    220: () => { const v = Viz.current(Reveal.getCurrentSlide()); if (v) v.toggle(); }, // backslash
  };

  // Mouse wheel / trackpad scrolling: scroll down = next, scroll up = previous.
  // Skips pinch-zoom, overview mode, and elements that can still scroll themselves
  // (e.g. long code blocks). One step per gesture: after a step, further wheel
  // events (including trackpad inertia) are ignored until the wheel goes quiet.
  (function () {
    let lockedUntil = 0;
    function canScroll(el, dy) {
      for (; el && el !== document.body && el.nodeType === 1; el = el.parentElement) {
        const oy = getComputedStyle(el).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
          if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
        }
      }
      return false;
    }
    window.addEventListener('wheel', (e) => {
      if (e.ctrlKey || !window.Reveal || !Reveal.isReady || !Reveal.isReady()) return;
      if (Reveal.isOverview() || Reveal.isOverlayOpen()) return;
      const dy = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : 0;
      if (!dy || canScroll(e.target, dy)) return;
      e.preventDefault();
      const now = Date.now();
      if (now < lockedUntil) { lockedUntil = Math.max(lockedUntil, now + 150); return; }
      lockedUntil = now + 400;
      if (dy > 0) Reveal.next(); else Reveal.prev();
    }, { passive: false });
  })();

  Reveal.initialize({
    width: 1280,
    height: 720,
    margin: 0.04,
    minScale: 0.2,
    maxScale: 2.0,
    hash: true,
    slideNumber: 'c/t',
    showSlideNumber: 'all',
    transition: 'slide',
    transitionSpeed: 'fast',
    backgroundTransition: 'fade',
    center: false,
    controlsTutorial: false,
    pdfSeparateFragments: false,
    keyboard: vizKeys,
    katex: { local: katexBase, trust: false },
    highlight: { highlightOnLoad: true },
    plugins,
  }).then(() => {
    if (window.Viz) Viz.autoInit();
    isReady = true;
    readyFns.splice(0).forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    if (window.Viz) Viz.onSlide(Reveal.getCurrentSlide());
    Deck.watermark();
    Reveal.on('slidechanged', (e) => { if (window.Viz) Viz.onSlide(e.currentSlide); markGraphs(); });
    // visualizations redraw their SVGs as they step: re-mark after any change
    let pending = false;
    new MutationObserver(() => { if (pending) return; pending = true; requestAnimationFrame(() => { pending = false; markGraphs(); }); })
      .observe(document.querySelector('.reveal .slides'), { childList: true, subtree: true });
    Reveal.layout();
  });
})();
