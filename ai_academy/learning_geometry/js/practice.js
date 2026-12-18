/* practice.js: the app's Practice page (practice.html, one per language root; ../geometry_app/DESIGN.md section 4).
 * 8 review-bank questions from lessons the student has finished. Native passes
 * GEO_APP.practice = { lessons: [finished lesson ids], seed }. The pick is deterministic for a seed (and state):
 *   weight 1; ×2 when the item has wrong tries (state.miss on any `…:rv-<id>` key);
 *   ×½ when it was answered perfectly in practice within the last 3 days (state.perfect['practice:rv-<id>'] holds
 *   the time of the last perfect practice answer).
 * Star keys are practice:rv-<id>, so practice never changes lesson stars; a wrong try also adds one to
 * state.miss['<from lesson>:rv-<id>'], so a weak item stays weak until it is answered well.
 * On the website (no GEO_APP) the page only says it belongs to the app.
 */
(function () {
  'use strict';
  const box = document.getElementById('practice'); if (!box || !window.Game) return;
  const APP = window.GEO_APP, t = Game.t, N = 8, DAY = 864e5;
  if (!APP) {
    box.innerHTML = `<h2>🏋️ ${t('Practice')}</h2><p>${t('This page is part of the Learning Geometry app.')}</p><p><a href="index.html">🗺️ ${t('Back to the map')}</a></p>`;
    return;
  }
  const P = APP.practice || {}, S = Game.state, now = Date.now();
  const done = new Set((P.lessons || []).filter((id) => Course.lesson(id)));
  const bank = window.GEO_REVIEW_BANK || [];
  const cands = bank.filter((it) => done.has(it.from) && (!it.after || done.has(it.after)));
  const missed = (id) => Object.keys(S.miss).some((k) => k.endsWith(':rv-' + id) && +S.miss[k] > 0);
  const recent = (id) => { const v = +S.perfect['practice:rv-' + id]; return v > 1 && now - v < 3 * DAY; };
  const weight = (it) => (missed(it.id) ? 2 : 1) * (recent(it.id) ? 0.5 : 1);
  // seeded PRNG (mulberry32), and weighted sampling without replacement (key = u^(1/w), largest keys win)
  let seed = 0; for (const c of String(P.seed != null ? P.seed : 0)) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) | 0;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const picked = cands.map((it) => ({ it, k: Math.pow(rnd() || 1e-9, 1 / weight(it)) })).sort((a, b) => b.k - a.k).slice(0, N).map((x) => x.it);
  const ids = picked.map((it) => it.id);

  box.innerHTML = `<span class="tag play">${t('Practice')}</span><h2>🏋️ ${t('Practice')}</h2>` + (ids.length
    ? `<p>${t('{k} questions from lessons you have finished. Get one wrong? Try again: the link takes you back to the lesson that explains it.', { k: ids.length })}</p><div class="rv-items"></div><div class="pr-score"></div><button class="finish-btn pr-done" type="button">🎉 ${t('Finish practice')}</button>`
    : `<p>${t('Finish a lesson first, then come back to practise.')}</p>`);
  const session = { right: 0, perfect: 0, answered: new Set() };
  if (ids.length) {
    // a fresh question each time: the item's earlier practice star is not shown (merging keeps it)
    for (const id of ids) { delete S.stars['practice:rv-' + id]; delete S.perfect['practice:rv-' + id]; }
    const score = box.querySelector('.pr-score');
    const upd = () => { score.innerHTML = session.answered.size === ids.length ? `<span class="win">${t('Practice done: {s} / {n} ⭐, {p} ✨ first try.', { s: session.right, n: ids.length, p: session.perfect })}</span>` : ''; };
    Game.reviewItems(box.querySelector('.rv-items'), ids, (it) => {
      let wrong = 0;
      return {
        onWrong() { wrong++; const k = it.from + ':rv-' + it.id; S.miss[k] = (+S.miss[k] || 0) + 1; Game.save(); },
        onRight() {
          if (session.answered.has(it.id)) return;
          session.answered.add(it.id); session.right++;
          if (!wrong) { session.perfect++; S.perfect['practice:rv-' + it.id] = Date.now(); Game.save(); }
          upd();
        },
      };
    });
    box.querySelector('.pr-done').onclick = (e) => {
      Game.burst(e.target, 50);
      if (window.GeoApp) GeoApp.post({ type: 'practiceDone', items: ids, answered: session.answered.size, stars: session.right, perfect: session.perfect });
    };
  }
  if (window.GeoApp) GeoApp.post({ type: 'ready', lesson: 'practice', bites: [], items: ids });
})();
