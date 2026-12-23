/* game.js: the playful layer. Stars, rule cards, challenges, quizzes and proof puzzles.
 * Progress lives in localStorage, so it stays on this device and nothing is sent anywhere. (In the iOS app,
 * window.GEO_APP holds it instead: see js/app-bridge.js.)
 */
(function () {
  'use strict';
  const KEY = 'learning-geometry-v1';
  const ROOT = /\/lessons\//.test(location.pathname) ? '../' : '';
  // Languages: English at the course root, translations in <code>/ (same file names). The list is Course.LANGS
  // (js/course.js); only ready languages are offered in the language switch.
  const I18N = window.GEO_I18N || null;
  const ALL_LANGS = (window.Course && Course.LANGS) || [{ code: 'en', html: 'en', name: 'English', ready: true, academy: true }];
  // A page whose js/i18n/<code>.js isn't written yet (a new translation) still knows its language from <html lang>.
  const LANG = (I18N && I18N.lang) || (() => {
    const hl = (document.documentElement.lang || '').toLowerCase(), L = ALL_LANGS.find((x) => x.html.toLowerCase() === hl);
    return L ? L.code : 'en';
  })();
  const LANGS = ALL_LANGS.filter((x) => x.ready || x.code === LANG);
  const COURSE_ROOT = ROOT + (LANG === 'en' ? '' : '../'); // path to the course folder (learning_geometry/)
  /** UI words, keyed by the English text; {name} placeholders are filled from vars. */
  const t = (en, vars) => { const u = I18N && I18N.ui; let s = (u && u[en]) || en; if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]); return s; };
  // Star keys come from the English wording (or an explicit id). Translated pages reuse the English
  // keys, recorded in order in js/keys.js, so progress is shared by every language.
  let seq = 0;
  const keyLog = [];
  function autoKey(o, en) {
    const n = seq++;
    let k = o.id;
    if (!k) { const K = LANG !== 'en' && window.GEO_KEYS && window.GEO_KEYS[current]; k = (K && K[n]) || en; }
    keyLog.push(k); return k;
  }
  const $ = (s, r = document) => r.querySelector(s);
  const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const host = (el) => (typeof el === 'string' ? document.querySelector(el) : el);
  // The iOS app (js/app-bridge.js) defines window.GEO_APP: the state comes from it, nothing is stored in
  // localStorage, and the bridge hears about saves, answers and the finish. On the website all of this is off.
  const IN_APP = !!(window.GEO_APP && typeof window.GEO_APP === 'object');
  // Website only: the browser-tab and home-screen icon (the app icon, the rule card, geometry_app/design/).
  if (!IN_APP && !document.querySelector('link[rel~=icon]')) {
    for (const [rel, file] of [['icon', 'favicon-32.png'], ['apple-touch-icon', 'icon-180.png']]) {
      const l = document.createElement('link'); l.rel = rel; l.href = COURSE_ROOT + 'img/' + file; document.head.appendChild(l);
    }
  }
  const appHook = (name, ...a) => { if (IN_APP && window.GeoApp) window.GeoApp.hook(name, ...a); };

  // ------------------------------------------------------------ progress
  // The saved state (localStorage, and save codes) is:
  //   stars:   { 'lesson:key': 1 }       one per solved challenge / quiz / proof (earned on completion)
  //   cards:   { ruleId: time }          collected rule cards (a theorem card is "proved", unless it is in `tested`)
  //   done:    { lesson: time }          lessons where the student pressed "Finish this lesson"
  //   perfect: { 'lesson:key': 1 }       ✨ solved with no wrong tries            (added later: may be missing)
  //   miss:    { 'lesson:key': n }       how many wrong tries an item has had     (added later: may be missing)
  //   tested:  { ruleId: time }          theorem cards collected by a "test it by dragging" challenge, whose
  //                                      Deep-dive proof isn't finished yet       (added later: may be missing)
  //   prefs:   { quick: bool }           one-tap reason picks                     (added later: may be missing)
  //   savedAt: n                         how many lessons were finished when the last save code was made
  //   v:       3                          which lesson ids the save uses: 1 (no v) the 47 original lessons, 2 the
  //                                      140 lessons of the first split (December 2026), 3 the current lessons.
  //                                      Older saves are migrated step by step (migrate, with js/migrate.js).
  // Old saves only have stars/cards/done; the defaults below fill in the rest.
  function load() {
    if (IN_APP) {
      const s = JSON.parse(JSON.stringify(window.GEO_APP.state || {})); if (!s || typeof s !== 'object') return {};
      if (typeof window.GEO_APP.quick === 'boolean') s.prefs = Object.assign({}, s.prefs, { quick: window.GEO_APP.quick });
      if (window.GEO_MIGRATE && window.GEO_MIGRATE.fixSave) window.GEO_MIGRATE.fixSave(s); // star keys moved within v3
      return s;
    }
    try { const s = JSON.parse(localStorage.getItem(KEY)); return s && typeof s === 'object' ? s : {}; } catch (e) { return {}; } }
  const hasLessonData = (s) => ['stars', 'done', 'perfect', 'miss'].some((p) => s[p] && typeof s[p] === 'object' && Object.keys(s[p]).length);
  const SAVE_V = 3;
  /**
   * Older progress -> the current lesson ids, using js/migrate.js (window.GEO_MIGRATE: one step per version).
   * In each step, stars, ✨ and wrong tries move to the lesson that now holds the same question; a lesson that was
   * finished marks each of its next lessons finished when all of that lesson's stars from it were earned. Cards and
   * preferences don't depend on lessons. Returns null when the migration map isn't loaded.
   */
  function migrate(s) {
    const G = window.GEO_MIGRATE; if (!G) return null;
    const steps = G.steps || (G.lessons && G.keys ? [{ v: 2, lessons: G.lessons, keys: G.keys }] : null);
    if (!steps) return null;
    const from = +s.v || 1;
    let out = s;
    for (const M of steps) if (M.v > from) out = migrateStep(out, M);
    return out.v === SAVE_V ? out : null;
  }
  function migrateStep(s, M) {
    const keyTo = {}, partKeys = {};
    for (const [old, by] of Object.entries(M.keys)) for (const [nl, ks] of Object.entries(by)) for (const k of ks) {
      const [ok, nk] = Array.isArray(k) ? k : [k, k];
      keyTo[old + ':' + ok] = nl + ':' + nk; (partKeys[old + '>' + nl] = partKeys[old + '>' + nl] || []).push(ok);
    }
    const mapKey = (k) => {
      if (keyTo[k]) return keyTo[k];
      const i = k.indexOf(':'), parts = i > 0 && M.lessons[k.slice(0, i)];
      return parts && parts.length ? parts[0] + k.slice(i) : null; // a key the new pages don't have: keep it, on the first part
    };
    const out = Object.assign({}, s, { v: M.v, stars: {}, perfect: {}, miss: {}, done: {} });
    delete out.totals; // per-lesson totals are recounted when each lesson is opened
    for (const part of ['stars', 'perfect', 'miss']) for (const [k, val] of Object.entries(s[part] || {})) {
      const n = mapKey(k); if (!n) continue;
      out[part][n] = part === 'miss' ? Math.max(out[part][n] || 0, +val || 0) : val;
    }
    for (const [old, time] of Object.entries(s.done || {})) {
      for (const nl of M.lessons[old] || []) {
        const opt = (M.optional || {})[old] || [];
        const ks = (partKeys[old + '>' + nl] || []).filter((k) => !opt.includes(k)); // warm-up stars aren't needed
        if (ks.every((k) => (s.stars || {})[old + ':' + k])) out.done[nl] = time;
      }
    }
    const oldDone = Object.keys(s.done || {}).length, newDone = Object.keys(out.done).length;
    if (s.savedAt != null) out.savedAt = +s.savedAt >= oldDone ? newDone : Math.round((+s.savedAt || 0) * (oldDone ? newDone / oldDone : 0));
    return out;
  }
  const state = (() => {
    let raw = load();
    if (raw.v !== SAVE_V) {
      if (!hasLessonData(raw)) raw.v = SAVE_V;
      else {
        const m = migrate(raw);
        if (m && IN_APP) raw = m;
        else if (m) { try { localStorage.setItem(KEY + '-backup-v' + (+raw.v || 1), JSON.stringify(raw)); localStorage.setItem(KEY, JSON.stringify(m)); } catch (e) { /* private mode */ } raw = m; }
      }
    }
    return Object.assign({ stars: {}, cards: {}, done: {}, perfect: {}, miss: {}, tested: {}, prefs: {} }, raw);
  })();
  for (const part of ['stars', 'cards', 'done', 'perfect', 'miss', 'tested', 'prefs']) if (!state[part] || typeof state[part] !== 'object') state[part] = {};
  function save() { if (IN_APP) { appHook('save', state); return; } try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }
  let current = (document.body && document.body.dataset.lesson) || null; // lesson id
  const starSlots = []; // registered star keys for this page
  /** Details of each star slot on this page: { key, kind, el, deep, boss, level, perfectable }. */
  const slotInfo = {};

  function starKey(k) { return current + ':' + k; }
  function hasStar(k) { return !!state.stars[starKey(k)]; }
  function isPerfect(k) { return !!state.perfect[starKey(k)]; }
  function lessonStars(id) {
    const pre = id + ':'; return Object.keys(state.stars).filter((k) => k.startsWith(pre)).length;
  }
  /** Star totals of a lesson. On its own page this uses the live slots; elsewhere js/keys.js (GEO_KEYS/GEO_META). */
  function lessonTally(id) {
    const pre = id + ':';
    let keys, deep, perf;
    if (id === current && starSlots.length) {
      keys = starSlots.slice(); deep = new Set(keys.filter((k) => slotInfo[k] && slotInfo[k].deep));
      perf = keys.filter((k) => slotInfo[k] && slotInfo[k].perfectable);
    } else {
      const K = window.GEO_KEYS && window.GEO_KEYS[id], M = (window.GEO_META && window.GEO_META[id]) || {};
      if (!K) {
        const earned = lessonStars(id), T = state.totals && state.totals[id];
        return { core: T ? T.core : null, coreEarned: earned, bonus: T ? T.bonus : 0, bonusEarned: 0, perfect: Object.keys(state.perfect).filter((k) => k.startsWith(pre)).length, perfectTotal: T ? T.perfect : null, known: !!T };
      }
      keys = K; deep = new Set(M.deep || []); perf = K.filter((k) => !(M.plain || []).includes(k));
    }
    const core = keys.filter((k) => !deep.has(k)), bonus = keys.filter((k) => deep.has(k));
    const got = (k) => !!state.stars[pre + k];
    return { core: core.length, coreEarned: core.filter(got).length, bonus: bonus.length, bonusEarned: bonus.filter(got).length,
      perfect: perf.filter((k) => state.perfect[pre + k]).length, perfectTotal: perf.length, known: true };
  }
  /** 'complete' (every core star), 'partial' (finished, or some stars, but core stars missing), or 'new'. */
  function lessonStatus(id) {
    const T = lessonTally(id);
    if (T.known && T.core != null && T.coreEarned >= T.core && (T.core > 0 || state.done[id])) return 'complete';
    if (state.done[id] || T.coreEarned > 0 || lessonStars(id) > 0) return 'partial';
    return 'new';
  }
  function award(k, fromEl, perfect) {
    appHook('right');
    if (perfect && !isPerfect(k)) { state.perfect[starKey(k)] = 1; save(); markPerfect(k); }
    if (hasStar(k)) { if (perfect) updateStarCount(); return false; }
    state.stars[starKey(k)] = 1; save();
    updateStarCount(true);
    if (fromEl) burst(fromEl);
    afterAward(k);
    return true;
  }
  /** A wrong try on item k (kept per item, so teachers and the student can see what was hard). */
  function miss(k) { appHook('wrong'); const sk = starKey(k); state.miss[sk] = (state.miss[sk] || 0) + 1; save(); }
  function markPerfect(k) { const I = slotInfo[k]; if (I && I.el) { I.el.classList.add('perfect'); const s = I.el.querySelector('.ch-star, .q-star, .pf-star'); if (s) s.innerHTML = starIcon(k); } }
  function starIcon(k) { return (hasStar(k) ? '⭐' : '☆') + (isPerfect(k) ? `<span class="perfect-mark" title="${t('Perfect: no wrong tries')}">✨</span>` : ''); }
  function collect(ruleId, fromEl) {
    if (state.cards[ruleId] && !state.tested[ruleId]) return false;
    const upgrade = !!state.tested[ruleId];
    state.cards[ruleId] = state.cards[ruleId] || Date.now(); delete state.tested[ruleId]; save();
    const name = Course.RULES[ruleId] ? Course.RULES[ruleId].name : ruleId;
    toast(upgrade ? t('✅ <b>{name}</b> is now proved!', { name }) : t('🃏 New card: <b>{name}</b>, added to your Rulebook!', { name }));
    if (fromEl) burst(fromEl, 40);
    document.querySelectorAll(`[data-card="${ruleId}"]`).forEach((c) => c.classList.add('collected'));
    return true;
  }
  /** A theorem card collected by a "test it by dragging" challenge. Its Deep-dive proof makes it "proved". */
  function collectTested(ruleId, fromEl) {
    if (state.cards[ruleId]) return false;
    state.cards[ruleId] = Date.now(); state.tested[ruleId] = Date.now(); save();
    toast(t('🧪 New card: <b>{name}</b>, tested by dragging! Its proof is in the Deep dive.', { name: Course.RULES[ruleId] ? Course.RULES[ruleId].name : ruleId }), 3400);
    if (fromEl) burst(fromEl, 40);
    document.querySelectorAll(`[data-card="${ruleId}"]`).forEach((c) => c.classList.add('collected'));
    return true;
  }
  /** For the Rulebook: 'proved' | 'tested' | 'collected' (word or basic rule) | null (not collected yet). */
  function cardStatus(ruleId) {
    const r = Course.RULES[ruleId]; if (!r || !state.cards[ruleId]) return null;
    if (r.kind !== 'theorem') return 'collected';
    return state.tested[ruleId] ? 'tested' : 'proved';
  }

  // ------------------------------------------------------------ chrome (header/footer)
  function chrome() {
    const id = document.body.dataset.lesson; if (!id || !Course.lesson(id)) return;
    current = id;
    const L = Course.lesson(id), U = Course.unit(L.unit), i = Course.lessonIndex(id);
    const prev = Course.LESSONS[i - 1], next = Course.LESSONS[i + 1];
    document.title = `${L.title} · ${t('Learning Geometry')}`;
    document.body.classList.add('u-' + U.color);
    const bar = h('header', 'topbar', `
      <a class="home" href="${ROOT}index.html" title="${t('Map')}">🗺️ <span>${t('Map')}</span></a>
      <div class="where"><span class="unit-chip">${t('Unit {n}', { n: U.n })} · ${U.title}</span></div>
      <a class="rb" href="${ROOT}rulebook.html" title="${t('My Rulebook')}">🃏 <span>${t('Rulebook')}</span></a>
      <span class="starcount" title="${t('Stars in this lesson')}">⭐ <b>0</b></span>`);
    document.body.prepend(bar);
    const main = $('main');
    const hero = h('section', 'hero', `<div class="lesson-num">${t('Lesson {id}', { id: L.id })}</div><h1>${L.emoji} ${L.title}</h1><p class="blurb">${L.blurb}</p>`);
    main.prepend(hero);
    const foot = h('nav', 'lesson-nav', `
      ${prev ? `<a class="prev" href="${prev.slug}.html">← ${prev.emoji} ${prev.title}</a>` : '<span></span>'}
      ${next ? `<a class="next" href="${next.slug}.html">${next.emoji} ${next.title} →</a>` : `<a class="next" href="${ROOT}index.html">🗺️ ${t('Back to the map')}</a>`}`);
    main.after(foot);
    updateStarCount();
  }
  function updateStarCount(bump) {
    const el = $('.starcount b'); if (!el) return;
    // core stars only (Deep-dive stars are a bonus and are shown as "+n")
    const T = lessonTally(current);
    el.textContent = T.coreEarned + (starSlots.length ? ' / ' + T.core : '') + (T.bonusEarned ? ' +' + T.bonusEarned : '');
    if (bump) { const s = $('.starcount'); s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); }
  }
  /** Register a star slot. kind: 'challenge' | 'quiz' | 'number' | 'proof' | 'checkup'. */
  function slot(k, kind, el, o = {}) {
    if (!starSlots.includes(k)) starSlots.push(k);
    if (el) {
      slotInfo[k] = { key: k, kind, el, deep: !!el.closest('.deep, .deep-dive'), boss: el.closest('section.boss'),
        perfectable: o.perfectable != null ? o.perfectable : kind !== 'challenge' };
      el.dataset.star = k;
      if (isPerfect(k)) el.classList.add('perfect');
    }
    updateStarCount();
  }

  // ------------------------------------------------------------ effects
  function burst(el, n = 24) {
    const r = (el.getBoundingClientRect ? el : el.host || document.body).getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + Math.min(r.height / 2, 80);
    const colors = ['#ff6b6b', '#ffd93d', '#6bcB77', '#4d96ff', '#c77dff', '#ff9f1c'];
    for (let i = 0; i < n; i++) {
      const p = h('i', 'confetti');
      const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 120;
      p.style.left = cx + 'px'; p.style.top = cy + 'px'; p.style.background = colors[i % colors.length];
      p.style.setProperty('--dx', Math.cos(a) * d + 'px'); p.style.setProperty('--dy', Math.sin(a) * d - 60 + 'px');
      p.style.setProperty('--rot', Math.random() * 720 + 'deg');
      document.body.appendChild(p); setTimeout(() => p.remove(), 1100);
    }
  }
  let toastEl;
  function toast(html, ms = 5000) {
    ms = Math.max(5000, ms); // long enough to read; geo.js also announces it and offers a 💬 button to see it again
    if (!toastEl) { toastEl = h('div', 'toast'); document.body.appendChild(toastEl); }
    toastEl.innerHTML = html; toastEl.classList.add('on');
    clearTimeout(toastEl._t); toastEl._t = setTimeout(() => toastEl.classList.remove('on'), ms);
  }
  function shake(el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }

  // ------------------------------------------------------------ reasons
  function reasonInfo(id) {
    if (Course.REASONS[id]) return { id, ...Course.REASONS[id] };
    if (Course.RULES[id]) return Course.RULES[id];
    return { id, name: id, nick: '', kind: 'logic' };
  }
  function chip(id) {
    const r = reasonInfo(id);
    const icon = { axiom: '⭐', theorem: '🔷', word: '📖', given: '🎁', logic: '🧮' }[r.kind] || '';
    return `<span class="chip k-${r.kind}" title="${(r.nick || '').replace(/"/g, '&quot;')}">${icon} ${r.name}</span>`;
  }
  /** What a reason says: a rule card's statement, or a special reason's one-line description. */
  function reasonText(id) { const r = reasonInfo(id); return r.statement || r.desc || r.nick || ''; }
  /** Rules available up to (and including) the current lesson: used for distractors. */
  function knownRules() {
    const idx = Course.lessonIndex(current);
    return Object.values(Course.RULES).filter((r) => r.lesson && Course.lessonIndex(r.lesson) <= idx && r.kind !== 'word');
  }
  const shuffleArr = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ------------------------------------------------------------ components
  /** A rule card. Axioms and words can be collected straight away; theorems are collected by finishing their proof. */
  /** Challenges on this page that collect a theorem as "tested" ({ unlocks }): ruleId -> true. */
  const testUnlocks = {};
  function theoremKind(id) {
    const st = cardStatus(id);
    if (st === 'proved') return t('Theorem · proved');
    if (st === 'tested') return t('Theorem · tested by dragging — proof in the Deep dive');
    return testUnlocks[id] ? t('Theorem · test it to unlock') : t('Theorem · prove it to unlock');
  }
  function theoremFoot(id) {
    const st = cardStatus(id);
    if (st === 'proved') return `<span class="got">${t('✔ In your Rulebook')}</span>`;
    if (st === 'tested') return `<span class="got tested">${t('🧪 In your Rulebook, tested. Finish the Deep-dive proof to make it ✔ proved.')}</span>`;
    return `<span class="locked">${testUnlocks[id] ? t('🔒 Win the challenge to collect this card') : t('🔒 Finish the proof to collect this card')}</span>`;
  }
  function card(el, id, opts = {}) {
    el = host(el); const r = Course.RULES[id]; if (!r) { el.textContent = t('Unknown rule') + ' ' + id; return; }
    const kindName = r.kind === 'theorem' ? theoremKind(id) : t({ axiom: 'Basic rule', word: 'Word · what it means' }[r.kind]);
    el.classList.add('rule-card', 'k-' + r.kind); el.dataset.card = id;
    if (state.cards[id]) el.classList.add('collected');
    el.classList.toggle('tested', cardStatus(id) === 'tested');
    const uses = r.uses.filter((u) => Course.RULES[u] && Course.RULES[u].kind !== 'word');
    el.innerHTML = `<div class="rc-kind">${kindName}</div><div class="rc-name">${r.name}</div><div class="rc-nick">${r.nick}</div>
      <div class="rc-statement">${r.statement}</div>
      ${r.kind === 'theorem' && uses.length ? `<div class="rc-uses">${t('Built from:')} ${uses.map(chip).join(' ')}</div>` : ''}
      <div class="rc-foot"></div>`;
    const foot = $('.rc-foot', el);
    if (r.kind === 'theorem' && !opts.free) {
      foot.innerHTML = theoremFoot(id);
    } else {
      const b = h('button', 'collect', state.cards[id] ? t('✔ In your Rulebook') : t('✨ Add to my Rulebook'));
      b.disabled = !!state.cards[id];
      b.onclick = () => { collect(id, b); b.textContent = t('✔ In your Rulebook'); b.disabled = true; };
      foot.appendChild(b);
    }
  }
  function refreshCards() {
    document.querySelectorAll('.rule-card[data-card]').forEach((el) => {
      const id = el.dataset.card; if (!state.cards[id]) return;
      el.classList.add('collected'); el.classList.toggle('tested', cardStatus(id) === 'tested');
      if (Course.RULES[id].kind !== 'theorem') return;
      const k = $('.rc-kind', el); if (k) k.textContent = theoremKind(id);
      const f = $('.rc-foot', el); if (f && !f.querySelector('button')) f.innerHTML = theoremFoot(id);
    });
  }

  /** Light up board parts (by name) to show the student where to look. */
  function lookAt(b, names) { if (!b || !names) return; try { b.highlight([].concat(names)); } catch (e) { /* unknown names are reported by the checker */ } }

  /**
   * A goal on a board: "Drag C until the angle is 90°". check() is tested after every drag.
   * unlocks: 'thm-…' collects that theorem card as "tested by dragging" (its proof lives in a Deep dive).
   * look: board names to light up when the hint is opened.
   */
  function challenge(el, o) {
    el = host(el); el.classList.add('challenge');
    const key = autoKey(o, 'ch-' + (o.text || '').slice(0, 24));
    slot(key, 'challenge', el);
    if (o.unlocks) [].concat(o.unlocks).forEach((u) => { testUnlocks[u] = true; });
    (Game._challenges = Game._challenges || []).push({ o, el, key });
    el.innerHTML = `<div class="ch-head"><span class="ch-icon">${o.icon || (o.unlocks ? '🧪' : '🎯')}</span><div class="ch-text">${o.text}</div><span class="ch-star">${hasStar(key) ? '⭐' : '☆'}</span></div><div class="ch-status"></div>`;
    const st = $('.ch-status', el);
    if (o.hint) { const hb = h('button', 'hint-btn', t('💡 Hint')); hb.onclick = () => { st.innerHTML = `<span class="hint">${o.hint}</span>`; lookAt([].concat(o.board || [])[0], o.look); }; $('.ch-head', el).appendChild(hb); }
    let done = hasStar(key);
    if (done) el.classList.add('won');
    const win = () => {
      if (o.unlocks) { [].concat(o.unlocks).forEach((u) => collectTested(u, el)); refreshCards(); }
    };
    if (done && o.unlocks) win(); // a star from an older save still collects the card
    const test = () => {
      let ok = false; try { ok = !!o.check(); } catch (e) { ok = false; }
      el.classList.toggle('ok-now', ok);
      if (o.live) st.innerHTML = o.live(ok);
      if (ok && !done) {
        done = true; el.classList.add('won'); $('.ch-star', el).textContent = '⭐';
        st.innerHTML = `<span class="win">${o.success || t('You did it!')}</span>`;
        award(key, el); win(); if (o.onWin) o.onWin();
      }
    };
    (o.board ? [].concat(o.board) : []).forEach((b) => b.on(o.during ? 'change' : 'dragend', test));
    if (o.during === undefined && o.board) [].concat(o.board).forEach((b) => b.on('change', () => { if (o.live) test(); }));
    return { test, el };
  }

  /** "Go back to lesson 2-3" link (used by check-ups and by quizzes with `back`). */
  function backLink(id) {
    const L = Course.lesson(id); if (!L) return '';
    const here = Course.lesson(current);
    const href = here ? `${L.slug}.html` : `${ROOT}lessons/${L.slug}.html`;
    return ` <a class="back-link" href="${href}">↩ ${t('Go back to lesson {id}', { id })}: ${L.title}</a>`;
  }

  /**
   * Multiple choice. answer: index (or array of indexes).
   * Optional: board + look (light up board parts after a wrong try), back: '2-3' (link to that lesson after a wrong try).
   */
  function quiz(el, o, kind = 'quiz') {
    el = host(el); el.classList.add('quiz');
    const key = autoKey(o, 'q-' + (o.q || '').slice(0, 30));
    slot(key, kind, el);
    el.innerHTML = `<div class="q-q">${o.icon || '❓'} ${o.q}<span class="q-star">${hasStar(key) ? starIcon(key) : ''}</span></div><div class="q-opts"></div><div class="q-fb"></div>`;
    const opts = $('.q-opts', el), fb = $('.q-fb', el), qs = $('.q-star', el);
    const answers = [].concat(o.answer);
    let tries = 0;
    o.options.forEach((txt, i) => {
      const b = h('button', 'q-opt', txt);
      b.onclick = () => {
        if (el.classList.contains('answered')) return;
        tries++;
        if (answers.includes(i)) {
          b.classList.add('right'); el.classList.add('answered');
          fb.innerHTML = `<span class="win">${tries === 1 ? t('🎉 Correct!') : t('✅ Yes, that’s it!')}</span> ${o.explain || ''}`;
          award(key, b, tries === 1); qs.innerHTML = starIcon(key);
          if (o.onRight) o.onRight();
        } else {
          b.classList.add('wrong'); b.disabled = true; shake(b); miss(key);
          const w = o.why && o.why[i];
          fb.innerHTML = `<span class="oops">${t('Not quite.')}</span> ${w || o.hint || t('Look at the diagram again and try another answer.')}${o.back ? backLink(o.back) : ''}`;
          lookAt(o.board, o.look); if (o.onWrong) o.onWrong();
        }
      };
      opts.appendChild(b);
    });
    if (hasStar(key)) { el.classList.add('answered', 'was-answered'); const b = opts.children[answers[0]]; if (b) b.classList.add('right'); fb.innerHTML = `<span class="win">${t('⭐ Already solved.')}</span> ${o.explain || ''}`; }
    return { el, key };
  }

  /**
   * A typed number: either a point or a comma as the decimal mark ("3.5" and "3,5" in fr, de, it, pt-br …), spaces
   * ignored. NaN when it isn't a number (as an <input type="number"> with bad text gave ''). No thousands separators:
   * the answers are small.
   */
  function readNumber(text) {
    const s = String(text == null ? '' : text).trim().replace(/\s+/g, '').replace(',', '.').replace(/^[−–]/, '-');
    return s === '' ? NaN : Number(s);
  }

  /** Type a number answer, e.g. "what is the missing angle?" Optional board + look, back, as for quiz. */
  function numberQuiz(el, o) {
    el = host(el); el.classList.add('quiz');
    const key = autoKey(o, 'n-' + (o.q || '').slice(0, 30)); slot(key, 'number', el);
    el.innerHTML = `<div class="q-q">${o.icon || '🔢'} ${o.q}<span class="q-star">${hasStar(key) ? starIcon(key) : ''}</span></div><div class="q-num"><input type="text" inputmode="decimal" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${t('answer')}"><span class="unit">${o.unit || ''}</span><button class="q-check">${t('Check')}</button></div><div class="q-fb"></div>`;
    const inp = $('input', el), fb = $('.q-fb', el), qs = $('.q-star', el);
    let wrong = 0;
    const go = () => {
      if (el.classList.contains('answered') && hasStar(key) && el.dataset.locked) return;
      const v = readNumber(inp.value); if (isNaN(v)) { fb.innerHTML = t('Type a number first.'); return; }
      if (Math.abs(v - o.answer) <= (o.tol || 0.01)) { fb.innerHTML = `<span class="win">${t('🎉 Correct!')}</span> ${o.explain || ''}`; el.classList.add('answered'); el.dataset.locked = '1'; award(key, inp, wrong === 0); qs.innerHTML = starIcon(key); if (o.onRight) o.onRight(); }
      else { wrong++; miss(key); shake(inp); fb.innerHTML = `<span class="oops">${t('Not yet.')}</span> ${o.hint || ''}${o.back ? backLink(o.back) : ''}`; lookAt(o.board, o.look); if (o.onWrong) o.onWrong(); }
    };
    $('.q-check', el).onclick = go; inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    if (hasStar(key)) { inp.value = window.Geo && Geo.dec ? Geo.dec(o.answer) : o.answer; el.classList.add('answered'); fb.innerHTML = `<span class="win">${t('⭐ Already solved.')}</span> ${o.explain || ''}`; }
  }

  /**
   * Unit check-up: a short review at the start of a unit. Each wrong answer links back to its lesson.
   *   Game.checkup('#cu', { unit: 'u3', items: [{ q, options, answer, back: '2-3', explain, why, id }, …] })
   * Every item is a quiz (one ⭐ each, ✨ when right first time).
   */
  function checkup(el, o) {
    el = host(el); el.classList.add('checkup');
    const U = Course.unit(o.unit) || Course.unit(Course.lesson(current).unit);
    el.innerHTML = `<div class="cu-head"><span class="cu-icon">🩺</span><div><div class="cu-title">${o.title || t('Unit {n} check-up', { n: U.n })}</div>
      <div class="cu-sub">${o.intro || t('{k} quick questions from earlier lessons. Get one wrong? No problem: the link takes you back to the lesson that explains it.', { k: o.items.length })}</div></div></div>
      <div class="cu-items"></div><div class="cu-score"></div>`;
    const box = $('.cu-items', el), score = $('.cu-score', el), keys = [];
    o.items.forEach((it, i) => {
      const d = h('div', 'cu-item'); d.dataset.n = i + 1; box.appendChild(d);
      keys.push(quiz(d, Object.assign({ icon: `<span class="cu-n">${i + 1}</span>` }, it), 'checkup').key);
    });
    const upd = () => {
      const got = keys.filter(hasStar).length, perf = keys.filter(isPerfect).length;
      score.innerHTML = got === keys.length ? `<span class="win">${t('Check-up done: {s} / {n} ⭐, {p} ✨ first try.', { s: got, n: keys.length, p: perf })}</span>` : '';
    };
    el.addEventListener('click', () => setTimeout(upd, 0)); upd();
  }

  // ------------------------------------------------------------ spaced review (js/review/)
  // The review bank (js/review/bank.js, English) holds short questions, each attributed to the lesson that teaches
  // the idea (`from`). Translations (js/review/<lang>.js) replace the words by item id. js/review/schedule.js picks
  // which items a lesson shows; star keys are `rv-<item id>` in that lesson, the same in every language.
  const BANK = window.GEO_REVIEW_BANK || [];
  const BANK_BY = {}; BANK.forEach((it) => { BANK_BY[it.id] = it; });
  const BANK_T = (window.GEO_REVIEW_I18N && window.GEO_REVIEW_I18N.items) || {};
  const reviewLog = { items: [], missing: [] }; // for tools/check.mjs
  /** A bank item in this page's language (English words where a translation is missing, which check.mjs reports). */
  function bankItem(id) {
    const it = BANK_BY[id]; if (!it) return null;
    if (LANG === 'en') return it;
    const tr = BANK_T[id];
    if (!tr) { reviewLog.missing.push(id); return it; }
    const o = Object.assign({}, it);
    for (const k of ['q', 'options', 'explain', 'hint', 'why', 'pic', 'unit']) if (tr[k] != null) o[k] = tr[k];
    if (it.options && (!tr.options || tr.options.length !== it.options.length)) reviewLog.missing.push(id + ' (options)');
    return o;
  }
  /** Renders bank items as quizzes / number questions into box. Each wrong try links back to the item's lesson.
   *  extra(item): optional, more quiz options for each item. */
  function reviewItems(box, ids, extra) {
    const keys = [];
    ids.forEach((id, i) => {
      const it = bankItem(id); if (!it) return;
      const d = h('div', 'rv-item'); box.appendChild(d);
      const o = { id: 'rv-' + it.id, icon: `<span class="cu-n">${i + 1}</span>`, q: it.q + (it.pic ? `<div class="rv-pic">${it.pic}</div>` : ''), explain: it.explain || '', hint: it.hint, why: it.why, back: it.from };
      reviewLog.items.push({ id: it.id, key: o.id, el: d, answer: it.answer, number: !it.options });
      if (extra) Object.assign(o, extra(it)); // e.g. onRight / onWrong (the app's practice page)
      if (it.options) window.Game.quiz(d, Object.assign(o, { options: it.options, answer: it.answer }));
      else window.Game.numberQuiz(d, Object.assign(o, { answer: it.answer, unit: it.unit || '', tol: it.tol }));
      keys.push(o.id);
    });
    return keys;
  }
  /**
   * The 🔁 warm-up: a few spaced-review questions from earlier lessons (3–6, about 3–4 minutes). game.js adds one
   * at the top of every lesson after the header, unless <body data-review="off">, the lesson is a review lesson, or
   * the page called Game.review itself. o.items: item ids instead of the schedule.
   */
  let reviewDone = false;
  function review(el, o = {}) {
    reviewDone = true;
    el = host(el); if (!el || !current) return [];
    const ids = o.items || (window.GeoReview ? GeoReview.warmup(Course.LESSONS, BANK, current) : []);
    if (!ids.length) { el.hidden = true; return []; }
    el.classList.add('warmup');
    el.innerHTML = `<span class="tag">${t('Warm-up')}</span><h2>🔁 ${t('Warm-up')}</h2>
      <p class="small">${t('{k} quick questions from earlier lessons, to keep them fresh. Get one wrong? The link takes you back to the lesson that explains it.', { k: ids.length })}</p><div class="rv-items"></div>`;
    return reviewItems($('.rv-items', el), ids);
  }
  /**
   * A generated review lesson: <body data-lesson="2-9" data-review-lesson="2-5..2-8"> (or Game.reviewLesson('#el',
   * { range })). About ten bank items from those lessons, then a few older ones, in two short sections.
   */
  function reviewLesson(el, o = {}) {
    reviewDone = true;
    el = host(el) || $('#review'); if (!el || !current) return { recent: [], older: [] };
    const range = o.range || document.body.dataset.reviewLesson || (Course.lesson(current) || {}).range;
    const ids = window.GeoReview ? GeoReview.range(Course.LESSONS, range) : [];
    const set = window.GeoReview ? GeoReview.reviewSet(Course.LESSONS, BANK, current, range) : { recent: [], older: [] };
    const a = ids[0], b = ids[ids.length - 1];
    el.innerHTML = '';
    const sec = (cls, title, intro, list) => {
      if (!list.length) return;
      const s = h('section', 'play ' + cls, `<span class="tag play">${t('Review')}</span><h2>${title}</h2><p>${intro}</p><div class="rv-items"></div>`);
      el.appendChild(s); reviewItems($('.rv-items', s), list);
    };
    sec('review-recent', `🔁 ${t('Practice: lessons {a} to {b}', { a, b })}`, t('Questions from the last few lessons. Get one wrong? The link takes you back to the lesson that explains it.'), set.recent);
    sec('review-older', `🧠 ${t('Older ideas')}`, t('A few questions from further back, so nothing gets forgotten.'), set.older);
    return set;
  }

  /**
   * A proof, as a two-column table: statement | reason.
   *   mode 'watch': steps appear one at a time with reasons shown.
   *   mode 'fill' : the student picks the reason for each step (a game).
   * steps: [{ say, why, hl, look, show, hide, do(board), choices, hint, note }]
   *   hl:   board names lit up while the step is on screen
   *   look: board names lit up by the 👀 button and after a wrong pick ("look here"); defaults to hl
   * Picking a reason: the first tap opens a small card with what the reason says and a "Use this reason"
   * button; a second tap on the same chip uses it. Students can switch on "one tap" to skip the card.
   * After two wrong picks on a step, a "Show me why" button reveals the right reason and lights up hl.
   */
  function proof(el, o) {
    el = host(el); el.classList.add('proof', 'mode-' + (o.mode || 'fill'));
    (Game._proofs = Game._proofs || []).push({ o, el: host(el) });
    const key = autoKey(o, 'pf-' + (o.unlocks || o.prove || '').slice(0, 30));
    const mode = o.mode || 'fill';
    slot(key, 'proof', el, { perfectable: mode === 'fill' && o.steps.some((s) => s.why != null) });
    const b = o.board;
    el.innerHTML = `<div class="pf-head"><div class="pf-title">${o.title || t('🧩 Proof puzzle')}<span class="pf-star">${hasStar(key) ? starIcon(key) : ''}</span></div>
      ${o.given ? `<div class="pf-given"><b>${t('We know:')}</b> ${o.given}</div>` : ''}
      ${o.prove ? `<div class="pf-prove"><b>${t('We want to show:')}</b> ${o.prove}</div>` : ''}</div>
      <ol class="pf-steps"></ol><div class="pf-ctrl"></div><div class="pf-end"></div>`;
    const list = $('.pf-steps', el), ctrl = $('.pf-ctrl', el), end = $('.pf-end', el);
    let at = -1, wrongs = 0, gen = 0;
    const rows = o.steps.map((s, i) => {
      const li = h('li', 'pf-step', `<div class="pf-say">${s.say}</div><div class="pf-why"></div>`);
      li.style.display = 'none'; list.appendChild(li);
      li.addEventListener('mouseenter', () => b && b.highlight(s.hl)); li.addEventListener('mouseleave', () => b && b.highlight(o.steps[at] && o.steps[at].hl));
      $('.pf-say', li).addEventListener('click', () => b && b.highlight(s.hl));
      return li;
    });
    const applyStep = (i) => { const s = o.steps[i]; if (!b || !s) return; if (s.show) b.show(s.show); if (s.hide) b.hide(s.hide); if (s.do) s.do(b); b.highlight(s.hl); };
    const finish = () => {
      el.classList.add('solved');
      const perfect = mode === 'fill' && wrongs === 0 && slotInfo[key].perfectable;
      end.innerHTML = `<div class="qed">${t('✅ Proved!')} <span>${t('Q.E.D. means “which was to be shown”.')}</span>${perfect ? ` <span class="perfect-note">✨ ${t('Perfect: no wrong picks!')}</span>` : ''}</div>`;
      if (o.unlocks) { [].concat(o.unlocks).forEach((u) => collect(u, end)); refreshCards(); }
      award(key, end, perfect);
      $('.pf-star', el).innerHTML = starIcon(key);
      if (o.onDone) o.onDone();
    };
    const advance = (i) => { const g = gen; setTimeout(() => { if (g !== gen) return; if (i + 1 < o.steps.length) reveal(i + 1); else finish(); }, 450); };
    function reveal(i) {
      at = i; const li = rows[i], s = o.steps[i], myGen = gen;
      li.style.display = ''; li.classList.add('appear');
      applyStep(i);
      const why = $('.pf-why', li);
      if (mode === 'watch' || s.why == null) {
        why.innerHTML = (s.why ? chip(s.why) : '') + (s.note ? `<div class="pf-note">${s.note}</div>` : '');
        li.classList.add('ok');
        if (mode === 'fill') setTimeout(() => { if (myGen === gen) { if (i + 1 < o.steps.length) reveal(i + 1); else finish(); } }, 450);
        return true;
      }
      // fill mode: offer choices
      let choices = s.choices ? s.choices.slice() : null;
      if (!choices) {
        const pool = shuffleArr(knownRules().map((r) => r.id).concat(['given', 'algebra', 'cpct']).filter((x) => x !== s.why));
        choices = [s.why].concat(pool.slice(0, 3));
      }
      if (!choices.includes(s.why)) choices.push(s.why);
      choices = shuffleArr(choices);
      const look = s.look || null;
      why.innerHTML = `<div class="pick-label">${t('Why? Pick the reason:')}</div><div class="picks" role="group"></div>
        <div class="pf-pop" role="region" aria-live="polite" hidden></div><div class="pf-fb" aria-live="polite"></div><div class="pf-help"></div>`;
      const picks = $('.picks', why), pop = $('.pf-pop', why), fb = $('.pf-fb', why), help = $('.pf-help', why);
      let armed = null, stepWrong = 0, revealed = false;
      const closePop = () => { armed = null; pop.hidden = true; pop.innerHTML = ''; picks.querySelectorAll('.pick').forEach((p) => { p.classList.remove('armed'); p.setAttribute('aria-expanded', 'false'); }); };
      const commit = (c, btn) => {
        closePop();
        if (c === s.why) {
          why.innerHTML = chip(c) + (s.note ? `<div class="pf-note">${s.note}</div>` : '');
          li.classList.add('ok', 'pop');
          if (b) b.highlight(s.hl);
          advance(i);
        } else {
          btn.disabled = true; btn.classList.add('wrong'); shake(btn); miss(key); wrongs++; stepWrong++;
          fb.innerHTML = `💭 ${s.hint || t('Hmm, does that rule really say this? Look at the highlighted parts of the diagram.')}`;
          if (b) b.highlight(look || s.hl);
          if (stepWrong >= 2 && !help.querySelector('.pf-showwhy')) {
            const sw = h('button', 'pf-showwhy', t('🔎 Show me why'));
            sw.onclick = () => {
              revealed = true; sw.remove();
              const right = picks.querySelector(`.pick[data-r="${CSS.escape(s.why)}"]`);
              if (right) { right.classList.add('reveal'); right.focus(); }
              help.innerHTML = `<div class="pf-reveal">${t('The reason is {chip}.', { chip: chip(s.why) })} <span class="pop-text">${reasonText(s.why)}</span>
                <div class="small">${t('Look at the lit-up parts of the picture, then tap the reason to use it.')}</div></div>`;
              if (b) b.highlight(s.hl);
            };
            help.appendChild(sw);
          }
        }
      };
      const preview = (c, btn) => {
        closePop(); armed = c; btn.classList.add('armed'); btn.setAttribute('aria-expanded', 'true');
        pop.innerHTML = `<div class="pop-name">${chip(c)}</div><div class="pop-text">${reasonText(c)}</div>
          <div class="pop-btns"><button class="pf-use">${t('✔ Use this reason')}</button>
          <label class="pf-quick"><input type="checkbox"> ${t('⚡ One tap (skip this card)')}</label></div>
          <div class="pop-tip">${t('Tip: tap the same reason again to use it.')}</div>`;
        pop.hidden = false;
        $('.pf-use', pop).onclick = () => commit(c, btn);
        const q = $('.pf-quick input', pop); q.checked = !!state.prefs.quick;
        q.onchange = () => { state.prefs.quick = q.checked; save(); };
      };
      choices.forEach((c) => {
        const btn = h('button', 'pick', chip(c)); btn.dataset.r = c; btn.setAttribute('aria-expanded', 'false');
        btn.onclick = () => {
          if (btn.disabled) return;
          if (state.prefs.quick || armed === c || (revealed && c === s.why)) commit(c, btn); else preview(c, btn);
        };
        picks.appendChild(btn);
      });
      why.addEventListener('keydown', (e) => { if (e.key === 'Escape' && armed) { const a = picks.querySelector('.pick.armed'); closePop(); if (a) a.focus(); } });
      if (look || s.hint) {
        const lb = h('button', 'pf-look', look ? t('👀 Where should I look?') : t('💡 Hint'));
        lb.onclick = () => { if (b) b.highlight(look || s.hl); if (s.hint) fb.innerHTML = `💭 ${s.hint}`; };
        help.appendChild(lb);
      }
      return false;
    }
    const begin = h('button', 'pf-start', mode === 'fill' ? t('▶ Start the puzzle') : t('▶ Show the proof'));
    ctrl.appendChild(begin);
    const nextB = h('button', 'pf-next', t('Next step ▶')); nextB.style.display = 'none';
    const again = h('button', 'pf-again', t('↺ Start over')); again.style.display = 'none';
    ctrl.append(nextB, again);
    begin.onclick = () => {
      begin.style.display = 'none'; again.style.display = ''; wrongs = 0;
      if (o.onStart) o.onStart(b);
      if (mode === 'watch') { nextB.style.display = ''; reveal(0); if (o.steps.length === 1) { nextB.style.display = 'none'; finish(); } }
      else reveal(0);
    };
    nextB.onclick = () => { if (at + 1 < o.steps.length) { reveal(at + 1); if (at + 1 >= o.steps.length) { nextB.style.display = 'none'; finish(); } } };
    again.onclick = () => {
      gen++;
      rows.forEach((r) => { r.style.display = 'none'; r.classList.remove('ok', 'pop', 'appear'); });
      end.innerHTML = ''; el.classList.remove('solved'); at = -1; nextB.style.display = 'none'; wrongs = 0;
      if (o.onReset) o.onReset(b);
      if (b) b.highlight(null);
      begin.style.display = ''; again.style.display = 'none';
    };
    if (hasStar(key)) el.classList.add('was-solved');
    return { el, reveal };
  }

  /** "Dot says": the course mascot (named Dot, translatable with t('Dot')) gives a tip. */
  function dot(el, html, mood) {
    el = host(el); el.classList.add('dot-says'); if (mood) el.classList.add(mood);
    el.innerHTML = `<div class="dot-face" aria-hidden="true"></div><div class="bubble"><span class="dot-name">${t('Dot')}</span> ${html}</div>`;
  }

  /** Steps through a sequence of small frames inside a box (for stories and worked examples). */
  function steps(el, frames, o = {}) {
    el = host(el); el.classList.add('stepper');
    el.innerHTML = `<div class="st-body"></div><div class="st-ctrl"><button class="st-prev">◀</button><span class="st-n"></span><button class="st-next">${t('Next ▶')}</button></div>`;
    let i = 0;
    const body = $('.st-body', el), n = $('.st-n', el), prev = $('.st-prev', el), next = $('.st-next', el);
    const show = () => {
      const f = frames[i];
      body.innerHTML = typeof f === 'string' ? f : f.html || '';
      if (f && f.do) f.do();
      n.textContent = `${i + 1} / ${frames.length}`; prev.disabled = i === 0; next.disabled = i === frames.length - 1;
      if (o.onStep) o.onStep(i);
    };
    prev.onclick = () => { if (i > 0) { i--; show(); } };
    next.onclick = () => { if (i < frames.length - 1) { i++; show(); } };
    show();
  }

  /** End-of-lesson box: summary and a "finish" button that marks the lesson done. */
  function finish(el, o = {}) {
    el = host(el); el.classList.add('finish');
    const L = Course.lesson(current);
    const cards = L.cards.map((c) => Course.RULES[c]).filter(Boolean);
    const tally = () => {
      const T = lessonTally(current);
      return `<div class="fin-tally"><span class="fin-stars">⭐ <b>${T.coreEarned}</b> / ${T.core}</span>` +
        (T.bonus ? ` <span class="fin-bonus">${t('Deep dive bonus: {s} / {n} ⭐', { s: T.bonusEarned, n: T.bonus })}</span>` : '') +
        (T.perfectTotal ? ` <span class="fin-perfect">${t('✨ {p} / {n} perfect (no wrong tries)', { p: T.perfect, n: T.perfectTotal })}</span>` : '') + '</div>';
    };
    el.innerHTML = `<h2>🏁 ${t('Finish line')}</h2>
      ${o.recap ? `<div class="recap">${o.recap}</div>` : ''}
      ${cards.length ? `<div class="fin-cards">${cards.map((c) => `<span class="mini-card k-${c.kind} ${state.cards[c.id] ? 'got' : ''}" data-card="${c.id}">${state.cards[c.id] ? '' : '🔒 '}${c.name}</span>`).join('')}</div>` : ''}
      <div class="fin-live"></div>
      <button class="finish-btn">🎉 ${t('Finish this lesson')}</button><div class="fin-msg"></div>`;
    const live = $('.fin-live', el);
    const refresh = () => { live.innerHTML = tally(); };
    el._refresh = refresh; finishEl = el; refresh();
    $('.finish-btn', el).onclick = (e) => {
      // collect any word/axiom cards the student skipped, but not unproved theorems
      cards.forEach((c) => { if (c.kind !== 'theorem') collect(c.id); });
      state.done[current] = Date.now(); save(); appHook('lessonDone', current);
      const missing = cards.filter((c) => !state.cards[c.id]);
      el.querySelectorAll('.mini-card').forEach((m) => { if (state.cards[m.dataset.card]) { m.classList.add('got'); m.textContent = Course.RULES[m.dataset.card].name; } });
      burst(e.target, 60);
      refresh();
      const T = lessonTally(current);
      const all = T.coreEarned >= T.core;
      const nDone = Object.keys(state.done).length;
      const nudge = nDone >= 3 && nDone - (+state.savedAt || 0) >= 3;
      $('.fin-msg', el).innerHTML = `<p>${t('You finished with <b>{s}</b> / {n} ⭐.', { s: T.coreEarned, n: T.core })} ` +
        (all ? t('Every star collected: this lesson gets a ✔ on the map!') : t('The map shows ◐ until you have every star. Come back for the rest any time!')) + '</p><p>' +
        (missing.length ? t(missing.length > 1 ? 'Still locked: {list}. Finish those proofs to collect them!' : 'Still locked: {list}. Finish that proof to collect it!', { list: missing.map((c) => c.name).join(t(', ')) }) : t('All cards collected! 🃏')) + '</p>' +
        (nudge ? `<div class="save-nudge">💾 ${t('You have finished {n} lessons. Make a save code so you never lose your stars!', { n: nDone })} <a href="${ROOT}rulebook.html#progress">${t('Make a save code')}</a></div>` : '');
    };
  }
  let finishEl = null;

  // ------------------------------------------------------------ save / load progress
  // A save is { v: 3, saved, stars: {key: 1}, cards: {id: time}, done: {lesson: time},
  //             perfect: {key: 1}, miss: {key: n}, tested: {id: time} }   (the last three were added later;
  // older saves don't have them). Saves of an older version (no v, or v: 2) name the lessons of that version:
  // readSave migrates them, so old save codes and files still load.
  // As a code: "GEO1-" + base64url(deflate(JSON)), or "GEO0-" + base64url(JSON) where compression is unavailable.
  const b64 = (bytes) => { let s = ''; bytes.forEach((b) => (s += String.fromCharCode(b))); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = (str) => { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; const bin = atob(str); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); };
  async function pipe(bytes, Stream) { const out = new Response(new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw'))); return new Uint8Array(await out.arrayBuffer()); }
  function snapshot() {
    return { v: SAVE_V, saved: new Date().toISOString().slice(0, 10), stars: { ...state.stars }, cards: { ...state.cards }, done: { ...state.done },
      perfect: { ...state.perfect }, miss: { ...state.miss }, tested: { ...state.tested } };
  }
  /** Remember that a save was made (the finish screen nudges again after a few more lessons). */
  function markSaved() { state.savedAt = Object.keys(state.done).length; save(); }
  async function toCode() {
    const json = new TextEncoder().encode(JSON.stringify(snapshot()));
    markSaved();
    if (window.CompressionStream) return 'GEO1-' + b64(await pipe(json, CompressionStream));
    return 'GEO0-' + b64(json);
  }
  /** Read a code or a saved file's text. Returns a clean save, or throws an Error with a friendly message. */
  async function readSave(text) {
    text = String(text || '').trim();
    if (text.length > 500000) throw new Error(t('That is far too big to be a progress save.'));
    let data;
    try {
      if (text.startsWith('{')) data = JSON.parse(text);
      else {
        const m = text.replace(/\s+/g, '').match(/^GEO([01])-([A-Za-z0-9_-]+)$/);
        if (!m) throw 0;
        let bytes = unb64(m[2]);
        if (m[1] === '1') { if (!window.DecompressionStream) throw new Error(t('This browser is too old to read compressed codes. Try loading the file instead.')); bytes = await pipe(bytes, DecompressionStream); }
        data = JSON.parse(new TextDecoder().decode(bytes));
      }
    } catch (e) { throw e instanceof Error && e.message ? e : new Error(t('That doesn’t look like a Learning Geometry save code. Check you copied all of it.')); }
    if (!data || typeof data !== 'object' || ![1, 2, SAVE_V].includes(data.v)) throw new Error(t('That doesn’t look like a Learning Geometry save.'));
    if (data.v !== SAVE_V) { const m = migrate(data); if (!m) throw new Error(t('That doesn’t look like a Learning Geometry save.')); data = m; }
    if (window.GEO_MIGRATE && window.GEO_MIGRATE.fixSave) window.GEO_MIGRATE.fixSave(data);   // star keys moved within v3
    const clean = { stars: {}, cards: {}, done: {}, perfect: {}, miss: {}, tested: {} };
    const lessonIds = new Set(Course.LESSONS.map((l) => l.id));
    const okKey = (k) => lessonIds.has(k.split(':')[0]) && k.length < 200;
    for (const k of Object.keys(data.stars || {})) if (okKey(k)) clean.stars[k] = 1;
    for (const k of Object.keys(data.cards || {})) if (Course.RULES[k]) clean.cards[k] = +data.cards[k] || Date.now();
    for (const k of Object.keys(data.done || {})) if (lessonIds.has(k)) clean.done[k] = +data.done[k] || Date.now();
    for (const k of Object.keys(data.perfect || {})) if (okKey(k)) clean.perfect[k] = 1;
    for (const k of Object.keys(data.miss || {})) if (okKey(k)) clean.miss[k] = Math.max(0, Math.min(999, Math.round(+data.miss[k] || 0)));
    for (const k of Object.keys(data.tested || {})) if (clean.cards[k]) clean.tested[k] = +data.tested[k] || Date.now();
    clean.saved = typeof data.saved === 'string' ? data.saved.slice(0, 10) : '';
    return clean;
  }
  /** mode: 'replace' (use the save instead) or 'merge' (keep everything from both). */
  function applySave(data, mode = 'replace') {
    // a card counts as "proved" if either side proved it
    const tested = {};
    if (mode === 'merge') {
      for (const k of new Set([...Object.keys(state.cards), ...Object.keys(data.cards || {})])) {
        const mine = !state.cards[k] || state.tested[k], theirs = !(data.cards || {})[k] || (data.tested || {})[k];
        if (mine && theirs) tested[k] = state.tested[k] || (data.tested || {})[k] || Date.now();
      }
    } else Object.assign(tested, data.tested || {});
    for (const part of ['stars', 'cards', 'done', 'perfect']) {
      if (mode === 'replace') state[part] = {};
      Object.assign(state[part], data[part] || {});
    }
    const miss = mode === 'replace' ? {} : state.miss;
    for (const [k, n] of Object.entries(data.miss || {})) miss[k] = Math.max(miss[k] || 0, n);
    state.miss = miss; state.tested = tested;
    save();
  }
  const summary = (x) => ({ stars: Object.keys(x.stars).length, cards: Object.keys(x.cards).filter((c) => Course.RULES[c]).length, done: Object.keys(x.done).length,
    perfect: Object.keys(x.perfect || {}).length });
  function downloadSave() {
    const blob = new Blob([JSON.stringify(snapshot(), null, 1)], { type: 'application/json' });
    markSaved();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `geometry-progress-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  // Ask the browser not to clear our saved progress when space runs low (where supported).
  if (!IN_APP) try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* ignore */ }

  // ------------------------------------------------------------ lesson structure: levels, deep dives, boss levels
  // Levels:     <div class="level" data-min="20" data-title="…"></div> at the start of each level (a child of <main>).
  // Deep dives: <details class="deep" data-title="…"> … </details> around optional hard material.
  // Boss:       <section class="boss"> (as before) gets an intro banner and a "Boss defeated!" moment.
  const levels = []; // { n, marker, min, title, check }
  const coreKeysIn = (test) => starSlots.filter((k) => slotInfo[k] && !slotInfo[k].deep && test(slotInfo[k].el));
  const after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); // b comes after a
  function levelKeys(i) {
    const L = levels[i], next = levels[i + 1];
    return coreKeysIn((el) => after(L.marker, el) && (!next || after(el, next.marker)));
  }
  function levelDone(i) { const ks = levelKeys(i); return ks.length > 0 && ks.every(hasStar); }
  function setupLevels() {
    const main = $('main'); if (!main) return;
    const marks = [...main.querySelectorAll('.level[data-min], .level[data-level], hr.level')];
    if (!marks.length) return;
    marks.forEach((m, i) => levels.push({ n: i + 1, marker: m, min: +m.dataset.min || 0, title: m.dataset.title || '' }));
    const k = levels.length;
    // One level (the usual case: one lesson per level): the marker only records the minutes; no banner, no checkpoint.
    if (k === 1) { const m = levels[0].marker; m.classList.add('level-one'); m.hidden = true; levels[0].single = true; return; }
    levels.forEach((L, i) => {
      const m = L.marker;
      if (m.tagName === 'HR') { const d = h('div', 'level'); for (const a of m.attributes) d.setAttribute(a.name, a.value); m.replaceWith(d); L.marker = d; }
      L.marker.classList.add('level-banner'); L.marker.id = L.marker.id || 'level-' + L.n; L.marker.dataset.level = L.n;
      L.marker.innerHTML = `<span class="lv-num">${t('Level {n} of {k}', { n: L.n, k })}</span>` +
        (L.min ? ` <span class="lv-min">· ${t('about {m} min', { m: L.min })}</span>` : '') + (L.title ? ` <span class="lv-title">${L.title}</span>` : '');
      // the checkpoint at the end of this level: just before the next level, or before the finish box
      const before = levels[i + 1] ? levels[i + 1].marker : ($('#finish') || null);
      L.check = h('div', 'level-check'); L.check.dataset.level = L.n;
      if (before) before.before(L.check); else main.appendChild(L.check);
    });
    updateLevels();
    // "Continue at Level N" when the earlier levels are done
    const firstOpen = levels.findIndex((L, i) => !levelDone(i) && levelKeys(i).length);
    if (firstOpen > 0 && !location.hash && levels.slice(0, firstOpen).every((L, i) => levelDone(i) || !levelKeys(i).length)) {
      const L = levels[firstOpen];
      const bar = h('div', 'level-resume', `👋 ${t('Welcome back! You have finished the levels before Level {n}.', { n: L.n })} `);
      const go = h('button', 'lv-go', t('▶ Continue at Level {n}', { n: L.n }));
      go.onclick = () => { L.marker.scrollIntoView({ behavior: 'smooth', block: 'start' }); bar.remove(); };
      const x = h('button', 'lv-stay', t('Start from the top')); x.onclick = () => bar.remove();
      bar.append(go, x);
      const hero = $('section.hero', main); if (hero) hero.after(bar); else main.prepend(bar);
    }
  }
  function updateLevels() {
    levels.forEach((L, i) => {
      if (L.single || !L.check) return;
      const ks = levelKeys(i), got = ks.filter(hasStar).length, next = levels[i + 1];
      const all = ks.length && got === ks.length;
      L.check.classList.toggle('all', !!all);
      L.marker.classList.toggle('done', !!all);
      L.check.innerHTML = `<div class="lc-title">${all ? '🏅' : '🚩'} ${t('End of Level {n}', { n: L.n })}</div>
        <div class="lc-stars">${ks.length ? t('You have {s} / {n} ⭐ from this level.', { s: got, n: ks.length }) : ''} ${all ? t('Level complete!') : ''}</div>
        ${next ? `<div class="lc-break">☕ ${t('This is a good place for a break. Your stars are saved.')}</div>` : ''}
        <div class="lc-btns">${next ? `<a class="lc-next" href="#${next.marker.id}">▶ ${t('On to Level {n}', { n: next.n })}</a>` : `<a class="lc-next" href="#finish">🏁 ${t('To the finish line')}</a>`}</div>`;
    });
  }
  function setupDeep() {
    document.querySelectorAll('.deep, .deep-dive').forEach((d) => {
      d.classList.add('deep');
      const label = `<span class="deep-label">🤿 ${t('Deep dive ⭐ (optional)')}</span>`;
      if (d.tagName === 'DETAILS') {
        let s = d.querySelector(':scope > summary');
        if (!s) { s = h('summary', null, d.dataset.title ? `<span class="deep-title">${d.dataset.title}</span>` : ''); d.prepend(s); }
        else s.innerHTML = `<span class="deep-title">${s.innerHTML}</span>`;
        s.insertAdjacentHTML('afterbegin', label + ' ');
        s.insertAdjacentHTML('beforeend', ' <span class="deep-count"></span>');
        // boards inside a closed <details> are built while hidden: redraw them when it opens
        d.addEventListener('toggle', () => { if (d.open && window.Geo) (Geo.boards || []).forEach((b) => { if (d.contains(b.host)) try { b.updateNow(); } catch (e) { /* ignore */ } }); });
        if (location.hash) { try { const target = document.querySelector(location.hash); if (target && d.contains(target)) d.open = true; } catch (e) { /* bad selector */ } }
      } else {
        d.insertAdjacentHTML('afterbegin', `<div class="deep-head">${label}${d.dataset.title ? ` <span class="deep-title">${d.dataset.title}</span>` : ''} <span class="deep-count"></span></div>`);
      }
      const intro = h('div', 'deep-note', t('Extra hard and optional. Stars here are bonus stars: you can finish the lesson without them.'));
      const s = d.querySelector(':scope > summary, :scope > .deep-head'); if (s) s.after(intro);
    });
    updateDeep();
  }
  function updateDeep() {
    document.querySelectorAll('.deep').forEach((d) => {
      const ks = starSlots.filter((k) => slotInfo[k] && d.contains(slotInfo[k].el)), c = d.querySelector('.deep-count');
      if (c) c.textContent = ks.length ? `(${t('{s} / {n} bonus ⭐', { s: ks.filter(hasStar).length, n: ks.length })})` : '';
    });
  }
  const bosses = [];
  // Intro text: the section's data-intro (HTML) if it has one (data-intro="" for none); otherwise the generic
  // "mixes everything" line, shown only on the first boss of a page with several bosses (8-2).
  function setupBoss() {
    const secs = [...document.querySelectorAll('section.boss')], many = secs.length > 1;
    secs.forEach((sec, i) => {
      // Deep-dive stars are bonus stars: they never decide "Boss defeated"
      const keys = () => starSlots.filter((k) => slotInfo[k] && slotInfo[k].boss === sec && !slotInfo[k].deep);
      if (!keys().length) return;
      const B = { sec, keys, won: false };
      const own = sec.dataset.intro, text = own != null ? own : (!many || i === 0 ? t('This one mixes everything from the lesson. Take your time, and use your Rulebook.') : '');
      const intro = h('div', 'boss-intro', `<span class="boss-crown">👑</span> <b>${t('Boss level!')}</b> ${text}`);
      const top = sec.querySelector(':scope > h2') || sec.querySelector(':scope > .tag'); if (top) top.after(intro); else sec.prepend(intro);
      B.win = h('div', 'boss-win', `🏆 <b>${t('Boss defeated!')}</b> <span>${many ? t('You beat this boss.') : t('You beat the boss of this lesson.')}</span>`); B.win.hidden = true;
      sec.appendChild(B.win);
      bosses.push(B); updateBoss(false);
    });
  }
  function updateBoss(live = true) {
    bosses.forEach((B) => {
      const ks = B.keys(), won = ks.length && ks.every(hasStar);
      if (won && !B.won) {
        B.won = true; B.sec.classList.add('boss-defeated'); B.win.hidden = false;
        if (live) { burst(B.win, 70); toast(`🏆 ${t('Boss defeated!')}`); appHook('bossWin'); }
      }
    });
  }
  /** Called after every new star: keeps level checkpoints, deep-dive counts, boss banners and the finish box current. */
  function afterAward() { updateLevels(); updateDeep(); updateBoss(true); if (finishEl && finishEl._refresh) finishEl._refresh(); }
  /** Data for tools/keys.mjs: which keys are in Deep dives, which can earn ✨, and the minutes from the level markers. */
  function pageMeta() {
    return { deep: starSlots.filter((k) => slotInfo[k] && slotInfo[k].deep), perfect: starSlots.filter((k) => slotInfo[k] && slotInfo[k].perfectable),
      min: levels.reduce((a, L) => a + L.min, 0) || null, levels: levels.length };
  }
  /** Estimated minutes for a lesson: its content (the level markers, recorded in js/keys.js, else `min` in course.js)
   *  plus about 4 minutes for the 🔁 warm-up (review lessons have none: their questions are the lesson). */
  const WARMUP_MIN = 4;
  function lessonMinutes(id) {
    const M = window.GEO_META && window.GEO_META[id]; const L = Course.lesson(id);
    const m = (M && M.min) || (L && L.min) || null;
    return m && L && L.kind !== 'review' && L.id !== Course.LESSONS[0].id ? m + WARMUP_MIN : m;
  }

  // ------------------------------------------------------------ the course map (index pages)
  const MAP_COL = { teal: ['#14b8a6', '#ccfbf1'], blue: ['#3b82f6', '#dbeafe'], red: ['#ef4444', '#fee2e2'], green: ['#16a34a', '#dcfce7'], purple: ['#8b5cf6', '#ede9fe'], orange: ['#f97316', '#ffedd5'], pink: ['#ec4899', '#fce7f3'], gold: ['#ca8a04', '#fef9c3'], ink: ['#4338ca', '#e0e7ff'] };
  /**
   * Draw the map of units and lesson tiles into el. Each tile shows ✔ (every core ⭐), ◐ (started or finished
   * with stars missing), earned / total ⭐, ✨ perfect count and "⏱ ~40 min". Returns the suggested next lesson.
   */
  function renderMap(el, o = {}) {
    el = host(el); if (!el) return null;
    const next = Course.LESSONS.find((l) => !state.done[l.id]);
    const showNext = o.showNext != null ? o.showNext : Object.keys(state.done).length > 0;
    el.innerHTML = Course.UNITS.map((u) => {
      const ls = Course.LESSONS.filter((l) => l.unit === u.id);
      const complete = ls.filter((l) => lessonStatus(l.id) === 'complete').length;
      const col = MAP_COL[u.color] || MAP_COL.ink;
      return `<div class="island" style="--ic:${col[0]};--ics:${col[1]}">
    <h3><span class="n">${t('Unit {n}', { n: u.n })}</span> ${u.emoji} ${u.title} <span class="prog">${t('{d} / {n} done', { d: complete, n: ls.length })}</span></h3>
    <p class="ib">${u.blurb}</p>
    <div class="path">${ls.map((l) => {
      const st = lessonStatus(l.id), T = lessonTally(l.id), min = lessonMinutes(l.id);
      const stars = T.core != null && T.core > 0 ? `⭐ ${T.coreEarned} / ${T.core}` : (T.coreEarned ? `⭐ ${T.coreEarned}` : '');
      const extra = (T.bonusEarned ? ` +${T.bonusEarned}` : '') + (T.perfect ? ` · ✨ ${T.perfect}` : '');
      return `<a class="lvl ${st === 'complete' ? 'done' : ''} ${st === 'partial' ? 'partial' : ''} ${l.kind === 'review' ? 'review' : ''} ${showNext && next && next.id === l.id ? 'next' : ''}" href="lessons/${l.slug}.html" data-lesson="${l.id}">
      <span class="bub">${st === 'complete' ? '✔' : st === 'partial' ? `<span class="bub-e">${l.emoji}</span><span class="bub-half" title="${t('Started: some stars still to win')}">◐</span>` : l.emoji}</span>
      <span class="t">${l.title}<small>${t('Lesson {id}', { id: l.id })}${min ? ` · ⏱ ${t('~{m} min', { m: min })}` : ''}</small>${stars && (st !== 'new') ? `<span class="s">${stars}${extra}</span>` : ''}</span></a>`;
    }).join('')}</div></div>`;
    }).join('');
    return next || null;
  }

  // Minimal styles for the parts added by this file. style.css (loaded after) can override any of them.
  const ENGINE_CSS = `
.pick.armed .chip{border-color:var(--accent,#6366f1);box-shadow:0 0 0 3px rgba(99,102,241,.25)}
.pick.reveal .chip{border-color:#16a34a;animation:bump 1.2s infinite}
.pf-pop{margin:8px 0;padding:10px 12px;border:2px solid var(--line,#e5e7eb);border-radius:14px;background:#fff;box-shadow:0 4px 0 var(--line,#e5e7eb);max-width:520px}
.pf-pop .pop-text,.pf-reveal .pop-text{display:block;margin:6px 0}
.pf-pop .pop-btns{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.pf-pop .pf-quick{font-size:13px;color:var(--muted,#6b7280)}
.pf-pop .pop-tip{font-size:12px;color:var(--muted,#6b7280);margin-top:4px}
.pf-help{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}
.pf-reveal{padding:8px 12px;border-radius:12px;background:#f0fdf4;border:2px solid #bbf7d0}
.perfect-mark{margin-left:2px}
.q-star,.pf-star{margin-left:6px;font-size:.9em}
.dot-name{display:block;font-size:13px;font-weight:900;color:#4338ca;letter-spacing:.02em}
.level-banner{margin:26px 0 10px;padding:10px 16px;border-radius:16px;background:#eef2ff;border:2px dashed #a5b4fc;font-weight:800}
.level-banner.done{background:#f0fdf4;border-color:#86efac}
.level-banner .lv-num{font-weight:900}
.level-banner .lv-min{color:var(--muted,#6b7280)}
.level-check{margin:18px 0;padding:12px 16px;border-radius:16px;background:#fffbeb;border:2px solid #fde68a}
.level-check.all{background:#f0fdf4;border-color:#86efac}
.level-check .lc-title{font-weight:900}
.level-check .lc-btns{margin-top:6px}
.level-resume{margin:10px 0;padding:10px 14px;border-radius:14px;background:#eef2ff;border:2px solid #c7d2fe;display:flex;flex-wrap:wrap;gap:8px;align-items:center}
details.deep,.deep{margin:22px 0;border:3px solid #7dd3fc;border-radius:20px;background:#f0f9ff;padding:6px 14px}
details.deep>summary{cursor:pointer;font-weight:900;padding:8px 0;font-size:18px}
.deep-label{color:#0369a1}
.deep-count{color:var(--muted,#6b7280);font-weight:700;font-size:15px}
.deep-note{font-size:14px;color:var(--muted,#6b7280);margin:0 0 8px}
.rule-card.tested .rc-kind{color:#0369a1}
.boss-intro{margin:6px 0 10px;padding:8px 12px;border-radius:12px;background:#fef3c7;border:2px solid #fcd34d}
.boss-win{margin:12px 0 0;padding:10px 14px;border-radius:14px;background:#fef9c3;border:2px solid #facc15;font-size:18px}
section.boss.boss-defeated{border-color:#facc15}
.checkup{border:3px solid #a7f3d0;border-radius:20px;padding:12px 16px;background:#f0fdfa;margin:16px 0}
.checkup .cu-head{display:flex;gap:10px;align-items:flex-start}
.checkup .cu-icon{font-size:28px}
.checkup .cu-title{font-weight:900;font-size:19px}
.checkup .cu-n{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:#14b8a6;color:#fff;font-size:13px;font-weight:900}
.back-link{display:inline-block;margin-left:6px;font-weight:800}
.fin-tally{display:flex;flex-wrap:wrap;gap:12px;margin:8px 0;font-weight:800}
.save-nudge{margin-top:10px;padding:10px 14px;border-radius:14px;background:#ede9fe;border:2px solid #c4b5fd}
.lvl.partial .bub{position:relative}
.lvl .bub-half{position:absolute;right:-4px;bottom:-4px;font-size:16px;background:#fff;border-radius:50%;line-height:1}
section.warmup{border:3px solid #a7f3d0;background:#f0fdfa}
.rv-item .cu-n,.review-recent .cu-n,.review-older .cu-n{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:#14b8a6;color:#fff;font-size:13px;font-weight:900}
.rv-pic svg{display:block;max-width:300px;width:100%;height:auto;margin:6px auto}
.lvl.review .bub{background:#f0fdfa}
`;
  function injectCSS() {
    if (document.getElementById('game-engine-css')) return;
    const st = h('style'); st.id = 'game-engine-css'; st.textContent = ENGINE_CSS;
    const first = document.querySelector('link[rel="stylesheet"]');
    if (first) first.before(st); else document.head.appendChild(st);
  }

  window.Game = {
    state, save, award, collect, collectTested, cardStatus, hasStar, isPerfect, lessonStars, lessonTally, lessonStatus, lessonMinutes,
    toast, burst, shake, chip, reasonInfo, reasonText,
    card, challenge, quiz, numberQuiz, readNumber, checkup, review, reviewLesson, reviewItems, proof, dot, steps, finish, refreshCards, renderMap, ROOT, LANG, t,
    migrate, migrateV1: migrate, // (migrateV1: the old name)
    get _review() { return reviewLog; },
    get _keys() { return keyLog.slice(); },
    get _meta() { return pageMeta(); },
    resetAll() { if (IN_APP) return; localStorage.removeItem(KEY); location.reload(); },
    progress: { toCode, readSave, applySave, downloadSave, snapshot, summary },
    get lessonId() { return current; },
  };

  // Lesson pages: build the header/footer, then auto-wire [data-card] and [data-dot] elements.
  function footer() {
    const me = ALL_LANGS.find((x) => x.code === LANG);
    const home = COURSE_ROOT + '../' + (LANG !== 'en' && me && me.academy ? LANG + '/' : '') + 'index.html';
    const f = h('footer', 'site-foot', `${t('© 2026 Chandler Zuo. All rights reserved.')} · <a href="${COURSE_ROOT}license.html">${t('License')}</a> · <a href="${ROOT}privacy.html">${t('Privacy policy')}</a> · <a href="${home}">${t('AI Academy')}</a>`);
    document.body.appendChild(f);
    feedback(f);
  }
  /** The "✉️ Send feedback" button (js/feedback.js) at the end of the footer, and in any [data-feedback] element
   *  on the page (the grown-ups page). Not in the iOS app: it has its own, behind the parental gate. */
  function feedback(f) {
    if (IN_APP) return;
    const fb = h('div'); fb.dataset.feedback = ''; f.appendChild(fb);
    if (window.GeoFeedback) { window.GeoFeedback.mount(); return; }
    const s = document.createElement('script'); s.src = COURSE_ROOT + 'js/feedback.js'; document.body.appendChild(s);
  }
  /** The picture-glossary link, and links to this same page in the other languages at the end of the
   *  top bar (folded into a 🌐 menu on narrow screens, and always when there are more than three; see .lang-sw in
   *  style.css). Only ready languages (Course.LANGS) are listed. */
  function langSwitch() {
    const bar = $('.topbar'); if (!bar) return;
    const file = location.pathname.split('/').pop() || 'index.html';
    if (!bar.querySelector('.gl')) {
      const gl = h('a', 'gl', `📖 <span>${t('Glossary')}</span>`); gl.href = ROOT + 'glossary.html'; gl.title = t('Picture glossary');
      if (file === 'glossary.html') gl.setAttribute('aria-current', 'page');
      const rb = bar.querySelector('a[href$="rulebook.html"]'); if (rb) rb.before(gl); else bar.appendChild(gl);
    }
    const rel = (/\/lessons\//.test(location.pathname) ? 'lessons/' : '') + file;
    const wrap = h('div', 'lang-sw'), list = h('div', 'lang-list'), btn = h('button', 'lang-btn', '🌐');
    list.id = 'lang-list'; btn.type = 'button'; btn.title = t('Language');
    btn.setAttribute('aria-label', t('Language')); btn.setAttribute('aria-controls', list.id); btn.setAttribute('aria-expanded', 'false');
    for (const { code, name, html } of LANGS) {
      if (code === LANG) continue;
      const a = h('a', null, name); a.href = COURSE_ROOT + (code === 'en' ? '' : code + '/') + rel + location.hash;
      a.hreflang = html; a.lang = html;
      list.appendChild(a);
    }
    // up to three other languages fit in the top bar; more always fold into the 🌐 menu
    if (list.children.length > 3) wrap.classList.add('menu');
    const close = () => { wrap.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); };
    btn.onclick = () => { const o = wrap.classList.toggle('open'); btn.setAttribute('aria-expanded', String(o)); if (o) list.querySelector('a').focus(); };
    document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) close(); });
    wrap.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { close(); btn.focus(); return; }
      // in the open menu, the arrow keys move between the languages
      if (!wrap.classList.contains('open') || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      const as = [...list.querySelectorAll('a')], i = as.indexOf(document.activeElement);
      const down = e.key === 'ArrowDown';
      as[i < 0 ? (down ? 0 : as.length - 1) : (i + (down ? 1 : as.length - 1)) % as.length].focus(); e.preventDefault();
    });
    wrap.append(btn, list); bar.appendChild(wrap);
  }
  function boot() {
    chrome(); footer(); langSwitch();
    // every picture carries the copyright mark (boards add their own)
    if (window.Geo && Geo.watermark) document.querySelectorAll('svg[viewBox]:not(.geo-svg)').forEach((s) => { if (!s.closest('.topbar, .site-foot')) Geo.watermark(s); });
    document.querySelectorAll('[data-rule]').forEach((e) => card(e, e.dataset.rule, { free: e.hasAttribute('data-free') }));
    document.querySelectorAll('[data-dot]').forEach((e) => dot(e, e.innerHTML, e.dataset.dot));
    if (current && Course.lesson(current)) {
      // spaced review: a generated review lesson, or the warm-up at the top of an ordinary lesson
      const L = Course.lesson(current), main = $('main');
      if (!reviewDone && (document.body.dataset.reviewLesson || L.kind === 'review')) {
        let el = $('#review'); if (!el) { el = h('div'); el.id = 'review'; const hero = $('section.hero', main); if (hero) hero.after(el); else main.prepend(el); }
        reviewLesson(el);
      } else if (!reviewDone && document.body.dataset.review !== 'off' && main) {
        const el = h('section', 'warmup'); el.id = 'warmup';
        const hero = $('section.hero', main); if (hero) hero.after(el); else main.prepend(el);
        review(el);
      }
      setupDeep(); setupLevels(); setupBoss();
      // remember this lesson's totals (the map falls back on them if js/keys.js is missing)
      const T = lessonTally(current); state.totals = state.totals || {};
      state.totals[current] = { core: T.core, bonus: T.bonus, perfect: T.perfectTotal }; save();
      updateStarCount(); if (finishEl && finishEl._refresh) finishEl._refresh();
    }
    appHook('booted');
  }
  injectCSS();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
