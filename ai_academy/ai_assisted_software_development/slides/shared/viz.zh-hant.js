/*
 * viz.js: animation components for the course slide decks.
 * No dependencies. Works from file:// (no server needed).
 *
 * Every component is a "stepper": a sequence of frames with play/pause/step
 * controls. Keyboard (when the slide is showing): ] next, [ previous, \ play/pause.
 *
 * Components (see slides/AUTHORING.md for full docs and examples):
 *   Viz.bars(el, opts)      sorting / searching on an array of bars
 *   Viz.race(el, opts)      several algorithms side by side on the same input
 *   Viz.trace(el, opts)     step through code: current line, variables, call stack, output
 *   Viz.graph(el, opts)     nodes + edges (graphs, trees, architectures, networks), packets
 *   Viz.sequence(el, opts)  message sequence diagram (protocols, interleavings)
 *   Viz.cells(el, opts)     rows of cells (arrays, hash tables, DP tables, memory, caches)
 *   Viz.plot(el, opts)      function / data plots (growth curves, latency), animated
 *   Viz.terminal(el, opts)  typed shell session with outputs
 *   Viz.frames(el, opts)    generic: one HTML snippet per frame
 *   Viz.custom(el, opts)    generic: your own render(frame, i, stage, prev)
 */
(function () {
  'use strict';
  // Built-in UI strings; Chinese decks (<html lang="zh...">) get translated tooltips and labels.
  const UI_STRINGS = {
    zh: { 'Play / pause  (\\)': '播放 / 暫停  (\\)', 'Reset': '重置', 'Previous step  ([)': '上一步  ([)', 'Next step  (])': '下一步  (])',
      'Jump to end': '跳到結尾', 'Speed': '速度', 'New random input': '新的隨機輸入', 'Call stack': '呼叫棧', 'Output': '輸出', 'Variables': '變數',
      'Bubble sort': '氣泡排序', 'Insertion sort': '插入排序', 'Selection sort': '選擇排序', 'Merge sort': '歸併排序',
      'Quicksort (last-element pivot)': '快速排序(取末尾元素為基準)', 'Quicksort (random pivot)': '快速排序(隨機基準)', 'Heapsort': '堆排序',
      'Linear search': '線性查詢', 'Binary search': '二分查詢',
      'Random': '隨機', 'Sorted': '已排序', 'Reversed': '逆序', 'Nearly sorted': '接近有序', 'Few unique values': '少量不同取值',
      'comparisons': '比較', 'swaps': '交換', 'writes': '寫入', 'done ✓': '完成 ✓',
      'Queue': '佇列', 'Stack (call stack)': '棧(呼叫棧)', 'empty': '空', 'node': '節點', 'dist': '距離' },
    es: { 'Play / pause  (\\)': 'Reproducir / pausar  (\\)', 'Reset': 'Reiniciar', 'Previous step  ([)': 'Paso anterior  ([)', 'Next step  (])': 'Paso siguiente  (])',
      'Jump to end': 'Ir al final', 'Speed': 'Velocidad', 'New random input': 'Nueva entrada aleatoria', 'Call stack': 'Pila de llamadas', 'Output': 'Salida', 'Variables': 'Variables',
      'Bubble sort': 'Ordenamiento burbuja', 'Insertion sort': 'Ordenamiento por inserción', 'Selection sort': 'Ordenamiento por selección', 'Merge sort': 'Ordenamiento por mezcla',
      'Quicksort (last-element pivot)': 'Quicksort (pivote: último)', 'Quicksort (random pivot)': 'Quicksort (pivote aleatorio)', 'Heapsort': 'Heapsort',
      'Linear search': 'Búsqueda lineal', 'Binary search': 'Búsqueda binaria',
      'Random': 'Aleatoria', 'Sorted': 'Ordenada', 'Reversed': 'Invertida', 'Nearly sorted': 'Casi ordenada', 'Few unique values': 'Pocos valores distintos',
      'comparisons': 'compar.', 'swaps': 'interc.', 'writes': 'escrit.', 'done ✓': 'listo ✓',
      'Queue': 'Cola', 'Stack (call stack)': 'Pila (pila de llamadas)', 'empty': 'vacía', 'node': 'nodo', 'dist': 'dist.' },
  };
  // Templates with interpolated values: per-language functions keyed by id, so word order can differ.
  // tt(key, vars, en) returns en (the English text, computed by the caller) unless a translation exists.
  const TEMPLATES = {
    zh: {
      randPivot: () => '隨機選一個基準,並移到末尾',
      partition: (v) => `圍繞基準 ${v.p} 劃分 [${v.lo}..${v.hi}]`,
      pivotFinal: (v) => `基準 ${v.p} 已就位,最終位置為 ${v.i}`,
      merge: (v) => `合併 [${v.a}..${v.b}] 與 [${v.c}..${v.d}]`,
      noSwapPass: () => '整整一趟都沒有交換:已經有序,提前結束',
      insertElem: (v) => `把第 ${v.i} 個元素插入已排序的字首`,
      findMin: (v) => `找出 [${v.i}..${v.n}] 中的最小值`,
      heapPhase1: () => '第 1 階段:建立最大堆',
      moveMax: () => '把最大值(堆頂)移到末尾',
      foundAt: (v) => `在索引 ${v.i} 處找到 ${v.t},共檢查 ${v.k} 次`,
      notFound: (v) => `檢查 ${v.k} 次後未找到 ${v.t}`,
      binaryStep: (v) => `lo=${v.lo}, hi=${v.hi}, mid=${v.mid}: a[mid]=${v.m} 與目標 ${v.t} 比較`,
      bfsStart: (v) => `從 <b>${v.s}</b> 開始的廣度優先搜尋:按距離由近到遠一圈圈地探索`,
      bfsDequeue: (v) => `出隊 <b>${v.u}</b>;檢視它的鄰居`,
      bfsEnqueue: (v) => `:入隊 ${v.list}`,
      bfsDone1: (v) => `${v.u} 處理完畢`,
      bfsEnd: () => '完成。每個可達節點都標註了到起點的距離(邊數)',
      dfsStart: (v) => `從 <b>${v.s}</b> 開始的深度優先搜尋:儘可能深入,然後回溯`,
      dfsVisit: (v) => `訪問 <b>${v.u}</b>`,
      dfsDeeper: (v) => `從 ${v.u} 深入到未訪問的 ${v.to}`,
      dfsBack: (v) => `回到 ${v.u}`,
      dfsBacktrack: (v) => `${v.u} 沒有未訪問的鄰居:回溯`,
      dfsEnd: () => '完成。高亮的邊構成 DFS 樹',
      djStart: (v) => `從 <b>${v.s}</b> 出發的 Dijkstra 演算法:除起點(0)外,所有距離初始為 ∞`,
      djPick: (v) => `選出距離最小且未確定的節點:<b>${v.u}</b>(${v.d})。它的距離現在已最終確定。`,
      djUpdate: (v) => `鬆弛 ${v.u}→${v.to}:${v.du} + ${v.w} = ${v.nd} < ${v.old},所以更新`,
      djKeep: (v) => `鬆弛 ${v.u}→${v.to}:${v.du} + ${v.w} = ${v.nd} ≥ ${v.dt},所以不變`,
      djEnd: () => '完成。每個標籤就是從起點出發的最短路徑長度',
    },
    es: {
      randPivot: () => 'El pivote aleatorio se mueve al final',
      partition: (v) => `Particiona [${v.lo}..${v.hi}] alrededor del pivote ${v.p}`,
      pivotFinal: (v) => `El pivote ${v.p} ya está en su posición final, ${v.i}`,
      merge: (v) => `Mezcla [${v.a}..${v.b}] con [${v.c}..${v.d}]`,
      noSwapPass: () => 'Una pasada completa sin intercambios: ya está ordenado, se detiene antes',
      insertElem: (v) => `Inserta el elemento ${v.i} en el prefijo ordenado`,
      findMin: (v) => `Busca el mínimo de [${v.i}..${v.n}]`,
      heapPhase1: () => 'Fase 1: construye un max-heap (montículo máximo)',
      moveMax: () => 'Mueve el máximo (la raíz) al final',
      foundAt: (v) => `Se encontró ${v.t} en el índice ${v.i} tras ${v.k} comprobaciones`,
      notFound: (v) => `No se encontró ${v.t} tras ${v.k} comprobaciones`,
      binaryStep: (v) => `lo=${v.lo}, hi=${v.hi}, mid=${v.mid}: a[mid]=${v.m} frente al objetivo ${v.t}`,
      bfsStart: (v) => `Búsqueda en anchura desde <b>${v.s}</b>: explora en anillos de distancia creciente`,
      bfsDequeue: (v) => `Desencola <b>${v.u}</b>; mira a sus vecinos`,
      bfsEnqueue: (v) => `: encola ${v.list}`,
      bfsDone1: (v) => `${v.u} está terminado`,
      bfsEnd: () => 'Listo. Cada nodo alcanzable queda etiquetado con su distancia (número de aristas) desde el inicio',
      dfsStart: (v) => `Búsqueda en profundidad desde <b>${v.s}</b>: baja lo más hondo posible y luego retrocede`,
      dfsVisit: (v) => `Visita <b>${v.u}</b>`,
      dfsDeeper: (v) => `Desde ${v.u}, baja al nodo no visitado ${v.to}`,
      dfsBack: (v) => `De vuelta en ${v.u}`,
      dfsBacktrack: (v) => `${v.u} no tiene vecinos sin visitar: retrocede`,
      dfsEnd: () => 'Listo. Las aristas resaltadas forman el árbol de la DFS',
      djStart: (v) => `Dijkstra desde <b>${v.s}</b>: todas las distancias empiezan en ∞ salvo la del inicio (0)`,
      djPick: (v) => `Elige el nodo sin terminar con la menor distancia: <b>${v.u}</b> (${v.d}). Su distancia ya es definitiva.`,
      djUpdate: (v) => `Relaja ${v.u}→${v.to}: ${v.du} + ${v.w} = ${v.nd} < ${v.old}, así que se actualiza`,
      djKeep: (v) => `Relaja ${v.u}→${v.to}: ${v.du} + ${v.w} = ${v.nd} ≥ ${v.dt}, así que no cambia`,
      djEnd: () => 'Listo. Cada etiqueta es la longitud del camino más corto desde el inicio',
    },
  };
  const langKey = () => document.documentElement.lang.toLowerCase().slice(0, 2);
  const tt = (key, vars, en) => { const t = TEMPLATES[langKey()]; return t && t[key] ? t[key](vars || {}) : en; };
  const tr = (s) => { const t = UI_STRINGS[document.documentElement.lang.toLowerCase().slice(0, 2)]; return (t && t[s]) || s; };

  const Viz = {};
  const registry = [];
  Viz.registry = registry;
  Viz.active = null;

  // ---------------------------------------------------------------- helpers
  const $ = (sel, root = document) => (typeof sel === 'string' ? root.querySelector(sel) : sel);
  function h(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null) continue;
      if (k === 'class') e.className = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v);
    }
    for (const kid of kids) if (kid != null) e.append(kid);
    return e;
  }
  const SVGNS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs = {}) {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
    return e;
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const range = (lo, hi) => Array.from({ length: Math.max(0, hi - lo) }, (_, k) => lo + k);
  const swap = (a, i, j) => { const t = a[i]; a[i] = a[j]; a[j] = t; };
  function fmtNum(v) {
    if (typeof v !== 'number' || !isFinite(v)) return String(v);
    const a = Math.abs(v);
    if (a >= 1e15) return v.toExponential(1);
    if (a >= 1e12) return (v / 1e12).toFixed(1).replace(/\.0$/, '') + 'T';
    if (a >= 1e9) return (v / 1e9).toFixed(1).replace(/\.0$/, '') + 'B';
    if (a >= 1e6) return (v / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
    if (a >= 1e4) return (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
    if (a > 0 && a < 1e-3) return v.toExponential(0).replace('e-', 'e−');
    if (Number.isInteger(v)) return String(v);
    if (a >= 100) return String(Math.round(v));
    return v.toFixed(a < 1 ? 3 : 1);
  }
  function fmtVal(v) {
    if (v == null) return 'None';
    if (typeof v === 'string') return v; // authors include quotes themselves, e.g. "'abc'"
    if (typeof v === 'boolean') return v ? 'True' : 'False';
    if (Array.isArray(v)) return '[' + v.map(fmtVal).join(', ') + ']';
    if (typeof v === 'object') return '{' + Object.entries(v).map(([k, x]) => `${k}: ${fmtVal(x)}`).join(', ') + '}';
    return String(v);
  }
  function highlightLine(code, lang) {
    try {
      const plugin = window.Reveal && Reveal.getPlugin && Reveal.getPlugin('highlight');
      const hljs = (plugin && plugin.hljs) || window.hljs;
      if (hljs && lang && hljs.getLanguage(lang)) return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    } catch (e) { /* fall through */ }
    return esc(code);
  }
  Viz.util = { h, s, esc, rng, range, fmtNum, fmtVal };

  // ---------------------------------------------------------------- Stepper core
  class Stepper {
    constructor(el, opts) {
      this.el = $(el);
      if (!this.el) throw new Error('Viz: element not found: ' + el);
      this.opts = Object.assign({ interval: 900, autoplay: false, loop: false, controls: true, resetOnEnter: true }, opts);
      this.frames = this.opts.frames || [];
      this.i = 0;
      this.prev = -1;
      this.timer = null;
      this.speed = 1;
      this.el.classList.add('viz');
      if (this.opts.className) this.el.classList.add(...this.opts.className.split(/\s+/));
      if (this.opts.title) this.el.append(h('div', { class: 'viz-title', html: this.opts.title }));
      this.stage = h('div', { class: 'viz-stage' + (this.opts.stageClass ? ' ' + this.opts.stageClass : '') });
      this.el.append(this.stage);
      this.captionEl = h('div', { class: 'viz-caption' });
      this.el.append(this.captionEl);
      if (this.opts.controls !== false) this.el.append(this.buildControls());
      this.section = this.el.closest('section');
      this.el.addEventListener('pointerdown', () => { Viz.active = this; });
      registry.push(this);
      if (this.opts.init) this.opts.init.call(this, this.stage);
      if (this.frames.length) this.show(0);
    }

    buildControls() {
      const btn = (label, title, fn) => h('button', { type: 'button', class: 'viz-btn', title: tr(title), text: label, onclick: (e) => { e.stopPropagation(); Viz.active = this; fn(); } });
      this.playBtn = btn('▶', 'Play / pause  (\\)', () => this.toggle());
      this.counter = h('span', { class: 'viz-counter' });
      const speed = h('select', { class: 'viz-speed', title: tr('Speed'), onchange: (e) => { this.speed = +e.target.value; this.applySpeed(); } });
      for (const v of [0.25, 0.5, 1, 2, 4, 8]) speed.append(h('option', { value: v, text: v + '×', ...(v === 1 ? { selected: 'selected' } : {}) }));
      this.extra = h('span', { class: 'viz-extra' });
      this.controlsEl = h('div', { class: 'viz-controls' },
        btn('⏮', 'Reset', () => { this.pause(); this.show(0); }),
        btn('◀', 'Previous step  ([)', () => { this.pause(); this.step(-1); }),
        this.playBtn,
        btn('▶|', 'Next step  (])', () => { this.pause(); this.step(1); }),
        btn('⏭', 'Jump to end', () => { this.pause(); this.show(this.frames.length - 1); }),
        speed, this.counter, this.extra);
      return this.controlsEl;
    }

    applySpeed() {
      const dur = Math.max(60, Math.min(900, (this.opts.interval / this.speed) * 0.8));
      this.el.style.setProperty('--viz-dur', dur + 'ms');
    }

    setFrames(frames, keepIndex = false) {
      this.pause();
      this.frames = frames;
      this.prev = -1;
      if (this.opts.onReset) this.opts.onReset.call(this, this.stage);
      this.show(keepIndex ? Math.min(this.i, frames.length - 1) : 0);
    }

    show(i) {
      if (!this.frames.length) return;
      i = Math.max(0, Math.min(this.frames.length - 1, i));
      const prev = this.i === i && this.prev === -1 ? -1 : this.i;
      this.i = i;
      this.applySpeed();
      const frame = this.frames[i];
      this.renderFrame(frame, i, prev);
      this.prev = i;
      const cap = frame && frame.caption != null ? frame.caption : (this.opts.caption ? this.opts.caption(frame, i) : '');
      this.captionEl.innerHTML = cap || '';
      this.captionEl.style.visibility = cap ? 'visible' : 'hidden';
      if (this.counter) this.counter.textContent = `${i + 1} / ${this.frames.length}`;
    }

    renderFrame(frame, i, prev) {
      if (this.opts.render) this.opts.render.call(this, frame, i, this.stage, prev);
    }

    step(d) { this.show(this.i + d); }

    play() {
      if (this.timer) return;
      if (this.i >= this.frames.length - 1) this.show(0);
      this.playBtn && (this.playBtn.textContent = '❚❚');
      const tick = () => {
        if (this.i >= this.frames.length - 1) {
          if (this.opts.loop) this.show(0); else { this.pause(); return; }
        } else this.step(1);
        const hold = (this.frames[this.i] && this.frames[this.i].hold) || 1;
        this.timer = setTimeout(tick, (this.opts.interval / this.speed) * hold);
      };
      this.timer = setTimeout(tick, this.opts.interval / this.speed);
    }

    pause() {
      clearTimeout(this.timer);
      this.timer = null;
      this.playBtn && (this.playBtn.textContent = '▶');
    }

    toggle() { this.timer ? this.pause() : this.play(); }
  }
  Viz.Stepper = Stepper;

  // Called by deck.js on Reveal slide changes.
  Viz.onSlide = function (slide) {
    for (const v of registry) {
      const here = slide && (v.section === slide || (v.section && slide.contains(v.el)));
      v.pause();
      if (here) {
        if (v.opts.resetOnEnter) v.show(0);
        if (v.opts.autoplay) v.play();
      }
    }
  };
  Viz.current = function (slide) {
    const here = registry.filter((v) => slide && slide.contains(v.el));
    if (Viz.active && here.includes(Viz.active)) return Viz.active;
    return here[0] || null;
  };

  // ---------------------------------------------------------------- algorithms for bars
  function* qsLomuto(a, lo, hi, ctx) {
    if (lo > hi) return;
    if (lo === hi) { yield { sorted: [lo] }; return; }
    if (ctx.randomPivot) {
      const r = lo + Math.floor(ctx.rand() * (hi - lo + 1));
      if (r !== hi) { swap(a, r, hi); yield { swap: [r, hi], range: [lo, hi + 1], note: tt('randPivot', {}, 'Random pivot moved to the end') }; }
    }
    yield { range: [lo, hi + 1], pivot: hi, note: tt('partition', { lo, hi, p: a[hi] }, `Partition [${lo}..${hi}] around pivot ${a[hi]}`) };
    const p = a[hi];
    let i = lo;
    for (let j = lo; j < hi; j++) {
      yield { cmp: [j, hi], pivot: hi };
      if (a[j] < p) {
        if (i !== j) { swap(a, i, j); yield { swap: [i, j], pivot: hi }; }
        i++;
      }
    }
    if (i !== hi) { swap(a, i, hi); yield { swap: [i, hi], pivot: i }; }
    yield { sorted: [i], pivot: null, note: tt('pivotFinal', { p, i }, `Pivot ${p} is now in its final position ${i}`) };
    yield* qsLomuto(a, lo, i - 1, ctx);
    yield* qsLomuto(a, i + 1, hi, ctx);
  }
  function* msMove(a, lo, hi) {
    if (hi - lo < 2) return;
    const mid = (lo + hi) >> 1;
    yield* msMove(a, lo, mid);
    yield* msMove(a, mid, hi);
    yield { range: [lo, hi], note: tt('merge', { a: lo, b: mid - 1, c: mid, d: hi - 1 }, `Merge [${lo}..${mid - 1}] with [${mid}..${hi - 1}]`) };
    let i = lo, j = mid;
    while (i < j && j < hi) {
      yield { cmp: [i, j] };
      if (a[i] <= a[j]) i++;
      else {
        const v = a[j];
        a.splice(j, 1);
        a.splice(i, 0, v);
        yield { move: [j, i] };
        i++; j++;
      }
    }
  }
  function* siftDown(a, start, end) {
    let root = start;
    while (2 * root + 1 < end) {
      let child = 2 * root + 1;
      if (child + 1 < end) { yield { cmp: [child, child + 1] }; if (a[child + 1] > a[child]) child++; }
      yield { cmp: [root, child] };
      if (a[root] < a[child]) { swap(a, root, child); yield { swap: [root, child] }; root = child; } else return;
    }
  }
  Viz.algorithms = {
    *bubble(a) {
      const n = a.length;
      for (let i = 0; i < n - 1; i++) {
        let swapped = false;
        for (let j = 0; j < n - 1 - i; j++) {
          yield { cmp: [j, j + 1] };
          if (a[j] > a[j + 1]) { swap(a, j, j + 1); swapped = true; yield { swap: [j, j + 1] }; }
        }
        yield { sorted: [n - 1 - i] };
        if (!swapped) { yield { sorted: range(0, n - 1 - i), note: tt('noSwapPass', {}, 'A full pass with no swaps: already sorted, stop early') }; return; }
      }
      yield { sorted: [0] };
    },
    *insertion(a) {
      const n = a.length;
      for (let i = 1; i < n; i++) {
        yield { range: [0, i + 1], note: tt('insertElem', { i }, `Insert element ${i} into the sorted prefix`) };
        let j = i;
        while (j > 0) {
          yield { cmp: [j - 1, j] };
          if (a[j - 1] > a[j]) { swap(a, j - 1, j); yield { swap: [j - 1, j] }; j--; } else break;
        }
      }
      yield { range: null, sorted: range(0, n) };
    },
    *selection(a) {
      const n = a.length;
      for (let i = 0; i < n - 1; i++) {
        let m = i;
        yield { pivot: m, note: tt('findMin', { i, n: n - 1 }, `Find the minimum of [${i}..${n - 1}]`) };
        for (let j = i + 1; j < n; j++) {
          yield { cmp: [m, j], pivot: m };
          if (a[j] < a[m]) { m = j; yield { pivot: m }; }
        }
        if (m !== i) { swap(a, i, m); yield { swap: [i, m], pivot: null }; }
        yield { sorted: [i], pivot: null };
      }
      yield { sorted: [n - 1] };
    },
    *merge(a) { yield* msMove(a, 0, a.length); yield { range: null, sorted: range(0, a.length) }; },
    *quick(a, ctx) { yield* qsLomuto(a, 0, a.length - 1, ctx); yield { range: null, pivot: null }; },
    *quickRandom(a, ctx) { yield* qsLomuto(a, 0, a.length - 1, Object.assign({}, ctx, { randomPivot: true })); yield { range: null, pivot: null }; },
    *heap(a) {
      const n = a.length;
      yield { note: tt('heapPhase1', {}, 'Phase 1: build a max-heap') };
      for (let start = (n >> 1) - 1; start >= 0; start--) yield* siftDown(a, start, n);
      for (let end = n - 1; end > 0; end--) {
        swap(a, 0, end);
        yield { swap: [0, end], note: tt('moveMax', {}, 'Move the max (root) to the end') };
        yield { sorted: [end] };
        yield { range: [0, end] };
        yield* siftDown(a, 0, end);
      }
      yield { sorted: [0], range: null };
    },
    *linear(a, ctx) {
      for (let i = 0; i < a.length; i++) {
        yield { pivot: i, note: `a[${i}] = ${a[i]} ${a[i] === ctx.target ? '=' : '≠'} ${ctx.target}` };
        if (a[i] === ctx.target) { yield { found: i, pivot: null, note: tt('foundAt', { t: ctx.target, i, k: i + 1 }, `Found ${ctx.target} at index ${i} after ${i + 1} checks`) }; return; }
      }
      yield { pivot: null, note: tt('notFound', { t: ctx.target, k: a.length }, `${ctx.target} not found after ${a.length} checks`) };
    },
    *binary(a, ctx) {
      let lo = 0, hi = a.length - 1, k = 0;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1; k++;
        yield { range: [lo, hi + 1], pivot: mid, note: tt('binaryStep', { lo, hi, mid, m: a[mid], t: ctx.target }, `lo=${lo}, hi=${hi}, mid=${mid}: a[mid]=${a[mid]} vs target ${ctx.target}`) };
        if (a[mid] === ctx.target) { yield { found: mid, pivot: null, note: tt('foundAt', { t: ctx.target, i: mid, k }, `Found ${ctx.target} at index ${mid} after ${k} checks`) }; return; }
        if (a[mid] < ctx.target) lo = mid + 1; else hi = mid - 1;
      }
      yield { range: null, pivot: null, note: tt('notFound', { t: ctx.target, k }, `${ctx.target} not found after ${k} checks`) };
    },
  };
  Viz.algorithmNames = {
    bubble: tr('Bubble sort'), insertion: tr('Insertion sort'), selection: tr('Selection sort'), merge: tr('Merge sort'),
    quick: tr('Quicksort (last-element pivot)'), quickRandom: tr('Quicksort (random pivot)'), heap: tr('Heapsort'),
    linear: tr('Linear search'), binary: tr('Binary search'),
  };

  function makeInput(kind, n, seed) {
    const r = rng(seed);
    const base = range(1, n + 1);
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) swap(a, i, Math.floor(r() * (i + 1))); return a; };
    switch (kind) {
      case 'sorted': return base;
      case 'reversed': return base.reverse();
      case 'nearly': { const a = base.slice(); for (let k = 0; k < Math.max(1, n / 10); k++) { const i = Math.floor(r() * (n - 1)); swap(a, i, i + 1); } return a; }
      case 'few': return shuffle(base.map((v) => Math.ceil((v / n) * 4) * Math.ceil(n / 4)));
      default: return shuffle(base);
    }
  }
  Viz.makeInput = makeInput;
  const INPUT_NAMES = { random: tr('Random'), sorted: tr('Sorted'), reversed: tr('Reversed'), nearly: tr('Nearly sorted'), few: tr('Few unique values') };

  function runAlgorithm(values, algorithm, ctx, maxFrames = 6000) {
    const gen = typeof algorithm === 'function' ? algorithm : Viz.algorithms[algorithm];
    if (!gen) throw new Error('Viz.bars: unknown algorithm ' + algorithm);
    const a = values.slice();
    let order = values.map((_, id) => id);
    const st = { cmp: [], swap: [], pivot: null, range: null, sorted: new Set(), found: null, counts: { cmp: 0, swap: 0, write: 0 }, note: '' };
    const snap = () => ({ order: order.slice(), cmp: st.cmp, swap: st.swap, pivot: st.pivot, range: st.range, sorted: [...st.sorted], found: st.found, counts: Object.assign({}, st.counts), note: st.note });
    const frames = [snap()];
    for (const op of gen(a, ctx)) {
      st.cmp = []; st.swap = [];
      if (op.cmp) { st.counts.cmp++; st.cmp = op.cmp; }
      if (op.swap) { const [i, j] = op.swap; swap(order, i, j); st.counts.swap++; st.counts.write += 2; st.swap = op.swap; }
      if (op.move) { const [f, t] = op.move; const [x] = order.splice(f, 1); order.splice(t, 0, x); st.counts.write += Math.abs(f - t) + 1; st.swap = [t]; }
      if (op.sorted) op.sorted.forEach((k) => st.sorted.add(k));
      if ('range' in op) st.range = op.range;
      if ('pivot' in op) st.pivot = op.pivot;
      if ('found' in op) st.found = op.found;
      if (op.note) st.note = op.note;
      frames.push(snap());
      if (frames.length >= maxFrames) break;
    }
    const last = frames[frames.length - 1];
    last.cmp = []; last.swap = [];
    return frames;
  }

  function barsPanel(container, values, label) {
    const panel = h('div', { class: 'bars-panel' });
    if (label) panel.append(h('div', { class: 'bars-label', html: label }));
    const box = h('div', { class: 'bars' });
    const max = Math.max(...values);
    const n = values.length;
    const w = 100 / n;
    const els = values.map((v, id) => {
      const b = h('div', { class: 'bar' });
      b.style.width = `calc(${w}% - ${n > 40 ? 1 : 3}px)`;
      b.style.height = `${Math.max(3, (v / max) * 100)}%`;
      if (n <= 24) b.append(h('span', { class: 'bar-v', text: v }));
      box.append(b);
      return b;
    });
    const stats = h('div', { class: 'bars-stats' });
    panel.append(box, stats);
    container.append(panel);
    return {
      panel,
      render(f, finished) {
        const pos = new Array(f.order.length);
        f.order.forEach((id, p) => { pos[id] = p; });
        const sorted = new Set(f.sorted);
        els.forEach((b, id) => {
          const p = pos[id];
          b.style.left = `${p * w}%`;
          let cls = 'bar';
          if (f.range && (p < f.range[0] || p >= f.range[1])) cls += ' dim';
          if (sorted.has(p)) cls += ' done';
          if (f.cmp.includes(p)) cls += ' cmp';
          if (f.swap.includes(p)) cls += ' swp';
          if (f.pivot === p) cls += ' pivot';
          if (f.found === p) cls += ' found';
          b.className = cls;
        });
        stats.innerHTML = `<span>${tr('comparisons')} <b>${f.counts.cmp}</b></span><span>${tr('swaps')} <b>${f.counts.swap}</b></span><span>${tr('writes')} <b>${f.counts.write}</b></span>` +
          (finished ? `<span class="bars-done">${tr('done ✓')}</span>` : '');
      },
    };
  }

  Viz.bars = function (el, o = {}) {
    const opts = Object.assign({ algorithm: 'quick', n: 16, input: 'random', seed: 7, interval: 350, inputs: false, choose: false }, o);
    let values, frames, panel;
    const build = (stage) => {
      stage.innerHTML = '';
      values = opts.values ? opts.values.slice() : makeInput(opts.input, opts.n, opts.seed);
      if (opts.algorithm === 'binary') values.sort((x, y) => x - y);
      const ctx = { target: opts.target != null ? opts.target : values[Math.floor(values.length * 0.7)], rand: rng(opts.seed + 1) };
      frames = runAlgorithm(values, opts.algorithm, ctx);
      panel = barsPanel(stage, values, opts.label);
      return frames.map((f, k) => Object.assign({}, f, { caption: f.note || '' }));
    };
    const st = new Stepper(el, Object.assign({}, opts, {
      frames: [],
      stageClass: 'bars-stage',
      render: (f, i) => panel.render(f, i === this_frames().length - 1),
    }));
    const this_frames = () => st.frames;
    const rebuild = () => st.setFrames(build(st.stage));
    if (opts.choose) {
      const sel = h('select', { class: 'viz-speed', onchange: (e) => { opts.algorithm = e.target.value; opts.values = null; rebuild(); } });
      for (const k of ['bubble', 'insertion', 'selection', 'merge', 'quick', 'quickRandom', 'heap']) sel.append(h('option', { value: k, text: Viz.algorithmNames[k], ...(k === opts.algorithm ? { selected: 'selected' } : {}) }));
      st.extra.append(sel);
    }
    if (opts.inputs) {
      const sel = h('select', { class: 'viz-speed', onchange: (e) => { opts.input = e.target.value; opts.values = null; rebuild(); } });
      for (const [k, v] of Object.entries(INPUT_NAMES)) sel.append(h('option', { value: k, text: v, ...(k === opts.input ? { selected: 'selected' } : {}) }));
      const shuffleBtn = h('button', { type: 'button', class: 'viz-btn', title: tr('New random input'), text: '🎲', onclick: () => { opts.seed++; opts.values = null; rebuild(); } });
      st.extra.append(sel, shuffleBtn);
    }
    rebuild();
    return st;
  };

  Viz.race = function (el, o = {}) {
    const opts = Object.assign({ algorithms: ['insertion', 'merge', 'quick'], n: 24, input: 'random', seed: 3, interval: 120, inputs: true }, o);
    let runs = [];
    const build = (stage) => {
      stage.innerHTML = '';
      const values = opts.values ? opts.values.slice() : makeInput(opts.input, opts.n, opts.seed);
      runs = opts.algorithms.map((alg) => {
        const frames = runAlgorithm(values, alg, { rand: rng(opts.seed + 1) });
        const name = (typeof alg === 'string' && Viz.algorithmNames[alg]) || alg.name || 'algorithm';
        return { frames, panel: barsPanel(stage, values, name) };
      });
      const max = Math.max(...runs.map((r) => r.frames.length));
      return range(0, max).map(() => ({}));
    };
    const st = new Stepper(el, Object.assign({}, opts, {
      frames: [],
      stageClass: 'race-stage',
      render: (_, i) => {
        for (const r of runs) { const k = Math.min(i, r.frames.length - 1); r.panel.render(r.frames[k], k === r.frames.length - 1); }
      },
    }));
    const rebuild = () => st.setFrames(build(st.stage));
    if (opts.inputs) {
      const sel = h('select', { class: 'viz-speed', onchange: (e) => { opts.input = e.target.value; opts.values = null; rebuild(); } });
      for (const [k, v] of Object.entries(INPUT_NAMES)) sel.append(h('option', { value: k, text: v, ...(k === opts.input ? { selected: 'selected' } : {}) }));
      st.extra.append(sel, h('button', { type: 'button', class: 'viz-btn', title: tr('New random input'), text: '🎲', onclick: () => { opts.seed++; opts.values = null; rebuild(); } }));
    }
    rebuild();
    return st;
  };

  // ---------------------------------------------------------------- code trace
  Viz.trace = function (el, o = {}) {
    const opts = Object.assign({ lang: 'python', interval: 1100, outputLabel: tr('Output'), varsLabel: tr('Variables') }, o);
    const lines = opts.code.replace(/^\n/, '').replace(/\s+$/, '').split('\n');
    let lineEls = [], varsEl, outEl;
    const anyStack = (opts.frames || []).some((f) => f.stack);
    const anyOut = opts.output !== false && (opts.frames || []).some((f) => f.out != null && f.out !== '');
    return new Stepper(el, Object.assign({}, opts, {
      stageClass: 'trace-stage',
      init(stage) {
        const code = h('div', { class: 'trace-code' });
        lineEls = lines.map((ln, k) => {
          const row = h('div', { class: 'trace-line' }, h('span', { class: 'trace-no', text: k + 1 }), h('code', { class: 'hljs', html: highlightLine(ln, opts.lang) || ' ' }));
          code.append(row);
          return row;
        });
        const side = h('div', { class: 'trace-side' });
        varsEl = h('div', { class: 'trace-vars' });
        side.append(h('div', { class: 'trace-head', text: anyStack ? tr('Call stack') : opts.varsLabel }), varsEl);
        if (anyOut) { outEl = h('pre', { class: 'trace-out' }); side.append(h('div', { class: 'trace-head', text: opts.outputLabel }), outEl); }
        stage.append(code, side);
      },
      render(f, i) {
        const prevF = i > 0 ? this.frames[i - 1] : null;
        const cur = [].concat(f.line == null ? [] : f.line);
        const ran = new Set();
        for (let k = 0; k < i; k++) [].concat(this.frames[k].line == null ? [] : this.frames[k].line).forEach((x) => ran.add(x));
        lineEls.forEach((row, k) => {
          row.classList.toggle('cur', cur.includes(k + 1));
          row.classList.toggle('ran', ran.has(k + 1) && !cur.includes(k + 1));
          row.classList.toggle('err', !!(f.error && cur.includes(k + 1)));
        });
        const table = (vars, prevVars) => {
          const t = h('table', { class: 'trace-table' });
          for (const [k, v] of Object.entries(vars || {})) {
            const changed = !prevVars || JSON.stringify(prevVars[k]) !== JSON.stringify(v);
            t.append(h('tr', { class: changed && i > 0 ? 'chg' : '' }, h('td', { class: 'trace-k', text: k }), h('td', { class: 'trace-v', text: fmtVal(v) })));
          }
          return t;
        };
        varsEl.innerHTML = '';
        if (f.stack) {
          const pst = (prevF && prevF.stack) || [];
          [...f.stack].reverse().forEach((fr, idx) => {
            const realIdx = f.stack.length - 1 - idx;
            const pf = pst[realIdx] && pst[realIdx].fn === fr.fn ? pst[realIdx].vars : null;
            const box = h('div', { class: 'trace-frame' + (idx === 0 ? ' top' : '') }, h('div', { class: 'trace-fn', text: fr.fn }), table(fr.vars, pf));
            varsEl.append(box);
          });
        } else varsEl.append(table(f.vars, prevF ? prevF.vars : null));
        if (f.error) varsEl.append(h('div', { class: 'trace-error', html: esc(f.error) }));
        if (outEl) { outEl.textContent = f.out || ''; outEl.scrollTop = outEl.scrollHeight; }
        const cl = lineEls[(cur[0] || 1) - 1];
        if (cl && cl.parentElement.scrollHeight > cl.parentElement.clientHeight) cl.parentElement.scrollTop = Math.max(0, cl.offsetTop - cl.parentElement.clientHeight / 2);
      },
    }));
  };

  // ---------------------------------------------------------------- graph / architecture
  function nodeExtent(n) {
    const shape = n.shape || 'circle';
    if (shape === 'circle') return { rx: n.r || 24, ry: n.r || 24, circle: true };
    return { rx: (n.w || 110) / 2, ry: (n.h || (shape === 'db' ? 68 : 52)) / 2, circle: false };
  }
  function trimPoint(n, dx, dy) {
    const e = nodeExtent(n);
    const len = Math.hypot(dx, dy) || 1;
    if (e.circle) return { x: n.x + (dx / len) * (e.rx + 3), y: n.y + (dy / len) * (e.ry + 3) };
    const tx = dx === 0 ? Infinity : (e.rx + 3) / Math.abs(dx);
    const ty = dy === 0 ? Infinity : (e.ry + 3) / Math.abs(dy);
    const t = Math.min(tx, ty);
    return { x: n.x + dx * t, y: n.y + dy * t };
  }
  Viz.graph = function (el, o = {}) {
    const opts = Object.assign({ width: 960, height: 420, directed: false, interval: 1000 }, o);
    const byId = {};
    (opts.nodes || []).forEach((n) => { byId[n.id] = n; });
    const edgeKey = (e) => e.id || `${e.from}-${e.to}`;
    let svg, nodeEls = {}, edgeEls = {}, sideEl, packetLayer;
    let state = { nodes: {}, edges: {} };
    const states = [];
    // Precompute cumulative states so stepping backward works.
    (function computeStates() {
      let cur = { nodes: {}, edges: {} };
      for (const f of opts.frames || [{}]) {
        if (f.reset) cur = { nodes: {}, edges: {} };
        const next = { nodes: Object.assign({}, cur.nodes), edges: Object.assign({}, cur.edges) };
        for (const [id, p] of Object.entries(f.nodes || {})) next.nodes[id] = Object.assign({}, next.nodes[id], typeof p === 'string' ? { cls: p } : p);
        for (const [id, p] of Object.entries(f.edges || {})) next.edges[id] = Object.assign({}, next.edges[id], typeof p === 'string' ? { cls: p } : p);
        next.side = f.side !== undefined ? f.side : (f.reset ? '' : cur.side);
        states.push(next);
        cur = next;
      }
    })();
    if (!opts.frames || !opts.frames.length) opts.frames = [{}];

    function center(id) { const n = byId[id]; return { x: n.x, y: n.y }; }
    function animatePacket(p, dur) {
      const path = [p.from].concat(p.via || [], [p.to]).map(center);
      const g = s('g', { class: 'packet ' + (p.cls || '') });
      const c = s('circle', { r: p.r || 9 });
      g.append(c);
      if (p.label) { const t = s('text', { y: -14, 'text-anchor': 'middle' }); t.textContent = p.label; g.append(t); }
      packetLayer.append(g);
      const segs = [];
      let total = 0;
      for (let k = 0; k < path.length - 1; k++) { const L = Math.hypot(path[k + 1].x - path[k].x, path[k + 1].y - path[k].y); segs.push(L); total += L; }
      const lostAt = p.lost ? (typeof p.lost === 'number' ? p.lost : 0.55) : 1;
      const t0 = performance.now();
      const frame = (now) => {
        let u = Math.min(1, (now - t0) / dur);
        const eased = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        let d = eased * total * lostAt, k = 0;
        while (k < segs.length - 1 && d > segs[k]) { d -= segs[k]; k++; }
        const a = path[k], b = path[k + 1] || path[k];
        const r = segs[k] ? d / segs[k] : 0;
        g.setAttribute('transform', `translate(${a.x + (b.x - a.x) * r},${a.y + (b.y - a.y) * r})`);
        if (u < 1) requestAnimationFrame(frame);
        else if (p.lost) { g.classList.add('lost'); const x = s('text', { class: 'packet-x', 'text-anchor': 'middle', y: 6 }); x.textContent = '✕'; g.append(x); }
        else if (!p.stay) setTimeout(() => g.remove(), 250);
      };
      requestAnimationFrame(frame);
    }

    return new Stepper(el, Object.assign({}, opts, {
      stageClass: 'graph-stage' + (opts.side ? ' with-side' : ''),
      init(stage) {
        svg = s('svg', { viewBox: `0 0 ${opts.width} ${opts.height}`, class: 'graph-svg' });
        for (const g of opts.groups || []) {
          const gg = s('g', { class: 'graph-group ' + (g.cls || '') });
          gg.append(s('rect', { x: g.x, y: g.y, width: g.w, height: g.h, rx: 12 }));
          const t = s('text', { x: g.x + 10, y: g.y + 20 }); t.textContent = g.label || ''; gg.append(t);
          svg.append(gg);
        }
        const edgeLayer = s('g'); svg.append(edgeLayer);
        for (const e of opts.edges || []) {
          const a = byId[e.from], b = byId[e.to];
          if (!a || !b) throw new Error(`Viz.graph: edge ${e.from}->${e.to} references unknown node`);
          const p1 = trimPoint(a, b.x - a.x, b.y - a.y), p2 = trimPoint(b, a.x - b.x, a.y - b.y);
          const g = s('g', { class: 'edge ' + (e.cls || '') });
          g.append(s('line', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }));
          const directed = e.directed != null ? e.directed : opts.directed;
          if (directed) {
            const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x), L = 12, W = 6;
            const bx = p2.x - L * Math.cos(ang), by = p2.y - L * Math.sin(ang);
            g.append(s('polygon', { class: 'arrowhead', points: `${p2.x},${p2.y} ${bx - W * Math.sin(ang)},${by + W * Math.cos(ang)} ${bx + W * Math.sin(ang)},${by - W * Math.cos(ang)}` }));
          }
          const lbl = s('text', { class: 'edge-label', x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 - 8, 'text-anchor': 'middle' });
          lbl.textContent = e.label || '';
          g.append(lbl);
          edgeLayer.append(g);
          edgeEls[edgeKey(e)] = { g, lbl, base: e };
        }
        for (const n of opts.nodes || []) {
          const shape = n.shape || 'circle';
          const g = s('g', { class: 'node ' + shape + ' ' + (n.cls || ''), transform: `translate(${n.x},${n.y})` });
          const ex = nodeExtent(n);
          if (shape === 'circle') g.append(s('circle', { r: ex.rx }));
          else if (shape === 'db') {
            const w = ex.rx * 2, hh = ex.ry * 2, ry = 9;
            g.append(s('path', { class: 'shape', d: `M${-w / 2},${-hh / 2 + ry} a${w / 2},${ry} 0 0,1 ${w},0 v${hh - 2 * ry} a${w / 2},${ry} 0 0,1 ${-w},0 z` }));
            g.append(s('path', { class: 'db-lid', d: `M${-w / 2},${-hh / 2 + ry} a${w / 2},${ry} 0 0,0 ${w},0` }));
          } else g.append(s('rect', { class: 'shape', x: -ex.rx, y: -ex.ry, width: ex.rx * 2, height: ex.ry * 2, rx: shape === 'pill' ? ex.ry : 8 }));
          const label = s('text', { class: 'node-label', 'text-anchor': 'middle', y: shape === 'db' ? (n.sub ? 6 : 12) : (n.sub ? -2 : 6) });
          label.textContent = n.label != null ? n.label : n.id;
          const sub = s('text', { class: 'node-sub', 'text-anchor': 'middle', y: shape === 'circle' ? ex.ry + 20 : shape === 'db' ? 26 : 16 });
          sub.textContent = n.sub || '';
          const badge = s('text', { class: 'node-badge', 'text-anchor': 'middle', y: -ex.ry - 10 });
          g.append(label, sub, badge);
          svg.append(g);
          nodeEls[n.id] = { g, label, sub, badge, base: n };
        }
        packetLayer = s('g', { class: 'packets' });
        svg.append(packetLayer);
        stage.append(svg);
        if (opts.side) { sideEl = h('div', { class: 'graph-side' }); stage.append(sideEl); }
      },
      render(f, i, stage, prev) {
        state = states[i];
        for (const [id, ne] of Object.entries(nodeEls)) {
          const p = state.nodes[id] || {};
          const n = ne.base;
          const nHidden = p.hidden != null ? p.hidden : !!n.hidden;
          ne.g.setAttribute('class', `node ${n.shape || 'circle'} ${p.cls ? p.cls : (n.cls || '')} ${nHidden ? 'hidden' : ''}`);
          ne.label.textContent = p.label != null ? p.label : (n.label != null ? n.label : n.id);
          ne.sub.textContent = p.sub != null ? p.sub : (n.sub || '');
          const shp = n.shape || 'circle';
          if (shp === 'db') ne.label.setAttribute('y', ne.sub.textContent ? 6 : 12);
          else if (shp !== 'circle') ne.label.setAttribute('y', ne.sub.textContent ? -2 : 6);
          ne.badge.textContent = p.badge || '';
        }
        const nodeHidden = (id) => { const p = state.nodes[id]; return p && p.hidden != null ? !!p.hidden : !!(byId[id] && byId[id].hidden); };
        for (const [id, ee] of Object.entries(edgeEls)) {
          const p = state.edges[id] || {};
          const own = p.hidden != null ? p.hidden : !!ee.base.hidden;
          const hid = own || ((nodeHidden(ee.base.from) || nodeHidden(ee.base.to)) && p.hidden !== false);
          ee.g.setAttribute('class', `edge ${p.cls ? p.cls : (ee.base.cls || '')} ${hid ? 'hidden' : ''}`);
          ee.lbl.textContent = p.label != null ? p.label : (ee.base.label || '');
        }
        if (sideEl) sideEl.innerHTML = state.side || '';
        packetLayer.innerHTML = '';
        if (f.packets && (prev === i - 1 || prev === -1)) {
          const dur = Math.max(250, (this.opts.interval / this.speed) * 0.75);
          f.packets.forEach((p, k) => setTimeout(() => animatePacket(p, dur), (p.delay || 0) * dur));
        } else if (f.packets) {
          // Jumped here: show packets at their destinations without animating.
          f.packets.filter((p) => p.stay || p.lost).forEach((p) => animatePacket(p, 1));
        }
      },
    }));
  };

  // Graph algorithms that produce frames for Viz.graph.
  function adjacency(nodes, edges, directed) {
    const adj = {};
    nodes.forEach((n) => { adj[n.id] = []; });
    edges.forEach((e) => {
      const w = e.w != null ? e.w : (e.label != null && !isNaN(+e.label) ? +e.label : 1);
      adj[e.from].push({ to: e.to, w, key: e.id || `${e.from}-${e.to}` });
      if (!(e.directed != null ? e.directed : directed)) adj[e.to].push({ to: e.from, w, key: e.id || `${e.from}-${e.to}` });
    });
    Object.values(adj).forEach((l) => l.sort((x, y) => String(x.to).localeCompare(String(y.to))));
    return adj;
  }
  Viz.graphAlgo = {
    bfs(g, start) {
      const adj = adjacency(g.nodes, g.edges, g.directed);
      const frames = [{ caption: tt('bfsStart', { s: start }, `Breadth-first search from <b>${start}</b>: explore in rings of increasing distance`), side: sideList(tr('Queue'), [start]) , nodes: { [start]: { cls: 'frontier', badge: 'd=0' } } }];
      const dist = { [start]: 0 }, q = [start];
      while (q.length) {
        const u = q.shift();
        const nf = { nodes: { [u]: { cls: 'current' } }, edges: {}, caption: tt('bfsDequeue', { u }, `Dequeue <b>${u}</b>; look at its neighbours`) };
        const added = [];
        for (const { to, key } of adj[u]) {
          if (dist[to] == null) { dist[to] = dist[u] + 1; q.push(to); added.push(to); nf.nodes[to] = { cls: 'frontier', badge: 'd=' + dist[to] }; nf.edges[key] = 'tree'; }
        }
        if (added.length) nf.caption += tt('bfsEnqueue', { list: added.join(', ') }, `: enqueue ${added.join(', ')}`);
        nf.side = sideList(tr('Queue'), q);
        frames.push(nf);
        frames.push({ nodes: { [u]: { cls: 'visited' } }, side: sideList(tr('Queue'), q), caption: tt('bfsDone1', { u }, `${u} is done`) });
      }
      frames.push({ caption: tt('bfsEnd', {}, 'Done. Every reachable node is labelled with its distance (number of edges) from the start'), side: sideList(tr('Queue'), []) });
      return frames;
    },
    dfs(g, start) {
      const adj = adjacency(g.nodes, g.edges, g.directed);
      const frames = [{ caption: tt('dfsStart', { s: start }, `Depth-first search from <b>${start}</b>: go as deep as possible, then backtrack`), side: sideList(tr('Stack (call stack)'), []) }];
      const seen = new Set(), stack = [];
      let order = 0;
      const visit = (u, viaKey) => {
        seen.add(u); stack.push(u);
        const f = { nodes: { [u]: { cls: 'current', badge: '#' + (++order) } }, edges: {}, caption: tt('dfsVisit', { u }, `Visit <b>${u}</b>`), side: sideList(tr('Stack (call stack)'), stack.slice().reverse()) };
        if (viaKey) f.edges[viaKey] = 'tree';
        frames.push(f);
        for (const { to, key } of adj[u]) {
          if (!seen.has(to)) { frames.push({ nodes: { [u]: { cls: 'frontier' } }, caption: tt('dfsDeeper', { u, to }, `From ${u}, go deeper to unvisited ${to}`), side: sideList(tr('Stack (call stack)'), stack.slice().reverse()) }); visit(to, key); frames.push({ nodes: { [u]: { cls: 'current' } }, caption: tt('dfsBack', { u }, `Back at ${u}`), side: sideList(tr('Stack (call stack)'), stack.slice().reverse()) }); }
        }
        stack.pop();
        frames.push({ nodes: { [u]: { cls: 'visited' } }, caption: tt('dfsBacktrack', { u }, `${u} has no unvisited neighbours: backtrack`), side: sideList(tr('Stack (call stack)'), stack.slice().reverse()) });
      };
      visit(start, null);
      frames.push({ caption: tt('dfsEnd', {}, 'Done. Highlighted edges form the DFS tree') });
      return frames;
    },
    dijkstra(g, start) {
      const adj = adjacency(g.nodes, g.edges, g.directed);
      const dist = {}, done = new Set();
      g.nodes.forEach((n) => { dist[n.id] = Infinity; });
      dist[start] = 0;
      const lbl = (id) => (dist[id] === Infinity ? '∞' : String(dist[id]));
      const all = {};
      g.nodes.forEach((n) => { all[n.id] = { sub: lbl(n.id) }; });
      const table = () => sideTable([tr('node'), tr('dist')], g.nodes.map((n) => [n.id + (done.has(n.id) ? ' ✓' : ''), lbl(n.id)]));
      const frames = [{ nodes: all, caption: tt('djStart', { s: start }, `Dijkstra from <b>${start}</b>: every distance starts at ∞ except the start (0)`), side: table() }];
      while (done.size < g.nodes.length) {
        let u = null;
        for (const n of g.nodes) if (!done.has(n.id) && (u == null || dist[n.id] < dist[u])) u = n.id;
        if (u == null || dist[u] === Infinity) break;
        frames.push({ nodes: { [u]: { cls: 'current' } }, caption: tt('djPick', { u, d: lbl(u) }, `Pick the unfinished node with the smallest distance: <b>${u}</b> (${lbl(u)}). Its distance is now final.`), side: table() });
        done.add(u);
        for (const { to, w, key } of adj[u]) {
          if (done.has(to)) continue;
          const nd = dist[u] + w;
          if (nd < dist[to]) {
            const old = lbl(to);
            dist[to] = nd;
            frames.push({ nodes: { [to]: { cls: 'frontier', sub: lbl(to) } }, edges: { [key]: 'active' }, caption: tt('djUpdate', { u, to, du: lbl(u), w, nd, old }, `Relax ${u}→${to}: ${lbl(u)} + ${w} = ${nd} < ${old}, so update`), side: table() });
            frames.push({ edges: { [key]: '' } });
          } else {
            frames.push({ edges: { [key]: 'active' }, caption: tt('djKeep', { u, to, du: lbl(u), w, nd, dt: lbl(to) }, `Relax ${u}→${to}: ${lbl(u)} + ${w} = ${nd} ≥ ${lbl(to)}, so no change`), side: table() });
            frames.push({ edges: { [key]: '' } });
          }
        }
        frames.push({ nodes: { [u]: { cls: 'visited' } }, side: table() });
      }
      frames.push({ caption: tt('djEnd', {}, 'Done. Each label is the length of the shortest path from the start'), side: table() });
      return frames;
    },
  };
  function sideList(title, items) {
    return `<div class="side-title">${esc(title)}</div><div class="side-list">${items.length ? items.map((x) => `<span>${esc(x)}</span>`).join('') : `<em>${tr('empty')}</em>`}</div>`;
  }
  function sideTable(head, rows) {
    return `<table class="side-table"><tr>${head.map((x) => `<th>${esc(x)}</th>`).join('')}</tr>${rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table>`;
  }
  Viz.util.sideList = sideList;
  Viz.util.sideTable = sideTable;

  // ---------------------------------------------------------------- sequence diagram
  Viz.sequence = function (el, o = {}) {
    const opts = Object.assign({ width: 960, rowHeight: 40, top: 64, interval: 1100 }, o);
    const actors = opts.actors;
    const steps = opts.steps;
    const col = {};
    const margin = 90;
    actors.forEach((a, k) => { col[a.id] = actors.length === 1 ? opts.width / 2 : margin + (k * (opts.width - 2 * margin)) / (actors.length - 1); });
    const height = opts.top + (steps.length + 1) * opts.rowHeight;
    let stepEls = [];
    const frames = [{ caption: opts.intro || '' }].concat(steps.map((st) => ({ caption: st.caption != null ? st.caption : '' })));
    return new Stepper(el, Object.assign({}, opts, {
      frames,
      stageClass: 'seq-stage',
      init(stage) {
        const svg = s('svg', { viewBox: `0 0 ${opts.width} ${height}`, class: 'seq-svg' });
        for (const a of actors) {
          const x = col[a.id];
          svg.append(s('line', { class: 'lifeline', x1: x, y1: 44, x2: x, y2: height - 6 }));
          const g = s('g', { class: 'actor ' + (a.cls || ''), transform: `translate(${x},22)` });
          g.append(s('rect', { x: -70, y: -18, width: 140, height: 36, rx: 8 }));
          const t = s('text', { 'text-anchor': 'middle', y: 6 }); t.textContent = a.label || a.id; g.append(t);
          svg.append(g);
        }
        steps.forEach((st, k) => {
          const y = opts.top + (k + 0.5) * opts.rowHeight;
          const g = s('g', { class: 'msg ' + (st.cls || '') + (st.dashed ? ' dashed' : '') });
          if (st.note != null) {
            const over = [].concat(st.over || actors[0].id);
            const xs = over.map((id) => col[id]);
            const x1 = Math.min(...xs) - 80, x2 = Math.max(...xs) + 80;
            g.classList.add('note');
            g.append(s('rect', { x: x1, y: y - 15, width: x2 - x1, height: 30, rx: 6 }));
            const t = s('text', { x: (x1 + x2) / 2, y: y + 5, 'text-anchor': 'middle' }); t.textContent = st.note; g.append(t);
          } else if (st.from === st.to) {
            const x = col[st.from];
            g.append(s('path', { class: 'msg-line', d: `M${x},${y - 10} h40 v20 h-34` }));
            g.append(s('polygon', { class: 'arrowhead', points: `${x + 2},${y + 10} ${x + 12},${y + 5} ${x + 12},${y + 15}` }));
            const t = s('text', { x: x + 48, y: y + 4 }); t.textContent = st.label || ''; g.append(t);
          } else {
            const x1 = col[st.from], x2f = col[st.to];
            const x2 = st.lost ? x1 + (x2f - x1) * 0.6 : x2f;
            const dir = Math.sign(x2f - x1);
            const tip = x2 - dir * 3;
            const line = s('line', { class: 'msg-line', x1: x1 + dir * 3, y1: y, x2: tip - dir * 10, y2: y });
            g.append(line);
            if (st.lost) { const t = s('text', { class: 'msg-x', x: x2, y: y + 7, 'text-anchor': 'middle' }); t.textContent = '✕'; g.append(t); }
            else g.append(s('polygon', { class: 'arrowhead', points: `${tip},${y} ${tip - dir * 12},${y - 6} ${tip - dir * 12},${y + 6}` }));
            const t = s('text', { class: 'msg-label', x: (x1 + x2) / 2, y: y - 8, 'text-anchor': 'middle' }); t.textContent = st.label || ''; g.append(t);
          }
          if (st.time) { const t = s('text', { class: 'msg-time', x: 8, y: y + 4 }); t.textContent = st.time; g.append(t); }
          svg.append(g);
          stepEls.push(g);
        });
        stage.append(svg);
      },
      render(f, i, stage, prev) {
        stepEls.forEach((g, k) => {
          const visible = k < i;
          g.classList.toggle('shown', visible);
          g.classList.toggle('latest', k === i - 1);
          g.classList.toggle('anim', k === i - 1 && prev === i - 1);
        });
      },
    }));
  };

  // ---------------------------------------------------------------- cells
  Viz.cells = function (el, o = {}) {
    const opts = Object.assign({ interval: 1000 }, o);
    return new Stepper(el, Object.assign({}, opts, {
      stageClass: 'cells-stage',
      render(f, i) {
        const prevF = i > 0 ? this.frames[i - 1] : null;
        const stage = this.stage;
        stage.innerHTML = '';
        if (f.html) stage.append(h('div', { class: 'cells-html', html: f.html }));
        (f.rows || []).forEach((row, r) => {
          const prow = prevF && prevF.rows && prevF.rows[r];
          const rowEl = h('div', { class: 'cells-row ' + (row.cls || '') });
          if (row.label != null || opts.labels) rowEl.append(h('div', { class: 'cells-label', html: row.label != null ? String(row.label) : '' }));
          const wrap = h('div', { class: 'cells-wrap' });
          if ((row.cells || []).some((c) => c != null && typeof c === 'object' && c.w)) wrap.style.flex = '1 1 0';
          (row.cells || []).forEach((c, k) => {
            const cell = c != null && typeof c === 'object' ? c : { v: c };
            const pc = prow && prow.cells && prow.cells[k];
            const pv = pc != null && typeof pc === 'object' ? pc.v : pc;
            const changed = prevF && (pv !== cell.v);
            const ce = h('div', { class: `cell ${cell.cls || ''} ${changed ? 'chg' : ''} ${cell.v == null || cell.v === '' ? 'empty' : ''}` });
            if (cell.w) ce.style.flex = `${cell.w} 0 0`;
            if (opts.cellWidth && !cell.w) ce.style.width = opts.cellWidth + 'px';
            if (cell.top != null) ce.append(h('div', { class: 'cell-top', text: cell.top }));
            ce.append(h('div', { class: 'cell-v', html: cell.v == null ? '' : String(cell.v) }));
            if (cell.sub != null) ce.append(h('div', { class: 'cell-sub', text: cell.sub }));
            wrap.append(ce);
          });
          rowEl.append(wrap);
          if (row.note != null) rowEl.append(h('div', { class: 'cells-note', html: row.note }));
          stage.append(rowEl);
          const ptrs = (f.pointers || []).filter((p) => (p.row || 0) === r);
          if (ptrs.length) {
            const pr = h('div', { class: 'cells-row ptr-row' });
            if (row.label != null || opts.labels) pr.append(h('div', { class: 'cells-label' }));
            const pw = h('div', { class: 'cells-wrap ptrs' });
            if ((row.cells || []).some((c) => c != null && typeof c === 'object' && c.w)) pw.style.flex = '1 1 0';
            (row.cells || []).forEach((c, k) => {
              const cell = c != null && typeof c === 'object' ? c : { v: c };
              const here = ptrs.filter((p) => p.col === k);
              const pe = h('div', { class: 'ptr' }, ...here.map((p) => h('div', { class: 'ptr-tag ' + (p.cls || ''), html: '▲<br>' + esc(p.label) })));
              if (cell.w) pe.style.flex = `${cell.w} 0 0`;
              if (opts.cellWidth && !cell.w) pe.style.width = opts.cellWidth + 'px';
              pw.append(pe);
            });
            pr.append(pw);
            stage.append(pr);
            const cellEls = wrap.children, ptrEls = pw.children;
            requestAnimationFrame(() => {
              for (let k = 0; k < ptrEls.length && k < cellEls.length; k++) {
                ptrEls[k].style.flex = 'none';
                ptrEls[k].style.minWidth = '0';
                ptrEls[k].style.width = cellEls[k].getBoundingClientRect().width / (Reveal && Reveal.getScale ? Reveal.getScale() : 1) + 'px';
              }
            });
          }
        });
      },
    }));
  };

  // ---------------------------------------------------------------- plot
  Viz.plot = function (el, o = {}) {
    const opts = Object.assign({ width: 900, height: 400, x: [0, 100], y: [0, 100], logX: false, logY: false, mode: 'reveal', samples: 240, interval: 1200, sweepSteps: 40 }, o);
    const P = { l: 80, r: 24, t: 20, b: 54 };
    const W = opts.width - P.l - P.r, H = opts.height - P.t - P.b;
    const tx = (v) => {
      const [a, b] = opts.x;
      return P.l + (opts.logX ? (Math.log10(Math.max(v, 1e-12)) - Math.log10(a)) / (Math.log10(b) - Math.log10(a)) : (v - a) / (b - a)) * W;
    };
    const ty = (v) => {
      const [a, b] = opts.y;
      const u = opts.logY ? (Math.log10(Math.max(v, 1e-12)) - Math.log10(a)) / (Math.log10(b) - Math.log10(a)) : (v - a) / (b - a);
      return P.t + H - u * H;
    };
    const xsample = (k, n) => {
      const [a, b] = opts.x;
      return opts.logX ? Math.pow(10, Math.log10(a) + ((Math.log10(b) - Math.log10(a)) * k) / n) : a + ((b - a) * k) / n;
    };
    const series = opts.series;
    let paths = [], cursor, readout, legendItems = [];
    let frames;
    if (opts.frames) frames = opts.frames;
    else if (opts.mode === 'sweep') frames = range(0, opts.sweepSteps + 1).map((k) => ({ sweep: xsample(k, opts.sweepSteps) }));
    else frames = series.map((_, k) => ({ show: k + 1, caption: series[k].caption }));
    function pathFor(sr, xmax) {
      if (sr.points) {
        return sr.points.filter((p) => xmax == null || p[0] <= xmax).map((p, k) => `${k ? 'L' : 'M'}${tx(p[0]).toFixed(1)},${ty(p[1]).toFixed(1)}`).join('');
      }
      let d = '', pen = false;
      for (let k = 0; k <= opts.samples; k++) {
        const x = xsample(k, opts.samples);
        if (xmax != null && x > xmax) break;
        const y = sr.f(x);
        if (!isFinite(y) || y > opts.y[1] * 50) { pen = false; continue; }
        d += `${pen ? 'L' : 'M'}${tx(x).toFixed(1)},${ty(Math.max(y, opts.logY ? opts.y[0] : -Infinity)).toFixed(1)}`;
        pen = true;
      }
      return d;
    }
    const caption = opts.caption || (opts.sweepCaption ? (f) => (f && f.sweep != null ? opts.sweepCaption(f.sweep) : '') : undefined);
    return new Stepper(el, Object.assign({}, opts, {
      caption,
      frames,
      stageClass: 'plot-stage',
      init(stage) {
        const svg = s('svg', { viewBox: `0 0 ${opts.width} ${opts.height}`, class: 'plot-svg' });
        const clipId = 'clip' + Math.random().toString(36).slice(2);
        const defs = s('defs'); const cp = s('clipPath', { id: clipId }); cp.append(s('rect', { x: P.l, y: P.t, width: W, height: H })); defs.append(cp); svg.append(defs);
        const ticks = (lo, hi, log) => {
          if (log) { const out = []; for (let e = Math.ceil(Math.log10(lo)); e <= Math.floor(Math.log10(hi)); e++) out.push(Math.pow(10, e)); return out; }
          const step = Math.pow(10, Math.floor(Math.log10((hi - lo) / 4 || 1)));
          const mult = [1, 2, 5, 10].find((m) => (hi - lo) / (step * m) <= 6) || 10;
          const st = step * mult, out = [];
          for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(+v.toPrecision(12));
          return out;
        };
        const axis = s('g', { class: 'plot-axis' });
        for (const v of ticks(opts.x[0], opts.x[1], opts.logX)) {
          axis.append(s('line', { class: 'grid', x1: tx(v), y1: P.t, x2: tx(v), y2: P.t + H }));
          const t = s('text', { x: tx(v), y: P.t + H + 20, 'text-anchor': 'middle' }); t.textContent = fmtNum(v); axis.append(t);
        }
        for (const v of ticks(opts.y[0], opts.y[1], opts.logY)) {
          axis.append(s('line', { class: 'grid', x1: P.l, y1: ty(v), x2: P.l + W, y2: ty(v) }));
          const t = s('text', { x: P.l - 8, y: ty(v) + 5, 'text-anchor': 'end' }); t.textContent = fmtNum(v); axis.append(t);
        }
        axis.append(s('line', { class: 'axis', x1: P.l, y1: P.t + H, x2: P.l + W, y2: P.t + H }));
        axis.append(s('line', { class: 'axis', x1: P.l, y1: P.t, x2: P.l, y2: P.t + H }));
        if (opts.xlabel) { const t = s('text', { class: 'plot-label', x: P.l + W / 2, y: opts.height - 8, 'text-anchor': 'middle' }); t.textContent = opts.xlabel; axis.append(t); }
        if (opts.ylabel) { const t = s('text', { class: 'plot-label', x: 18, y: P.t + H / 2, 'text-anchor': 'middle', transform: `rotate(-90 18 ${P.t + H / 2})` }); t.textContent = opts.ylabel; axis.append(t); }
        svg.append(axis);
        const lines = s('g', { 'clip-path': `url(#${clipId})` });
        paths = series.map((sr, k) => { const p = s('path', { class: `plot-line c${sr.color != null ? sr.color : k} ${sr.dashed ? 'dashed' : ''}`, d: pathFor(sr) }); lines.append(p); return p; });
        cursor = s('line', { class: 'plot-cursor', y1: P.t, y2: P.t + H });
        lines.append(cursor);
        svg.append(lines);
        const legend = h('div', { class: 'plot-legend' });
        legendItems = series.map((sr, k) => { const it = h('span', { class: `plot-key c${sr.color != null ? sr.color : k}` }, h('i'), h('span', { html: sr.label }), h('b')); legend.append(it); return it; });
        stage.append(svg, legend);
      },
      render(f, i, stage, prev) {
        if (f.sweep != null) {
          series.forEach((sr, k) => { paths[k].setAttribute('d', pathFor(sr, f.sweep)); paths[k].classList.remove('hidden'); });
          cursor.setAttribute('x1', tx(f.sweep)); cursor.setAttribute('x2', tx(f.sweep)); cursor.style.display = '';
          legendItems.forEach((it, k) => {
            const sr = series[k];
            let v = sr.f ? sr.f(f.sweep) : null;
            it.querySelector('b').textContent = v == null ? '' : ' = ' + fmtNum(v);
            it.classList.remove('hidden');
          });
          return;
        }
        cursor.style.display = 'none';
        const show = f.show != null ? f.show : series.length;
        paths.forEach((p, k) => {
          const vis = k < show;
          p.classList.toggle('hidden', !vis);
          legendItems[k].classList.toggle('hidden', !vis);
          if (vis && k === show - 1 && prev === i - 1) {
            const L = p.getTotalLength ? p.getTotalLength() : 1000;
            p.style.transition = 'none'; p.style.strokeDasharray = L; p.style.strokeDashoffset = L;
            p.getBoundingClientRect();
            p.style.transition = `stroke-dashoffset ${Math.max(300, (this.opts.interval / this.speed) * 0.85)}ms ease-out`;
            p.style.strokeDashoffset = 0;
          } else { p.style.transition = 'none'; p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; }
        });
      },
    }));
  };

  // ---------------------------------------------------------------- terminal
  Viz.terminal = function (el, o = {}) {
    const opts = Object.assign({ prompt: '$', title: 'terminal', interval: 1600, typing: true }, o);
    const frames = [{ caption: opts.intro || '' }].concat(opts.steps.map((st) => ({ caption: st.caption != null ? st.caption : '', hold: st.hold })));
    let body, typingTimer;
    return new Stepper(el, Object.assign({}, opts, {
      title: opts.heading,
      frames,
      stageClass: 'term-stage',
      init(stage) {
        const win = h('div', { class: 'term' }, h('div', { class: 'term-bar' }, h('i'), h('i'), h('i'), h('span', { text: opts.title })));
        body = h('pre', { class: 'term-body' });
        win.append(body);
        stage.append(win);
      },
      render(f, i, stage, prev) {
        clearInterval(typingTimer);
        body.innerHTML = '';
        const outEl = (st) => h('div', { class: 'term-out ' + (st.cls || ''), html: st.outHtml != null ? st.outHtml : esc(st.out || '') });
        opts.steps.slice(0, i).forEach((st, k) => {
          const animate = opts.typing && k === i - 1 && prev === i - 1 && st.cmd;
          if (st.comment) body.append(h('div', { class: 'term-comment', text: '# ' + st.comment }));
          if (st.cmd != null) {
            const line = h('div', { class: 'term-cmd' }, h('span', { class: 'term-prompt', text: (st.prompt || opts.prompt) + ' ' }));
            const cmdSpan = h('span', { text: animate ? '' : st.cmd });
            line.append(cmdSpan);
            body.append(line);
            if (animate) {
              const out = outEl(st); out.style.visibility = 'hidden'; body.append(out);
              let c = 0;
              const per = Math.max(8, Math.min(45, ((this.opts.interval / this.speed) * 0.5) / Math.max(1, st.cmd.length)));
              typingTimer = setInterval(() => {
                c++; cmdSpan.textContent = st.cmd.slice(0, c);
                if (c >= st.cmd.length) { clearInterval(typingTimer); out.style.visibility = 'visible'; body.scrollTop = body.scrollHeight; }
              }, per);
              return;
            }
          }
          if (st.out != null || st.outHtml != null) body.append(outEl(st));
        });
        body.scrollTop = body.scrollHeight;
      },
    }));
  };

  // ---------------------------------------------------------------- generic
  Viz.frames = function (el, o = {}) {
    return new Stepper(el, Object.assign({ interval: 1500 }, o, {
      stageClass: 'frames-stage',
      render(f) { this.stage.innerHTML = ''; this.stage.append(h('div', { class: 'viz-frame', html: f.html || '' })); },
    }));
  };
  Viz.custom = function (el, o = {}) { return new Stepper(el, o); };

  // ---------------------------------------------------------------- declarative init
  // <div data-viz="bars" data-opts='{"algorithm":"merge","n":20}'></div>
  Viz.autoInit = function (root = document) {
    root.querySelectorAll('[data-viz]').forEach((el) => {
      if (el.__viz) return;
      const kind = el.getAttribute('data-viz');
      let o = {};
      try { o = JSON.parse(el.getAttribute('data-opts') || '{}'); } catch (e) { console.error('Viz: bad data-opts JSON on', el, e); }
      if (!Viz[kind]) { console.error('Viz: unknown component', kind); return; }
      el.__viz = Viz[kind](el, o);
    });
  };

  window.Viz = Viz;
})();
