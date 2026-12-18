/* schedule.js: which review-bank items a lesson shows (the 🔁 warm-up, and generated review lessons).
 * Deterministic: the same lesson always gets the same items, in every language, so star keys
 * (`<lesson>:rv-<item id>`) line up by construction. Used by js/game.js in the browser and by the
 * tools (keys.mjs, check.mjs, lint.mjs) in Node.
 *
 *   GeoReview.warmup(lessons, bank, lessonId)            -> [item ids]  (3–6 when the bank has them)
 *   GeoReview.reviewSet(lessons, bank, lessonId, range)  -> { recent: [item ids], older: [item ids] }
 *   GeoReview.range(lessons, 'a..b')                     -> [lesson ids from a to b, in course order]
 *
 * lessons: Course.LESSONS (course order). bank: GEO_REVIEW_BANK ({ id, from, after?, … }). An item with `after` (a lesson
 * id) is only shown in lessons that come after that one (for questions that use words from a later lesson).
 *
 * Warm-up for the lesson at course position p: one item from each lesson at p−1, p−2, p−4, p−8, p−16, p−32, p−64
 * that has bank items (when more than five of those exist: always p−1, p−2, p−4, and two of the farther ones,
 * chosen by p), which item rotating with p; plus at most one more from an earlier lesson of the same unit; then,
 * if that is still fewer than 3, more from the nearest earlier lessons. At most 6.
 */
(function (root) {
  'use strict';
  const OFFSETS = [1, 2, 4, 8, 16, 32, 64];
  const MAX = 6, MIN = 3;

  /** Bank items by `from` lesson, keeping only the items that may be shown at course position p. */
  function byLesson(bank, lessons, p) {
    const m = {}, pos = {};
    lessons.forEach((l, i) => { pos[l.id] = i; });
    for (const it of bank || []) if (!it.after || (pos[it.after] != null && pos[it.after] < p)) (m[it.from] = m[it.from] || []).push(it);
    return m;
  }
  function range(lessons, spec) {
    const ids = lessons.map((l) => l.id);
    const out = [];
    for (const part of String(spec || '').split(',').map((s) => s.trim()).filter(Boolean)) {
      const [a, b] = part.split('..').map((s) => s.trim());
      const i = ids.indexOf(a), j = b ? ids.indexOf(b) : i;
      if (i < 0 || j < 0) continue;
      for (let k = Math.min(i, j); k <= Math.max(i, j); k++) if (!out.includes(ids[k])) out.push(ids[k]);
    }
    return out;
  }
  /** Picks one unused item of lesson position q (rotating by rot). Returns its id or null. */
  function taker(lessons, by, used, chosen) {
    return (q, rot) => {
      const L = lessons[q]; if (!L) return null;
      const items = (by[L.id] || []).filter((it) => !used.has(it.id));
      if (!items.length) return null;
      const it = items[((rot % items.length) + items.length) % items.length];
      used.add(it.id); chosen.push(it.id); return it.id;
    };
  }
  /** Spaced items for position p, looking back from position `from` (exclusive), at most `max`. */
  function spaced(lessons, by, p, from, max, used, chosen) {
    const take = taker(lessons, by, used, chosen);
    let avail = OFFSETS.filter((d) => from - d >= 0 && (by[lessons[from - d].id] || []).length);
    if (avail.length > 5) {
      const rest = avail.slice(3), s = p % rest.length;
      avail = avail.slice(0, 3).concat([rest[s], rest[(s + 1) % rest.length]]).sort((a, b) => a - b);
    }
    for (const d of avail) { if (chosen.length >= max) break; take(from - d, p); }
  }
  function warmup(lessons, bank, id) {
    const p = lessons.findIndex((l) => l.id === id);
    if (p <= 0) return [];
    const by = byLesson(bank, lessons, p), used = new Set(), chosen = [];
    const take = taker(lessons, by, used, chosen);
    spaced(lessons, by, p, p, MAX, used, chosen);
    if (chosen.length < MAX) {
      const unit = lessons[p].unit, same = [];
      for (let q = p - 1; q >= 0 && lessons[q].unit === unit; q--) if (!OFFSETS.includes(p - q) && (by[lessons[q].id] || []).some((it) => !used.has(it.id))) same.push(q);
      if (same.length) take(same[p % same.length], p >> 1);
    }
    for (let q = p - 1; chosen.length < MIN && q >= 0; q--) while (chosen.length < MIN && take(q, p)) { /* keep taking */ }
    return chosen;
  }
  /** Items for a generated review lesson: ~10 from the lessons in `spec`, ~4 older spaced ones. */
  function reviewSet(lessons, bank, id, spec) {
    const p = Math.max(0, lessons.findIndex((l) => l.id === id));
    const ids = range(lessons, spec), by = byLesson(bank, lessons, p), used = new Set();
    const recent = [], older = [];
    const pools = ids.map((x) => by[x] || []);
    for (let r = 0; recent.length < 10 && pools.some((pl) => pl.length > r); r++) {
      for (const pl of pools) {
        if (recent.length >= 10) break;
        if (pl.length <= r) continue;
        let it = pl[(p + r) % pl.length];
        if (used.has(it.id)) it = pl.find((x) => !used.has(x.id));
        if (!it) continue;
        used.add(it.id); recent.push(it.id);
      }
    }
    const first = ids.length ? lessons.findIndex((l) => l.id === ids[0]) : p;
    spaced(lessons, by, p, first, 4, used, older);
    return { recent, older };
  }
  const API = { OFFSETS, warmup, reviewSet, range };
  root.GeoReview = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
