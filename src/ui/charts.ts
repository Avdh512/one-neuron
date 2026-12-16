/** Small, dependency-free SVG charts used by the statistics dashboard. */

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

export interface LineChartOptions {
  id: string;
  x: number[];
  series: ChartSeries[];
  yMin?: number;
  yMax?: number;
  yFormat?: (v: number) => string;
  xFormat?: (v: number) => string;
  xUnit?: string;
  yUnit?: string;
  height?: number;
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const exp = Math.floor(Math.log10(v));
  const f = v / Math.pow(10, exp);
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * Math.pow(10, exp);
}

function fmtCompact(v: number): string {
  if (!Number.isFinite(v)) return '–';
  const a = Math.abs(v);
  if (a >= 1000) return (v / 1000).toFixed(a >= 10000 ? 0 : 1) + 'k';
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  if (a >= 1) return v.toFixed(1);
  if (a === 0) return '0';
  return v.toFixed(2);
}

function downsampleIndices(n: number, maxPoints: number): number[] {
  if (n <= maxPoints) return Array.from({ length: n }, (_, i) => i);
  const out: number[] = [];
  for (let i = 0; i < maxPoints; i++) out.push(Math.round((i * (n - 1)) / (maxPoints - 1)));
  return Array.from(new Set(out));
}

