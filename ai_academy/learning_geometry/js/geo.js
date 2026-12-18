/* geo.js: a small dynamic-geometry engine for the course.
 *
 * Every diagram is a "board". Free points can be dragged; everything else is
 * computed from them, so dragging shows which relationships always hold.
 *
 *   const b = Geo.board('#box', { width: 640, height: 400 });
 *   const A = b.point(120, 300, { label: 'A' });
 *   const B = b.point(480, 300, { label: 'B' });
 *   const M = b.midpoint(A, B, { label: 'M' });
 *   b.segment(A, B, { name: 'AB' });
 *   b.angle(A, M, B, { label: 'measure' });
 *
 * Coordinates are SVG pixels with y pointing down. `unit` (default 40 px) is
 * one length unit for measurements shown to students.
 * See AUTHORING.md for the full reference.
 */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const TAU = Math.PI * 2;
  const DEG = 180 / Math.PI;

  // UI words: translated by js/i18n/<lang>.js when present (keyed by the English text).
  const tx = (en, vars) => { const u = window.GEO_I18N && window.GEO_I18N.ui; let s = (u && u[en]) || en; if (vars) for (const k in vars) s = s.split('{' + k + '}').join(vars[k]); return s; };
  // The decimal mark of the page's language (js/i18n/<lang>.js `decimal`, ',' in fr, de, it, pt-br; absent: '.').
  // Shown numbers (labels, readouts, slider values) use it; the values themselves never change.
  const DEC = (window.GEO_I18N && window.GEO_I18N.decimal) || '.';
  // A number with two or more dot groups (2.073.600) is a thousands-grouped whole number, never a decimal: kept as is.
  const dec = (t) => (DEC === '.' || t == null ? t
    : String(t).replace(/\d[\d.]*\d/g, (m) => (/^\d{1,3}(\.\d{3}){2,}$/.test(m) ? m : m.replace(/(\d)\.(\d)/g, '$1' + DEC + '$2'))));
  /** The decimal mark in the text nodes of an element (never in attributes or markup). */
  const decEl = (el) => {
    if (DEC === '.') return;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) { const v = dec(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
  };
  // Page code also writes numbers itself (toFixed readouts, success messages, toasts). In a comma language, every
  // text node the page shows or later changes gets the comma, so lesson code never has to remember it.
  if (DEC !== '.' && typeof MutationObserver !== 'undefined') {
    const SKIP = /^(SCRIPT|STYLE|TEXTAREA|CODE|PRE)$/;
    const fixNode = (n) => { const p = n.parentNode; if (p && !SKIP.test(p.nodeName)) { const v = dec(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; } };
    const fixTree = (root) => {
      if (root.nodeType === 3) return fixNode(root);
      if (root.nodeType !== 1 || SKIP.test(root.nodeName)) return;
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) fixNode(n);
    };
    const start = () => {
      fixTree(document.body);
      new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') fixNode(m.target); else m.addedNodes.forEach(fixTree); } })
        .observe(document.body, { subtree: true, childList: true, characterData: true });
    };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }

  // ------------------------------------------------------------ svg helpers
  function mk(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) set(e, attrs);
    if (parent) parent.appendChild(e);
    return e;
  }
  // Copyright watermark in the bottom-right corner of any SVG (idempotent).
  const WM_TEXT = '© 2026 Chandler Zuo';
  function watermark(svg, parent) {
    if (!svg || svg.querySelector(':scope > .wm, :scope > g > .wm')) return;
    const vb = svg.viewBox && svg.viewBox.baseVal;
    const w = vb && vb.width ? vb.width : svg.clientWidth || 300, h = vb && vb.height ? vb.height : svg.clientHeight || 150;
    const x0 = vb ? vb.x : 0, y0 = vb ? vb.y : 0;
    const fs = Math.max(9, Math.min(14, w * 0.024));
    // The mark sits in its own thin strip below the drawing, so it never covers labels or points.
    const strip = fs * 1.5;
    svg.setAttribute('viewBox', [x0, y0, w, h + strip].join(' '));
    const t = mk('text', { x: x0 + w - fs * 0.5, y: y0 + h + strip - fs * 0.4, class: 'wm', 'text-anchor': 'end', 'font-size': fs.toFixed(1), 'aria-hidden': 'true' }, parent || svg);
    t.setAttribute('style', 'fill:#475569;fill-opacity:.55;font-weight:700;pointer-events:none;user-select:none;stroke:#fff;stroke-opacity:.6;stroke-width:3px;paint-order:stroke;font-family:system-ui,sans-serif');
    t.textContent = WM_TEXT;
    return t;
  }
  function set(e, attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) e.removeAttribute(k);
      else e.setAttribute(k, typeof v === 'number' ? +v.toFixed(2) : v);
    }
  }
  const val = (v, ...args) => (typeof v === 'function' ? v(...args) : v);

  // ------------------------------------------------------------ vector math
  const V = {
    add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y }),
    sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y }),
    scale: (a, k) => ({ x: a.x * k, y: a.y * k }),
    dot: (a, b) => a.x * b.x + a.y * b.y,
    cross: (a, b) => a.x * b.y - a.y * b.x,
    len: (a) => Math.hypot(a.x, a.y),
    norm: (a) => { const l = Math.hypot(a.x, a.y) || 1; return { x: a.x / l, y: a.y / l }; },
    perp: (a) => ({ x: -a.y, y: a.x }),
    lerp: (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }),
    rot: (a, deg, c = { x: 0, y: 0 }) => {
      // rotates counterclockwise *as seen on screen*
      const r = -deg / DEG, s = Math.sin(r), co = Math.cos(r);
      const dx = a.x - c.x, dy = a.y - c.y;
      return { x: c.x + dx * co - dy * s, y: c.y + dx * s + dy * co };
    },
  };
  const P = (p) => (p && p.p !== undefined ? p.p : p); // accept Point objects or {x,y}

  const G = {
    dist: (a, b) => { a = P(a); b = P(b); return Math.hypot(a.x - b.x, a.y - b.y); },
    /** Angle AVB in degrees, 0..180. */
    angle(a, v, b) {
      a = P(a); v = P(v); b = P(b);
      const t1 = Math.atan2(a.y - v.y, a.x - v.x), t2 = Math.atan2(b.y - v.y, b.x - v.x);
      let d = Math.abs(t1 - t2) % TAU; if (d > Math.PI) d = TAU - d;
      return d * DEG;
    },
    /** Angle from ray VA to ray VB, turning counterclockwise on screen, 0..360. */
    angleCCW(a, v, b) {
      a = P(a); v = P(v); b = P(b);
      const t1 = Math.atan2(-(a.y - v.y), a.x - v.x), t2 = Math.atan2(-(b.y - v.y), b.x - v.x);
      let d = (t2 - t1) % TAU; if (d < 0) d += TAU;
      return d * DEG;
    },
    /** Direction of the vector a->b in screen degrees (counterclockwise from +x). */
    heading: (a, b) => { a = P(a); b = P(b); return Math.atan2(-(b.y - a.y), b.x - a.x) * DEG; },
    mid: (a, b) => { a = P(a); b = P(b); return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; },
    /** Foot of the perpendicular from p to the line ab. */
    foot(p, a, b) {
      p = P(p); a = P(a); b = P(b);
      const d = V.sub(b, a), L = V.dot(d, d) || 1e-9;
      return V.add(a, V.scale(d, V.dot(V.sub(p, a), d) / L));
    },
    /** Intersection of lines ab and cd, or null if parallel. Also returns params t (on ab) and u (on cd). */
    meet(a, b, c, d) {
      a = P(a); b = P(b); c = P(c); d = P(d);
      const r = V.sub(b, a), s = V.sub(d, c), den = V.cross(r, s);
      if (Math.abs(den) < 1e-9) return null;
      const t = V.cross(V.sub(c, a), s) / den, u = V.cross(V.sub(c, a), r) / den;
      const p = V.add(a, V.scale(r, t)); p.t = t; p.u = u;
      return p;
    },
    /** Intersections of line ab with circle (c, r). Sorted along a->b. */
    lineCircle(a, b, c, r) {
      a = P(a); b = P(b); c = P(c);
      const d = V.sub(b, a), f = V.sub(a, c);
      const A = V.dot(d, d), B = 2 * V.dot(f, d), C = V.dot(f, f) - r * r;
      const disc = B * B - 4 * A * C;
      if (disc < 0 || A < 1e-12) return [];
      const s = Math.sqrt(disc);
      return [(-B - s) / (2 * A), (-B + s) / (2 * A)].map((t) => { const p = V.add(a, V.scale(d, t)); p.t = t; return p; });
    },
    /** Intersections of circles (c1, r1) and (c2, r2). */
    circleCircle(c1, r1, c2, r2) {
      c1 = P(c1); c2 = P(c2);
      const d = G.dist(c1, c2);
      if (d < 1e-9 || d > r1 + r2 || d < Math.abs(r1 - r2)) return [];
      const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
      const m = V.add(c1, V.scale(V.sub(c2, c1), a / d)), n = V.scale(V.perp(V.sub(c2, c1)), h / d);
      return [V.add(m, n), V.sub(m, n)];
    },
    reflect(p, a, b) { const f = G.foot(p, a, b); p = P(p); return { x: 2 * f.x - p.x, y: 2 * f.y - p.y }; },
    rotate: (p, deg, c) => V.rot(P(p), deg, P(c)),
    /** Point on ray v->a at distance d. */
    along(v, a, d) { v = P(v); a = P(a); return V.add(v, V.scale(V.norm(V.sub(a, v)), d)); },
    /** Signed area (screen coords). */
    signedArea(pts) { let s = 0; pts = pts.map(P); for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p.x * q.y - q.x * p.y; } return s / 2; },
    area: (pts) => Math.abs(G.signedArea(pts)),
    centroid(pts) { pts = pts.map(P); return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length }; },
    /** Which side of line ab is p on: +1, -1 or 0. */
    side(p, a, b) { p = P(p); a = P(a); b = P(b); const c = V.cross(V.sub(b, a), V.sub(p, a)); return Math.abs(c) < 1e-9 ? 0 : Math.sign(c); },
    /** Smallest angle of a triangle, useful for "is this a decent-looking triangle" checks. */
    minAngle(a, b, c) { return Math.min(G.angle(b, a, c), G.angle(a, b, c), G.angle(a, c, b)); },
    near: (x, y, tol = 1) => Math.abs(x - y) <= tol,
    /** Round values to integers so the rounded parts add up to the rounded total (largest remainder). */
    roundParts(values, total) {
      // values that are equal up to floating-point noise are treated as exactly equal
      values = values.map((v) => { const r = Math.round(v * 1e6) / 1e6; return r; });
      const T = Math.round(total == null ? values.reduce((s, v) => s + v, 0) : total);
      const fl = values.map(Math.floor);
      let need = T - fl.reduce((s, v) => s + v, 0);
      // Equal values always get equal rounded parts: hand out the extra units a whole group at a time.
      const groups = [];
      values.forEach((v, i) => { const g = groups.find((x) => Math.abs(x.v - v) < 1e-6); if (g) g.ids.push(i); else groups.push({ v, ids: [i] }); });
      groups.sort((p, q) => (q.v - Math.floor(q.v)) - (p.v - Math.floor(p.v)));
      const out = fl.slice();
      for (const g of groups) if (need >= g.ids.length) { g.ids.forEach((i) => out[i]++); need -= g.ids.length; }
      for (let k = groups.length - 1; k >= 0 && need < 0; k--) { const g = groups[k]; if (-need >= g.ids.length && out[g.ids[0]] > fl[g.ids[0]]) { g.ids.forEach((i) => out[i]--); need += g.ids.length; } }
      return out;
    },
    V,
  };

  // ------------------------------------------------------------ colors
  const COLORS = ['blue', 'red', 'green', 'orange', 'purple', 'pink', 'teal', 'gray', 'ink', 'gold'];
  const cls = (o, base) => [base, o.color ? 'c-' + (typeof o.color === 'function' ? o.color() : o.color) : '', o.className || '', o.dash ? 'dash' : '', o.thick ? 'thick' : '', o.thin ? 'thin' : ''].filter(Boolean).join(' ');

  // ------------------------------------------------------------ items
  let uid = 0;
  class Item {
    constructor(board, opts, layer) {
      this.b = board; this.o = opts || {}; this.id = ++uid;
      this.name = this.o.name;
      this.hidden = !!this.o.hidden;
      this.g = mk('g', { class: 'gi ' + (this.o.className || '') }, board.layers[layer]);
      if (this.name) { this.g.dataset.name = this.name; board.named[this.name] = this; }
      board.items.push(this);
    }
    deps() { return []; }
    defined() { return this.deps().every((d) => d && d.defined()); }
    shown() {
      if (this.hidden) return false;
      if (this.o.show && !this.o.show()) return false;
      return this.defined();
    }
    show(on = true) { this.hidden = !on; this.b.update(); return this; }
    hide() { return this.show(false); }
    render() {}
    refresh() { const s = this.shown(); this.g.style.display = s ? '' : 'none'; if (this.lab) this.lab.style.display = s ? '' : 'none'; if (s) this.render(); }
  }

  // ---------------- points
  class Point extends Item {
    constructor(board, x, y, opts) {
      if (typeof x === 'function') { opts = y; y = undefined; }
      super(board, opts, 'points');
      const o = this.o;
      if (typeof x === 'function') { this.fn = x; this.p = null; }
      else this.p = { x, y };
      this.free = !this.fn && o.drag !== false && !o.fixed;
      if (o.on) { this.on = o.on; this.t = null; }
      this.home = this.p && { ...this.p }; this.homeT = null;
      const r = o.size || (this.free ? 7 : 5);
      this.dot = mk('circle', { r, class: cls(o, 'pt') + (this.free ? ' free' : '') + (this.on ? ' glider' : '') }, this.g);
      if (this.free) {
        this.halo = mk('circle', { r: r + 7, class: 'halo' + (o.color ? ' c-' + o.color : '') }, this.g);
        this.g.insertBefore(this.halo, this.dot);
        this.hit = mk('circle', { r: board._hitR || 20, class: 'hit' }, this.g);
        this.hit.setAttribute('tabindex', '0');
        this.hit.setAttribute('role', 'slider');
        this.hit.setAttribute('aria-label', tx('Point {label}. Drag, or use arrow keys.', { label: o.label || '' }));
        board._dragify(this);
      }
      if (o.label) {
        this.lab = mk('text', { class: cls(o, 'plabel') }, board.layers.labels);
        this.lab.textContent = dec(o.label);
      }
      if (o.trace) this._trace = [];
    }
    deps() { return this.o.deps || []; }
    defined() { return !!this.p && (!this.o.deps || this.o.deps.every((d) => d.defined())); }
    get x() { return this.p ? this.p.x : NaN; }
    get y() { return this.p ? this.p.y : NaN; }
    compute() {
      if (this.fn) {
        let r = null;
        try { r = this.fn(); } catch (e) { r = null; }
        this.p = r && isFinite(r.x) && isFinite(r.y) ? { x: r.x, y: r.y } : null;
      } else if (this.on) {
        if (!this.on.defined()) return;
        if (this.t == null) { this.t = this.on.param(this.p); this.homeT = this.t; }
        this.p = this.on.at(this.t);
      }
    }
    /** Move a free point (respecting gliders, constraints, snapping and bounds). */
    set(x, y, update = true) {
      if (typeof x === 'object') { update = y === undefined ? true : y; y = x.y; x = x.x; }
      let q = { x, y }, t = null;
      if (this.on) { t = this.on.param(q); q = this.on.at(t); }
      if (this.o.snap) { const s = (this.o.snap === true ? 1 : this.o.snap) * this.b.unit; const o = this.b.origin; q = { x: o.x + Math.round((q.x - o.x) / s) * s, y: o.y + Math.round((q.y - o.y) / s) * s }; }
      if (this.o.constrain) { const c = this.o.constrain(q, this); if (!c) return this; q = c; }
      if (this.on) { this.t = this.o.constrain || this.o.snap ? this.on.param(q) : t; this.p = this.on.at(this.t); if (update) this.b.update(); return this; }
      const m = this.b.margin;
      q = { x: Math.min(this.b.w - m, Math.max(m, q.x)), y: Math.min(this.b.h - m, Math.max(m, q.y)) };
      this.p = q;
      if (update) this.b.update();
      return this;
    }
    render() {
      const { x, y } = this.p;
      for (const c of [this.dot, this.halo, this.hit]) if (c) set(c, { cx: x, cy: y });
      if (this.lab) {
        const off = this._labelOffset();
        set(this.lab, { x: x + off.x, y: y + off.y });
        const lt = this.o.labelFn ? this.o.labelFn() : null;
        if (lt != null) this.lab.textContent = dec(lt);
      }
      if (this._trace && this.b._dragging) {
        const last = this._trace[this._trace.length - 1];
        if (!last || G.dist(last, this.p) > 4) {
          this._trace.push({ ...this.p });
          mk('circle', { cx: x, cy: y, r: 2.5, class: cls(this.o, 'trace') }, this.b.layers.trace);
        }
      }
    }
    _labelOffset() {
      const o = this.o;
      if (o.labelAt) { const v = val(o.labelAt, this); return v; }
      const d = o.labelDist || 18;
      let dir;
      if (o.labelDir != null) dir = { x: Math.cos(o.labelDir / DEG), y: -Math.sin(o.labelDir / DEG) };
      else {
        // Prefer the direction away from the other points, but avoid lines and segments through this point.
        const others = this.b.items.filter((i) => i instanceof Point && i !== this && i.shown());
        const c = others.length ? G.centroid(others.map((i) => i.p)) : { x: this.b.w / 2, y: this.b.h / 2 };
        let away = V.sub(this.p, c);
        away = V.len(away) < 1 ? { x: 0.7, y: -0.7 } : V.norm(away);
        const dirs = [];
        for (const it of this.b.items) {
          if (!it.shown()) continue;
          if (it instanceof Straight) {
            const a = it.A.p, bb = it.B.p, u = V.norm(V.sub(bb, a));
            const f = G.foot(this.p, a, bb);
            if (G.dist(f, this.p) > 3) continue;
            const t = V.dot(V.sub(this.p, a), u), L = G.dist(a, bb);
            if (it.kind === 'segment' && (t < -3 || t > L + 3)) continue;
            if (it.kind === 'ray' && t < -3) continue;
            // which way(s) does the line leave this point?
            if (it.kind === 'line' || (it.kind === 'ray' ? t > 3 : t > 3)) dirs.push(V.scale(u, -1));
            if (it.kind === 'line' || it.kind === 'ray' || t < L - 3) dirs.push(u);
          } else if (it instanceof Circle) {
            if (Math.abs(G.dist(it.C, this.p) - it.radius()) < 3) { const n = V.norm(V.sub(this.p, it.C.p)); dirs.push(V.perp(n), V.scale(V.perp(n), -1)); }
          }
        }
        let best = away, bestScore = -Infinity;
        for (let k = 0; k < 16; k++) {
          const th = (k / 16) * TAU, d = { x: Math.cos(th), y: Math.sin(th) };
          let score = V.dot(d, away);
          for (const l of dirs) { const cs = V.dot(d, l); if (cs > 0) score -= 2.2 * Math.pow(cs, 6); }
          if (score > bestScore) { bestScore = score; best = d; }
        }
        dir = best;
      }
      const s = this.b._ls || 1; // labels grow on small screens (see Board._fit), so they move out a little too
      return { x: dir.x * d * s, y: (dir.y * d + 6) * s };
    }
    clearTrace() { if (this._trace) this._trace = []; }
  }

  // ---------------- straight things: segment, line, ray
  class Straight extends Item {
    constructor(board, kind, a, b, opts) {
      super(board, opts, 'lines');
      this.kind = kind; this.A = a; this.B = b;
      this.path = mk('line', { class: cls(this.o, 'ln') }, this.g);
      if (this.o.drag && a.free && b.free) board._dragifyShape(this, [a, b], this.path);
      this.marks = mk('g', { class: cls(this.o, 'marks') }, this.g);
      if (this.o.label != null) this.lab = mk('text', { class: cls(this.o, 'llabel') }, board.layers.labels);
    }
    deps() { return [this.A, this.B]; }
    defined() { return this.A.defined() && this.B.defined() && G.dist(this.A, this.B) > 1e-6; }
    p1() { return this.A.p; } p2() { return this.B.p; }
    at(t) { return V.lerp(this.A.p, this.B.p, t); }
    clampT(t) { return this.kind === 'segment' ? Math.min(1, Math.max(0, t)) : this.kind === 'ray' ? Math.max(0, t) : t; }
    param(p) { const a = this.A.p, b = this.B.p, d = V.sub(b, a); return this.clampT(V.dot(V.sub(p, a), d) / (V.dot(d, d) || 1)); }
    length() { return G.dist(this.A, this.B); }
    /** Visible endpoints (line and ray are clipped to the board). */
    ends() {
      const a = this.A.p, b = this.B.p;
      if (this.kind === 'segment') return [a, b];
      const w = this.b.w, h = this.b.h, d = V.sub(b, a);
      let lo = -Infinity, hi = Infinity;
      for (const [p, dp, mn, mx] of [[a.x, d.x, 0, w], [a.y, d.y, 0, h]]) {
        if (Math.abs(dp) < 1e-12) continue;
        let t1 = (mn - p) / dp, t2 = (mx - p) / dp; if (t1 > t2) [t1, t2] = [t2, t1];
        lo = Math.max(lo, t1); hi = Math.min(hi, t2);
      }
      if (this.kind === 'ray') lo = 0;
      if (!isFinite(lo)) lo = -10; if (!isFinite(hi)) hi = 10;
      return [V.add(a, V.scale(d, lo)), V.add(a, V.scale(d, hi))];
    }
    render() {
      const [p, q] = this.ends();
      set(this.path, { x1: p.x, y1: p.y, x2: q.x, y2: q.y, 'marker-end': this.o.arrow ? 'url(#' + this.b.uid + '-arrow)' : null });
      this.marks.innerHTML = '';
      const a = this.A.p, b = this.B.p, m = V.lerp(a, b, this.o.markAt || 0.5), u = V.norm(V.sub(b, a)), n = V.perp(u);
      const ticks = val(this.o.ticks) || 0;
      for (let i = 0; i < ticks; i++) {
        const c = V.add(m, V.scale(u, (i - (ticks - 1) / 2) * 6));
        mk('line', { x1: c.x + n.x * 8, y1: c.y + n.y * 8, x2: c.x - n.x * 8, y2: c.y - n.y * 8, class: 'tick' }, this.marks);
      }
      const arrows = val(this.o.arrows) || 0; // parallel marks: > or >>
      for (let i = 0; i < arrows; i++) {
        const c = V.add(V.lerp(a, b, this.o.arrowsAt || 0.5), V.scale(u, (i - (arrows - 1) / 2) * 8 + 4));
        const l = V.sub(c, V.scale(u, 9)), w1 = V.add(l, V.scale(n, 6)), w2 = V.sub(l, V.scale(n, 6));
        mk('polyline', { points: `${w1.x},${w1.y} ${c.x},${c.y} ${w2.x},${w2.y}`, class: 'chev' }, this.marks);
      }
      if (this.lab) {
        let t = this.o.label;
        if (t === 'length') t = this.b.fmtLen(this.length());
        else t = val(t, this);
        this.lab.textContent = t == null ? '' : dec(t);
        const side = this.o.labelSide || 1;
        let off = V.scale(n, 16 * side);
        // keep the label on the outside of the drawing
        const c = { x: this.b.w / 2, y: this.b.h / 2 };
        if (!this.o.labelSide && V.dot(V.sub(V.add(m, off), c), off) < 0 && this.o.labelAuto !== false) off = V.scale(off, -1);
        set(this.lab, { x: m.x + off.x, y: m.y + off.y + 5 });
      }
    }
  }

  // ---------------- circles
  class Circle extends Item {
    constructor(board, c, r, opts) {
      super(board, opts, 'lines');
      this.C = c; this.R = r; // r: Point (through), number or function
      this.shape = mk('circle', { class: cls(this.o, 'circ') + (this.o.fill ? ' f-' + this.o.fill : '') }, this.g);
    }
    deps() { return [this.C].concat(this.R instanceof Point ? [this.R] : []); }
    radius() { return this.R instanceof Point ? G.dist(this.C, this.R) : val(this.R); }
    defined() { return super.defined() && this.radius() > 1e-6; }
    at(theta) { const c = this.C.p, r = this.radius(); return { x: c.x + r * Math.cos(theta), y: c.y - r * Math.sin(theta) }; }
    param(p) { const c = this.C.p; return Math.atan2(-(p.y - c.y), p.x - c.x); }
    render() { set(this.shape, { cx: this.C.x, cy: this.C.y, r: this.radius() }); }
  }

  // ---------------- arcs (part of a circle from angle a to b, counterclockwise)
  class Arc extends Item {
    constructor(board, c, p, q, opts) { super(board, opts, 'lines'); this.C = c; this.Pp = p; this.Q = q; this.path = mk('path', { class: cls(this.o, 'circ arc') }, this.g); }
    deps() { return [this.C, this.Pp, this.Q]; }
    render() {
      const c = this.C.p, r = this.o.radius ? val(this.o.radius) : G.dist(this.C, this.Pp);
      const a1 = Math.atan2(-(this.Pp.y - c.y), this.Pp.x - c.x), a2 = Math.atan2(-(this.Q.y - c.y), this.Q.x - c.x);
      let sweep = (a2 - a1) % TAU; if (sweep < 0) sweep += TAU;
      if (this.o.minor && sweep > Math.PI) { sweep = TAU - sweep; return this._draw(c, r, a2, sweep); }
      this._draw(c, r, a1, sweep);
    }
    _draw(c, r, a1, sweep) {
      const s = { x: c.x + r * Math.cos(a1), y: c.y - r * Math.sin(a1) }, e = { x: c.x + r * Math.cos(a1 + sweep), y: c.y - r * Math.sin(a1 + sweep) };
      set(this.path, { d: `M${s.x},${s.y} A${r},${r} 0 ${sweep > Math.PI ? 1 : 0} 0 ${e.x},${e.y}` });
    }
  }

  // ---------------- polygons
  class Polygon extends Item {
    constructor(board, pts, opts) {
      super(board, opts, 'fills');
      this.pts = pts;
      this.shape = mk('polygon', { class: cls(this.o, 'poly') + ' f-' + (this.o.fill || this.o.color || 'blue') + (this.o.outline ? ' outline' : '') + (this.o.fill === false || this.o.fill === 'none' ? ' nofill' : '') }, this.g);
      if (this.o.drag) board._dragifyShape(this, Array.isArray(this.o.drag) ? this.o.drag : pts.filter((p) => p.free), this.shape);
    }
    deps() { return val(this.pts); }
    points() { return val(this.pts).map((p) => p.p); }
    area() { return G.area(this.points()); }
    render() { set(this.shape, { points: this.points().map((p) => `${p.x},${p.y}`).join(' ') }); }
  }

  // ---------------- angles
  class Angle extends Item {
    constructor(board, a, v, b, opts) {
      super(board, opts, 'marks');
      this.A = a; this.Vx = v; this.B = b;
      this.wedge = mk('path', { class: cls(this.o, 'awedge') + ' f-' + (this.o.fill || this.o.color || 'orange') }, this.g);
      this.arc = mk('path', { class: cls(this.o, 'aarc') }, this.g);
      if (this.o.label != null) this.lab = mk('text', { class: cls(this.o, 'alabel') }, board.layers.labels);
    }
    deps() { return [this.A, this.Vx, this.B]; }
    defined() { return super.defined() && G.dist(this.A, this.Vx) > 1e-6 && G.dist(this.B, this.Vx) > 1e-6; }
    /** Measure in degrees. With `ccw: true`, measured from VA to VB counterclockwise (0..360). */
    value() { return this.o.ccw ? G.angleCCW(this.A, this.Vx, this.B) : G.angle(this.A, this.Vx, this.B); }
    render() {
      const v = this.Vx.p, a = this.A.p, b = this.B.p;
      const m = this.value();
      let t1 = Math.atan2(-(a.y - v.y), a.x - v.x), sweep;
      if (this.o.ccw) sweep = m / DEG;
      else {
        const t2 = Math.atan2(-(b.y - v.y), b.x - v.x);
        let d = (t2 - t1) % TAU; if (d < 0) d += TAU;
        if (d > Math.PI) { t1 = t2; sweep = TAU - d; } else sweep = d;
      }
      const r = val(this.o.radius) || 30;
      const pt = (rr, th) => ({ x: v.x + rr * Math.cos(th), y: v.y - rr * Math.sin(th) });
      const showRight = this.o.right !== false && Math.abs(m - 90) < 0.5;
      const marks = val(this.o.marks) || 1;
      if (showRight) {
        const s = Math.min(r * 0.6, 18), u1 = pt(s, t1), u2 = pt(s, t1 + sweep), c = V.add(u1, V.sub(u2, v));
        const d = `M${u1.x},${u1.y} L${c.x},${c.y} L${u2.x},${u2.y}`;
        set(this.arc, { d });
        set(this.wedge, { d: `M${v.x},${v.y} L${u1.x},${u1.y} L${c.x},${c.y} L${u2.x},${u2.y} Z` });
      } else {
        const large = sweep > Math.PI ? 1 : 0;
        let d = '';
        for (let i = 0; i < marks; i++) {
          const rr = r + i * 5, s = pt(rr, t1), e = pt(rr, t1 + sweep);
          d += `M${s.x},${s.y} A${rr},${rr} 0 ${large} 0 ${e.x},${e.y} `;
        }
        set(this.arc, { d });
        const s = pt(r, t1), e = pt(r, t1 + sweep);
        set(this.wedge, { d: `M${v.x},${v.y} L${s.x},${s.y} A${r},${r} 0 ${large} 0 ${e.x},${e.y} Z` });
      }
      this.wedge.style.display = this.o.fill === false ? 'none' : '';
      if (this.lab) {
        let t = this.o.label;
        if (t === 'measure') t = (this._shown != null ? this._shown : Math.round(m)) + '°';
        else t = val(t, this);
        this.lab.textContent = t == null ? '' : dec(t);
        const lr = r + (val(this.o.labelDist) || 17) + (marks - 1) * 5, mid = t1 + sweep / 2;
        const p = pt(lr, mid);
        set(this.lab, { x: p.x, y: p.y + 6 });
      }
    }
  }

  // ---------------- text
  class Text extends Item {
    constructor(board, at, content, opts) {
      super(board, opts, 'labels');
      this.at = at; this.content = content;
      this.t = mk('text', { class: cls(this.o, 'gtext') + (this.o.size ? '' : ''), 'text-anchor': this.o.anchor || 'middle' }, this.g);
      if (this.o.size) this.t.style.fontSize = this.o.size + 'px';
    }
    deps() { return this.o.deps || []; }
    render() {
      const p = P(val(this.at));
      if (!p || !isFinite(p.x)) { this.g.style.display = 'none'; return; }
      set(this.t, { x: p.x, y: p.y });
      this.t.textContent = dec(val(this.content));
    }
  }

  // ---------------- custom svg (escape hatch)
  class Custom extends Item {
    constructor(board, draw, opts) { super(board, opts, opts && opts.layer || 'marks'); this.draw = draw; }
    deps() { return this.o.deps || []; }
    render() { this.g.innerHTML = ''; this.draw(this.g, mk, this.b); }
  }

  // ------------------------------------------------------------ board
  let boardCount = 0;
  // Minimum on-screen sizes, in CSS px, however small the board is drawn: the radius a finger can grab
  // a draggable point from, and the height of point labels (other labels: see .geo-svg text in style.css).
  const HIT_PX = 22, LABEL_PX = 15;
  let fitRO = null;
  function fitObserver() {
    if (!fitRO) fitRO = window.ResizeObserver ? new ResizeObserver((es) => es.forEach((e) => e.target._board && e.target._board._fit()))
      : { observe: (svg) => { const f = () => svg._board && svg._board._fit(); window.addEventListener('resize', f); requestAnimationFrame(f); } };
    return fitRO;
  }
  class Board {
    constructor(target, opts = {}) {
      const host = typeof target === 'string' ? document.querySelector(target) : target;
      if (!host) throw new Error('Geo.board: no element ' + target);
      this.o = opts; this.uid = 'gb' + ++boardCount;
      this.w = opts.width || 640; this.h = opts.height || 400;
      this.unit = opts.unit || 40; this.margin = opts.margin == null ? 14 : opts.margin;
      this.origin = opts.origin || { x: 0, y: 0 };
      this.items = []; this.named = {}; this.handlers = {}; this._listeners = [];
      host.classList.add('geo');
      this.host = host;
      if (opts.title) { const t = document.createElement('div'); t.className = 'geo-title'; t.innerHTML = opts.title; host.appendChild(t); }
      const wrap = document.createElement('div'); wrap.className = 'geo-stage'; host.appendChild(wrap);
      this.svg = mk('svg', { viewBox: `0 0 ${this.w} ${this.h}`, class: 'geo-svg', role: 'img', 'aria-label': opts.alt || tx('Interactive diagram') }, wrap);
      this.svg.style.maxWidth = (opts.maxWidth || this.w) + 'px';
      const defs = mk('defs', null, this.svg);
      const mkr = mk('marker', { id: this.uid + '-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
      mk('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrowhead' }, mkr);
      this.layers = {};
      for (const k of ['grid', 'fills', 'trace', 'lines', 'marks', 'points', 'labels', 'top']) this.layers[k] = mk('g', { class: 'L-' + k }, this.svg);
      if (opts.grid !== false) this._grid(opts.grid);
      watermark(this.svg, this.layers.top);
      this.readouts = document.createElement('div'); this.readouts.className = 'geo-readouts'; host.appendChild(this.readouts);
      this.toolbar = document.createElement('div'); this.toolbar.className = 'geo-tools'; host.appendChild(this.toolbar);
      if (opts.reset !== false) this.button(tx('↺ Reset'), () => this.reset(), 'reset');
      if (opts.shuffle) this.button(tx('🎲 Shuffle'), () => this.shuffle(), 'shuffle');
      this._raf = null;
      if (opts.hint !== false) {
        this._hintEl = document.createElement('div'); this._hintEl.className = 'geo-hint';
        this._hintEl.textContent = opts.hint || tx('👆 Drag the glowing dots!');
        // below the drawing (never on top of it, where it would cover labels); fades out at the first touch
        wrap.appendChild(this._hintEl);
        this.svg.addEventListener('pointerdown', () => this._hideHint(), { once: true });
      }
      (window.Geo.boards = window.Geo.boards || []).push(this);
      fitObserver().observe(this.svg); this.svg._board = this;
      requestAnimationFrame(() => this.update());
    }
    _grid(kind) {
      const g = this.layers.grid, u = this.unit, o = this.origin;
      mk('rect', { x: 0, y: 0, width: this.w, height: this.h, class: 'bg' }, g);
      const x0 = ((o.x % u) + u) % u, y0 = ((o.y % u) + u) % u;
      if (kind === 'dots') {
        for (let x = x0; x <= this.w; x += u) for (let y = y0; y <= this.h; y += u) mk('circle', { cx: x, cy: y, r: 1.6, class: 'gdot' }, g);
      } else {
        for (let x = x0; x <= this.w; x += u) mk('line', { x1: x, y1: 0, x2: x, y2: this.h, class: 'gline' }, g);
        for (let y = y0; y <= this.h; y += u) mk('line', { x1: 0, y1: y, x2: this.w, y2: y, class: 'gline' }, g);
      }
    }

    // ---------------- constructors
    point(x, y, o) { return new Point(this, x, y, o); }
    /** A point computed from others: b.derived(() => ({x, y}), opts) */
    derived(fn, o) { return new Point(this, fn, o); }
    glider(on, x, y, o = {}) { return new Point(this, x, y, { ...o, on }); }
    segment(a, b, o) { return new Straight(this, 'segment', a, b, o); }
    line(a, b, o) { return new Straight(this, 'line', a, b, o); }
    ray(a, b, o) { return new Straight(this, 'ray', a, b, o); }
    circle(c, r, o) { return new Circle(this, c, r, o); }
    arc(c, p, q, o) { return new Arc(this, c, p, q, o); }
    polygon(pts, o) { return new Polygon(this, pts, o); }
    angle(a, v, b, o) { return new Angle(this, a, v, b, o); }
    text(at, content, o) { return new Text(this, at, content, o); }
    custom(draw, o) { return new Custom(this, draw, o); }

    midpoint(a, b, o) { return this.derived(() => G.mid(a, b), { ...o, deps: [a, b] }); }
    /** Intersection of two line-like or circle items. `which` picks 0 or 1 for circles. Treats segments as full lines unless o.strict. */
    intersection(i1, i2, which = 0, o = {}) {
      return this.derived(() => {
        if (!i1.defined() || !i2.defined()) return null;
        const isC = (i) => i instanceof Circle;
        let pts;
        if (!isC(i1) && !isC(i2)) {
          const p = G.meet(i1.p1(), i1.p2(), i2.p1(), i2.p2());
          if (!p) return null;
          if (o.strict && (i1.clampT(p.t) !== p.t || i2.clampT(p.u) !== p.u)) return null;
          return p;
        }
        if (isC(i1) && isC(i2)) pts = G.circleCircle(i1.C, i1.radius(), i2.C, i2.radius());
        else { const [l, c] = isC(i1) ? [i2, i1] : [i1, i2]; pts = G.lineCircle(l.p1(), l.p2(), c.C, c.radius()); if (o.strict) pts = pts.filter((p) => l.clampT(p.t) === p.t); }
        return pts[which] || null;
      }, { ...o, deps: [i1, i2].flatMap((i) => i.deps()) });
    }
    foot(p, line, o) { return this.derived(() => G.foot(p, line.p1(), line.p2()), { ...o, deps: [p, ...line.deps()] }); }
    /** Helper point making a perpendicular through p to line: use with b.line(p, helper). */
    perpPoint(line, p, o) { return this.derived(() => { const d = V.perp(V.sub(line.p2(), line.p1())); return V.add(p.p, V.scale(V.norm(d), 60)); }, { hidden: true, ...o, deps: [p, ...line.deps()] }); }
    parallelPoint(line, p, o) { return this.derived(() => V.add(p.p, V.scale(V.norm(V.sub(line.p2(), line.p1())), 60)), { hidden: true, ...o, deps: [p, ...line.deps()] }); }
    perpendicular(line, p, o) { return this.line(p, this.perpPoint(line, p), o); }
    parallel(line, p, o) { return this.line(p, this.parallelPoint(line, p), o); }
    reflection(p, line, o) { return this.derived(() => G.reflect(p, line.p1(), line.p2()), { ...o, deps: [p, ...line.deps()] }); }
    rotation(p, deg, center, o) { return this.derived(() => G.rotate(p, val(deg), center), { ...o, deps: [p, center] }); }

    // ---------------- html controls
    button(label, fn, kind) {
      const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'gbtn' + (kind ? ' ' + kind : ''); btn.innerHTML = label;
      btn.addEventListener('click', () => { this._hideHint(); fn(btn); }); this.toolbar.appendChild(btn); return btn;
    }
    /** A range slider. Returns an object whose .value is current. */
    slider(label, min, max, value, step = 1, onInput) {
      const box = document.createElement('label'); box.className = 'gslider';
      const span = document.createElement('span'); const inp = document.createElement('input'); const out = document.createElement('b');
      Object.assign(inp, { type: 'range', min, max, step, value });
      span.innerHTML = label; box.append(span, inp, out); this.toolbar.appendChild(box);
      const s = { value: +value, input: inp, home: +value, fmt: (v) => v, set: (v) => { inp.value = v; s.value = +v; out.textContent = dec(s.fmt(s.value)); if (onInput) onInput(s.value); this.update(); } };
      out.textContent = dec(value);
      inp.addEventListener('input', () => { this._hideHint(); s.value = +inp.value; out.textContent = dec(s.fmt(s.value)); if (onInput) onInput(s.value); this.update(); this._emit('change'); this._emit('dragend'); });
      (this._sliders = this._sliders || []).push(s);
      return s;
    }
    /** Live HTML under the board: b.readout(() => `AB = ${b.len(A,B)}`) */
    readout(fn, cls) {
      const d = document.createElement('div'); d.className = 'geo-readout' + (cls ? ' ' + cls : ''); this.readouts.appendChild(d);
      this._listeners.push(() => { d.innerHTML = fn(); decEl(d); }); return d;
    }

    // ---------------- measuring for display
    len(a, b) { return G.dist(a, b) / this.unit; }
    fmtLen(px) { const v = px / this.unit; return (Math.round(v * 10) / 10).toFixed(1); }
    deg(a, v, b) { return G.angle(a, v, b); }
    /** Make a set of angle labels add up exactly (e.g. three angles of a triangle show 180°). */
    angleGroup(angles, total) {
      this._groups = this._groups || [];
      this._groups.push({ angles, total });
    }
    areaU(pts) { return G.area(pts) / (this.unit * this.unit); }

    // ---------------- state
    update() {
      if (this._raf) return;
      this._raf = requestAnimationFrame(() => { this._raf = null; this.updateNow(); });
    }
    updateNow() {
      for (const it of this.items) if (it instanceof Point) it.compute();
      if (this._groups) for (const g of this._groups) {
        const vals = g.angles.map((a) => (a.defined() ? a.value() : 0));
        const total = val(g.total);
        const parts = G.roundParts(vals, total == null ? undefined : total);
        g.angles.forEach((a, i) => { a._shown = parts[i]; });
      }
      for (const it of this.items) it.refresh();
      for (const fn of this._listeners) fn();
      this._emit('change');
    }
    on(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); if (ev === 'change') this.update(); return this; }
    _emit(ev, ...a) { (this.handlers[ev] || []).forEach((fn) => fn(...a)); }
    /** Call after a button, slider or animation changes the board: redraws now and re-checks the challenges on it
     *  (the same as the end of a drag). */
    changed() { this.updateNow(); this._emit('dragend'); return this; }
    get(name) { return this.named[name]; }
    freePoints() { return this.items.filter((i) => i instanceof Point && i.free); }
    reset() {
      for (const p of this.freePoints()) { if (p.on) p.t = p.homeT; else p.p = { ...p.home }; }
      for (const s of this._sliders || []) s.set(s.home);
      this.clearTrace();
      this._emit('reset');
      this.updateNow(); this._emit('dragend');
    }
    clearTrace() { this.layers.trace.innerHTML = ''; for (const p of this.items) if (p.clearTrace) p.clearTrace(); }
    /** Move every free point somewhere random (keeping o.valid() true), with a short animation. */
    shuffle() {
      const pts = this.freePoints().filter((p) => p.o.shuffle !== false);
      const from = pts.map((p) => (p.on ? p.t : { ...p.p }));
      const m = this.o.shuffleMargin || 50;
      let to = null;
      for (let k = 0; k < 200; k++) {
        const cand = pts.map((p) => {
          if (p.on) { const t0 = p.on instanceof Circle ? Math.random() * TAU : p.on.kind === 'segment' ? 0.1 + 0.8 * Math.random() : (p.on.kind === 'ray' ? 0.3 + 2 * Math.random() : -1 + 3 * Math.random()); return t0; }
          if (p.o.shuffleTo) return p.o.shuffleTo();
          return { x: m + Math.random() * (this.w - 2 * m), y: m + Math.random() * (this.h - 2 * m) };
        });
        pts.forEach((p, i) => (p.on ? (p.t = cand[i]) : p.set(cand[i], false)));
        this.updateNow();
        const inside = this.items.every((i) => !(i instanceof Point) || !i.p || i.hidden || (i.x >= 4 && i.x <= this.w - 4 && i.y >= 4 && i.y <= this.h - 4));
        if (inside && (!this.o.valid || this.o.valid())) { to = pts.map((p) => (p.on ? p.t : { ...p.p })); break; }
      }
      if (!to) { pts.forEach((p, i) => (p.on ? (p.t = from[i]) : (p.p = from[i]))); this.updateNow(); return; }
      pts.forEach((p, i) => (p.on ? (p.t = from[i]) : (p.p = from[i])));
      this.clearTrace();
      return this.tween((t) => {
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        pts.forEach((p, i) => {
          if (p.on) p.t = from[i] + (to[i] - from[i]) * e;
          else p.p = V.lerp(from[i], to[i], e);
        });
      }, 550).then(() => this._emit('dragend'));
    }
    /** Animate: fn(t) for t from 0 to 1 over ms. Returns a promise. */
    tween(fn, ms = 600) {
      return new Promise((res) => {
        const t0 = performance.now();
        const step = (now) => {
          const t = Math.min(1, (now - t0) / ms);
          fn(t); this.updateNow();
          if (t < 1) requestAnimationFrame(step); else res();
        };
        requestAnimationFrame(step);
      });
    }
    /** Animate a free point to a position. */
    moveTo(p, to, ms = 600) {
      const from = p.on ? p.t : { ...p.p };
      const target = p.on ? (typeof to === 'number' ? to : p.on.param(to)) : to;
      return this.tween((t) => { const e = 1 - Math.pow(1 - t, 3); if (p.on) p.t = from + (target - from) * e; else p.p = V.lerp(from, target, e); }, ms).then(() => this._emit('dragend'));
    }
    /** On-screen size changed: keep touch targets and labels a minimum size in CSS pixels. */
    _fit() {
      const w = this.svg.getBoundingClientRect().width; if (!w) return;
      const k = w / this.w; // CSS px per board unit
      const hitR = Math.min(50, Math.max(20, HIT_PX / k)), ls = Math.max(1, LABEL_PX / (21 * k));
      this.svg.style.setProperty('--px', (1 / k).toFixed(3) + 'px');
      if (Math.abs((this._hitR || 20) - hitR) < 0.5 && Math.abs((this._ls || 1) - ls) < 0.02) return;
      this._hitR = hitR; this._ls = ls;
      for (const it of this.items) if (it.hit) it.hit.setAttribute('r', hitR.toFixed(1));
      this.update();
    }
    highlight(names, on = true) {
      this.svg.querySelectorAll('.hl').forEach((e) => e.classList.remove('hl'));
      this.svg.classList.toggle('has-hl', !!(on && names && [].concat(names).length));
      if (!on || !names) return;
      for (const n of [].concat(names)) { const it = this.named[n]; if (it) { it.g.classList.add('hl'); if (it.lab) it.lab.classList.add('hl'); } }
    }
    show(names, on = true) { for (const n of [].concat(names)) { const it = this.named[n]; if (it) it.hidden = !on; } this.update(); }
    hide(names) { this.show(names, false); }

    // ---------------- dragging
    _svgPoint(ev) {
      const pt = this.svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
      return pt.matrixTransform(this.svg.getScreenCTM().inverse());
    }
    _hideHint() {
      const h = this._hintEl; if (!h || h.classList.contains('gone')) return;
      h.classList.add('gone'); setTimeout(() => { h.hidden = true; }, 450);
    }
    _dragify(pt) {
      const h = pt.hit;
      h.addEventListener('pointerdown', (ev) => {
        ev.preventDefault(); h.setPointerCapture(ev.pointerId);
        const s = this._svgPoint(ev), off = { x: pt.x - s.x, y: pt.y - s.y };
        this._dragging = pt; pt.g.classList.add('dragging'); this.svg.classList.add('is-dragging'); this._hideHint();
        const move = (e) => { const q = this._svgPoint(e); pt.set(q.x + off.x, q.y + off.y); this._emit('drag', pt); };
        const up = () => {
          h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); h.removeEventListener('pointercancel', up);
          this._dragging = null; pt.g.classList.remove('dragging'); this.svg.classList.remove('is-dragging');
          this.update(); this._emit('dragend', pt);
        };
        h.addEventListener('pointermove', move); h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
      });
      h.addEventListener('keydown', (ev) => {
        const step = ev.shiftKey ? 20 : 5, d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key];
        if (!d) return; ev.preventDefault(); this._hideHint();
        this._dragging = pt; pt.set(pt.x + d[0], pt.y + d[1], false); this.updateNow(); this._dragging = null; this._emit('dragend', pt);
      });
    }
    _dragifyShape(item, pts, el) {
      el.classList.add('draggable-shape');
      el.addEventListener('pointerdown', (ev) => {
        ev.preventDefault(); el.setPointerCapture(ev.pointerId);
        const s0 = this._svgPoint(ev), start = pts.map((p) => ({ ...p.p }));
        this._dragging = item; this._hideHint();
        const move = (e) => {
          const q = this._svgPoint(e); let d = { x: q.x - s0.x, y: q.y - s0.y };
          const m = this.margin;
          for (const p of start) { d.x = Math.min(this.w - m - p.x, Math.max(m - p.x, d.x)); d.y = Math.min(this.h - m - p.y, Math.max(m - p.y, d.y)); }
          pts.forEach((p, i) => p.set(start[i].x + d.x, start[i].y + d.y, false)); this.update();
        };
        const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); this._dragging = null; this.update(); this._emit('dragend'); };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
      });
    }
  }

  // ------------------------------------------------------------ accessibility
  // One polite live region for the whole page. A11y.announce(text) (also Geo.say) reads a message to
  // screen-reader users. Feedback that game.js writes into the elements below is announced
  // automatically, and so is proof progress, so components need no extra calls.
  const WATCH = '.q-fb, .ch-status, .pf-fb, .pf-end, .toast, .fin-msg, .pg-msg, [data-announce]';
  const clean = (t) => String(t == null ? '' : t).replace(/\s+/g, ' ').trim();
  const A11y = (() => {
    let region = null, lastText = '', timer = null;
    const ensure = () => {
      if (!region && document.body) {
        region = document.createElement('div');
        region.className = 'sr-only a11y-live'; region.setAttribute('role', 'status'); region.setAttribute('aria-live', 'polite'); region.setAttribute('aria-atomic', 'true');
        document.body.appendChild(region);
      }
      return region;
    };
    function announce(text) {
      text = clean(text); if (!text) return;
      lastText = text;
      const r = ensure(); if (!r) return;
      r.textContent = ''; clearTimeout(timer); timer = setTimeout(() => { r.textContent = text; }, 80);
    }
    return { announce, get last() { return lastText; }, ensure };
  })();

  function stepInfo(li) {
    const list = li.parentNode, all = [...list.children];
    return { n: all.indexOf(li) + 1, m: all.length, say: li.querySelector('.pf-say') ? li.querySelector('.pf-say').textContent : '' };
  }
  function makeStepFocusable(li) {
    if (li.hasAttribute('tabindex')) return;
    li.setAttribute('tabindex', '0');
    li.setAttribute('aria-label', tx('Step {n}: {say}. Press Enter to light it up on the diagram.', stepInfo(li)));
  }
  function watchPage() {
    A11y.ensure();
    document.querySelectorAll('.pf-step').forEach(makeStepFocusable);
    let pending = new Set(), raf = null;
    const flush = () => { raf = null; const els = [...pending]; pending = new Set(); const t = els.map((e) => e.textContent).join(' '); if (clean(t)) A11y.announce(t); };
    const queue = (el) => { pending.add(el); if (!raf) raf = setTimeout(flush, 120); };
    new MutationObserver((muts) => {
      for (const m of muts) {
        const node = m.type === 'characterData' ? m.target.parentElement : m.target;
        if (!node || !node.closest || node.closest('.a11y-live')) continue;
        if (m.type === 'childList') m.addedNodes.forEach((n) => { if (n.nodeType === 1) { if (n.matches('.pf-step')) makeStepFocusable(n); n.querySelectorAll && n.querySelectorAll('.pf-step').forEach(makeStepFocusable); } });
        if (m.type === 'attributes') {
          if (!node.matches('.pf-step, .toast')) continue;
          const was = m.oldValue || '';
          if (node.matches('.toast')) { if (node.classList.contains('on') && !/\bon\b/.test(was)) { queue(node); lastToast(node); } continue; }
          if (m.attributeName === 'class' && node.classList.contains('ok') && !/\bok\b/.test(was)) {
            const i = stepInfo(node); A11y.announce(tx('✓ Step {n} of {m} done.', i));
          } else if (m.attributeName === 'style' && /display:\s*none/.test(was) && node.style.display !== 'none') {
            const i = stepInfo(node); A11y.announce(tx('Step {n} of {m}: {say}', i));
          }
          continue;
        }
        const w = node.closest(WATCH);
        if (w && !w.matches('.toast')) queue(w);
        else if (w && w.classList.contains('on')) queue(w);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class', 'style'], attributeOldValue: true });
    // proof steps: Tab to a step and press Enter (or Space) to light up what it talks about
    document.addEventListener('keydown', (ev) => {
      const li = ev.target; if (!li.matches || !li.matches('.pf-step') || (ev.key !== 'Enter' && ev.key !== ' ')) return;
      ev.preventDefault(); li.click();
    });
    document.addEventListener('focusin', (ev) => { if (ev.target.matches && ev.target.matches('.pf-step')) ev.target.click(); });
  }
  // The last toast can be read again: a small 💬 button appears after a toast, for a while.
  let lastBtn = null, lastBtnT = null;
  function lastToast(toastEl) {
    if (!lastBtn) {
      lastBtn = document.createElement('button'); lastBtn.type = 'button'; lastBtn.className = 'a11y-last';
      lastBtn.textContent = '💬'; lastBtn.title = tx('Show the last message again');
      lastBtn.setAttribute('aria-label', tx('Show the last message again'));
      lastBtn.onclick = () => { toastEl.classList.add('on'); clearTimeout(toastEl._t); toastEl._t = setTimeout(() => toastEl.classList.remove('on'), 6000); };
      document.body.appendChild(lastBtn);
    }
    lastBtn.hidden = false; clearTimeout(lastBtnT); lastBtnT = setTimeout(() => { lastBtn.hidden = true; }, 30000);
  }

  // ------------------------------------------------------------ proof board dock (phones)
  // While a proof is being solved on a narrow screen, its board would scroll away above the steps. When
  // that happens the board docks to the top of the screen (smaller, still draggable), so the parts each
  // step lights up stay in view. It undocks when the proof leaves the screen, or with its ✕ button.
  const Dock = (() => {
    let live = null, raf = null;
    const narrow = () => window.matchMedia('(max-width: 760px)').matches;
    const boardOf = (el) => { const e = ((window.Game && window.Game._proofs) || []).find((p) => p.el === el); return e && e.o.board; };
    function topH() { const t = document.querySelector('.topbar'); return t && getComputedStyle(t).position !== 'static' ? t.getBoundingClientRect().bottom : 0; }
    function dock() {
      const st = live.b.svg.parentNode, vb = live.b.svg.viewBox.baseVal, ar = vb.width / vb.height;
      const ph = document.createElement('div'); ph.className = 'geo-dock-ph'; ph.style.height = st.offsetHeight + 'px';
      st.before(ph); live.ph = ph;
      const w = Math.min(window.innerWidth * 0.96, window.innerHeight * 0.36 * ar);
      st.style.width = w + 'px'; st.style.top = (topH() + 4) + 'px';
      st.classList.add('docked');
      const x = document.createElement('button'); x.type = 'button'; x.className = 'dock-x'; x.textContent = '✕';
      x.setAttribute('aria-label', tx('Put the diagram back'));
      x.onclick = () => { live.off = true; undock(); };
      st.appendChild(x); live.x = x;
    }
    function undock() {
      if (!live || !live.ph) return;
      const st = live.b.svg.parentNode;
      st.classList.remove('docked'); st.style.width = ''; st.style.top = '';
      live.ph.remove(); live.ph = null; if (live.x) { live.x.remove(); live.x = null; }
    }
    function tick() {
      raf = null; if (!live) return;
      const { el, b } = live;
      if (!document.body.contains(el) || !b.svg.isConnected) { stop(); return; }
      const top = topH(), vh = window.innerHeight, pr = el.getBoundingClientRect();
      const ar = (live.ph || b.svg.parentNode).getBoundingClientRect();
      const vis = Math.min(ar.bottom, vh) - Math.max(ar.top, top);
      const vb = b.svg.viewBox.baseVal, dockH = Math.min(window.innerWidth * 0.96, vh * 0.36 * vb.width / vb.height) * vb.height / vb.width;
      const want = !live.off && narrow() && pr.top < vh - 120 && pr.bottom > top + dockH + 100 && vis < ar.height * 0.5;
      if (want && !live.ph) dock(); else if (!want && live.ph) undock();
      else if (live.ph) live.b.svg.parentNode.style.top = (top + 4) + 'px';
    }
    const kick = () => { if (live && !raf) raf = requestAnimationFrame(tick); };
    function stop() { undock(); live = null; }
    function start(el) { const b = boardOf(el); if (!b) return; if (live && live.el !== el) stop(); if (!live) live = { el, b }; kick(); }
    document.addEventListener('click', (ev) => {
      const t = ev.target.closest && ev.target.closest('.pf-start, .pf-again, .pf-step'); if (!t) return;
      const el = t.closest('div.proof'); if (!el) return;
      if (t.matches('.pf-again')) { if (live && live.el === el) stop(); return; }
      start(el);
    }, true);
    window.addEventListener('scroll', kick, { passive: true });
    window.addEventListener('resize', kick);
    return { start, stop, get live() { return live; } };
  })();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchPage); else watchPage();

  window.A11y = A11y;
  window.Geo = Object.assign(G, {
    board: (el, o) => new Board(el, o),
    Board, Point, Straight, Circle, Polygon, Angle, Text, Arc, Custom, COLORS, mk, set, watermark, tx,
    // Geo.dec('3.5') → '3,5' in a language whose decimal mark is ','; Geo.decEl(el) does it in el's text nodes
    DEC, dec, decEl,
    say: A11y.announce, A11y, Dock,
  });
})();
