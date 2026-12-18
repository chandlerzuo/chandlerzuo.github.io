/* Interactive world trade figures. Needs d3 v7 and topojson-client v3 loaded first.
 * Mounts into <div id="trade-viz" data-base="/codes/world_trade/web/data/">.
 * Figure 1: world map, arrows = directed goods flows, width linear in value.
 * Figure 2: sector breakdown of the clicked flow over time.
 * Figure 3: for the slider year, imports by origin (left bar) -> country dot -> exports by destination (right bar).
 */
(function () {
  "use strict";
  const root = document.getElementById("trade-viz");
  if (!root) return;
  const BASE = root.dataset.base || "/codes/world_trade/web/data/";
  const VQ = root.dataset.v ? "?v=" + encodeURIComponent(root.dataset.v) : "";   // bump on each data/code release
  const WORLD_URL = "https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json";
  // categorical order validated with the dataviz palette checker (CVD and normal-vision separation)
  const SLOTS = ["#006ba2", "#3ebcd2", "#db444b", "#e3a21a", "#1f8f5f", "#a05cb8", "#f07a3a", "#4c6fd1"];
  const REST = "#b7c0c6";
  const SECTOR_SHORT = ["Machinery", "Fuels", "Chemicals", "Vehicles", "Food", "Metals", "Textiles", "Other"];
  const SOURCE = "Sources: CEPII BACI; US Bureau of Labor Statistics";
  const W = 880, H = 450;          // map viewBox
  const MAX_W = 18, MIN_W = 0.7;   // arrow widths in px

  root.classList.add("tv-root");
  root.innerHTML = `
    <div class="tv-econ">
      <h4 class="tv-title">Who sells to whom</h4>
      <p class="tv-stand tv-map-stand"></p>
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
      <p class="tv-note tv-status"></p>
      <p class="tv-source">${SOURCE}; Natural Earth</p>
    </div>
    <div class="tv-panels">
      <div class="tv-econ tv-panel tv-pair"><h4 class="tv-title"></h4>
        <p class="tv-stand"></p><div class="tv-legend"></div><svg></svg>
        <p class="tv-source">${SOURCE}</p>
        <details class="tv-table"><summary>Show table</summary><div class="wrap"></div></details></div>
      <div class="tv-econ tv-panel tv-ctry"><h4 class="tv-title"></h4>
        <p class="tv-stand"></p>
        <div class="tv-legend"></div><svg></svg>
        <p class="tv-source">${SOURCE}</p>
        <details class="tv-table"><summary>Show table</summary><div class="wrap"></div></details></div>
    </div>
    <div class="tv-tip"></div>`;
  const $ = (s) => root.querySelector(s);
  const tip = $(".tv-tip");

  // ---------- formatting
  function money(m) { // m = millions of USD -> "$1.20trn", "$491bn", "$12.3bn", "$860m"
    const a = Math.abs(m);
    if (a >= 1e6) return "$" + (m / 1e6).toFixed(2) + "trn";
    if (a >= 1e4) return "$" + Math.round(m / 1e3) + "bn";
    if (a >= 1e3) return "$" + (m / 1e3).toFixed(1) + "bn";
    if (a >= 10) return "$" + Math.round(m) + "m";
    return "$" + m.toFixed(1) + "m";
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



  // ---------- state
  const state = { yi: 0, top: 100, country: null, panelCountry: null, pair: null, playing: null,
                  };
  let meta, flowsByYear, world, proj, path, gFlows, gNodes, gLand, globalMax, zoom, mapSvg;
  let zt = d3.zoomIdentity, last = null, maxTotal = 1;
  const cache = {};
  const loadCountry = (i) => cache[i] || (cache[i] = d3.json(BASE + "country/" + meta.countries[i].iso3 + ".json" + VQ));
  const name = (i) => meta.countries[i].name;
  // country names that take "the" in running text ("sells to the United States")
  const THE = new Set(["USA", "GBR", "NLD", "ARE", "PHL", "CZE", "DOM", "CAF", "COD", "COG", "BHS", "GMB", "MDV", "MHL", "SLB", "CYM", "TCA", "VGB", "FRO", "COM", "SYC"]);
  const theName = (i) => (THE.has(meta.countries[i].iso3) ? "the " : "") + name(i);
  const TheName = (i) => theName(i).replace(/^the /, "The ");

  Promise.all([d3.json(BASE + "meta.json" + VQ), d3.json(BASE + "flows.json" + VQ), d3.json(WORLD_URL)])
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
      $(".tv-map-stand").textContent = state.country === null
        ? `Goods exports between countries, ${y}, ${ok.length} largest flows; arrow width shows value, $bn at ${meta.base_year} prices`
        : `${name(state.country)}: goods trade with its seven largest partners, ${y}; $bn at ${meta.base_year} prices`;
      $(".tv-status").textContent = state.country === null
        ? `These flows carry ${money(shown)}, ${pct(shown / tot)} of world goods trade (${money(tot)}). Hover for values; click an arrow or a country.`
        : `Arrow widths are rescaled to ${name(state.country)}; colours match the partner chart. Click the sea or choose “World view” to return.`;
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

  // ---------- flow diagram shared by the sector chart and the partner chart.
  // For the slider's year: a horizontal bar of imports split into segments (top), arrows from each
  // segment into the country's dot, arrows from the dot out to a bar of exports (bottom).
  // Both bars share one scale, fixed across years; dot area is on one scale for every chart and year.
  const DW = 880, DH = 380;
  function diagram(panel, cfg) {
    const { parts, yi, barMax, flowMax, dotTotal } = cfg;
    const top = 74, BH = 13, bot = DH - 74 - BH, cx = DW / 2, cy = (top + BH + bot) / 2;
    const BARW = DW - 40;
    const len = (v) => (v / barMax) * BARW, wid = (v) => Math.max(1, (v / flowMax) * 18);
    const r = Math.max(3, 46 * Math.sqrt(dotTotal / maxTotal));
    const svg = d3.select(panel.querySelector("svg")).attr("viewBox", `0 0 ${DW} ${DH}`);
    svg.selectAll("*").remove();

    const gArrows = svg.append("g"), gBars = svg.append("g");
    function bar(key, y, above) {
      const vals = parts.map((q) => q[key][yi]);
      const total = d3.sum(vals), shown = parts.map((q, n) => ({ ...q, v: vals[n], dir: key })).filter((d) => d.v > 0);
      const gaps = 2 * Math.max(0, shown.length - 1);
      let x = cx - (len(total) + gaps) / 2;
      shown.forEach((d) => { d.x0 = x; d.x1 = x + len(d.v); x = d.x1 + 2; });
      const spread = Math.max(r * 0.8, Math.min(5 * shown.length, 28)); // where each arrow meets the dot
      shown.forEach((d, n) => { d.dx = shown.length > 1 ? -spread + (2 * spread * n) / (shown.length - 1) : 0; });
      gBars.selectAll(null).data(shown).join("rect").attr("class", "tv-seg3")
        .attr("x", (d) => d.x0).attr("width", (d) => Math.max(0.5, d.x1 - d.x0)).attr("y", y).attr("height", BH)
        .attr("fill", (d) => d.color);
      shown.forEach((d) => {                                          // direct labels where they fit
        const wd = d.x1 - d.x0, mid = (d.x0 + d.x1) / 2;
        if (wd < 46) return;
        const full = d.short || d.name, chars = Math.floor(wd / 5.9);
        const nm = full.length > chars ? full.slice(0, Math.max(3, chars - 1)) + "…" : full;
        const ny = above ? y - 20 : y + BH + 14, vy = above ? y - 7 : y + BH + 27;
        gBars.append("text").attr("class", "tv-seg-label").attr("x", mid).attr("y", ny).attr("text-anchor", "middle").text(nm);
        gBars.append("text").attr("class", "tv-seg-label v").attr("x", mid).attr("y", vy).attr("text-anchor", "middle").text(money(d.v));
      });
      return { shown, total };
    }
    const ins = bar("im", top, true), outs = bar("ex", bot, false);
    svg.append("text").attr("class", "tv-fig3-head").attr("x", 0).attr("y", 16).text(cfg.topLabel);
    svg.append("text").attr("class", "tv-fig3-sub").attr("x", 0).attr("y", 32).text(money(ins.total));
    svg.append("text").attr("class", "tv-fig3-head").attr("x", 0).attr("y", DH - 20).text(cfg.botLabel);
    svg.append("text").attr("class", "tv-fig3-sub").attr("x", 0).attr("y", DH - 4).text(money(outs.total));

    function arrow(a, b, wd) {   // vertical-tangent curve from a down to b, head at b pointing down
      const hl = Math.max(5, wd * 1.1), hw = Math.max(3, wd * 0.8);
      const by = b[1] - hl, k = (by - a[1]) * 0.5;
      const f = (x, y) => x.toFixed(1) + "," + y.toFixed(1);
      return {
        line: `M${f(a[0], a[1])}C${f(a[0], a[1] + k)} ${f(b[0], by - k)} ${f(b[0], by)}`,
        head: `M${f(b[0], b[1])}L${f(b[0] - hw, by)}L${f(b[0] + hw, by)}Z`,
      };
    }
    const flows = ins.shown.map((d) => ({ d, geo: arrow([(d.x0 + d.x1) / 2, top + BH + 2], [cx + d.dx, cy - r - 3], wid(d.v)) }))
      .concat(outs.shown.map((d) => ({ d, geo: arrow([cx + d.dx, cy + r + 3], [(d.x0 + d.x1) / 2, bot - 2], wid(d.v)) })));
    flows.sort((a, b) => b.d.v - a.d.v);
    const g = gArrows.selectAll(null).data(flows).join("g").attr("class", "tv-a3");
    g.append("path").attr("d", (f) => f.geo.line).attr("fill", "none").attr("stroke", (f) => f.d.color).attr("stroke-width", (f) => wid(f.d.v));
    g.append("path").attr("d", (f) => f.geo.head).attr("fill", (f) => f.d.color);
    g.append("path").attr("class", "hit").attr("d", (f) => f.geo.line).attr("stroke-width", (f) => Math.max(10, wid(f.d.v) + 6));

    const focus = (d) => { gArrows.selectAll(".tv-a3").classed("dim", (f) => f.d !== d); gBars.selectAll(".tv-seg3").classed("dim", (x) => x !== d); };
    const unfocus = () => { gArrows.selectAll(".tv-a3").classed("dim", false); gBars.selectAll(".tv-seg3").classed("dim", false); hideTip(); };
    const tipFor = (d, ev) => {
      const tot = d.dir === "im" ? ins.total : outs.total;
      showTip(`<b>${cfg.tipHead(d)}</b>, ${meta.years[yi]}<br>${money(d.v)} <span class="muted">· ${pct(d.v / tot)} of ${cfg.tipOf(d)}</span>` +
        (cfg.onPick && d.p !== null && d.p !== undefined ? `<br><span class="muted">Click for this flow by sector</span>` : ""), ev);
    };
    const pick = (d) => { if (cfg.onPick) cfg.onPick(d); };
    g.on("mousemove", (ev, f) => { focus(f.d); tipFor(f.d, ev); }).on("mouseleave", unfocus).on("click", (ev, f) => pick(f.d));
    gBars.selectAll(".tv-seg3").on("mousemove", (ev, d) => { focus(d); tipFor(d, ev); }).on("mouseleave", unfocus).on("click", (ev, d) => pick(d));

    svg.append("circle").attr("class", "tv-dot3").attr("cx", cx).attr("cy", cy).attr("r", r)
      .on("mousemove", (ev) => countryTip(cfg.center, ev)).on("mouseleave", hideTip);
    const lx = cx + Math.max(r, 30) + 16;                             // clear of the arrows' landing zone
    svg.append("text").attr("class", "tv-fig3-head").attr("x", lx).attr("y", cy - 2).text(cfg.dotName);
    svg.append("text").attr("class", "tv-fig3-sub").attr("x", lx).attr("y", cy + 14).text(cfg.dotCaption);

    panel.querySelector(".tv-legend").innerHTML = parts.map((q) =>
      `<span><span class="sw" style="background:${q.color}"></span>${q.name}</span>`).join("");
    const rows = parts.map((q) => `<tr><td>${q.name}</td><td>${money(q.im[yi])}</td><td>${money(q.ex[yi])}</td></tr>`).join("");
    panel.querySelector(".wrap").innerHTML = `<table><tr><th>${meta.years[yi]}</th><th>${cfg.topLabel}</th><th>${cfg.botLabel}</th></tr>${rows}
      <tr><td><b>Total</b></td><td>${money(ins.total)}</td><td>${money(outs.total)}</td></tr></table>`;
  }

  function pairSeries(e, m) {
    const k = e + "-" + m;
    return loadCountry(e).then((d) => d.pairs[k] || loadCountry(m).then((d2) => d2.pairs[k] || null));
  }

  // Sector chart: centre = exporter of the clicked flow; top = its imports from the partner by sector,
  // bottom = its exports to the partner by sector (the clicked flow).
  let pairToken = 0;
  function drawPair() {
    if (!state.pair) return;
    const [e, m] = state.pair, token = ++pairToken;
    Promise.all([pairSeries(e, m), pairSeries(m, e)]).then(([out, inn]) => {
      if (token !== pairToken) return;
      const panel = $(".tv-pair"), yi = state.yi, nY = meta.years.length;
      const zero = meta.sectors.map(() => new Array(nY).fill(0));
      out = out || zero; inn = inn || zero;
      const parts = meta.sectors.map((label, k) => ({ k, name: label, short: SECTOR_SHORT[k], color: SLOTS[k], ex: out[k], im: inn[k] }));
      const exT = d3.range(nY).map((t) => d3.sum(out, (s) => s[t])), imT = d3.range(nY).map((t) => d3.sum(inn, (s) => s[t]));
      const flowMax = d3.max(parts, (q) => Math.max(d3.max(q.ex), d3.max(q.im))) || 1;
      const both = exT[yi] + imT[yi];
      panel.querySelector(".tv-title").textContent = `${TheName(e)} and ${theName(m)}: trade by sector, ${meta.years[yi]}`;
      const sub = panel.querySelector(".tv-stand");
      sub.innerHTML = `Goods imports from and exports to ${theName(m)}, by sector, $ at ${meta.base_year} prices; dot area shows the two countries' trade with each other · <button>View from ${theName(m)}</button>`;
      sub.querySelector("button").onclick = () => { state.pair = [m, e]; drawPair(); drawFlows(); };
      diagram(panel, {
        parts, yi, center: e, dotTotal: both, flowMax,
        barMax: d3.max(d3.range(nY), (t) => Math.max(exT[t], imT[t])) || 1,
        topLabel: `${name(e)}'s imports from ${theName(m)}`, botLabel: `${name(e)}'s exports to ${theName(m)}`,
        dotName: name(e), dotCaption: `${money(both)} traded with ${theName(m)}`,
        tipHead: (d) => (d.dir === "im" ? `${name(m)} → ${name(e)}` : `${name(e)} → ${name(m)}`) + `: ${d.name}`,
        tipOf: (d) => (d.dir === "im" ? `${name(e)}'s imports from ${theName(m)}` : `${name(e)}'s exports to ${theName(m)}`),
      });
    });
  }

  // Partner chart: centre = selected country; top = imports by origin, bottom = exports by destination.
  let ctryToken = 0;
  function drawCountry() {
    if (state.panelCountry === null) return;
    const i = state.panelCountry, token = ++ctryToken;
    loadCountry(i).then((doc) => {
      if (token !== ctryToken) return;
      const panel = $(".tv-ctry"), yi = state.yi, c = meta.countries[i], nY = meta.years.length;
      const np = doc.partners.length;
      const parts = doc.partners.map((p, k) => ({ k, p, name: name(p), color: SLOTS[k], ex: doc.ex[k], im: doc.im[k] }))
        .concat([{ k: np, p: null, name: "Rest of world", color: REST, ex: doc.ex[np], im: doc.im[np] }]);
      const flowMax = d3.max(parts, (q) => Math.max(d3.max(q.ex), d3.max(q.im))) || 1;
      const tot = c.ex[yi] + c.im[yi];
      panel.querySelector(".tv-title").textContent = `${TheName(i)}'s trading partners, ${meta.years[yi]}`;
      panel.querySelector(".tv-stand").textContent = `Goods imports by origin and exports by destination, $ at ${meta.base_year} prices; dot area shows exports + imports`;
      diagram(panel, {
        parts, yi, center: i, dotTotal: tot, flowMax,
        barMax: d3.max(d3.range(nY), (t) => Math.max(c.ex[t], c.im[t])) || 1,
        topLabel: "Imports, by origin", botLabel: "Exports, by destination",
        dotName: c.name, dotCaption: `${money(tot)} exports + imports`,
        tipHead: (d) => (d.dir === "im" ? `${d.name} → ${c.name}` : `${c.name} → ${d.name}`),
        tipOf: (d) => `${c.name}'s ${d.dir === "im" ? "imports" : "exports"}`,
        onPick: (d) => {
          if (d.p === null) return;
          state.pair = d.dir === "im" ? [d.p, i] : [i, d.p];
          drawPair();
          gFlows.selectAll("g.tv-flow").classed("active", (x) => x.e === state.pair[0] && x.m === state.pair[1]);
        },
      });
    });
  }
})();
