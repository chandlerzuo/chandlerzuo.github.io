/* game.js: the playful layer. Stars, rule cards, challenges, quizzes and proof puzzles.
 * Progress lives in localStorage, so it stays on this device and nothing is sent anywhere.
 */
(function () {
  'use strict';
  const KEY = 'learning-geometry-v1';
  const ROOT = /\/lessons\//.test(location.pathname) ? '../' : '';
  // Languages: English at the course root, translations in es/, zh/ and zh-hant/ (same file names).
  const I18N = window.GEO_I18N || null;
  const LANG = (I18N && I18N.lang) || 'en';
  const LANGS = [['en', 'English'], ['es', 'Español'], ['zh', '简体中文'], ['zh-hant', '繁體中文']];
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

  // ------------------------------------------------------------ progress
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  const state = Object.assign({ stars: {}, cards: {}, done: {} }, load());
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* private mode */ } }
  let current = (document.body && document.body.dataset.lesson) || null; // lesson id
  const starSlots = []; // registered star keys for this page

  function starKey(k) { return current + ':' + k; }
  function hasStar(k) { return !!state.stars[starKey(k)]; }
  function lessonStars(id) {
    const pre = id + ':'; return Object.keys(state.stars).filter((k) => k.startsWith(pre)).length;
  }
  function award(k, fromEl) {
    if (hasStar(k)) return false;
    state.stars[starKey(k)] = 1; save();
    updateStarCount(true);
    if (fromEl) burst(fromEl);
    return true;
  }
  function collect(ruleId, fromEl) {
    if (state.cards[ruleId]) return false;
    state.cards[ruleId] = Date.now(); save();
    toast(t('🃏 New card: <b>{name}</b>, added to your Rulebook!', { name: Course.RULES[ruleId] ? Course.RULES[ruleId].name : ruleId }));
    if (fromEl) burst(fromEl, 40);
    document.querySelectorAll(`[data-card="${ruleId}"]`).forEach((c) => c.classList.add('collected'));
    return true;
  }

  // ------------------------------------------------------------ chrome (header/footer)
  function chrome() {
    const id = document.body.dataset.lesson; if (!id) return;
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
    el.textContent = lessonStars(current) + (starSlots.length ? ' / ' + starSlots.length : '');
    if (bump) { const s = $('.starcount'); s.classList.remove('bump'); void s.offsetWidth; s.classList.add('bump'); }
  }
  function slot(k) { if (!starSlots.includes(k)) starSlots.push(k); updateStarCount(); }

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
  function toast(html, ms = 2600) {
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
  /** Rules available up to (and including) the current lesson: used for distractors. */
  function knownRules() {
    const idx = Course.lessonIndex(current);
    return Object.values(Course.RULES).filter((r) => r.lesson && Course.lessonIndex(r.lesson) <= idx && r.kind !== 'word');
  }
  const shuffleArr = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ------------------------------------------------------------ components
  /** A rule card. Axioms and words can be collected straight away; theorems are collected by finishing their proof. */
  function card(el, id, opts = {}) {
    el = host(el); const r = Course.RULES[id]; if (!r) { el.textContent = t('Unknown rule') + ' ' + id; return; }
    const kindName = t({ axiom: 'Axiom · a starting rule', theorem: 'Theorem · a proved rule', word: 'Word · what it means' }[r.kind]);
    el.classList.add('rule-card', 'k-' + r.kind); el.dataset.card = id;
    if (state.cards[id]) el.classList.add('collected');
    const uses = r.uses.filter((u) => Course.RULES[u] && Course.RULES[u].kind !== 'word');
    el.innerHTML = `<div class="rc-kind">${kindName}</div><div class="rc-name">${r.name}</div><div class="rc-nick">${r.nick}</div>
      <div class="rc-statement">${r.statement}</div>
      ${r.kind === 'theorem' && uses.length ? `<div class="rc-uses">${t('Built from:')} ${uses.map(chip).join(' ')}</div>` : ''}
      <div class="rc-foot"></div>`;
    const foot = $('.rc-foot', el);
    if (r.kind === 'theorem' && !opts.free) {
      foot.innerHTML = state.cards[id] ? `<span class="got">${t('✔ In your Rulebook')}</span>` : `<span class="locked">${t('🔒 Finish the proof to collect this card')}</span>`;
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
      el.classList.add('collected'); const f = $('.rc-foot', el); if (f && Course.RULES[id].kind === 'theorem') f.innerHTML = `<span class="got">${t('✔ In your Rulebook')}</span>`;
    });
  }

  /** A goal on a board: "Drag C until the angle is 90°". check() is tested after every drag. */
  function challenge(el, o) {
    el = host(el); el.classList.add('challenge');
    const key = autoKey(o, 'ch-' + (o.text || '').slice(0, 24));
    slot(key);
    el.innerHTML = `<div class="ch-head"><span class="ch-icon">${o.icon || '🎯'}</span><div class="ch-text">${o.text}</div><span class="ch-star">${hasStar(key) ? '⭐' : '☆'}</span></div><div class="ch-status"></div>`;
    const st = $('.ch-status', el);
    if (o.hint) { const hb = h('button', 'hint-btn', t('💡 Hint')); hb.onclick = () => { st.innerHTML = `<span class="hint">${o.hint}</span>`; }; $('.ch-head', el).appendChild(hb); }
    let done = hasStar(key);
    if (done) el.classList.add('won');
    const test = () => {
      let ok = false; try { ok = !!o.check(); } catch (e) { ok = false; }
      el.classList.toggle('ok-now', ok);
      if (o.live) st.innerHTML = o.live(ok);
      if (ok && !done) {
        done = true; el.classList.add('won'); $('.ch-star', el).textContent = '⭐';
        st.innerHTML = `<span class="win">${o.success || t('You did it!')}</span>`;
        award(key, el); if (o.onWin) o.onWin();
      }
    };
    (o.board ? [].concat(o.board) : []).forEach((b) => b.on(o.during ? 'change' : 'dragend', test));
    if (o.during === undefined && o.board) [].concat(o.board).forEach((b) => b.on('change', () => { if (o.live) test(); }));
    return { test, el };
  }

  /** Multiple choice. answer: index (or array of indexes). */
  function quiz(el, o) {
    el = host(el); el.classList.add('quiz');
    const key = autoKey(o, 'q-' + (o.q || '').slice(0, 30));
    slot(key);
    el.innerHTML = `<div class="q-q">${o.icon || '❓'} ${o.q}</div><div class="q-opts"></div><div class="q-fb"></div>`;
    const opts = $('.q-opts', el), fb = $('.q-fb', el);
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
          award(key, b);
          if (o.onRight) o.onRight();
        } else {
          b.classList.add('wrong'); b.disabled = true; shake(b);
          const w = o.why && o.why[i];
          fb.innerHTML = `<span class="oops">${t('Not quite.')}</span> ${w || o.hint || t('Look at the diagram again and try another answer.')}`;
        }
      };
      opts.appendChild(b);
    });
    if (hasStar(key)) { el.classList.add('answered', 'was-answered'); const b = opts.children[answers[0]]; if (b) b.classList.add('right'); fb.innerHTML = `<span class="win">${t('⭐ Already solved.')}</span> ${o.explain || ''}`; }
  }

  /** Type a number answer, e.g. "what is x?" */
  function numberQuiz(el, o) {
    el = host(el); el.classList.add('quiz');
    const key = autoKey(o, 'n-' + (o.q || '').slice(0, 30)); slot(key);
    el.innerHTML = `<div class="q-q">${o.icon || '🔢'} ${o.q}</div><div class="q-num"><input type="number" inputmode="decimal" step="any" aria-label="${t('answer')}"><span class="unit">${o.unit || ''}</span><button class="q-check">${t('Check')}</button></div><div class="q-fb"></div>`;
    const inp = $('input', el), fb = $('.q-fb', el);
    const go = () => {
      const v = parseFloat(inp.value); if (isNaN(v)) { fb.innerHTML = t('Type a number first.'); return; }
      if (Math.abs(v - o.answer) <= (o.tol || 0.01)) { fb.innerHTML = `<span class="win">${t('🎉 Correct!')}</span> ${o.explain || ''}`; el.classList.add('answered'); award(key, inp); if (o.onRight) o.onRight(); }
      else { shake(inp); fb.innerHTML = `<span class="oops">${t('Not yet.')}</span> ${o.hint || ''}`; }
    };
    $('.q-check', el).onclick = go; inp.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    if (hasStar(key)) { inp.value = o.answer; el.classList.add('answered'); fb.innerHTML = `<span class="win">${t('⭐ Already solved.')}</span> ${o.explain || ''}`; }
  }

  /**
   * A proof, as a two-column table: statement | reason.
   *   mode 'watch': steps appear one at a time with reasons shown.
   *   mode 'fill' : the student picks the reason for each step (a game).
   * steps: [{ say, why, hl, show, hide, do(board), choices, hint }]
   */
  function proof(el, o) {
    el = host(el); el.classList.add('proof', 'mode-' + (o.mode || 'fill'));
    (Game._proofs = Game._proofs || []).push({ o, el: host(el) });
    const key = autoKey(o, 'pf-' + (o.unlocks || o.prove || '').slice(0, 30)); slot(key);
    const b = o.board;
    el.innerHTML = `<div class="pf-head"><div class="pf-title">${o.title || t('🧩 Proof puzzle')}</div>
      ${o.given ? `<div class="pf-given"><b>${t('We know:')}</b> ${o.given}</div>` : ''}
      ${o.prove ? `<div class="pf-prove"><b>${t('We want to show:')}</b> ${o.prove}</div>` : ''}</div>
      <ol class="pf-steps"></ol><div class="pf-ctrl"></div><div class="pf-end"></div>`;
    const list = $('.pf-steps', el), ctrl = $('.pf-ctrl', el), end = $('.pf-end', el);
    const mode = o.mode || 'fill';
    let at = -1;
    const rows = o.steps.map((s, i) => {
      const li = h('li', 'pf-step', `<div class="pf-say">${s.say}</div><div class="pf-why"></div>`);
      li.style.display = 'none'; list.appendChild(li);
      li.addEventListener('mouseenter', () => b && b.highlight(s.hl)); li.addEventListener('mouseleave', () => b && b.highlight(o.steps[at] && o.steps[at].hl));
      li.addEventListener('click', () => b && b.highlight(s.hl));
      return li;
    });
    const applyStep = (i) => { const s = o.steps[i]; if (!b || !s) return; if (s.show) b.show(s.show); if (s.hide) b.hide(s.hide); if (s.do) s.do(b); b.highlight(s.hl); };
    const finish = () => {
      el.classList.add('solved');
      end.innerHTML = `<div class="qed">${t('✅ Proved!')} <span>${t('Q.E.D. means “which was to be shown”.')}</span></div>`;
      if (o.unlocks) { [].concat(o.unlocks).forEach((u) => collect(u, end)); refreshCards(); }
      award(key, end);
      if (o.onDone) o.onDone();
    };
    function reveal(i) {
      at = i; const li = rows[i], s = o.steps[i];
      li.style.display = ''; li.classList.add('appear');
      applyStep(i);
      const why = $('.pf-why', li);
      if (mode === 'watch' || s.why == null) {
        why.innerHTML = (s.why ? chip(s.why) : '') + (s.note ? `<div class="pf-note">${s.note}</div>` : '');
        li.classList.add('ok');
        if (mode === 'fill') setTimeout(() => { if (i + 1 < o.steps.length) reveal(i + 1); else finish(); }, 450);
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
      why.innerHTML = `<div class="pick-label">${t('Why? Pick the reason:')}</div><div class="picks"></div><div class="pf-fb"></div>`;
      const picks = $('.picks', why), fb = $('.pf-fb', why);
      choices.forEach((c) => {
        const btn = h('button', 'pick', chip(c)); btn.dataset.r = c;
        btn.onclick = () => {
          if (c === s.why) {
            why.innerHTML = chip(c) + (s.note ? `<div class="pf-note">${s.note}</div>` : '');
            li.classList.add('ok', 'pop');
            setTimeout(() => { if (i + 1 < o.steps.length) reveal(i + 1); else finish(); }, 450);
          } else {
            btn.disabled = true; btn.classList.add('wrong'); shake(btn);
            fb.innerHTML = `💭 ${s.hint || t('Hmm, does that rule really say this? Look at the highlighted parts of the diagram.')}`;
          }
        };
        picks.appendChild(btn);
      });
      return false;
    }
    const begin = h('button', 'pf-start', mode === 'fill' ? t('▶ Start the puzzle') : t('▶ Show the proof'));
    ctrl.appendChild(begin);
    const nextB = h('button', 'pf-next', t('Next step ▶')); nextB.style.display = 'none';
    const again = h('button', 'pf-again', t('↺ Start over')); again.style.display = 'none';
    ctrl.append(nextB, again);
    begin.onclick = () => {
      begin.style.display = 'none'; again.style.display = '';
      if (o.onStart) o.onStart(b);
      if (mode === 'watch') { nextB.style.display = ''; reveal(0); if (o.steps.length === 1) { nextB.style.display = 'none'; finish(); } }
      else reveal(0);
    };
    nextB.onclick = () => { if (at + 1 < o.steps.length) { reveal(at + 1); if (at + 1 >= o.steps.length) { nextB.style.display = 'none'; finish(); } } };
    again.onclick = () => {
      rows.forEach((r) => { r.style.display = 'none'; r.classList.remove('ok', 'pop', 'appear'); });
      end.innerHTML = ''; el.classList.remove('solved'); at = -1; nextB.style.display = 'none';
      if (o.onReset) o.onReset(b);
      if (b) b.highlight(null);
      begin.style.display = ''; again.style.display = 'none';
    };
    if (hasStar(key)) el.classList.add('was-solved');
    return { el, reveal };
  }

  /** "Dot says": the course mascot gives a tip. */
  function dot(el, html, mood) {
    el = host(el); el.classList.add('dot-says'); if (mood) el.classList.add(mood);
    el.innerHTML = `<div class="dot-face" aria-hidden="true"></div><div class="bubble">${html}</div>`;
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
    el.innerHTML = `<h2>🏁 ${t('Level complete?')}</h2>
      ${o.recap ? `<div class="recap">${o.recap}</div>` : ''}
      ${cards.length ? `<div class="fin-cards">${cards.map((c) => `<span class="mini-card k-${c.kind} ${state.cards[c.id] ? 'got' : ''}" data-card="${c.id}">${state.cards[c.id] ? '' : '🔒 '}${c.name}</span>`).join('')}</div>` : ''}
      <button class="finish-btn">🎉 ${t('Finish this lesson')}</button><div class="fin-msg"></div>`;
    $('.finish-btn', el).onclick = (e) => {
      // collect any word/axiom cards the student skipped, but not unproved theorems
      cards.forEach((c) => { if (c.kind !== 'theorem') collect(c.id); });
      state.done[current] = Date.now(); save();
      const missing = cards.filter((c) => !state.cards[c.id]);
      el.querySelectorAll('.mini-card').forEach((m) => { if (state.cards[m.dataset.card]) { m.classList.add('got'); m.textContent = Course.RULES[m.dataset.card].name; } });
      burst(e.target, 60);
      const s = lessonStars(current);
      $('.fin-msg', el).innerHTML = t('You earned <b>{s}</b> of {n} ⭐ in this lesson.', { s, n: starSlots.length }) + ' ' +
        (missing.length ? t(missing.length > 1 ? 'Still locked: {list}. Finish those proofs to collect them!' : 'Still locked: {list}. Finish that proof to collect it!', { list: missing.map((c) => c.name).join(t(', ')) }) : t('All cards collected! 🃏'));
    };
  }

  // ------------------------------------------------------------ save / load progress
  // A save is { v: 1, stars: {key: 1}, cards: {id: time}, done: {lesson: time} }.
  // As a code: "GEO1-" + base64url(deflate(JSON)), or "GEO0-" + base64url(JSON) where compression is unavailable.
  const b64 = (bytes) => { let s = ''; bytes.forEach((b) => (s += String.fromCharCode(b))); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const unb64 = (str) => { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; const bin = atob(str); return Uint8Array.from(bin, (c) => c.charCodeAt(0)); };
  async function pipe(bytes, Stream) { const out = new Response(new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw'))); return new Uint8Array(await out.arrayBuffer()); }
  function snapshot() { return { v: 1, saved: new Date().toISOString().slice(0, 10), stars: { ...state.stars }, cards: { ...state.cards }, done: { ...state.done } }; }
  async function toCode() {
    const json = new TextEncoder().encode(JSON.stringify(snapshot()));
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
    if (!data || data.v !== 1 || typeof data !== 'object') throw new Error(t('That doesn’t look like a Learning Geometry save.'));
    const clean = { stars: {}, cards: {}, done: {} };
    const lessonIds = new Set(Course.LESSONS.map((l) => l.id));
    for (const k of Object.keys(data.stars || {})) { const id = k.split(':')[0]; if (lessonIds.has(id) && k.length < 200) clean.stars[k] = 1; }
    for (const k of Object.keys(data.cards || {})) if (Course.RULES[k]) clean.cards[k] = +data.cards[k] || Date.now();
    for (const k of Object.keys(data.done || {})) if (lessonIds.has(k)) clean.done[k] = +data.done[k] || Date.now();
    clean.saved = typeof data.saved === 'string' ? data.saved.slice(0, 10) : '';
    return clean;
  }
  /** mode: 'replace' (use the save instead) or 'merge' (keep everything from both). */
  function applySave(data, mode = 'replace') {
    for (const part of ['stars', 'cards', 'done']) {
      if (mode === 'replace') state[part] = {};
      Object.assign(state[part], data[part]);
    }
    save();
  }
  const summary = (x) => ({ stars: Object.keys(x.stars).length, cards: Object.keys(x.cards).filter((c) => Course.RULES[c]).length, done: Object.keys(x.done).length });
  function downloadSave() {
    const blob = new Blob([JSON.stringify(snapshot(), null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `geometry-progress-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  // Ask the browser not to clear our saved progress when space runs low (where supported).
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* ignore */ }

  window.Game = {
    state, save, award, collect, hasStar, lessonStars, toast, burst, shake, chip, reasonInfo,
    card, challenge, quiz, numberQuiz, proof, dot, steps, finish, refreshCards, ROOT, LANG, t,
    get _keys() { return keyLog.slice(); },
    resetAll() { localStorage.removeItem(KEY); location.reload(); },
    progress: { toCode, readSave, applySave, downloadSave, snapshot, summary },
    get lessonId() { return current; },
  };

  // Lesson pages: build the header/footer, then auto-wire [data-card] and [data-dot] elements.
  function footer() {
    const home = COURSE_ROOT + '../' + (LANG === 'en' ? '' : LANG + '/') + 'index.html';
    const f = h('footer', 'site-foot', `${t('© 2026 Chandler Zuo. All rights reserved.')} · <a href="${COURSE_ROOT}license.html">${t('License')}</a> · <a href="${home}">${t('AI Academy')}</a>`);
    document.body.appendChild(f);
  }
  /** Links to this same page in the other languages, at the end of the top bar. */
  function langSwitch() {
    const bar = $('.topbar'); if (!bar) return;
    const file = location.pathname.split('/').pop() || 'index.html';
    const rel = (/\/lessons\//.test(location.pathname) ? 'lessons/' : '') + file;
    const box = h('span', 'lang-sw');
    for (const [code, name] of LANGS) {
      if (code === LANG) continue;
      const a = h('a', null, name); a.href = COURSE_ROOT + (code === 'en' ? '' : code + '/') + rel + location.hash;
      a.hreflang = { en: 'en', es: 'es', zh: 'zh-Hans', 'zh-hant': 'zh-Hant' }[code]; a.lang = a.hreflang;
      box.appendChild(a);
    }
    bar.appendChild(box);
  }
  function boot() {
    chrome(); footer(); langSwitch();
    // every picture carries the copyright mark (boards add their own)
    if (window.Geo && Geo.watermark) document.querySelectorAll('svg[viewBox]:not(.geo-svg)').forEach((s) => { if (!s.closest('.topbar, .site-foot')) Geo.watermark(s); });
    document.querySelectorAll('[data-rule]').forEach((e) => card(e, e.dataset.rule, { free: e.hasAttribute('data-free') }));
    document.querySelectorAll('[data-dot]').forEach((e) => dot(e, e.innerHTML, e.dataset.dot));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
