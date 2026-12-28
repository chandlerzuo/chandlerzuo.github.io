/* app-bridge.js: the course inside the iOS app (../geometry_app, DESIGN.md section 4).
 * Does nothing at all on the website: everything here runs only when the app has defined window.GEO_APP
 * (a WKUserScript at document start). Load it first, before the other scripts, so it also reports their errors.
 *
 * In app mode:
 *   - js/game.js reads its state from GEO_APP.state, never touches localStorage, and calls GeoApp.hook(…) on
 *     saves, right and wrong answers, a boss win, the finish button and the end of its boot;
 *   - the site chrome (top bar, language switch, footer, previous/next links, level banners, save-code UI) is
 *     hidden: the app has its own;
 *   - GEO_APP.bite > 0 shows only that bite (js/bites.js) and adds a bite-end card whose Continue button posts
 *     `biteDone`;
 *   - links to lessons, the rulebook and the glossary post `open` instead of navigating;
 *   - 🔊 buttons (GEO_APP.narration) post `speak` with plain text; JS errors and console errors post `log`.
 * Messages go to window.webkit.messageHandlers.geo.postMessage(msg).
 */
(function () {
  'use strict';
  const APP = window.GEO_APP;
  if (!APP || typeof APP !== 'object') return; // the website: nothing changes

  // ------------------------------------------------------------ messages
  function post(msg) {
    try { window.webkit.messageHandlers.geo.postMessage(msg); } catch (e) { /* no native side (a test page) */ }
  }
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const errText = (e) => (e && (e.stack || e.message)) || String(e);
  window.addEventListener('error', (e) => post({ type: 'log', level: 'error', message: `${e.message || 'error'} (${(e.filename || '').split('/').slice(-2).join('/')}:${e.lineno || 0})` }));
  window.addEventListener('unhandledrejection', (e) => post({ type: 'log', level: 'error', message: 'unhandled rejection: ' + errText(e.reason) }));
  for (const level of ['error', 'warn']) {
    const orig = console[level];
    console[level] = function (...args) { try { post({ type: 'log', level, message: args.map((a) => (a instanceof Error ? errText(a) : typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ') }); } catch (e) { /* ignore */ } return orig.apply(console, args); };
  }

  // ------------------------------------------------------------ chrome
  document.documentElement.classList.add('geo-app');
  // The rule-card, glossary, practice and placement screens don't follow links to lessons or other pages: show
  // those links as plain text there, rather than links that do nothing when tapped.
  if (/\/(glossary|rulebook|placement)\.html$/.test(location.pathname) || (window.GEO_APP && window.GEO_APP.practice)) document.documentElement.classList.add('geo-nolinks');
  const CSS = `
.geo-app .topbar,.geo-app .site-foot,.geo-app .fb,.geo-app .lesson-nav,.geo-app .lang-sw,.geo-app .save-nudge,.geo-app #progress,
.geo-app .level-resume,.geo-app .level-banner,.geo-app .level-check,.geo-app .geo-off{display:none!important}
.speak{border:none;background:none;cursor:pointer;font-size:.8em;padding:0 4px;margin-left:4px;vertical-align:middle;line-height:1;min-height:0}
.speak:active{transform:scale(.9)}
.bite-end{margin:26px auto;max-width:640px;padding:18px 20px;border-radius:22px;background:#fffbeb;border:3px solid #fde68a;text-align:center}
.bite-end.done{background:#f0fdf4;border-color:#86efac}
.bite-end .be-title{font-weight:900;font-size:22px}
.bite-end .be-stars{font-weight:800;font-size:18px;margin:6px 0}
.bite-end .be-msg{color:var(--muted,#6b7280);margin:4px 0 10px}
.bite-end .be-go{font-size:19px;font-weight:900;padding:12px 26px;border-radius:999px;border:none;background:#16a34a;color:#fff;min-height:48px}
.bite-end .be-go:disabled{background:#d1d5db;color:#6b7280}
.geo-app body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.geo-app input,.geo-app textarea{-webkit-user-select:text;user-select:text}
.geo-nolinks a[href]:not([href^="#"]){pointer-events:none;color:inherit;text-decoration:none}
.geo-nolinks .gl-card,.geo-nolinks .back-link{display:none!important}
`;
  const st = document.createElement('style'); st.id = 'geo-app-css'; st.textContent = CSS;
  (document.head || document.documentElement).appendChild(st);

  // ------------------------------------------------------------ helpers
  const lang = () => (window.GEO_I18N && GEO_I18N.lang) || (window.Game && Game.LANG) || 'en';
  const t = (en, vars) => (window.Game && Game.t ? Game.t(en, vars) : en);
  const unlocked = Array.isArray(APP.unlocked) ? new Set(APP.unlocked) : null;
  const lessonId = () => (document.body && document.body.dataset.lesson) || null;
  const state = () => (window.Game && Game.state) || APP.state || {};

  /** Plain text of an element for narration: no pictures, boards, scripts, buttons or star marks. */
  function plainText(el, drop) {
    const c = el.cloneNode(true);
    c.querySelectorAll('svg, script, style, button, input, textarea, select, .geo, .speak, .q-star, .ch-star, .pf-star, .tag, .rv-pic' + (drop ? ', ' + drop : '')).forEach((e) => e.remove());
    return (c.textContent || '').replace(/\s+/g, ' ').trim();
  }
  function speakButton(getText) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'speak'; b.textContent = '🔊';
    b.title = t('Read aloud'); b.setAttribute('aria-label', t('Read aloud'));
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); const text = getText(); if (text) post({ type: 'speak', text, lang: lang() }); });
    return b;
  }
  /** 🔊 buttons: each story / explanation section (by its heading), each quiz question, challenge and proof. */
  function addSpeak(rootEl) {
    if (APP.narration === false) return;
    const scope = rootEl || document;
    scope.querySelectorAll('main section > h2, .wrap > h2').forEach((h2) => {
      if (h2.querySelector('.speak')) return;
      const sec = h2.parentElement;
      h2.appendChild(speakButton(() => plainText(sec, '.challenge, .quiz, .proof, .checkup, .rule-card, .stepper .st-ctrl, details, .rv-items, .boss-win, .fin-live, .fin-msg, .fin-cards, .finish-btn')));
    });
    scope.querySelectorAll('.q-q').forEach((q) => {
      if (q.querySelector('.speak')) return;
      const box = q.parentElement;
      q.appendChild(speakButton(() => [plainText(q), ...[...box.querySelectorAll('.q-opt')].map((o) => plainText(o))].filter(Boolean).join('. ')));
    });
    scope.querySelectorAll('.ch-head').forEach((hd) => {
      if (hd.querySelector('.speak')) return;
      const tx = hd.querySelector('.ch-text'); if (!tx) return;
      tx.after(speakButton(() => plainText(tx)));
    });
    scope.querySelectorAll('.pf-head .pf-title').forEach((ti) => {
      if (ti.querySelector('.speak')) return;
      const head = ti.parentElement;
      ti.appendChild(speakButton(() => plainText(head)));
    });
    scope.querySelectorAll('.dot-says .bubble').forEach((bb) => {
      if (bb.querySelector('.speak')) return;
      bb.appendChild(speakButton(() => plainText(bb)));
    });
  }

  // ------------------------------------------------------------ links -> `open`
  function slugToId(slug) {
    const L = window.Course && Course.LESSONS.find((l) => l.slug === slug);
    return L ? L.id : null;
  }
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]'); if (!a) return;
    const raw = a.getAttribute('href') || '';
    if (raw.startsWith('#') || raw.startsWith('javascript:')) return; // in-page
    let u; try { u = new URL(a.href, location.href); } catch (err) { return; }
    if (u.href.split('#')[0] === location.href.split('#')[0]) return; // this page, another place on it
    e.preventDefault();
    const hash = u.hash ? decodeURIComponent(u.hash.slice(1)) : undefined;
    const file = u.pathname.split('/').pop();
    const lm = u.pathname.match(/\/lessons\/([^/]+)\.html$/);
    if (lm) {
      const id = slugToId(lm[1]);
      if (!id) { post({ type: 'log', level: 'warn', message: 'link to an unknown lesson: ' + raw }); return; }
      if (unlocked && !unlocked.has(id)) { if (window.Game) Game.toast('🔒 ' + t('This lesson is still locked.')); return; }
      post(Object.assign({ type: 'open', target: 'lesson', id }, hash ? { hash } : {}));
    } else if (file === 'rulebook.html' || file === 'glossary.html') {
      const msg = { type: 'open', target: file === 'rulebook.html' ? 'rulebook' : 'glossary' };
      const rule = u.searchParams.get('rule'); if (rule) msg.id = rule;
      if (hash) msg.hash = hash;
      post(msg);
    } else post({ type: 'log', level: 'info', message: 'link not followed in the app: ' + raw });
  }, true);

  // ------------------------------------------------------------ bites
  let bites = [], bite = null, card = null, seenEnd = false;
  function biteStars(b) {
    const s = state(), stars = b.keys.filter((k) => s.stars && s.stars[k]).length, perfect = b.keys.filter((k) => s.perfect && s.perfect[k]).length;
    return { stars, perfect, total: b.keys.length };
  }
  // a bite without stars is done once its end is seen; its Continue button always works (native records it)
  const biteDone = (b) => (b.keys.length ? GeoBites.done(b, state()) : true);
  function updateCard() {
    if (!card || !bite) return;
    const S = biteStars(bite), ok = biteDone(bite), k = bites.length;
    card.classList.toggle('done', ok && (bite.keys.length > 0 || seenEnd));
    card.querySelector('.be-title').textContent = ok ? t('Bite {n} of {k} done!', { n: bite.n, k }) : t('End of bite {n} of {k}', { n: bite.n, k });
    card.querySelector('.be-stars').innerHTML = S.total ? `⭐ ${S.stars} / ${S.total}${S.perfect ? ` · ✨ ${S.perfect}` : ''}` : '';
    card.querySelector('.be-msg').textContent = ok ? '' : S.total ? t('Win every ⭐ in this bite to continue.') : '';
    card.querySelector('.be-go').disabled = !ok;
  }
  function showBite(n) {
    bite = bites[Math.min(n, bites.length) - 1];
    if (n > bites.length) post({ type: 'log', level: 'warn', message: `bite ${n} asked for, but the lesson has ${bites.length}: showing bite ${bite.n}` });
    const keep = new Set(bite.els);
    const main = document.querySelector('main');
    // hide every element of <main> (and of a review lesson's wrapper) that is not in this bite
    const hideOutside = (parent) => [...parent.children].forEach((e) => {
      if (keep.has(e)) return;
      if ([...keep].some((k) => e.contains(k))) hideOutside(e); else e.classList.add('geo-off');
    });
    hideOutside(main);
    card = document.createElement('div'); card.className = 'bite-end'; card.id = 'bite-end';
    card.innerHTML = '<div class="be-title"></div><div class="be-stars"></div><div class="be-msg"></div><button class="be-go" type="button"></button>';
    const go = card.querySelector('.be-go'); go.textContent = t('Continue ▶');
    go.onclick = () => {
      if (!biteDone(bite)) return;
      const S = biteStars(bite);
      if (window.Game && Game.burst) Game.burst(go, 40);
      post({ type: 'biteDone', lesson: lessonId(), bite: bite.n, stars: S.stars, perfect: S.perfect });
    };
    const last = bite.els[bite.els.length - 1];
    last.after(card);
    // a bite with no stars is done once its end has been seen
    if (!bite.keys.length && 'IntersectionObserver' in window) {
      const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { seenEnd = true; updateCard(); io.disconnect(); } });
      io.observe(card);
    }
    updateCard();
    window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------ hooks called by js/game.js
  const hooks = {
    save(s) { post({ type: 'save', state: clone(s) }); updateCard(); },
    right() { post({ type: 'haptic', kind: 'success' }); },
    wrong() { post({ type: 'haptic', kind: 'error' }); },
    bossWin() { post({ type: 'haptic', kind: 'win' }); },
    lessonDone(id) { post({ type: 'lessonDone', lesson: id }); },
    booted() {
      const id = lessonId();
      if (id && window.GeoBites && window.Course && Course.lesson(id)) {
        bites = GeoBites.split(document);
        post({ type: 'ready', lesson: id, bites: clone(bites) });
        if (+APP.bite > 0 && bites.length) showBite(+APP.bite);
      }
      addSpeak(document);
      // components drawn later (worked-example frames, practice questions) get their 🔊 buttons too
      if (APP.narration !== false && 'MutationObserver' in window) {
        let pending = false;
        new MutationObserver(() => { if (pending) return; pending = true; setTimeout(() => { pending = false; addSpeak(document); }, 50); })
          .observe(document.body, { childList: true, subtree: true });
      }
    },
  };
  window.addEventListener('pagehide', () => post({ type: 'stopSpeaking' }));

  window.GeoApp = {
    v: 1, post, addSpeak, plainText,
    hook(name, ...args) { try { if (hooks[name]) hooks[name](...args); } catch (e) { post({ type: 'log', level: 'error', message: `app hook ${name}: ${errText(e)}` }); } },
    get bites() { return bites; },
    get bite() { return bite; },
  };
})();
