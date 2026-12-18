/* Interactive world trade figures. Needs d3 v7 and topojson-client v3 loaded first.
 * Mounts into <div id="trade-viz" data-base="/codes/world_trade/web/data/">.
 * Figure 1: world map, arrows = directed goods flows, width linear in value.
 * Figure 2: sector breakdown of the clicked flow over time.
 * Figure 3: partner breakdown of the clicked country over time.
 */
(function () {
  "use strict";
  const root = document.getElementById("trade-viz");
  if (!root) return;
  const BASE = root.dataset.base || "/codes/world_trade/web/data/";
  const WORLD_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json";
  const SLOTS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
  const REST = "#b4b4b4";
  const W = 880, H = 450;          // map viewBox
  const MAX_W = 18, MIN_W = 0.7;   // arrow widths in px

  root.classList.add("tv-root");
  root.innerHTML = `
    <div class="tv-controls">
      <button class="tv-play" aria-label="Play">&#9654;</button>
      <span class="tv-year"></span>
      <input class="tv-slider" type="range" aria-label="Year">
      <label>Show <select class="tv-top">
        <option value="50">50</option><option value="100" selected>100</option><option value="200">200</option>
      </select> largest flows</label>
      <label>Country <select class="tv-country"><option value="">World view</option></select></label>
    </div>
    <div class="tv-map"><div class="tv-zoom">
      <button data-z="in" aria-label="Zoom in">+</button><button data-z="out" aria-label="Zoom out">&minus;</button>
      <button data-z="eu">Europe</button><button data-z="as">East Asia</button><button data-z="reset">Whole world</button></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="World map of trade flows"></svg></div>
    <div class="tv-status tv-muted" style="margin-top:4px"></div>
    <div class="tv-panels">
      <div class="tv-panel tv-pair"><h4>Figure 2. What the flow is made of</h4>
        <p class="tv-sub"></p><div class="tv-seg tv-pair-mode"></div><div class="tv-legend"></div><svg></svg>
        <details class="tv-table"><summary>Show table</summary><div class="wrap"></div></details></div>
      <div class="tv-panel tv-ctry"><h4>Figure 3. Who the country trades with</h4>
        <p class="tv-sub"></p>
        <div class="tv-legend"></div><svg></svg>
        <details class="tv-table"><summary>Show table</summary><div class="wrap"></div></details></div>
    </div>
    <div class="tv-tip"></div>`;
  const $ = (s) => root.querySelector(s);
  const tip = $(".tv-tip");

  // ---------- formatting
  function money(m) { // m = millions USD
    const a = Math.abs(m);
    if (a >= 1e6) return "$" + (m / 1e6).toFixed(2) + " trn";
    if (a >= 1e4) return "$" + Math.round(m / 1e3) + " bn";
    if (a >= 1e3) return "$" + (m / 1e3).toFixed(1) + " bn";
    if (a >= 10) return "$" + Math.round(m) + " m";
    return "$" + m.toFixed(1) + " m";
  }
  const pct = (x) => (100 * x).toFixed(x < 0.1 ? 1 : 0) + "%";
  function showTip(html, ev) {
    tip.innerHTML = html; tip.style.display = "block";
    const r = root.getBoundingClientRect();
    let x = ev.clientX - r.left + 14, y = ev.clientY - r.top + 14;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    if (x + tw > r.width) x = ev.clientX - r.left - tw - 14;
    if (y + th > r.height) y = ev.clientY - r.top - th - 14;
    tip.style.left = Math.max(0, x) + "px"; tip.style.top = Math.max(0, y) + "px";
  }
  const hideTip = () => { tip.style.display = "none"; };

  function segmented(el, options, value, onChange) {
    el.innerHTML = "";
    options.forEach(([v, label]) => {
      const b = document.createElement("button");
      b.textContent = label; b.className = v === value ? "on" : "";
      b.setAttribute("aria-pressed", v === value);
      b.onclick = () => { el.querySelectorAll("button").forEach((x) => { x.className = ""; x.setAttribute("aria-pressed", false); });
        b.className = "on"; b.setAttribute("aria-pressed", true); onChange(v); };
      el.appendChild(b);
    });
  }

  // ---------- state
  const state = { yi: 0, top: 100, country: null, panelCountry: null, pair: null, playing: null,
                  pairMode: "value" };
  let meta, flowsByYear, world, proj, path, gFlows, gNodes, gLand, globalMax, zoom, mapSvg;
  let zt = d3.zoomIdentity, last = null, maxTotal = 1;
  const cache = {};
  const loadCountry = (i) => cache[i] || (cache[i] = d3.json(BASE + "country/" + meta.countries[i].iso3 + ".json"));
  const name = (i) => meta.countries[i].name;

  Promise.all([d3.json(BASE + "meta.json"), d3.json(BASE + "flows.json"), d3.json(WORLD_URL)])
    .then(([m, f, w]) => { meta = m; flowsByYear = f; world = w; init(); })
    .catch((e) => { $(".tv-status").textContent = "Could not load the data: " + e; });

  function init() {
    const years = meta.years;
    state.yi = years.length - 1;
    globalMax = d3.max(Object.values(flowsByYear), (fl) => d3.max(fl, (d) => d[2]));
    meta.n3ToIdx = {};
    meta.countries.forEach((c, i) => { if (c.n3) meta.n3ToIdx[c.n3] = i; c.xy = null; });

    const slider = $(".tv-slider");
    slider.min = 0; slider.max = years.length - 1; slider.value = state.yi;
    slider.oninput = () => { stop(); setYear(+slider.value); };
    $(".tv-top").onchange = (e) => { state.top = +e.target.value; drawFlows(); };
    $(".tv-play").onclick = () => (state.playing ? stop() : play());

    const sel = $(".tv-country");
    meta.countries.map((c, i) => [c.name, i]).filter(([, i]) => d3.max(meta.countries[i].ex) > 0)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .forEach(([n, i]) => { const o = document.createElement("option"); o.value = i; o.textContent = n; sel.appendChild(o); });
    sel.onchange = () => (sel.value === "" ? selectCountry(null) : selectCountry(+sel.value));

    segmented($(".tv-pair-mode"), [["value", "US$"], ["share", "Share"]], state.pairMode, (v) => { state.pairMode = v; drawPair(); });
    maxTotal = d3.max(meta.countries, (c) => d3.max(c.ex, (v, t) => v + c.im[t]));

    // map
    const svg = d3.select($(".tv-map svg"));
    const land = topojson.feature(world, world.objects.countries);
    land.features = land.features.filter((f) => f.id !== "010"); // drop Antarctica
    proj = d3.geoNaturalEarth1().fitExtent([[6, 6], [W - 6, H - 40]], land);
    path = d3.geoPath(proj);
    meta.countries.forEach((c) => { c.p0 = c.lon !== null ? proj([c.lon, c.lat]) : null; c.xy = c.p0; });
    mapSvg = svg;
    svg.append("rect").attr("width", W).attr("height", H).attr("fill", "#fff")
      .on("click", () => { if (state.country !== null) selectCountry(null); });
    gLand = svg.append("g");
    gLand.selectAll("path").data(land.features).join("path").attr("class", "tv-land").attr("d", path)
      .on("mousemove", (ev, f) => { const i = meta.n3ToIdx[f.id]; if (i !== undefined) countryTip(i, ev); })
      .on("mouseleave", hideTip)
      .on("click", (ev, f) => { const i = meta.n3ToIdx[f.id]; if (i !== undefined) { ev.stopPropagation(); selectCountry(i); } });
    gFlows = svg.append("g").attr("class", "tv-flows");
    gNodes = svg.append("g");
    svg.append("rect").attr("x", 0).attr("y", H - 46).attr("width", W).attr("height", 46).attr("fill", "#fff").attr("opacity", 0.85);
    svg.append("g").attr("class", "tv-wlegend").attr("transform", `translate(16,${H - 22})`);

    // zoom: land scales with the transform; arrows, dots and labels are redrawn in screen space
    zoom = d3.zoom().scaleExtent([1, 8]).translateExtent([[0, 0], [W, H]])
      .filter((ev) => (ev.type === "wheel" ? ev.ctrlKey || ev.metaKey : !ev.button))
      .on("zoom", (ev) => {
        zt = ev.transform;
        gLand.attr("transform", zt);
        meta.countries.forEach((c) => { c.xy = c.p0 ? zt.apply(c.p0) : null; });
        if (last) renderFlows();
      });
    svg.call(zoom).on("dblclick.zoom", null);
    const boxTo = (lon0, lat0, lon1, lat1) => {
      const [x0, y0] = proj([lon0, lat1]), [x1, y1] = proj([lon1, lat0]);
      const k = Math.min(8, 0.95 / Math.max((x1 - x0) / W, (y1 - y0) / (H - 40)));
      return d3.zoomIdentity.translate(W / 2, (H - 40) / 2).scale(k).translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    };
    root.querySelectorAll(".tv-zoom button").forEach((b) => b.onclick = () => {
      const t = svg.transition().duration(500), z = b.dataset.z;
      if (z === "in") svg.transition().duration(300).call(zoom.scaleBy, 1.6);
      else if (z === "out") svg.transition().duration(300).call(zoom.scaleBy, 1 / 1.6);
      else if (z === "eu") t.call(zoom.transform, boxTo(-11, 35, 32, 61));
      else if (z === "as") t.call(zoom.transform, boxTo(95, -10, 145, 45));
      else t.call(zoom.transform, d3.zoomIdentity);
    });

    // default selection: the largest flow of the latest year and its exporter
    const top = flowsByYear[years[state.yi]][0];
    state.pair = [top[0], top[1]];
    state.panelCountry = top[0];
    setYear(state.yi);
  }

  function setYear(yi) {
    state.yi = yi;
    $(".tv-year").textContent = meta.years[yi];
    $(".tv-slider").value = yi;
    drawFlows(); drawPair(); drawCountry();
  }
  function play() {
    $(".tv-play").innerHTML = "&#10074;&#10074;"; $(".tv-play").setAttribute("aria-label", "Pause");
    if (state.yi === meta.years.length - 1) setYear(0);
    state.playing = setInterval(() => {
      if (state.yi >= meta.years.length - 1) return stop();
      setYear(state.yi + 1);
    }, 700);
  }
  function stop() {
    if (state.playing) clearInterval(state.playing);
    state.playing = null;
    $(".tv-play").innerHTML = "&#9654;"; $(".tv-play").setAttribute("aria-label", "Play");
  }

  // ---------- arrows
  function arrowGeom(a, b, w) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dist = Math.hypot(dx, dy) || 1;
    const bend = 0.16 * dist;
    const c = [(a[0] + b[0]) / 2 - (dy / dist) * bend, (a[1] + b[1]) / 2 + (dx / dist) * bend]; // bends right of travel
    const hl = Math.min(Math.max(6, w * 1.5), dist * 0.4), hw = Math.max(3.2, w * 0.95);
    let ux = b[0] - c[0], uy = b[1] - c[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
    const tip = [b[0] - ux * 4, b[1] - uy * 4];                 // stop short of the node dot
    const base = [tip[0] - ux * hl, tip[1] - uy * hl];
    const px = -uy, py = ux;
    const f = (p) => p[0].toFixed(1) + "," + p[1].toFixed(1);
    const start = [a[0] + (c[0] - a[0]) / Math.hypot(c[0] - a[0], c[1] - a[1]) * 4,
                   a[1] + (c[1] - a[1]) / Math.hypot(c[0] - a[0], c[1] - a[1]) * 4];
    return {
      line: `M${f(start)}Q${f(c)} ${f(base)}`,
      head: `M${f(tip)}L${f([base[0] + px * hw, base[1] + py * hw])}L${f([base[0] - px * hw, base[1] - py * hw])}Z`,
    };
  }

  function currentFlows() {
    const y = meta.years[state.yi];
    if (state.country === null) {
      return Promise.resolve({ flows: flowsByYear[y].slice(0, state.top).map((d) => ({ e: d[0], m: d[1], v: d[2], color: SLOTS[0] })),
                               max: globalMax });
    }
    const i = state.country;
    return loadCountry(i).then((doc) => {
      const out = [];
      let max = 0;
      doc.partners.forEach((p, k) => {
        const color = SLOTS[k];
        max = Math.max(max, d3.max(doc.ex[k]), d3.max(doc.im[k]));
        if (meta.countries[p].xy === null) return;
        if (doc.ex[k][state.yi] > 0) out.push({ e: i, m: p, v: doc.ex[k][state.yi], color });
        if (doc.im[k][state.yi] > 0) out.push({ e: p, m: i, v: doc.im[k][state.yi], color });
      });
      return { flows: out, max };
    });
  }

  let flowToken = 0;
  function drawFlows() {
    const token = ++flowToken;
    currentFlows().then((res) => {
      if (token !== flowToken) return;
      last = res;
      renderFlows();
    });
  }

  function renderFlows() {
    const { flows, max } = last;
    {
      const ok = flows.filter((d) => meta.countries[d.e].xy && meta.countries[d.m].xy);
      ok.sort((a, b) => b.v - a.v);                     // big first, so thin arrows stay on top and clickable
      const wOf = (v) => Math.max(MIN_W, (v / max) * MAX_W);
      const key = (d) => d.e + "-" + d.m;
      const g = gFlows.selectAll("g.tv-flow").data(ok, key).join((enter) => {
        const n = enter.append("g").attr("class", "tv-flow");
        n.append("path").attr("class", "shape line").attr("fill", "none");
        n.append("path").attr("class", "shape head");
        n.append("path").attr("class", "hit");
        return n;
      });
      g.order();
      g.classed("active", (d) => state.pair && d.e === state.pair[0] && d.m === state.pair[1]);
      g.each(function (d) {
        const w = wOf(d.v), geo = arrowGeom(meta.countries[d.e].xy, meta.countries[d.m].xy, w);
        const s = d3.select(this);
        s.select(".line").attr("d", geo.line).attr("stroke", d.color).attr("stroke-width", w);
        s.select(".head").attr("d", geo.head).attr("fill", d.color);
        s.select(".hit").attr("d", geo.line).attr("stroke-width", Math.max(w + 6, 10));
      });
      g.on("mouseenter", function () { gFlows.classed("hovering", true); d3.select(this).classed("hover", true); })
       .on("mousemove", (ev, d) => flowTip(d, ev))
       .on("mouseleave", function () { gFlows.classed("hovering", false); d3.select(this).classed("hover", false); hideTip(); })
       .on("click", (ev, d) => { ev.stopPropagation(); state.pair = [d.e, d.m]; gFlows.selectAll("g.tv-flow").classed("active", (x) => x.e === d.e && x.m === d.m); drawPair(); });

      // nodes at every endpoint
      const ids = Array.from(new Set(ok.flatMap((d) => [d.e, d.m])));
      if (state.country !== null && !ids.includes(state.country) && meta.countries[state.country].xy) ids.push(state.country);
      // label the biggest traders first, skipping any label that would overlap one already placed or leave the map
      const placed = [], labelled = new Set();
      const ranked = d3.sort(ids, (i) => (i === state.country ? -Infinity : -(meta.countries[i].ex[state.yi] + meta.countries[i].im[state.yi])));
      for (const i of ranked.slice(0, state.country !== null ? 8 : 16)) {
        const [x, y] = meta.countries[i].xy, wd = meta.countries[i].name.length * 6.1 + 4;
        const b = [x + 4, y - 17, x + 4 + wd, y - 3];
        if (b[0] < 0 || b[2] > W || b[1] < 0 || b[3] > H - 46) continue;
        if (placed.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue;
        placed.push(b); labelled.add(i);
      }
      gNodes.selectAll("circle").data(ids, (i) => i).join("circle").attr("class", "tv-node")
        .classed("selected", (i) => i === state.country)
        .attr("cx", (i) => meta.countries[i].xy[0]).attr("cy", (i) => meta.countries[i].xy[1])
        .attr("r", (i) => (i === state.country ? 4.5 : 3))
        .on("mousemove", (ev, i) => countryTip(i, ev)).on("mouseleave", hideTip)
        .on("click", (ev, i) => { ev.stopPropagation(); selectCountry(i); });
      gNodes.selectAll("text").data(ids.filter((i) => labelled.has(i)), (i) => i).join("text").attr("class", "tv-node-label")
        .attr("x", (i) => meta.countries[i].xy[0] + 5).attr("y", (i) => meta.countries[i].xy[1] - 5)
        .text((i) => meta.countries[i].name);

      drawWidthLegend(max, wOf);
      const y = meta.years[state.yi];
      const tot = d3.sum(meta.world, (s) => s[state.yi]);
      const shown = d3.sum(ok, (d) => d.v);
      $(".tv-status").textContent = state.country === null
        ? `${y}: the ${ok.length} largest of all country-to-country flows carry ${money(shown)}, ${pct(shown / tot)} of world goods trade (${money(tot)}, all values in ${meta.base_year} dollars). Hover for values; click an arrow for Figure 2, a country for Figure 3 and its own map.`
        : `${y}: ${name(state.country)}'s flows with its 7 largest partners (colors match Figure 3). Arrow widths are rescaled to this country. Click empty sea or pick “World view” to go back.`;
    }
  }

  function drawWidthLegend(max, wOf) {
    const g = d3.select(root).select(".tv-wlegend");
    g.selectAll("*").remove();
    const nice = d3.ticks(0, max, 3).filter((v) => v > 0).slice(-3);
    let x = 0;
    g.append("text").attr("class", "tv-legend-text").attr("y", 4).text("Arrow width:");
    x = 78;
    nice.forEach((v) => {
      const w = wOf(v);
      g.append("line").attr("x1", x).attr("x2", x + 34).attr("y1", 0).attr("y2", 0)
        .attr("stroke", state.country === null ? SLOTS[0] : "#888").attr("stroke-width", w).attr("opacity", 0.62);
      g.append("text").attr("class", "tv-legend-text").attr("x", x + 40).attr("y", 4).text(money(v));
      x += 40 + money(v).length * 6.5 + 14;
    });
    g.append("text").attr("class", "tv-legend-text").attr("x", x).attr("y", 4)
      .text(state.country === null ? "(same scale in every year)" : "(scale fixed across years for this country)");
  }

  function flowTip(d, ev) {
    const e = meta.countries[d.e], yi = state.yi;
    showTip(`<b>${e.name} → ${name(d.m)}</b>, ${meta.years[yi]}<br>${money(d.v)}
      <span class="muted">· ${pct(d.v / e.ex[yi])} of ${e.name}'s exports, ${pct(d.v / meta.countries[d.m].im[yi])} of ${name(d.m)}'s imports</span>
      <br><span class="muted">Click for the sector breakdown</span>`, ev);
  }
  function countryTip(i, ev) {
    const c = meta.countries[i], yi = state.yi, tot = d3.sum(meta.world, (s) => s[yi]);
    showTip(`<b>${c.name}</b>, ${meta.years[yi]}<table>
      <tr><td>Exports</td><td class="n">${money(c.ex[yi])}</td><td class="muted">${pct(c.ex[yi] / tot)} of world</td></tr>
      <tr><td>Imports</td><td class="n">${money(c.im[yi])}</td><td class="muted">${pct(c.im[yi] / tot)} of world</td></tr></table>
      <span class="muted">Click for its partners</span>`, ev);
  }

  function selectCountry(i, keepPair) {
    state.country = i;
    if (i !== null) state.panelCountry = i;
    $(".tv-country").value = i === null ? "" : String(i);
    gLand.selectAll("path").classed("selected", (f) => i !== null && meta.n3ToIdx[f.id] === i);
    if (i === null) { drawFlows(); return; }
    loadCountry(i).then((doc) => {
      // point Figure 2 at this country's largest export flow unless told to keep it
      if (!keepPair && doc.partners.length) {
        let best = 0;
        doc.ex.slice(0, doc.partners.length).forEach((s, k) => { if (s[state.yi] > doc.ex[best][state.yi]) best = k; });
        state.pair = [i, doc.partners[best]];
        drawPair();
      }
      drawFlows(); drawCountry();
    });
  }

  // ---------- stacked area chart (Figures 2 and 3)
  function stacked(panel, series, mode, title) {
    const svgEl = panel.querySelector("svg");
    const w = 420, h = 250, m = { t: 8, r: 10, b: 24, l: mode === "share" ? 40 : 58 };
    const svg = d3.select(svgEl).attr("viewBox", `0 0 ${w} ${h}`);
    svg.selectAll("*").remove();
    const years = meta.years, n = years.length;
    const totals = d3.range(n).map((t) => d3.sum(series, (s) => s.values[t]));
    const val = (s, t) => (mode === "share" ? (totals[t] > 0 ? s.values[t] / totals[t] : 0) : s.values[t]);
    const stack = d3.range(n).map((t) => { let acc = 0; return series.map((s) => { const y0 = acc; acc += val(s, t); return [y0, acc]; }); });
    const x = d3.scaleLinear().domain([years[0], years[n - 1]]).range([m.l, w - m.r]);
    const ymax = mode === "share" ? 1 : d3.max(totals) || 1;
    const y = d3.scaleLinear().domain([0, ymax]).nice().range([h - m.b, m.t]);
    const yt = y.ticks(5);
    svg.append("g").attr("class", "tv-grid").selectAll("line").data(yt).join("line")
      .attr("x1", m.l).attr("x2", w - m.r).attr("y1", y).attr("y2", y);
    svg.append("g").attr("class", "tv-axis").attr("transform", `translate(0,${h - m.b})`)
      .call(d3.axisBottom(x).ticks(6).tickFormat(d3.format("d")).tickSizeOuter(0));
    svg.append("g").attr("class", "tv-axis").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).tickValues(yt).tickSize(0).tickPadding(6)
        .tickFormat(mode === "share" ? d3.format(".0%") : (v) => (v === 0 ? "0" : money(v))))
      .call((g) => g.select(".domain").remove());
    series.forEach((s, k) => {
      const area = d3.area().x((t) => x(years[t])).y0((t) => y(stack[t][k][0])).y1((t) => y(stack[t][k][1]));
      svg.append("path").attr("class", "tv-area").attr("fill", s.color).attr("d", area(d3.range(n)));
    });
    svg.append("line").attr("class", "tv-yearmark").attr("x1", x(years[state.yi])).attr("x2", x(years[state.yi]))
      .attr("y1", m.t).attr("y2", h - m.b);
    const cross = svg.append("line").attr("class", "tv-cross").attr("y1", m.t).attr("y2", h - m.b).style("display", "none");
    svg.append("rect").attr("x", m.l).attr("y", m.t).attr("width", w - m.l - m.r).attr("height", h - m.t - m.b)
      .attr("fill", "transparent")
      .on("mousemove", (ev) => {
        const [px] = d3.pointer(ev);
        const t = Math.max(0, Math.min(n - 1, Math.round(x.invert(px) - years[0])));
        cross.style("display", null).attr("x1", x(years[t])).attr("x2", x(years[t]));
        const rows = series.map((s) => s).reverse().map((s) =>
          `<tr><td><span style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${s.color}"></span> ${s.name}</td>
           <td class="n">${money(s.values[t])}</td><td class="n muted">${totals[t] ? pct(s.values[t] / totals[t]) : "–"}</td></tr>`).join("");
        showTip(`<b>${title}, ${years[t]}</b><br>Total ${money(totals[t])}<table>${rows}</table>`, ev);
      })
      .on("mouseleave", () => { cross.style("display", "none"); hideTip(); });

    panel.querySelector(".tv-legend").innerHTML = series.map((s) =>
      `<span><span class="sw" style="background:${s.color}"></span>${s.name}</span>`).join("");
    const head = `<tr><th>Year</th>${series.map((s) => `<th>${s.name}</th>`).join("")}<th>Total</th></tr>`;
    const body = years.map((yr, t) => `<tr><td>${yr}</td>${series.map((s) => `<td>${money(s.values[t])}</td>`).join("")}<td>${money(totals[t])}</td></tr>`).join("");
    panel.querySelector(".wrap").innerHTML = `<table>${head}${body}</table>`;
  }

  function pairSeries(e, m) {
    const k = e + "-" + m;
    return loadCountry(e).then((d) => d.pairs[k] || loadCountry(m).then((d2) => d2.pairs[k]));
  }

  let pairToken = 0;
  function drawPair() {
    if (!state.pair) return;
    const [e, m] = state.pair, token = ++pairToken;
    pairSeries(e, m).then((secs) => {
      if (token !== pairToken) return;
      const panel = $(".tv-pair");
      if (!secs) { panel.querySelector(".tv-sub").textContent = "No sector data for this flow."; return; }
      const series = meta.sectors.map((label, k) => ({ name: label, color: SLOTS[k], values: secs[k] }));
      const yi = state.yi, tot = d3.sum(secs, (s) => s[yi]);
      const sub = panel.querySelector(".tv-sub");
      sub.innerHTML = `<b>${name(e)} → ${name(m)}</b> · ${money(tot)} in ${meta.years[yi]} (${meta.base_year} dollars) · <button>show ${name(m)} → ${name(e)}</button>`;
      sub.querySelector("button").onclick = () => { state.pair = [m, e]; drawPair(); drawFlows(); };
      stacked(panel, series, state.pairMode, `${name(e)} → ${name(m)}`);
    });
  }

  // Figure 3: imports bar (left) -> country dot -> exports bar (right), for the slider's year
  let ctryToken = 0;
  function drawCountry() {
    if (state.panelCountry === null) return;
    const i = state.panelCountry, token = ++ctryToken;
    loadCountry(i).then((doc) => {
      if (token !== ctryToken) return;
      const panel = $(".tv-ctry"), yi = state.yi, c = meta.countries[i], year = meta.years[yi];
      const np = doc.partners.length;
      const parts = doc.partners.map((p, k) => ({ k, p, name: name(p), color: SLOTS[k] }))
        .concat([{ k: np, p: null, name: "Rest of world", color: REST }]);

      const w = 420, h = 340, top = 44, BAR = 236, BW = 12;
      const xl = 100, xr = w - 100 - BW, cx = w / 2, cy = top + BAR / 2;
      // one scale for both bars, fixed across years for this country
      const barMax = d3.max(d3.range(meta.years.length), (t) => Math.max(c.ex[t], c.im[t])) || 1;
      const flowMax = d3.max(parts, (q) => Math.max(d3.max(doc.ex[q.k]), d3.max(doc.im[q.k]))) || 1;
      const len = (v) => (v / barMax) * BAR, wid = (v) => Math.max(1, (v / flowMax) * 16);
      const tot = c.ex[yi] + c.im[yi];
      const r = Math.max(3, 46 * Math.sqrt(tot / maxTotal));   // dot area proportional to exports + imports

      const svg = d3.select(panel.querySelector("svg")).attr("viewBox", `0 0 ${w} ${h}`);
      svg.selectAll("*").remove();
      svg.append("text").attr("class", "tv-fig3-head").attr("x", xl + BW / 2).attr("y", top - 22).attr("text-anchor", "middle").text("Imports from");
      svg.append("text").attr("class", "tv-fig3-sub").attr("x", xl + BW / 2).attr("y", top - 8).attr("text-anchor", "middle").text(money(c.im[yi]));
      svg.append("text").attr("class", "tv-fig3-head").attr("x", xr + BW / 2).attr("y", top - 22).attr("text-anchor", "middle").text("Exports to");
      svg.append("text").attr("class", "tv-fig3-sub").attr("x", xr + BW / 2).attr("y", top - 8).attr("text-anchor", "middle").text(money(c.ex[yi]));

      const gArrows = svg.append("g"), gBars = svg.append("g");
      function side(key, x0, labelX, anchor) {
        let y = top;
        const segs = [];
        parts.forEach((q) => {
          const v = doc[key][q.k][yi], L = len(v);
          segs.push({ ...q, v, y0: y, y1: y + L, dir: key });
          y += L + (L > 0 ? 2 : 0);                              // 2px surface gap between segments
        });
        const shown = segs.filter((sg) => sg.v > 0);
        shown.forEach((sg, n) => {                               // where each arrow meets the dot
          const spread = Math.min(r * 0.75, 4 * shown.length);
          sg.dy = shown.length > 1 ? -spread + (2 * spread * n) / (shown.length - 1) : 0;
        });
        gBars.selectAll(null).data(shown).join("rect").attr("class", "tv-seg3")
          .attr("x", x0).attr("width", BW).attr("y", (d) => d.y0).attr("height", (d) => Math.max(0.5, d.y1 - d.y0))
          .attr("rx", 2).attr("fill", (d) => d.color);
        shown.forEach((d) => {
          const H = d.y1 - d.y0, mid = (d.y0 + d.y1) / 2;
          if (H < 11) return;
          const t = gBars.append("text").attr("class", "tv-seg-label").attr("x", labelX).attr("text-anchor", anchor)
            .attr("y", H >= 24 ? mid - 2 : mid + 4);
          t.append("tspan").text(d.name.length > 16 ? d.name.slice(0, 15) + "…" : d.name);
          if (H >= 24) t.append("tspan").attr("class", "v").attr("x", labelX).attr("dy", 12).text(money(d.v));
        });
        return shown;
      }
      const ins = side("im", xl, xl - 6, "end"), outs = side("ex", xr, xr + BW + 6, "start");

      function arrow(a, b, wd) {   // horizontal-tangent curve from a to b with a head at b
        const hl = Math.max(5, wd * 1.1), hw = Math.max(3, wd * 0.8);
        const bx = b[0] - hl, k = (bx - a[0]) * 0.5;
        const f = (x, y) => x.toFixed(1) + "," + y.toFixed(1);
        return {
          line: `M${f(a[0], a[1])}C${f(a[0] + k, a[1])} ${f(bx - k, b[1])} ${f(bx, b[1])}`,
          head: `M${f(b[0], b[1])}L${f(bx, b[1] - hw)}L${f(bx, b[1] + hw)}Z`,
        };
      }
      const flows = ins.map((d) => ({ d, geo: arrow([xl + BW + 2, (d.y0 + d.y1) / 2], [cx - r - 3, cy + d.dy], wid(d.v)) }))
        .concat(outs.map((d) => ({ d, geo: arrow([cx + r + 3, cy + d.dy], [xr - 2, (d.y0 + d.y1) / 2], wid(d.v)) })));
      flows.sort((a, b) => b.d.v - a.d.v);
      const g = gArrows.selectAll(null).data(flows).join("g").attr("class", "tv-a3");
      g.append("path").attr("d", (f) => f.geo.line).attr("fill", "none").attr("stroke", (f) => f.d.color).attr("stroke-width", (f) => wid(f.d.v));
      g.append("path").attr("d", (f) => f.geo.head).attr("fill", (f) => f.d.color);
      g.append("path").attr("class", "hit").attr("d", (f) => f.geo.line).attr("stroke-width", (f) => Math.max(10, wid(f.d.v) + 6));

      const tipFor = (d, ev) => {
        const totDir = d.dir === "im" ? c.im[yi] : c.ex[yi];
        const head = d.dir === "im" ? `${d.name} → ${c.name}` : `${c.name} → ${d.name}`;
        showTip(`<b>${head}</b>, ${year}<br>${money(d.v)} <span class="muted">· ${pct(d.v / totDir)} of ${c.name}'s ${d.dir === "im" ? "imports" : "exports"}</span>` +
          (d.p !== null ? `<br><span class="muted">Click for the sector breakdown</span>` : ""), ev);
      };
      const focus = (d) => {
        gArrows.selectAll(".tv-a3").classed("dim", (f) => f.d !== d);
        gBars.selectAll(".tv-seg3").classed("dim", (x) => x !== d);
      };
      const unfocus = () => { gArrows.selectAll(".tv-a3").classed("dim", false); gBars.selectAll(".tv-seg3").classed("dim", false); hideTip(); };
      const pick = (d) => {
        if (d.p === null) return;
        state.pair = d.dir === "im" ? [d.p, i] : [i, d.p];
        drawPair();
        gFlows.selectAll("g.tv-flow").classed("active", (x) => x.e === state.pair[0] && x.m === state.pair[1]);
      };
      g.on("mousemove", (ev, f) => { focus(f.d); tipFor(f.d, ev); }).on("mouseleave", unfocus).on("click", (ev, f) => pick(f.d));
      gBars.selectAll(".tv-seg3").on("mousemove", (ev, d) => { focus(d); tipFor(d, ev); }).on("mouseleave", unfocus).on("click", (ev, d) => pick(d));

      svg.append("circle").attr("class", "tv-dot3").attr("cx", cx).attr("cy", cy).attr("r", r)
        .on("mousemove", (ev) => countryTip(i, ev)).on("mouseleave", hideTip);
      svg.append("text").attr("class", "tv-fig3-head").attr("x", cx).attr("y", top + BAR + 34).attr("text-anchor", "middle").text(c.name);
      svg.append("text").attr("class", "tv-fig3-sub").attr("x", cx).attr("y", top + BAR + 50).attr("text-anchor", "middle")
        .text(`${money(tot)} exports + imports`);

      panel.querySelector(".tv-sub").innerHTML = `<b>${c.name}</b>, ${year} · its 7 largest partners over ${meta.years[0]}–${meta.years[meta.years.length - 1]}, in ${meta.base_year} dollars`;
      panel.querySelector(".tv-legend").innerHTML = parts.map((q) =>
        `<span><span class="sw" style="background:${q.color}"></span>${q.name}</span>`).join("");
      const rows = parts.map((q) => `<tr><td>${q.name}</td><td>${money(doc.im[q.k][yi])}</td><td>${money(doc.ex[q.k][yi])}</td></tr>`).join("");
      panel.querySelector(".wrap").innerHTML = `<table><tr><th>${year}</th><th>Imports from</th><th>Exports to</th></tr>${rows}
        <tr><td><b>Total</b></td><td>${money(c.im[yi])}</td><td>${money(c.ex[yi])}</td></tr></table>`;
    });
  }
})();
