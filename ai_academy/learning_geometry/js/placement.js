/* placement.js: "Where should I start?" A short picture quiz that recommends Unit 0, 1, 2 or 3.
 * It never touches stars or saved progress. Wording comes from window.PLACEMENT_TEXT in the page:
 *   { ui: { qnum, skip, next, finish, right, wrong, answerIs, resultTitle, partScore, go, begin, retake, map },
 *     parts: { A: 'name', B: 'name', C: 'name' },
 *     questions: { <id>: { q, options: [...], explain } },        // same ids and option order as QUESTIONS below
 *     results: { u0: { title, text }, u1: …, u2: …, u3: … } }
 */
(function () {
  'use strict';
  const T = window.PLACEMENT_TEXT;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fill = (s, v) => { for (const k in v) s = s.split('{' + k + '}').join(v[k]); return s; };

  // ------------------------------------------------------------ tiny SVG kit (320 × 180 pictures)
  const C = { blue: '#3b82f6', red: '#ef4444', green: '#16a34a', orange: '#f97316', purple: '#8b5cf6', teal: '#14b8a6', ink: '#23264a', gold: '#ca8a04' };
  const S = { blue: '#dbeafe', red: '#fee2e2', green: '#dcfce7', orange: '#ffedd5', purple: '#ede9fe', teal: '#ccfbf1' };
  const col = (c) => C[c] || c;
  const r1 = (v) => Math.round(v * 10) / 10;
  const P = (v, deg, r) => [r1(v[0] + r * Math.cos(deg * Math.PI / 180)), r1(v[1] - r * Math.sin(deg * Math.PI / 180))];
  const dir = (a, b) => Math.atan2(-(b[1] - a[1]), b[0] - a[0]) * 180 / Math.PI;
  const ln = (a, b, c = 'ink', w = 3.5) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${col(c)}" stroke-width="${w}" stroke-linecap="round"/>`;
  const dt = (p, c = 'ink', r = 6) => `<circle cx="${p[0]}" cy="${p[1]}" r="${r}" fill="${col(c)}" stroke="#fff" stroke-width="2"/>`;
  const tx = (p, s, o = {}) => `<text x="${p[0]}" y="${p[1]}" font-size="${o.size || 22}" font-weight="900" fill="${col(o.c || 'ink')}" text-anchor="${o.anchor || 'middle'}" ${o.italic ? 'font-style="italic"' : ''} stroke="#fff" stroke-width="5" paint-order="stroke" stroke-linejoin="round">${s}</text>`;
  const head = (tip, deg, c = 'ink') => { const b = P(tip, deg + 180, 14), l = P(b, deg + 90, 7), r = P(b, deg - 90, 7); return `<polygon points="${tip} ${l} ${r}" fill="${col(c)}"/>`; };
  const poly = (pts, fill, stroke = 'ink', closed = true) => `<${closed ? 'polygon' : 'polyline'} points="${pts.map((p) => p.join(',')).join(' ')}" fill="${fill ? S[fill] || fill : 'none'}" stroke="${col(stroke)}" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  function wedge(v, a1, a2, r, c = 'orange', area = true) {
    while (a2 < a1) a2 += 360;
    const s = P(v, a1, r), e = P(v, a2, r), big = a2 - a1 > 180 ? 1 : 0;
    return (area ? `<path d="M${v} L${s} A${r},${r} 0 ${big} 0 ${e} Z" fill="${col(c)}" fill-opacity=".25"/>` : '') + `<path d="M${s} A${r},${r} 0 ${big} 0 ${e}" fill="none" stroke="${col(c)}" stroke-width="3"/>`;
  }
  function angleAt(v, a, b, r, c, marks = 1) {
    let a1 = dir(v, a), a2 = dir(v, b);
    if ((((a2 - a1) % 360) + 360) % 360 > 180) [a1, a2] = [a2, a1];
    let out = wedge(v, a1, a2, r, c);
    for (let k = 1; k < marks; k++) out += wedge(v, a1, a2, r + 6 * k, c, false);
    return out;
  }
  const rightMark = (v, a1, s = 14) => { const p = P(v, a1, s), q = P(p, a1 + 90, s), w = P(v, a1 + 90, s); return `<path d="M${p} L${q} L${w}" fill="none" stroke="${C.ink}" stroke-width="2.4"/>`; };
  function ticks(a, b, n = 1) {
    const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d = dir(a, b); let out = '';
    for (let i = 0; i < n; i++) { const o = P(m, d, (i - (n - 1) / 2) * 7); out += ln(P(o, d + 90, 8), P(o, d - 90, 8), 'ink', 2.6); }
    return out;
  }
  const svg = (body) => `<svg viewBox="0 0 320 180" class="pl-pic" aria-hidden="true" focusable="false">${body}</svg>`;
  const reg = (c, n, r, rot) => Array.from({ length: n }, (_, i) => P(c, rot + i * 360 / n, r));

  // part A = Unit 0 ideas, B = Unit 1 ideas, C = Unit 2 ideas. `answer` is the index of the right option.
  const QUESTIONS = [
    { id: 'shape', part: 'A', answer: 1, letters: true,
      pic: () => poly([[20, 40], [80, 40], [80, 100], [20, 100]], 'blue', 'blue') + poly([[105, 105], [165, 105], [128, 35]], 'red', 'red') +
        `<circle cx="215" cy="70" r="32" fill="${S.green}" stroke="${C.green}" stroke-width="3.5"/>` + poly([[262, 40], [262, 105], [310, 105], [288, 76]], null, 'orange', false) +
        tx([50, 140], 'A') + tx([135, 140], 'B') + tx([215, 140], 'C') + tx([285, 140], 'D') },
    { id: 'ray', part: 'A', answer: 1, letters: true,
      pic: () => tx([22, 46], '1') + ln([50, 38], [200, 38], 'blue') + dt([50, 38], 'blue') + dt([200, 38], 'blue') +
        tx([22, 98], '2') + ln([50, 90], [290, 90], 'red') + head([300, 90], 0, 'red') + dt([50, 90], 'red') + dt([170, 90], 'red') +
        tx([22, 150], '3') + ln([60, 142], [290, 142], 'green') + head([300, 142], 0, 'green') + head([46, 142], 180, 'green') + dt([120, 142], 'green') + dt([230, 142], 'green') },
    { id: 'right', part: 'B', answer: 2, letters: true,
      pic: () => { const a = [20, 130], b = [125, 130], c = [230, 130];
        return wedge(a, 0, 50, 24) + ln(a, P(a, 0, 80)) + ln(a, P(a, 50, 85)) +
          wedge(b, 0, 125, 20) + ln(b, P(b, 0, 80)) + ln(b, P(b, 125, 70)) +
          rightMark(c, 0) + ln(c, P(c, 0, 80)) + ln(c, P(c, 90, 90)) +
          tx([55, 165], 'A') + tx([140, 165], 'B') + tx([265, 165], 'C'); } },
    { id: 'straight', part: 'B', answer: 1,
      pic: () => { const O = [160, 130]; return wedge(O, 0, 130, 34) + wedge(O, 130, 180, 44, 'blue') + ln([20, 130], [300, 130]) + ln(O, P(O, 130, 120)) + dt(O) +
        tx([200, 104], '130°', { c: '#c2410c' }) + tx([100, 118], 'x', { c: 'blue', italic: 1, size: 26 }); } },
    { id: 'vertical', part: 'B', answer: 1,
      pic: () => { const O = [160, 90]; return wedge(O, 145, 215, 34, 'orange') + wedge(O, 325, 395, 34, 'blue') + ln(P(O, 35, 150), P(O, 215, 150)) + ln(P(O, 145, 150), P(O, 325, 150)) + dt(O) +
        tx([92, 98], '70°', { c: '#c2410c' }) + tx([226, 100], 'x', { c: 'blue', italic: 1, size: 26 }); } },
    { id: 'midpoint', part: 'B', answer: 1,
      pic: () => ln([30, 100], [290, 100], 'blue') + ticks([30, 100], [160, 100]) + ticks([160, 100], [290, 100]) + dt([30, 100], 'blue') + dt([290, 100], 'blue') + dt([160, 100], 'red', 7) +
        tx([30, 80], 'A', { italic: 1 }) + tx([290, 80], 'B', { italic: 1 }) + tx([160, 80], 'M', { italic: 1, c: 'red' }) +
        `<path d="M30,128 L30,140 L290,140 L290,128" fill="none" stroke="${C.ink}" stroke-width="2"/>` + tx([160, 166], 'AB = 10', { size: 20 }) },
    { id: 'isosceles', part: 'C', answer: 2,
      pic: () => { const A = [160, 20], B = [80, 160], Cc = [240, 160];
        return poly([A, B, Cc], 'red', 'red') + angleAt(B, Cc, A, 28, 'orange') + angleAt(Cc, B, A, 28, 'blue') + ticks(A, B) + ticks(A, Cc) + dt(A) + dt(B) + dt(Cc) +
          tx([136, 26], 'A', { italic: 1 }) + tx([62, 176], 'B', { italic: 1 }) + tx([258, 176], 'C', { italic: 1 }) + tx([128, 150], '65°', { c: '#c2410c', size: 18 }) + tx([196, 150], '?', { c: 'blue' }); } },
    { id: 'sas', part: 'C', answer: 0,
      pic: () => { const t = [[20, 150], [130, 150], [50, 40]], u = t.map(([x, y]) => [x + 165, y]);
        return [[t, 'blue'], [u, 'red']].map(([p, c]) => poly(p, c, c) + ticks(p[0], p[1], 1) + ticks(p[0], p[2], 2) + angleAt(p[0], p[1], p[2], 26, 'orange') + p.map((q) => dt(q)).join('')).join(''); } },
    { id: 'sss', part: 'C', answer: 0,
      pic: () => { const t = [[20, 150], [140, 150], [140, 60]], u = [[180, 60], [300, 150], [180, 150]];
        return poly(t, 'blue', 'blue') + poly(u, 'red', 'red') + tx([80, 172], '4', { size: 20 }) + tx([156, 110], '3', { size: 20 }) + tx([70, 96], '5', { size: 20 }) +
          tx([164, 110], '3', { size: 20 }) + tx([250, 96], '5', { size: 20 }) + tx([240, 172], '4', { size: 20 }); } },
    { id: 'aaa', part: 'C', answer: 1,
      pic: () => { const t = [[20, 150], [100, 150], [44, 90]], k = 2, o = [140, 160]; const u = t.map(([x, y]) => [o[0] + (x - 20) * k * 0.9, o[1] - (150 - y) * k * 0.9]);
        return [t, u].map((p, i) => poly(p, i ? 'red' : 'blue', i ? 'red' : 'blue') + angleAt(p[0], p[1], p[2], 16 + i * 6, 'orange') + angleAt(p[1], p[0], p[2], 16 + i * 6, 'green', 2) + angleAt(p[2], p[0], p[1], 12 + i * 4, 'purple', 3)).join(''); } },
  ];
  const PARTS = ['A', 'B', 'C'];
  const NEED = { A: 2, B: 3, C: 3 }; // right answers needed to "pass" a part

  const box = document.getElementById('placement');
  let at = 0, answers = [];

  function lessonLink(unitId) { const L = Course.LESSONS.find((l) => l.unit === unitId); return L ? { href: `lessons/${L.slug}.html`, L } : { href: 'index.html', L: null }; }
  function progress() { return `<div class="pl-n">${esc(fill(T.ui.qnum, { n: at + 1, total: QUESTIONS.length }))}</div><div class="pl-progress" aria-hidden="true"><i style="width:${(at / QUESTIONS.length) * 100}%"></i></div>`; }

  function show() {
    const Q = QUESTIONS[at], W = T.questions[Q.id];
    box.innerHTML = `${progress()}<div class="quiz"><div class="q-q" tabindex="-1">${W.q}</div>${svg(Q.pic())}
      <div class="q-opts${Q.letters ? ' letters' : ''}"></div><div class="q-fb" role="status"></div>
      <div class="pl-ctrl"><button class="pl-skip">${esc(T.ui.skip)}</button></div></div>`;
    if (window.Geo && Geo.watermark) box.querySelectorAll('svg[viewBox]').forEach((s) => Geo.watermark(s));
    const opts = box.querySelector('.q-opts'), fb = box.querySelector('.q-fb'), ctrl = box.querySelector('.pl-ctrl');
    const btns = W.options.map((o, i) => { const b = document.createElement('button'); b.className = 'q-opt'; b.innerHTML = o; b.onclick = () => pick(i); opts.appendChild(b); return b; });
    box.querySelector('.pl-skip').onclick = () => pick(-1);
    function pick(i) {
      if (answers.length > at) return;
      const ok = i === Q.answer; answers.push(ok);
      btns.forEach((b, k) => { b.disabled = true; if (k === Q.answer) b.classList.add(ok ? 'right' : 'correct'); else if (k === i) b.classList.add('wrong'); });
      fb.innerHTML = ok ? `<span class="win">${esc(T.ui.right)}</span> ${W.explain}` : `<span class="oops">${esc(i < 0 ? T.ui.skipped : T.ui.wrong)}</span> ${esc(fill(T.ui.answerIs, { a: btns[Q.answer].textContent }))} ${W.explain}`;
      const last = at === QUESTIONS.length - 1;
      ctrl.innerHTML = `<button class="pl-next">${esc(last ? T.ui.finish : T.ui.next)}</button>`;
      const nb = ctrl.querySelector('.pl-next'); nb.focus();
      nb.onclick = () => { at++; if (at < QUESTIONS.length) show(); else result(); box.querySelector('.q-q, h2').focus(); };
    }
  }

  function result() {
    const got = {}; PARTS.forEach((p) => (got[p] = 0));
    const tot = {}; PARTS.forEach((p) => (tot[p] = QUESTIONS.filter((q) => q.part === p).length));
    QUESTIONS.forEach((q, i) => { if (answers[i]) got[q.part]++; });
    const pass = (p) => got[p] >= NEED[p];
    const unit = !pass('A') ? 'u0' : !pass('B') ? 'u1' : !pass('C') ? 'u2' : 'u3';
    const R = T.results[unit], U = Course.UNITS.find((u) => u.id === unit), { href, L } = lessonLink(unit);
    const first = Course.LESSONS[0];
    box.innerHTML = `<div class="pl-result"><div class="pl-n">${esc(T.ui.resultTitle)}</div><h2 tabindex="-1">${U ? U.emoji + ' ' : ''}${esc(R.title)}</h2><p>${R.text}</p>
      <div class="pl-parts">${PARTS.map((p) => `<span class="pl-part ${pass(p) ? 'ok' : ''}">${pass(p) ? '✔ ' : ''}${esc(T.parts[p])}: ${esc(fill(T.ui.partScore, { got: got[p], n: tot[p] }))}</span>`).join('')}</div>
      <div class="pl-links"><a class="pl-go" href="${href}">${esc(fill(T.ui.go, { unit: U ? Game.t('Unit {n}', { n: U.n }) : '', lesson: L ? L.title : '' }))}</a>
        ${unit !== 'u0' ? `<a href="lessons/${first.slug}.html">${esc(T.ui.begin)}</a>` : ''}
        <a href="index.html">${esc(T.ui.map)}</a>
        <button class="pl-skip pl-retake">${esc(T.ui.retake)}</button></div></div>`;
    box.querySelector('.pl-retake').onclick = () => { at = 0; answers = []; show(); box.querySelector('.q-q').focus(); };
  }

  // sanity: every question needs text with the right number of options
  for (const Q of QUESTIONS) { const W = T.questions[Q.id]; if (!W || !W.options || !W.options[Q.answer]) throw new Error('placement: missing text for question ' + Q.id); }
  document.getElementById('pl-start').onclick = () => { document.getElementById('pl-intro').hidden = true; show(); box.querySelector('.q-q').focus(); };
})();
