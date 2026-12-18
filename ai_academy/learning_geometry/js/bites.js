/* bites.js: splits a lesson page into 2–4 "bites" of about 5 minutes, for the iOS app (see
 * ../geometry_app/DESIGN.md, section 1). Used at runtime by js/app-bridge.js and, in headless Chrome, by
 * tools/app-bundle.mjs when it writes the app's catalog.json, so both always agree.
 *
 *   GeoBites.split(document) -> [{ n, min, keys }]   (call it after js/game.js has built the page)
 *
 * Each bite also carries a non-enumerable `els` (the page elements it shows), so JSON.stringify gives exactly
 * the catalog form. A bite is a group of whole <section>s of <main> (the sections of a generated review lesson
 * count as sections of <main>), in page order:
 *   - the 🔁 warm-up (section.warmup) and the first content section start bite 1;
 *   - the first boss section (section.boss), everything after it and the finish box (#finish) end the last bite;
 *   - anything that is not a section (the level marker, a Deep dive between sections, …) goes with the section
 *     before it (the lesson header, before the first section, goes with bite 1);
 *   - the rest is cut where it makes the bites' estimated minutes most even (smallest sum of squares): a
 *     section's weight is (its core ⭐ slots) + 1, the content minutes are shared out by weight, and the
 *     warm-up counts as its 4 minutes;
 *   - the number of bites is clamp(round(min / 6), 2, 4), with min the content minutes (the level markers'
 *     data-min, else course.js), and at most the number of groups the rules above leave. When that is a single
 *     group and the lesson has a warm-up, the warm-up becomes bite 1 on its own.
 * keys: the bite's core star keys (not in a Deep dive), as 'lesson:key' in page order. min: the lesson's minutes
 * (content, plus 4 for a warm-up), shared out by weight (the warm-up's 4 minutes go to bite 1), summing exactly.
 * Deterministic: it depends only on the page's structure and star keys, which are the same in every language.
 */
