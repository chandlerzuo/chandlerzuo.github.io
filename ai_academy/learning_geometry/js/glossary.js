/* glossary.js: the kids' picture glossary (glossary.html in every language).
 * Entries come from the word cards in Course.RULES (so new word cards appear automatically),
 * plus the symbols used in the lessons. Pictures are language-neutral inline SVG; all wording
 * comes from window.GLOSSARY_TEXT in the page:
 *   { mode: 'az' | 'unit', locale: 'en',
 *     ui: { search, symbols, introduced: '… {id} … {title}', card, none, jump },
 *     defs: { 'word-angle': 'one-sentence kid definition', … },   // falls back to the card statement
 *     symbols: { 'sym-angle': { name, def }, … } }
 */
(function () {
  'use strict';
  const T = window.GLOSSARY_TEXT || { ui: {}, defs: {}, symbols: {} };
  const U = Object.assign({ search: 'Find a word…', symbols: 'Symbols', introduced: 'Introduced in Lesson {id}: {title}', card: '🃏 See the card', none: 'No words match.', jump: 'Jump to:' }, T.ui);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ------------------------------------------------------------ tiny SVG kit (200 × 120 pictures)
  const C = { blue: '#3b82f6', red: '#ef4444', green: '#16a34a', orange: '#f97316', purple: '#8b5cf6', pink: '#ec4899', teal: '#14b8a6', ink: '#23264a', gray: '#94a3b8', gold: '#ca8a04' };
  const S = { blue: '#dbeafe', red: '#fee2e2', green: '#dcfce7', orange: '#ffedd5', purple: '#ede9fe', pink: '#fce7f3', teal: '#ccfbf1', gold: '#fef9c3' };
  const col = (c) => C[c] || c;
  const r1 = (v) => Math.round(v * 10) / 10;
  const P = (v, deg, r) => [r1(v[0] + r * Math.cos(deg * Math.PI / 180)), r1(v[1] - r * Math.sin(deg * Math.PI / 180))];
  const dir = (a, b) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180 / Math.PI;
  const ln = (a, b, c = 'ink', w = 3, extra = '') => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col(c)}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
  const dt = (p, c = 'ink', r = 5) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="${col(c)}" stroke="#fff" stroke-width="2"/>`;
  const tx = (p, s, o = {}) => `<text x="${p[0]}" y="${p[1]}" font-size="${o.size || 17}" font-weight="900" fill="${col(o.c || 'ink')}" text-anchor="${o.anchor || 'middle'}" ${o.upright ? '' : 'font-style="italic"'} stroke="#fff" stroke-width="4" paint-order="stroke" stroke-linejoin="round">${s}</text>`;
  const head = (tip, deg, c = 'ink') => { const b = P(tip, deg + 180, 11), l = P(b, deg + 90, 5.5), r = P(b, deg - 90, 5.5); return `<polygon points="${tip} ${l} ${r}" fill="${col(c)}"/>`; };
  const arrow = (a, b, c = 'ink', both = false) => ln(a, b, c) + head(b, dir(a, b), c) + (both ? head(a, dir(b, a), c) : '');
  const poly = (pts, fill, stroke = 'ink', w = 2.5) => `<polygon points="${pts.map((p) => p.join(',')).join(' ')}" fill="${fill ? (S[fill] || fill) : 'none'}" stroke="${col(stroke)}" stroke-width="${w}" stroke-linejoin="round"/>`;
  /** angle wedge at v between math directions a1 → a2 (counterclockwise) */
  function wedge(v, a1, a2, r, c = 'orange', fill = true) {
    while (a2 < a1) a2 += 360;
    const s = P(v, a1, r), e = P(v, a2, r), big = a2 - a1 > 180 ? 1 : 0;
    const arc = `M${s} A${r},${r} 0 ${big} 0 ${e}`;
    return (fill ? `<path d="M${v} L${s} A${r},${r} 0 ${big} 0 ${e} Z" fill="${col(c)}" fill-opacity=".25"/>` : '') + `<path d="${arc}" fill="none" stroke="${col(c)}" stroke-width="2.4"/>`;
  }
  /** the smaller angle at v between rays to a and b */
  function angleAt(v, a, b, r, c, fill, marks = 1) {
    let a1 = dir(v, a), a2 = dir(v, b);
    let d = ((a2 - a1) % 360 + 360) % 360; if (d > 180) [a1, a2] = [a2, a1];
    let out = wedge(v, a1, a2, r, c, fill);
    for (let k = 1; k < marks; k++) out += wedge(v, a1, a2, r + 5 * k, c, false);
    return out;
  }
  function rightMark(v, a1, s = 11, c = 'ink') {
    const p = P(v, a1, s), q = P(p, a1 + 90, s), w = P(v, a1 + 90, s);
    return `<path d="M${p} L${q} L${w}" fill="none" stroke="${col(c)}" stroke-width="2"/>`;
  }
  /** n tick marks across the middle of segment ab */
  function ticks(a, b, n = 1, c = 'ink') {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = dir(a, b); let out = '';
    for (let i = 0; i < n; i++) { const o = P(m, d, (i - (n - 1) / 2) * 6); out += ln(P(o, d + 90, 7), P(o, d - 90, 7), c, 2.4); }
    return out;
  }
  function chevron(a, b, c = 'ink', n = 1) {
    const d = dir(a, b); let out = '';
    for (let i = 0; i < n; i++) { const m = P([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d, i * 7 + 3); out += `<path d="M${P(P(m, d + 180, 8), d + 90, 6)} L${m} L${P(P(m, d + 180, 8), d - 90, 6)}" fill="none" stroke="${col(c)}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`; }
    return out;
  }
  const svg = (body) => `<svg viewBox="0 0 200 120" class="gl-svg" aria-hidden="true" focusable="false">${body}</svg>`;

  // ------------------------------------------------------------ pictures
  const tri = (a, b, c, fill, stroke = 'ink') => poly([a, b, c], fill, stroke);
  const PIC = {
    'word-point-line': () => poly([[20, 108], [55, 14], [188, 14], [153, 108]], 'purple', 'purple', 1.5) + arrow([32, 90], [172, 38], 'blue', true) + dt([85, 70.3], 'blue') + tx([82, 58], 'A', { c: 'blue' }) + dt([140, 84], 'ink') + tx([150, 102], 'P'),
    'word-segment-ray': () => ln([30, 38], [125, 38], 'blue') + dt([30, 38], 'blue') + dt([125, 38], 'blue') + tx([30, 25], 'A') + tx([125, 25], 'B') +
      arrow([30, 88], [185, 88], 'red') + dt([30, 88], 'red') + dt([105, 88], 'red') + tx([30, 112], 'C') + tx([105, 112], 'D'),
    'word-angle': () => { const B = [40, 98], A = P(B, 0, 140), Cc = P(B, 42, 115); return wedge(B, 0, 42, 32) + ln(B, A) + ln(B, Cc) + dt(B) + dt(A, 'blue') + dt(Cc, 'blue') + tx([A[0] - 4, 116], 'A') + tx([B[0] - 4, 116], 'B') + tx([Cc[0] - 16, Cc[1] + 4], 'C'); },
    'word-midpoint': () => ln([25, 66], [175, 66], 'blue') + ticks([25, 66], [100, 66], 1) + ticks([100, 66], [175, 66], 1) + dt([25, 66], 'blue') + dt([175, 66], 'blue') + dt([100, 66], 'red', 6) + tx([25, 48], 'A') + tx([175, 48], 'B') + tx([100, 48], 'M', { c: 'red' }),
    'word-congruent-segments': () => ln([20, 42], [100, 30], 'blue') + ticks([20, 42], [100, 30], 1, 'blue') + dt([20, 42], 'blue') + dt([100, 30], 'blue') + tx([18, 26], 'A') + tx([110, 22], 'B') +
      ln([105, 104], [180, 74], 'blue') + ticks([105, 104], [180, 74], 1, 'blue') + dt([105, 104], 'blue') + dt([180, 74], 'blue') + tx([92, 100], 'C') + tx([186, 64], 'D'),
    'word-angle-types': () => { const a = [12, 100], b = [74, 100], c = [152, 100];
      return wedge(a, 0, 45, 18, 'green') + ln(a, P(a, 0, 50), 'green') + ln(a, P(a, 45, 50), 'green') +
        rightMark(b, 0, 11, 'blue') + ln(b, P(b, 0, 42), 'blue') + ln(b, P(b, 90, 48), 'blue') +
        wedge(c, 0, 135, 14, 'orange') + ln(c, P(c, 0, 38), 'orange') + ln(c, P(c, 135, 42), 'orange') +
        tx([35, 28], '45°', { c: 'green', upright: 1, size: 15 }) + tx([110, 28], '90°', { c: 'blue', upright: 1, size: 15 }) + tx([168, 46], '135°', { c: '#c2410c', upright: 1, size: 15 }); },
    'word-angle-bisector': () => { const V = [30, 100]; return wedge(V, 0, 30, 34) + wedge(V, 30, 60, 34, 'orange') + wedge(V, 0, 30, 40, 'orange', false) + wedge(V, 30, 60, 40, 'orange', false) +
      ln(V, P(V, 0, 160)) + ln(V, P(V, 60, 105)) + ln(V, P(V, 30, 155), 'purple', 3, 'stroke-dasharray="7 6"') + dt(V); },
    'word-linear-pair': () => { const O = [100, 92]; return wedge(O, 0, 62, 28, 'blue') + wedge(O, 62, 180, 22, 'orange') + ln([15, 92], [185, 92]) + ln(O, P(O, 62, 80)) + dt(O) +
      tx([140, 82], 'a', { c: 'blue' }) + tx([78, 72], 'b', { c: '#c2410c' }) + tx([12, 24], 'a + b = 180°', { anchor: 'start', upright: 1, size: 15 }); },
    'word-vertical-angles': () => { const O = [100, 60]; return wedge(O, 28, 152, 22, 'orange') + wedge(O, 208, 332, 22, 'orange') + wedge(O, 152, 208, 18, 'blue') + wedge(O, 332, 388, 18, 'blue') +
      ln(P(O, 28, 95), P(O, 208, 95)) + ln(P(O, 152, 95), P(O, 332, 95)) + dt(O); },
    'word-perpendicular': () => ln([20, 76], [180, 76], 'blue') + ln([100, 8], [100, 112], 'red') + rightMark([100, 76], 0, 13) + dt([100, 76]),
    'word-triangle': () => { const A = [30, 100], B = [172, 96], Cc = [112, 20]; return tri(A, B, Cc, 'blue') + dt(A) + dt(B) + dt(Cc) + tx([20, 116], 'A') + tx([182, 114], 'B') + tx([112, 14], 'C'); },
    'word-congruent': () => { const t1 = [[12, 100], [86, 100], [34, 32]], t2 = t1.map(([x, y]) => [x + 102, y]);
      return [t1, t2].map((t, i) => tri(t[0], t[1], t[2], i ? 'red' : 'blue') + ticks(t[0], t[1], 1) + ticks(t[1], t[2], 2) + ticks(t[2], t[0], 3)).join(''); },
    'word-isosceles': () => { const A = [100, 14], B = [44, 102], Cc = [156, 102]; return tri(A, B, Cc, 'red') + angleAt(B, Cc, A, 22, 'orange') + angleAt(Cc, B, A, 22, 'orange') + ticks(A, B, 1) + ticks(A, Cc, 1) + dt(A) + dt(B) + dt(Cc); },
    'word-perp-bisector': () => { const A = [30, 84], B = [170, 84], M = [100, 84], Pp = [100, 26];
      return ln(Pp, A, 'gray', 2, 'stroke-dasharray="5 5"') + ln(Pp, B, 'gray', 2, 'stroke-dasharray="5 5"') + ln(A, B, 'blue') + ln([100, 8], [100, 112], 'purple') + rightMark(M, 0, 11) +
        ticks(A, M, 1) + ticks(M, B, 1) + dt(A, 'blue') + dt(B, 'blue') + dt(M) + dt(Pp, 'purple') + tx([22, 108], 'A') + tx([178, 108], 'B'); },
    'word-parallel': () => ln([15, 44], [185, 28], 'blue') + ln([15, 96], [185, 80], 'blue') + chevron([15, 44], [185, 28], 'blue') + chevron([15, 96], [185, 80], 'blue'),
    'word-transversal': () => { const X1 = [116.4, 40], X2 = [75.5, 90], up = dir([55, 115], [145, 5]);
      return wedge(X1, 0, up, 22, 'green') + wedge(X2, 0, up, 22, 'green') + ln([10, 40], [190, 40], 'blue') + ln([10, 90], [190, 90], 'blue') + chevron([10, 40], [190, 40], 'blue') + chevron([10, 90], [190, 90], 'blue') + ln([55, 115], [145, 5], 'red'); },
    'word-polygon': () => { const reg = (c, n, r, rot) => Array.from({ length: n }, (_, i) => P(c, rot + i * 360 / n, r)); return poly(reg([52, 62], 5, 42, 90), 'green', 'green') + poly(reg([148, 62], 6, 42, 0), 'orange', 'orange'); },
    'word-distance-line': () => { const Pp = [100, 22], H = [100, 96];
      return ln([12, 96], [188, 96], 'blue') + ln(Pp, [40, 96], 'gray', 2, 'stroke-dasharray="5 5"') + ln(Pp, [166, 96], 'gray', 2, 'stroke-dasharray="5 5"') +
        ln(Pp, H, 'red', 3.5) + rightMark(H, 0, 11) + dt(Pp, 'red') + dt(H) + tx([100, 14], 'P', { c: 'red' }) + tx([114, 116], 'H'); },
    'word-parallelogram': () => { const A = [22, 98], B = [140, 98], Cc = [180, 26], D = [62, 26];
      return poly([A, B, Cc, D], 'purple', 'purple') + chevron(A, B, 'ink') + chevron(D, Cc, 'ink') + chevron(A, D, 'ink', 2) + chevron(B, Cc, 'ink', 2) +
        dt(A) + dt(B) + dt(Cc) + dt(D) + tx([14, 116], 'A') + tx([148, 116], 'B') + tx([188, 20], 'C') + tx([54, 20], 'D'); },
    'word-quadrilaterals': () => poly([[8, 92], [56, 92], [72, 36], [24, 36]], 'purple', 'purple') + poly([[84, 36], [128, 36], [128, 92], [84, 92]], 'blue', 'blue') + rightMark([84, 92], 0, 9, 'blue') + poly([[164, 22], [192, 64], [164, 106], [136, 64]], 'pink', 'pink'),
    'word-ratio': () => `<rect x="18" y="62" width="40" height="26" fill="${S.blue}" stroke="${C.blue}" stroke-width="2.5"/><rect x="108" y="18" width="80" height="52" fill="${S.blue}" stroke="${C.blue}" stroke-width="2.5"/>` +
      arrow([64, 70], [100, 54], 'ink') + tx([82, 92], '× 2', { upright: 1, size: 18 }) + tx([38, 108], '4', { upright: 1, size: 14 }) + tx([148, 90], '8', { upright: 1, size: 14 }),
    'word-similar': () => { const s = [[14, 100], [64, 100], [29, 65]], k = 1.8, o = [96, 108]; const b = s.map(([x, y]) => [r1(o[0] + (x - 14) * k), r1(o[1] - (100 - y) * k)]);
      return tri(s[0], s[1], s[2], 'teal', 'teal') + tri(b[0], b[1], b[2], 'teal', 'teal') + angleAt(s[0], s[1], s[2], 12, 'orange') + angleAt(b[0], b[1], b[2], 18, 'orange') + tx([80, 60], '∼', { upright: 1, size: 26 }); },
    'word-circle': () => { const O = [100, 60], r = 48; return `<circle cx="100" cy="60" r="${r}" fill="${S.gold}" stroke="${C.gold}" stroke-width="2.5"/>` +
      ln(P(O, 180, r), P(O, 0, r), 'red') + ln(O, P(O, 70, r), 'blue') + ln(P(O, 205, r), P(O, 325, r), 'green') + dt(O) + tx([92, 80], 'O'); },
    'word-inscribed-angle': () => { const O = [100, 64], r = 48, A = P(O, 215, r), B = P(O, 325, r), Cc = P(O, 100, r);
      return `<circle cx="100" cy="64" r="${r}" fill="none" stroke="${C.gold}" stroke-width="2.5"/>` + angleAt(O, A, B, 16, 'blue') + angleAt(Cc, A, B, 20, 'orange') + ln(O, A, 'blue') + ln(O, B, 'blue') + ln(Cc, A, 'orange') + ln(Cc, B, 'orange') + dt(O) + dt(A) + dt(B) + dt(Cc); },
    'word-tangent': () => { const O = [80, 62], T = [122, 62]; return `<circle cx="80" cy="62" r="42" fill="${S.gold}" stroke="${C.gold}" stroke-width="2.5"/>` + ln(O, T, 'blue') + ln([122, 8], [122, 114], 'red') + rightMark(T, 180, 10) + dt(O) + dt(T, 'red'); },
    // symbols
    'sym-angle': () => { const B = [24, 100]; return wedge(B, 0, 40, 26) + ln(B, P(B, 0, 85)) + ln(B, P(B, 40, 80)) + dt(B) + tx([108, 108], 'A') + tx([16, 86], 'B') + tx([82, 40], 'C') + tx([156, 66], '∠ABC', { upright: 1, size: 24 }); },
    'sym-triangle': () => tri([14, 100], [86, 100], [44, 30], 'blue') + tx([8, 116], 'A') + tx([94, 116], 'B') + tx([44, 22], 'C') + tx([150, 72], '△ABC', { upright: 1, size: 24 }),
    'sym-congruent': () => tri([10, 96], [72, 96], [28, 40], 'blue') + tri([122, 96], [184, 96], [140, 40], 'red') + tx([97, 78], '≅', { upright: 1, size: 34 }),
    'sym-parallel': () => ln([12, 40], [120, 30], 'blue') + ln([12, 92], [120, 82], 'blue') + chevron([12, 40], [120, 30], 'blue') + chevron([12, 92], [120, 82], 'blue') + tx([162, 70], 'AB ∥ CD', { upright: 1, size: 18 }),
    'sym-perp': () => ln([10, 78], [110, 78], 'blue') + ln([60, 12], [60, 112], 'red') + rightMark([60, 78], 0, 11) + tx([160, 70], 'AB ⊥ CD', { upright: 1, size: 18 }),
    'sym-degree': () => { const V = [30, 100]; return wedge(V, 0, 45, 40) + ln(V, P(V, 0, 140)) + ln(V, P(V, 45, 110)) + dt(V) + tx([108, 82], '45°', { c: '#c2410c', upright: 1, size: 24 }); },
    'sym-similar': () => tri([12, 98], [56, 98], [24, 66], 'teal', 'teal') + tri([110, 104], [190, 104], [131, 48], 'teal', 'teal') + tx([82, 84], '∼', { upright: 1, size: 34 }),
    'sym-not-equal': () => ln([14, 40], [70, 40], 'blue') + dt([14, 40], 'blue') + dt([70, 40], 'blue') + ln([14, 90], [120, 90], 'red') + dt([14, 90], 'red') + dt([120, 90], 'red') + tx([160, 70], 'AB ≠ CD', { upright: 1, size: 18 }),
    'sym-squared': () => { let g = ''; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) g += `<rect x="${14 + i * 24}" y="${22 + j * 24}" width="24" height="24" fill="${S.green}" stroke="${C.green}" stroke-width="2"/>`; return g + tx([142, 70], '3² = 9', { upright: 1, size: 24 }); },
    'sym-root': () => { let g = ''; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) g += `<rect x="${12 + i * 18}" y="${12 + j * 18}" width="18" height="18" fill="${S.orange}" stroke="${C.orange}" stroke-width="1.6"/>`; return g + tx([150, 70], '√25 = 5', { upright: 1, size: 22 }); },
    'sym-arrow': () => tri([10, 100], [70, 100], [26, 50], 'blue') + tri([130, 100], [190, 100], [146, 50], 'red') + tx([6, 116], 'A') + tx([140, 117], 'D') + `<path d="M22,110 Q72,124 120,110" fill="none" stroke="${C.purple}" stroke-width="2.4"/>` + head([124, 108], 22, 'purple') + tx([100, 40], 'A→D', { upright: 1, size: 20, c: 'purple' }),
  };
  const FALLBACK = () => ln([25, 90], [175, 40], 'blue') + dt([25, 90], 'blue') + dt([175, 40], 'blue') + dt([100, 65], 'orange', 7);

  // Symbols: glyph and the lesson where each first appears.
  const SYMBOLS = [
    ['sym-angle', '∠', '0-7'], ['sym-triangle', '△', '2-1'], ['sym-congruent', '≅', '1-2'], ['sym-parallel', '∥', '3-6'], ['sym-perp', '⊥', '1-10'],
    ['sym-degree', '°', '0-3'], ['sym-similar', '∼', '6-6'], ['sym-not-equal', '≠', '1-1'], ['sym-squared', '²', '5-3'], ['sym-root', '√', '5-14'], ['sym-arrow', '→', '2-1'],
  ];

  // ------------------------------------------------------------ entries
  const plain = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent.trim(); };
  const entries = [];
  for (const r of Object.values(Course.RULES).filter((x) => x.kind === 'word').sort((a, b) => a.order - b.order)) {
    entries.push({ id: r.id, kind: 'word', name: r.name, nick: r.nick, def: T.defs && T.defs[r.id] || r.statement, lesson: r.lesson, pic: PIC[r.id] || FALLBACK });
  }
  for (const [id, sym, lesson] of SYMBOLS) {
    const s = (T.symbols && T.symbols[id]) || { name: sym, def: '' };
    entries.push({ id, kind: 'symbol', sym, name: s.name, def: s.def, lesson, pic: PIC[id] || FALLBACK });
  }
  const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const letterOf = (e) => { const m = fold(e.name).match(/[a-z]/); return m ? m[0].toUpperCase() : '#'; };

  function entryHTML(e) {
    const L = e.lesson && Course.lesson(e.lesson);
    const from = L ? `<a class="gl-from" href="lessons/${L.slug}.html">📍 ${esc(U.introduced.replace('{id}', L.id).replace('{title}', L.title))}</a>` : '';
    const card = e.kind === 'word' ? ` <a class="gl-card" href="rulebook.html?rule=${e.id}">${esc(U.card)}</a>` : '';
    return `<article class="gl-entry k-${e.kind}" id="g-${e.id}" data-text="${esc(fold(plain(e.name + ' ' + (e.sym || '') + ' ' + e.def)))}">
      <div class="gl-pic">${svg(e.pic())}</div>
      <div class="gl-body"><h3>${e.sym ? `<span class="gl-sym">${e.sym}</span> ` : ''}${e.name}</h3>
        <p>${e.def}</p><div class="gl-links">${from}${card}</div></div></article>`;
  }

  // ------------------------------------------------------------ sections (A–Z, or by unit)
  const groups = [];
  const syms = entries.filter((e) => e.kind === 'symbol'), words = entries.filter((e) => e.kind === 'word');
  groups.push({ key: 'sym', label: U.symbols, short: U.symbolsShort || '∠ ≅', items: syms });
  if (T.mode === 'unit') {
    for (const u of Course.UNITS) {
      const items = words.filter((e) => e.lesson && Course.lesson(e.lesson).unit === u.id);
      if (items.length) groups.push({ key: u.id, label: `${u.emoji} ${Game.t('Unit {n}', { n: u.n })} · ${u.title}`, short: Game.t('Unit {n}', { n: u.n }), items });
    }
    const rest = words.filter((e) => !e.lesson);
    if (rest.length) groups.push({ key: 'other', label: '…', short: '…', items: rest });
  } else {
    const loc = T.locale || 'en';
    words.sort((a, b) => fold(a.name).localeCompare(fold(b.name), loc));
    for (const e of words) {
      const k = letterOf(e); let g = groups.find((x) => x.key === k);
      if (!g) { g = { key: k, label: k, short: k, items: [] }; groups.push(g); }
      g.items.push(e);
    }
  }

  const root = document.getElementById('glossary');
  root.innerHTML = `<div class="gl-tools"><input type="search" id="gl-q" placeholder="${esc(U.search)}" aria-label="${esc(U.search)}" autocomplete="off">
      <nav class="gl-jump" aria-label="${esc(U.jump)}">${groups.map((g) => `<a href="#gs-${g.key}">${esc(g.short)}</a>`).join('')}</nav></div>
    ${groups.map((g) => `<section class="gl-sec" id="gs-${g.key}"><h2>${esc(g.label)}</h2><div class="gl-grid">${g.items.map(entryHTML).join('')}</div></section>`).join('')}
    <p class="gl-none" hidden>${esc(U.none)}</p>`;
  if (window.Geo && Geo.watermark) root.querySelectorAll('svg[viewBox]').forEach((s) => Geo.watermark(s));

  const q = document.getElementById('gl-q'), none = root.querySelector('.gl-none');
  q.addEventListener('input', () => {
    const v = fold(q.value.trim()); let shown = 0;
    root.querySelectorAll('.gl-sec').forEach((sec) => {
      let n = 0;
      sec.querySelectorAll('.gl-entry').forEach((a) => { const ok = !v || a.dataset.text.includes(v); a.hidden = !ok; if (ok) n++; });
      sec.hidden = n === 0; shown += n;
    });
    none.hidden = shown > 0;
  });
  // arriving at glossary.html#g-word-angle: scroll there and flash it
  const hit = location.hash && document.getElementById(location.hash.slice(1));
  if (hit) { hit.classList.add('gl-flash'); setTimeout(() => hit.scrollIntoView({ block: 'center' }), 50); }
})();
