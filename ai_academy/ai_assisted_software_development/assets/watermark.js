mermaid.initialize({ startOnLoad: false, theme: 'neutral', securityLevel: 'strict' });
mermaid.run().then(() => document.querySelectorAll('pre.mermaid svg').forEach((svg) => {
  const NS = 'http://www.w3.org/2000/svg', vb = svg.viewBox.baseVal;
  if (!vb || !vb.width || svg.querySelector(':scope > .wm')) return;
  const { x, y, width: w, height: h } = vb;
  const fs = Math.max(10, Math.min(16, w * 0.022)), pad = fs * 1.6;
  svg.setAttribute('viewBox', [x, y, w, h + pad].join(' ')); // room below the diagram for the mark
  const t = document.createElementNS(NS, 'text');
  t.setAttribute('x', x + w - fs * 0.4); t.setAttribute('y', y + h + pad - fs * 0.45);
  t.setAttribute('text-anchor', 'end'); t.setAttribute('font-size', fs.toFixed(1)); t.setAttribute('class', 'wm'); t.setAttribute('aria-hidden', 'true');
  t.setAttribute('style', 'fill:#64748b;fill-opacity:.65;font-weight:700;font-family:system-ui,sans-serif;pointer-events:none;user-select:none');
  t.textContent = '© 2026 Chandler Zuo';
  svg.append(t);
}));