(function (root) {
  'use strict';
  const WARMUP_MIN = 4, BITE_MIN = 6;

  /** The page's blocks: [{ kind: 'warmup' | 'content' | 'boss' | 'finish', els, keys }] in page order. */
  function blocks(doc) {
    const main = doc.querySelector('main'); if (!main) return { lead: [], list: [] };
    const lead = [], list = [];
    let cur = null;
    const isSection = (e) => e.tagName === 'SECTION' && !e.classList.contains('hero') && !e.hidden;
    const visit = (e) => {
      // a generated review lesson puts its sections inside <div id="review">: they count as sections of <main>
      if (e.tagName !== 'SECTION' && e.querySelector(':scope > section') && !e.matches('details, .deep')) { [...e.children].forEach(visit); return; }
      if (isSection(e)) {
        const kind = e.id === 'finish' ? 'finish' : e.classList.contains('warmup') ? 'warmup' : e.classList.contains('boss') ? 'boss' : 'content';
        cur = { kind, els: [e] }; list.push(cur);
      } else if (cur) cur.els.push(e);
      else lead.push(e);
    };
    [...main.children].forEach(visit);
    const id = doc.body && doc.body.dataset.lesson;
    for (const b of list) {
      const ks = [];
      for (const e of b.els) {
        const all = [...(e.matches('[data-star]') ? [e] : []), ...e.querySelectorAll('[data-star]')];
        for (const s of all) if (!s.closest('.deep, .deep-dive') && !ks.includes(s.dataset.star)) ks.push(s.dataset.star);
      }
      b.keys = ks.map((k) => id + ':' + k);
    }
    return { lead, list };
  }

  /** Content minutes: the level markers' data-min, else course.js. */
  function contentMinutes(doc) {
    const ms = [...doc.querySelectorAll('main .level[data-min]')].map((e) => +e.dataset.min || 0);
    const sum = ms.reduce((a, b) => a + b, 0);
    if (sum) return sum;
    const id = doc.body && doc.body.dataset.lesson, C = (doc.defaultView || root).Course;
    const L = C && id && C.lesson(id);
    return (L && L.min) || 0;
  }

  /** Cuts weights w[0..m-1] into k contiguous non-empty parts with the smallest sum of squared part weights.
   *  Returns the start index of each part. Ties keep the earliest cut (deterministic). */
  function bestCuts(w, k) {
    const m = w.length, pre = [0];
    w.forEach((x) => pre.push(pre[pre.length - 1] + x));
    const cost = (i, j) => (pre[j] - pre[i]) ** 2; // part w[i..j-1]
    // D[p][j]: best cost of the first j units in p parts; from[p][j]: start of the last part
    const D = [], from = [];
    for (let p = 0; p <= k; p++) { D.push(new Array(m + 1).fill(Infinity)); from.push(new Array(m + 1).fill(-1)); }
    D[0][0] = 0;
    for (let p = 1; p <= k; p++) for (let j = p; j <= m; j++) for (let i = p - 1; i < j; i++) {
      const c = D[p - 1][i] + cost(i, j);
      if (c < D[p][j]) { D[p][j] = c; from[p][j] = i; }
    }
    const starts = []; let j = m;
    for (let p = k; p >= 1; p--) { const i = from[p][j]; starts.unshift(i); j = i; }
    return starts;
  }

  /** Shares total minutes out by weight, rounding so the parts add up exactly (largest remainder). */
  function share(total, ws) {
    const W = ws.reduce((a, b) => a + b, 0) || 1;
    const raw = ws.map((w) => (total * w) / W), out = raw.map(Math.floor);
    let left = total - out.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
    return out;
  }

  function split(doc) {
    doc = doc || root.document;
    const { lead, list } = blocks(doc);
    if (!list.length) return [];
    const warm = list.find((b) => b.kind === 'warmup') || null;
    const content = list.filter((b) => b.kind === 'content' || b.kind === 'boss');
    const fin = list.filter((b) => b.kind === 'finish');
    const weight = (bs) => bs.reduce((a, b) => a + b.keys.length + 1, 0);
    // groups of blocks that may not be cut apart
    let groups = content.map((b) => [b]);
    const bi = content.findIndex((b) => b.kind === 'boss');
    if (bi >= 0) groups = groups.slice(0, bi).concat([content.slice(bi)]);
    if (!groups.length) groups = [[]];
    if (warm) groups[0] = [warm].concat(groups[0]);
    groups[groups.length - 1] = groups[groups.length - 1].concat(fin);
    if (groups.length === 1 && warm && groups[0].length > 1) groups = [[warm], groups[0].slice(1)];
    const cmin = contentMinutes(doc);
    const k = Math.min(groups.length, Math.max(2, Math.min(4, Math.round(cmin / BITE_MIN))));
    // estimated minutes of a group: the warm-up's 4, plus the content minutes shared out by weight
    const cw = weight(list.filter((b) => b !== warm)) || 1;
    const est = (bs) => bs.reduce((a, b) => a + (b === warm ? WARMUP_MIN : (cmin * (b.keys.length + 1)) / cw), 0);
    const starts = bestCuts(groups.map(est), k);
    const parts = starts.map((s, i) => [].concat(...groups.slice(s, i + 1 < starts.length ? starts[i + 1] : groups.length)));
    // minutes: the warm-up's 4 to the bite that has it, the content minutes by content weight
    const mins = share(cmin, parts.map((bs) => weight(bs.filter((b) => b !== warm))));
    // every block's elements, plus whatever sits between blocks, in page order
    return parts.map((bs, i) => {
      const els = (i === 0 ? lead.slice() : []).concat(...bs.map((b) => b.els));
      const bite = { n: i + 1, min: Math.max(1, mins[i] + (warm && bs.includes(warm) ? WARMUP_MIN : 0)), keys: [].concat(...bs.map((b) => b.keys)) };
      Object.defineProperty(bite, 'els', { value: els, enumerable: false });
      return bite;
    });
  }

  /** True when every core star key of the bite has a star in state (a bite without keys: never by stars). */
  function done(bite, state) { return !!bite.keys.length && bite.keys.every((k) => state && state.stars && state.stars[k]); }

  const API = { split, done, WARMUP_MIN };
  root.GeoBites = API;
})(typeof window !== 'undefined' ? window : globalThis);