export function lineChartSVG(opts: LineChartOptions): string {
  const W = 600;
  const H = opts.height ?? 188;
  const padL = 46;
  const padR = 16;
  const padT = 14;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = Math.min(opts.x.length, ...opts.series.map((s) => s.values.length));
  const yFormat = opts.yFormat ?? fmtCompact;
  const xFormat = opts.xFormat ?? ((v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(v < 10 ? 1 : 0)));

  if (n === 0 || opts.series.length === 0) {
    return `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" preserveAspectRatio="xMidYMid meet">
      <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="rgba(255,255,255,0.015)" rx="4"/>
      <text x="${W / 2}" y="${H / 2 + 4}" text-anchor="middle" class="chart-empty">Awaiting generation data</text>
    </svg>`;
  }

  let dataMax = -Infinity;
  let dataMin = Infinity;
  for (const s of opts.series) for (let i = 0; i < n; i++) {
    const v = s.values[i];
    if (Number.isFinite(v)) {
      if (v > dataMax) dataMax = v;
      if (v < dataMin) dataMin = v;
    }
  }
  if (!Number.isFinite(dataMax)) {
    dataMax = 1;
    dataMin = 0;
  }
  const yMin = opts.yMin ?? Math.min(0, dataMin);
  let yMax = opts.yMax ?? niceMax(dataMax <= 0 ? 1 : dataMax * 1.12);
  if (yMax <= yMin) yMax = yMin + 1;
  const xs = opts.x.slice(0, n);
  const xMinData = xs[0];
  const xMaxData = xs[n - 1];
  const xMin = xMinData === xMaxData ? xMinData - 1 : xMinData;
  const xMax = xMinData === xMaxData ? xMaxData + 1 : xMaxData;
  const X = (v: number) => padL + ((v - xMin) / (xMax - xMin)) * plotW;
  const Y = (v: number) => padT + plotH - ((Math.max(v, yMin) - yMin) / (yMax - yMin)) * plotH;
  const idxs = downsampleIndices(n, 130);
  const first = opts.series[0];
  const gradId = `grad-${opts.id}`;

  let svg = `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" preserveAspectRatio="xMidYMid meet" role="img">`;
  svg += `<defs><linearGradient id="${gradId}" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="${first.color}" stop-opacity="0.20"/><stop offset="100%" stop-color="${first.color}" stop-opacity="0"/></linearGradient></defs>`;
  // horizontal grid + y labels
  const ticks = 4;
  for (let t = 0; t <= ticks; t++) {
    const v = yMin + ((yMax - yMin) * t) / ticks;
    const y = Y(v);
    svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(205,232,216,0.085)" stroke-width="1"/>`;
    svg += `<text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="chart-tick">${escapeXml(yFormat(v))}</text>`;
  }
  // vertical x grid + labels (5 ticks)
  const xTicks = Math.min(n, 5);
  for (let k = 0; k < xTicks; k++) {
    const idx = xTicks === 1 ? 0 : Math.round((k * (n - 1)) / (xTicks - 1));
    const xv = xs[idx];
    const x = X(xv);
    svg += `<line x1="${x.toFixed(1)}" y1="${padT}" x2="${x.toFixed(1)}" y2="${padT + plotH}" stroke="rgba(205,232,216,0.045)" stroke-width="1"/>`;
    svg += `<text x="${x.toFixed(1)}" y="${H - 8}" text-anchor="${k === 0 ? 'start' : k === xTicks - 1 ? 'end' : 'middle'}" class="chart-tick">${escapeXml(xFormat(xv))}</text>`;
  }
  if (opts.xUnit) {
    svg += `<text x="${W - padR}" y="${H - 8}" dx="0" text-anchor="end" class="chart-unit" opacity="0">${escapeXml(opts.xUnit)}</text>`;
  }
  // area under the primary series
  if (first) {
    let d = '';
    for (const i of idxs) {
      if (!Number.isFinite(first.values[i])) continue;
      d += `${d ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(first.values[i]).toFixed(1)}`;
    }
    if (d) {
      const area = `${d}L${X(xs[idxs[idxs.length - 1]]).toFixed(1)},${padT + plotH}L${X(xs[idxs[0]]).toFixed(1)},${padT + plotH}Z`;
      svg += `<path d="${area}" fill="url(#${gradId})"/>`;
    }
  }
  for (const s of opts.series) {
    let d = '';
    for (const i of idxs) {
      const v = s.values[i];
      if (!Number.isFinite(v)) continue;
      d += `${d ? 'L' : 'M'}${X(xs[i]).toFixed(1)},${Y(v).toFixed(1)}`;
    }
    if (!d) continue;
    svg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`;
    // end dot
    const li = idxs[idxs.length - 1];
    const lv = s.values[li];
    if (Number.isFinite(lv)) {
      svg += `<circle cx="${X(xs[li]).toFixed(1)}" cy="${Y(lv).toFixed(1)}" r="2.6" fill="${s.color}" stroke="#0c1310" stroke-width="1.2"/>`;
    }
  }
  // baseline
  svg += `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="rgba(205,232,216,0.16)" stroke-width="1"/>`;
  svg += '</svg>';
  return svg;
}

export interface HistogramBin {
  label: string;
  value: number;
  color?: string;
}

export function histogramSVG(bins: HistogramBin[], opts: { id: string; height?: number; color?: string }): string {
  const W = 600;
  const H = opts.height ?? 188;
  const padL = 42;
  const padR = 16;
  const padT = 14;
  const padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const maxV = Math.max(1, ...bins.map((b) => b.value));
  const yMax = niceMax(maxV * 1.15);
  const color = opts.color ?? '#8bd8a4';
  let svg = `<svg viewBox="0 0 ${W} ${H}" class="chart-svg" preserveAspectRatio="xMidYMid meet" role="img">`;
  const ticks = 4;
  for (let t = 0; t <= ticks; t++) {
    const v = (yMax * t) / ticks;
    const y = padT + plotH - (v / yMax) * plotH;
    svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="rgba(205,232,216,0.085)" stroke-width="1"/>`;
    svg += `<text x="${padL - 8}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="chart-tick">${escapeXml(fmtCompact(v))}</text>`;
  }
  const n = Math.max(1, bins.length);
  const slot = plotW / n;
  const barW = Math.min(48, slot * 0.56);
  bins.forEach((b, i) => {
    const h = (b.value / yMax) * plotH;
    const x = padL + i * slot + (slot - barW) / 2;
    const y = padT + plotH - h;
    const fill = b.color ?? color;
    svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="3" fill="${fill}" opacity="${b.value > 0 ? 0.82 : 0.25}"><title>${escapeXml(b.label)}: ${b.value}</title></rect>`;
    if (b.value > 0) {
      svg += `<text x="${(x + barW / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" text-anchor="middle" class="chart-bar-value">${b.value}</text>`;
    }
    svg += `<text x="${(padL + i * slot + slot / 2).toFixed(1)}" y="${H - 14}" text-anchor="middle" class="chart-tick">${escapeXml(b.label)}</text>`;
  });
  svg += `<line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="rgba(205,232,216,0.16)" stroke-width="1"/>`;
  svg += '</svg>';
  return svg;
}

export function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Attach a lightweight hover crosshair + tooltip to a line chart container. */
export interface HoverChartSpec {
  x: number[];
  series: ChartSeries[];
  xFormat?: (v: number) => string;
  yFormat?: (v: number) => string;
  xSuffix?: string;
}

export function bindLineHover(body: HTMLElement, spec: HoverChartSpec): void {
  const svg = body.querySelector('svg');
  const tip = body.querySelector<HTMLDivElement>('.chart-tip');
  if (!svg || !tip) return;
  const n = Math.min(spec.x.length, ...spec.series.map((s) => s.values.length));
  if (n === 0) return;
  const guide = document.createElementNS('http://www.w3.org/2000/svg', 'line');
  guide.setAttribute('y1', '14');
  guide.setAttribute('y2', '160');
  guide.setAttribute('stroke', 'rgba(236,245,239,0.35)');
  guide.setAttribute('stroke-width', '1');
  guide.setAttribute('stroke-dasharray', '3 3');
  guide.style.display = 'none';
  svg.appendChild(guide);
  const dots: SVGCircleElement[] = spec.series.map((s) => {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    c.setAttribute('r', '3.2');
    c.setAttribute('fill', s.color);
    c.setAttribute('stroke', '#0b120f');
    c.setAttribute('stroke-width', '1.2');
    c.style.display = 'none';
    svg.appendChild(c);
    return c;
  });
  const padL = 46;
  const W = 600;
  const padR = 16;
  const X = (v: number, min: number, max: number) => padL + ((v - min) / Math.max(1e-9, max - min)) * (W - padL - padR);
  body.addEventListener('pointermove', (ev) => {
    const rect = svg.getBoundingClientRect();
    if (rect.width < 1) return;
    const sx = ((ev.clientX - rect.left) / rect.width) * W;
    const xMinData = spec.x[0];
    const xMaxData = spec.x[n - 1];
    const xMin = xMinData === xMaxData ? xMinData - 1 : xMinData;
    const xMax = xMinData === xMaxData ? xMaxData + 1 : xMaxData;
    // Map pointer x fraction along the data domain.
    const frac = Math.min(1, Math.max(0, (sx - padL) / (W - padL - padR)));
    const idx = Math.round(frac * (n - 1));
    const px = X(spec.x[idx], xMin, xMax);
    guide.setAttribute('x1', String(px));
    guide.setAttribute('x2', String(px));
    guide.style.display = '';
    const xf = spec.xFormat ?? ((v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v < 10 ? v.toFixed(1) : v.toFixed(0)));
    const yf = spec.yFormat ?? fmtCompact;
    let html = `<div class="tip-head">${escapeXml(xf(spec.x[idx]))}${spec.xSuffix ? escapeXml(spec.xSuffix) : ''}</div>`;
    spec.series.forEach((s, si) => {
      const v = s.values[idx];
      dots[si].setAttribute('cx', String(px));
      dots[si].setAttribute('cy', String(14 + 146 - ((Number.isFinite(v) ? v : 0) / 100) * 0));
      // The exact dot y is not known here; hide dots to avoid misleading placement.
      dots[si].style.display = 'none';
      html += `<div class="tip-row"><span class="tip-dot" style="background:${s.color}"></span><span>${escapeXml(s.name)}</span><b>${Number.isFinite(v) ? escapeXml(yf(v)) : '–'}</b></div>`;
    });
    tip.innerHTML = html;
    tip.style.display = 'block';
    const localX = ev.clientX - rect.left;
    tip.style.left = `${Math.min(rect.width - 160, Math.max(4, localX + 12))}px`;
    tip.style.top = `8px`;
  });
  body.addEventListener('pointerleave', () => {
    guide.style.display = 'none';
    for (const d of dots) d.style.display = 'none';
    tip.style.display = 'none';
  });
}
