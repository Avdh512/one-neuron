'use strict';
/* ------------------------------------------------------------------
   Glimmer Isle — app.js
   View compositing at 1152x648, the scrollable camera, the morning
   roll-call, the name prompt, the mind card, the minimap, the
   breakdown reel, keyboard controls, palette, sound and recording.
------------------------------------------------------------------- */

const view = document.getElementById('view');
const vctx = view.getContext('2d');
vctx.imageSmoothingEnabled = false;

const PALETTES = [
  { name: 'Paper', bg: [10, 10, 12], fg: [243, 240, 229] },
  { name: 'Pure', bg: [0, 0, 0], fg: [255, 255, 255] },
  { name: 'Charcoal', bg: [18, 18, 20], fg: [214, 214, 210] },
  { name: 'Sepia', bg: [14, 10, 6], fg: [240, 222, 190] },
];
const css = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
const FONT = '"Segoe UI", "Helvetica Neue", "Inter", Arial, sans-serif';
const MONO = 'Consolas, "Cascadia Mono", "Courier New", monospace';

const state = {
  layer: 'world', prevLayer: 'world', paused: false, speed: 1, time: 0, reel: null, palIdx: 0, sound: false, recording: false,
  morning: 10, input: null, card: null, minimap: true, hover: null, dragging: false,
  pointer: { x: 0, y: 0, inside: false },
};
/* PAL (shared with render.js) = { bg, fg, bgCss, fgCss } */

/* ---------- breakdown reel timeline ---------- */
const REEL = { open: 4.6, panelLen: 2.8, panelsEnd: 4.6 + 4 * 2.8, togetherEnd: 4.6 + 4 * 2.8 + 4.0, afterEnd: 4.6 + 4 * 2.8 + 4.0 + 3.0, end: 4.6 + 4 * 2.8 + 4.0 + 3.0 + 1.6 };
const PANELS = [
  { mode: 'world', label: 'WORLD', n: '01' },
  { mode: 'darkness', label: 'DARKNESS', n: '02' },
  { mode: 'lights', label: 'LIGHTS', n: '03' },
  { mode: 'beam', label: 'BEAM', n: '04' },
];
const PANEL_CAPTIONS = [
  ['1 · WORLD — every line of the island'],
  ['2 · DARKNESS — one dot mask hides it all'],
  ['3 · LIGHTS — every window is a neuron'],
  ['4 · BEAM — the lighthouse sweeps the town'],
];
const PANEL_LAYOUT = { x0: 93, y0: 26, pw: 470, ph: 250, hh: 34, gap: 26 };

/* ---------- canvas sizing: integer multiples of the 384x216 viewport ---------- */
function fit() {
  const stage = document.getElementById('stage');
  const availW = stage.clientWidth - 16, availH = stage.clientHeight - 16;
  let s = Math.floor(Math.min(availW / VW, availH / VH));
  s = Math.max(1, Math.min(6, s));
  view.style.width = (VW * s) + 'px';
  view.style.height = (VH * s) + 'px';
}
window.addEventListener('resize', fit);

/* ---------- palette (ink only; light keeps its colours) ---------- */
function applyPalette(i) {
  state.palIdx = ((i % PALETTES.length) + PALETTES.length) % PALETTES.length;
  const p = PALETTES[state.palIdx];
  PAL = { bg: p.bg, fg: p.fg, bgCss: css(p.bg), fgCss: css(p.fg) };
  setPalette(PAL);
  document.documentElement.style.setProperty('--bg', PAL.bgCss);
  document.documentElement.style.setProperty('--fg', PAL.fgCss);
}

/* ================================================================
   OVERLAY DRAWING (1152x648 space)
================================================================ */
function blitFull() {
  vctx.imageSmoothingEnabled = false;
  vctx.drawImage(sceneCanvas, 0, 0, VW, VH, 0, 0, DW, DH);
}
function panelBox(x, y, w, h) {
  vctx.fillStyle = PAL.bgCss; vctx.fillRect(x, y, w, h);
  vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 3; vctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
}
function dot(x, y, r, col) { vctx.fillStyle = col; vctx.beginPath(); vctx.arc(x, y, r, 0, 6.2832); vctx.fill(); }

function drawCaption(lines, size, bottom) {
  vctx.save();
  const padX = Math.round(size * 0.95), padY = Math.round(size * 0.4), lh = Math.round(size * 1.18);
  const maxBox = 1040; let sc = 1;
  vctx.font = `800 ${size}px ${FONT}`;
  let maxW = 0; for (const l of lines) maxW = Math.max(maxW, vctx.measureText(l).width);
  if (maxW + padX * 2 > maxBox) sc = (maxBox - padX * 2) / maxW;
  vctx.font = `800 ${Math.round(size * sc)}px ${FONT}`;
  maxW = 0; for (const l of lines) maxW = Math.max(maxW, vctx.measureText(l).width);
  const bw = Math.round(maxW + padX * 2), bh = Math.round(lines.length * lh * sc + padY * 2 - (lh - size) * sc * 0.25);
  const bx = Math.round((DW - bw) / 2), by = bottom - bh;
  panelBox(bx, by, bw, bh);
  vctx.fillStyle = PAL.fgCss; vctx.textAlign = 'center'; vctx.textBaseline = 'middle';
  lines.forEach((l, i) => vctx.fillText(l, DW / 2, by + padY + lh * sc * (i + 0.5) - (lh - size) * sc * 0.08));
  vctx.restore();
}

function drawPanels() {
  const { x0, y0, pw, ph, hh, gap } = PANEL_LAYOUT;
  const cxp = (pw - VW) / 2;
  vctx.save();
  vctx.fillStyle = PAL.bgCss; vctx.fillRect(0, 0, DW, DH);
  vctx.imageSmoothingEnabled = false;
  for (let i = 0; i < PANELS.length; i++) {
    const P = PANELS[i];
    const px = x0 + (i % 2) * (pw + gap), py = y0 + Math.floor(i / 2) * (ph + gap);
    computeScene(P.mode);
    vctx.fillStyle = PAL.bgCss; vctx.fillRect(px, py, pw, ph);
    vctx.drawImage(sceneCanvas, px + cxp, py + hh);
    vctx.fillStyle = PAL.bgCss; vctx.fillRect(px, py, pw, hh);
    vctx.fillStyle = PAL.fgCss; vctx.fillRect(px, py + hh - 2, pw, 2);
    vctx.textBaseline = 'middle';
    vctx.textAlign = 'left'; vctx.font = `800 21px ${FONT}`;
    vctx.fillText(P.label, px + 13, py + hh / 2 + 1);
    vctx.textAlign = 'right'; vctx.font = `700 12px ${FONT}`;
    vctx.globalAlpha = 0.55; vctx.fillText(P.n + ' / 04', px + pw - 13, py + hh / 2 + 1); vctx.globalAlpha = 1;
    vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 3;
    vctx.strokeRect(px + 1.5, py + 1.5, pw - 3, ph - 3);
  }
  vctx.restore();
}

function drawReel(rt) {
  const t = state.time;
  if (rt < REEL.open) {
    buildFrameArt(t); buildLights(t); buildBeam(t); computeScene('final');
    blitFull();
    drawCaption(['Making night', 'with only two colors'], 42, DH - 26);
  } else if (rt < REEL.panelsEnd) {
    buildFrameArt(t); buildLights(t); buildBeam(t);
    drawPanels();
    const idx = Math.min(3, Math.floor((rt - REEL.open) / REEL.panelLen));
    drawCaption(PANEL_CAPTIONS[idx], 27, 632);
  } else if (rt < REEL.togetherEnd) {
    buildFrameArt(t); buildLights(t); buildBeam(t); computeScene('final');
    blitFull();
    drawCaption(['Put the layers', 'together'], 42, DH - 26);
  } else if (rt < REEL.afterEnd) {
    buildFrameArt(t); buildLights(t); buildBeam(t); computeScene('final');
    blitFull();
    drawCaption(['Every window is a neuron.'], 36, DH - 26);
  } else {
    buildFrameArt(t); buildLights(t); buildBeam(t); computeScene('final');
    blitFull();
  }
}

/* ---------- minimap ---------- */
const MM = { w: 112, h: 63, k: 112 / W, x: DW - 22 - 112, y: 18 };
let mmBase = null;
function buildMinimapBase() {
  mmBase = document.createElement('canvas'); mmBase.width = MM.w; mmBase.height = MM.h;
  const c = mmBase.getContext('2d'); const img = c.createImageData(MM.w, MM.h);
  for (let y = 0; y < MM.h; y++) for (let x = 0; x < MM.w; x++) {
    const wx = (x + 0.5) / MM.k, wy = (y + 0.5) / MM.k;
    const t = tileAtScreen(wx, wy);
    if (L(t.gx, t.gy) > 0) { const o = (y * MM.w + x) * 4; img.data[o] = 255; img.data[o + 1] = 255; img.data[o + 2] = 255; img.data[o + 3] = 255; }
  }
  c.putImageData(img, 0, 0);
}
function inMinimap(rx, ry) { return state.minimap && rx >= MM.x && rx <= MM.x + MM.w && ry >= MM.y && ry <= MM.y + MM.h; }
function drawMinimap(t) {
  if (!state.minimap || !mmBase) return;
  vctx.save();
  vctx.globalAlpha = 0.72; vctx.fillStyle = PAL.bgCss; vctx.fillRect(MM.x - 3, MM.y - 3, MM.w + 6, MM.h + 6);
  vctx.globalAlpha = 0.55; vctx.drawImage(mmBase, MM.x, MM.y);
  vctx.globalAlpha = 1;
  vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1; vctx.globalAlpha = 0.45; vctx.strokeRect(MM.x - 2.5, MM.y - 2.5, MM.w + 5, MM.h + 5); vctx.globalAlpha = 1;
  if (typeof ISLE !== 'undefined' && ISLE) {
    for (const n of ISLE.neurons) {
      if (!n.lotRef) continue;
      const px0 = n.pos ? n.pos.x : n.lotRef.cx, py0 = n.pos ? n.pos.y : n.lotRef.cy;
      const mx = MM.x + px0 * MM.k, my = MM.y + py0 * MM.k;
      vctx.globalAlpha = n.building ? (0.45 + 0.4 * Math.abs(Math.sin(t * 5))) : 1;
      dot(mx, my, 2.2, n.css);
    }
  }
  // viewport rectangle
  const vx = MM.x + cam.x * MM.k, vy = MM.y + cam.y * MM.k, vw = VW * MM.k, vh = VH * MM.k;
  vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1.5; vctx.globalAlpha = 0.95; vctx.strokeRect(vx + 0.5, vy + 0.5, vw, vh); vctx.globalAlpha = 1;
  vctx.restore();
}

/* ---------- hover highlight ---------- */
function drawHover(t) {
  const h = state.hover; if (!h) return;
  const lot = h.lot, c = { x: lot.cx, y: lot.cy };
  const sx = (c.x - cam.x) * 3, sy = (c.y - cam.y) * 3;
  vctx.save();
  const w = lot.w, d = lot.d;
  const corners = [pt(c, -w / 2, -d / 2), pt(c, w / 2, -d / 2), pt(c, w / 2, d / 2), pt(c, -w / 2, d / 2)].map(q => ({ x: (q.x - cam.x) * 3, y: (q.y - cam.y) * 3 }));
  if (!h.taken) {
    vctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 4);
    vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 2; vctx.setLineDash([5, 4]);
    vctx.beginPath(); corners.forEach((q, i) => i ? vctx.lineTo(q.x, q.y) : vctx.moveTo(q.x, q.y)); vctx.closePath(); vctx.stroke();
    vctx.setLineDash([]);
    // plus sign at the centre
    vctx.lineWidth = 2.5; vctx.beginPath(); vctx.moveTo(sx - 7, sy - 4); vctx.lineTo(sx + 7, sy - 4); vctx.moveTo(sx, sy - 11); vctx.lineTo(sx, sy + 3); vctx.stroke();
    vctx.globalAlpha = 1;
  } else if (h.neuron) {
    vctx.strokeStyle = h.neuron.css; vctx.lineWidth = 2;
    vctx.beginPath(); corners.forEach((q, i) => i ? vctx.lineTo(q.x, q.y) : vctx.moveTo(q.x, q.y)); vctx.closePath(); vctx.stroke();
  }
  vctx.restore();
}

/* ---------- morning roll-call ---------- */
function drawMorning() {
  const m = state.morning; if (m <= 0 || state.reel !== null) return;
  const ns = ISLE.neurons;
  const shown = ns.slice(0, 8), more = ns.length - shown.length;
  const cols = shown.length > 4 ? 2 : 1, perCol = Math.ceil(Math.max(1, shown.length) / cols);
  const rows = perCol;
  const colW = 300, rowH = 27;
  const foot1 = 'Click a dashed plot to move someone in  ·  drag or scroll to look around  ·  N for a quick newcomer';
  const foot2 = 'Each day lasts 2.5 minutes: the crew builds by day, sleeps at night, babies grow up';
  vctx.save();
  vctx.font = `600 13.5px ${FONT}`;
  const foot = vctx.measureText(foot1).width + 52 > 620 ? foot2 : foot1;
  const w = Math.max(cols === 2 ? 664 : 600, Math.ceil(vctx.measureText(foot).width) + 56), padX = 26, padY = 20;
  const h = padY + 46 + rows * rowH + 10 + 40 + (more > 0 ? 22 : 0) + padY;
  const x = Math.round((DW - w) / 2), y = DH - 24 - h;
  vctx.globalAlpha = clamp(m / 0.6, 0, 1);
  panelBox(x, y, w, h);
  vctx.fillStyle = PAL.fgCss; vctx.textBaseline = 'alphabetic'; vctx.textAlign = 'left';
  vctx.font = `800 25px ${FONT}`;
  vctx.fillText(`Day ${ISLE.day} on Glimmer Isle`, x + padX, y + padY + 22);
  vctx.font = `600 13px ${FONT}`; vctx.globalAlpha *= 0.62; vctx.textAlign = 'right';
  vctx.fillText(`${ns.length} neuron${ns.length === 1 ? '' : 's'} · one colour each`, x + w - padX, y + padY + 21);
  vctx.globalAlpha = clamp(m / 0.6, 0, 1); vctx.textAlign = 'left';
  // rows in columns
  for (let i = 0; i < shown.length; i++) {
    const n = shown[i];
    const col = Math.floor(i / perCol), row = i % perCol;
    const rx = x + padX + col * colW, ry = y + padY + 52 + row * rowH;
    dot(rx + 6, ry + 7, 5.5, n.css);
    vctx.fillStyle = PAL.fgCss; vctx.font = `700 15px ${FONT}`; vctx.textBaseline = 'middle';
    vctx.fillText(n.name, rx + 19, ry + 8);
    // bar
    const bx = rx + 130, bw = 92;
    vctx.globalAlpha *= 0.35; vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1.5; vctx.strokeRect(bx + 0.5, ry + 3.5, bw, 8);
    vctx.globalAlpha = clamp(m / 0.6, 0, 1);
    vctx.fillStyle = n.css; vctx.fillRect(bx + 2, ry + 5, Math.max(0, (bw - 3) * clamp(n.act, 0, 1)), 6);
    vctx.fillStyle = PAL.fgCss; vctx.font = `600 13px ${MONO}`; vctx.textAlign = 'right';
    vctx.fillText(n.act.toFixed(2), rx + colW - 22, ry + 8); vctx.textAlign = 'left';
    vctx.textBaseline = 'alphabetic';
  }
  let fy = y + padY + 52 + rows * rowH + 12;
  vctx.globalAlpha = clamp(m / 0.6, 0, 1);
  if (more > 0) { vctx.font = `600 13px ${FONT}`; vctx.globalAlpha *= 0.62; vctx.fillText(`… and ${more} more neuron${more === 1 ? '' : 's'}`, x + padX, fy + 4); vctx.globalAlpha = clamp(m / 0.6, 0, 1); fy += 22; }
  vctx.font = `600 13.5px ${FONT}`; vctx.globalAlpha *= 0.7; vctx.fillStyle = PAL.fgCss;
  vctx.fillText(foot, x + padX, fy + 10);
  vctx.restore();
}

/* ---------- name prompt for a new neuron ---------- */
function drawInput(now) {
  const inp = state.input; if (!inp) return;
  const w = 564, h = 176, x = Math.round((DW - w) / 2), y = DH - 24 - h;
  vctx.save();
  panelBox(x, y, w, h);
  vctx.fillStyle = PAL.fgCss; vctx.textAlign = 'left'; vctx.textBaseline = 'alphabetic';
  vctx.font = `800 23px ${FONT}`;
  vctx.fillText('A new neuron wants to move in', x + 26, y + 42);
  vctx.font = `600 13.5px ${FONT}`; vctx.globalAlpha = 0.65;
  vctx.fillText('It decides its own house, its own place among the others, and glows in its own colour.', x + 26, y + 64);
  vctx.globalAlpha = 1;
  // input field
  const fx = x + 26, fy = y + 80, fw = w - 52, fh = 44;
  vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 2; vctx.strokeRect(fx + 1, fy + 1, fw - 2, fh - 2);
  vctx.font = `700 24px ${FONT}`; vctx.textBaseline = 'middle';
  const shown = inp.text || 'name';
  vctx.globalAlpha = inp.text ? 1 : 0.35;
  vctx.fillText(shown, fx + 14, fy + fh / 2 + 1);
  const tw = vctx.measureText(shown).width;
  vctx.globalAlpha = 1;
  if ((now % 1000) < 560) { vctx.fillRect(fx + 14 + (inp.text ? tw + 3 : 0), fy + 10, 2.5, fh - 20); }
  vctx.font = `600 13px ${FONT}`; vctx.globalAlpha = 0.65; vctx.textBaseline = 'alphabetic';
  vctx.fillText('type a name  ·  Enter = move in  ·  Esc = cancel', x + 26, y + h - 18);
  vctx.restore();
}

/* ---------- mind card ---------- */
function drawCard(t) {
  const c = state.card; if (!c) return;
  const n = c.neuron;
  const w = 372, h = 468, x = DW - 24 - w, y = 96;
  vctx.save();
  panelBox(x, y, w, h);
  const px = x + 24;
  // header
  dot(px + 9, y + 34, 9, n.css);
  vctx.fillStyle = PAL.fgCss; vctx.textAlign = 'left'; vctx.textBaseline = 'middle';
  vctx.font = `800 25px ${FONT}`; vctx.fillText(n.name, px + 27, y + 35);
  vctx.font = `600 12.5px ${FONT}`; vctx.globalAlpha = 0.62;
  vctx.fillText(`No. ${String(n.idx + 1).padStart(2, '0')} · hue ${Math.round(n.hue)}° · ${n.stage === 'adult' ? 'grown-up' : n.stage} ${Math.min(n.age, 9).toFixed(1)}d · moved in Day ${n.joinedDay}`, px, y + 62);
  vctx.globalAlpha = 1;
  vctx.font = `700 15px ${FONT}`; vctx.fillText(temperament(n), px, y + 86);
  // activation
  vctx.font = `800 40px ${FONT}`; vctx.textBaseline = 'alphabetic';
  vctx.fillText(n.act.toFixed(2), px, y + 138);
  vctx.font = `600 12.5px ${FONT}`; vctx.globalAlpha = 0.62;
  const doing = n.stage !== 'adult' ? (n.stage === 'baby' ? 'a baby — toddling about' : 'a child — exploring the island')
    : n.state === 'home' ? 'home, fast asleep'
    : n.job ? ({ house: 'building a house', road: 'paving a lane', chop: 'chopping pines for logs', quarry: 'cutting stone at the quarry' }[n.job.type] || 'working') + (n.state === 'work' ? ' — hammering' : ' — on the way')
      : 'out wandering';
  vctx.fillText(doing, px + 104, y + 136);
  vctx.globalAlpha = 1;
  // bar
  const bw = w - 48;
  vctx.globalAlpha = 0.3; vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1.5; vctx.strokeRect(px + 0.5, y + 150.5, bw, 10);
  vctx.globalAlpha = 1; vctx.fillStyle = n.css; vctx.fillRect(px + 2, y + 152, Math.max(0, (bw - 3) * clamp(n.act, 0, 1)), 7);
  // sparkline
  const sx0 = px, sy0 = y + 176, sw = bw, sh = 42;
  vctx.globalAlpha = 0.3; vctx.strokeRect(sx0 + 0.5, sy0 + 0.5, sw, sh); vctx.globalAlpha = 1;
  vctx.save(); vctx.beginPath(); vctx.rect(sx0, sy0, sw, sh); vctx.clip();
  vctx.strokeStyle = n.css; vctx.lineWidth = 2.2; vctx.beginPath();
  const L = n.hist.length;
  for (let i = 0; i < L; i++) {
    const v = n.hist[(n.histPos + i) % L] || 0.5;
    const hx = sx0 + 3 + (sw - 6) * i / (L - 1), hy = sy0 + sh - 4 - (sh - 8) * clamp(v, 0, 1);
    if (i === 0) vctx.moveTo(hx, hy); else vctx.lineTo(hx, hy);
  }
  vctx.stroke(); vctx.restore();
  // the arithmetic
  let ty = y + 244;
  vctx.font = `800 12px ${FONT}`; vctx.globalAlpha = 0.62; vctx.textBaseline = 'alphabetic';
  vctx.fillText('WHAT IT IS THINKING RIGHT NOW', px, ty);
  vctx.globalAlpha = 1;
  ty += 8;
  vctx.font = `500 13.5px ${MONO}`;
  for (let i = 0; i < 6; i++) {
    ty += 19.5;
    vctx.globalAlpha = 0.66; vctx.textAlign = 'left'; vctx.fillText(NEURON_IN[i], px, ty);
    vctx.textAlign = 'right';
    const xv = n.lastX[i], wv = n.w[i];
    const sign = (v, d) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d);
    vctx.fillText(`${xv === 1 ? '1.00' : sign(xv, 2)} × ${sign(wv, 2)} = ${sign(xv * wv, 2)}`, px + bw, ty);
    vctx.textAlign = 'left'; vctx.globalAlpha = 1;
  }
  ty += 24;
  vctx.fillStyle = n.css;
  vctx.font = `700 13.5px ${MONO}`;
  const outs = (n.out >= 0 ? '+' : '−') + Math.abs(n.out).toFixed(2);
  vctx.fillText(`tanh(Σ · 1.15) = ${outs}   →   activation ${n.act.toFixed(2)}`, px, ty);
  vctx.fillStyle = PAL.fgCss;
  // neighbours
  ty += 22; vctx.font = `600 12.5px ${FONT}`; vctx.globalAlpha = 0.62;
  const nb = nearestNeighbours(n, 3).map(m => m.name).join(', ') || 'nobody yet';
  vctx.fillText('closest neighbours: ' + nb, px, ty);
  vctx.globalAlpha = 0.55; vctx.fillText('Esc or click elsewhere to close', px, y + h - 18);
  vctx.restore();
}
function nearestNeighbours(n, k) {
  if (!n.lotRef) return [];
  return ISLE.neurons.filter(m => m !== n && m.lotRef).map(m => ({ m, d: Math.hypot(m.lotRef.cx - n.lotRef.cx, m.lotRef.cy - n.lotRef.cy) })).sort((a, b) => a.d - b.d).slice(0, k).map(o => o.m);
}

/* ---------- hover tooltip ---------- */
function drawTooltip() {
  const h = state.hover; if (!h || !state.pointer.inside || state.dragging) return;
  const px = state.pointer.x * 3 + 16, py = state.pointer.y * 3 - 30;
  let text, col = PAL.fgCss;
  if (!h.taken) text = 'move a neuron in here';
  else if (h.neuron) { text = `${h.neuron.name} · ${h.neuron.act.toFixed(2)}`; col = h.neuron.css; }
  else return;
  vctx.save(); vctx.font = `700 13px ${FONT}`; vctx.textBaseline = 'middle';
  const tw = vctx.measureText(text).width + (h.taken && h.neuron ? 28 : 18);
  const x = clamp(px, 6, DW - tw - 6), y = clamp(py, 6, DH - 30);
  vctx.fillStyle = PAL.bgCss; vctx.globalAlpha = 0.92; vctx.fillRect(x, y, tw, 24); vctx.globalAlpha = 1;
  vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1.5; vctx.strokeRect(x + 0.75, y + 0.75, tw - 1.5, 22.5);
  let tx = x + 9;
  if (h.taken && h.neuron) { dot(x + 12, y + 12, 4, col); tx = x + 21; }
  vctx.fillStyle = PAL.fgCss; vctx.textAlign = 'left'; vctx.fillText(text, tx, y + 12.5);
  vctx.restore();
}

/* ================================================================
   POINTER / CAMERA INTERACTION
================================================================ */
const lotAtTile = new Map();
function buildLotIndex() { lotAtTile.clear(); for (const lot of lots) for (let y = lot.gy; y < lot.gy + lot.d; y++) for (let x = lot.gx; x < lot.gx + lot.w; x++) lotAtTile.set(y * N + x, lot.idx); }
function neuronAtLot(lotIdx) { for (const n of ISLE.neurons) if (n.lot === lotIdx) return n; return null; }
function lotAtWorld(wx, wy) {
  // test the point against every plot's isometric footprint (and the house body above it)
  let best = null, bestScore = 1e9;
  for (const lot of lots) {
    if (lot.lane >= 0 && !lanes[lot.lane].built) continue;      // plots open once their lane is paved
    const dx = wx - lot.cx, dy = wy - lot.cy;
    const a = (dx / HW + dy / HH) / 2, b = (dy / HH - dx / HW) / 2;
    if (Math.abs(a) <= lot.w / 2 + 0.24 && Math.abs(b) <= lot.d / 2 + 0.24) return lot;
    const over = Math.max(Math.abs(a) - lot.w / 2, Math.abs(b) - lot.d / 2);
    if (over < 0.5 && dy < 0 && dy > -34) { const sc = over + (-dy) * 0.015; if (sc < bestScore) { bestScore = sc; best = lot; } }
  }
  return best;
}
function updateHover() {
  state.hover = null;
  if (state.reel !== null || state.card || state.input || state.dragging || !state.pointer.inside) return;
  const wx = cam.x + state.pointer.x, wy = cam.y + state.pointer.y;
  if (inMinimap(state.pointer.x * 3, state.pointer.y * 3)) return;
  const lot = lotAtWorld(wx, wy);
  if (!lot) return;
  state.hover = { lot, taken: lot.taken, neuron: lot.taken ? neuronAtLot(lot.idx) : null };
}

const ptr = { down: false, x: 0, y: 0, sx: 0, sy: 0, moved: false };
function viewPos(e) { const r = view.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * VW, y: (e.clientY - r.top) / r.height * VH }; }
view.addEventListener('pointerdown', (e) => {
  const p = viewPos(e); state.pointer = { x: p.x, y: p.y, inside: true };
  if (state.reel !== null) return;
  view.setPointerCapture(e.pointerId);
  ptr.down = true; ptr.x = ptr.sx = e.clientX; ptr.y = ptr.sy = e.clientY; ptr.moved = false;
  view.classList.add('grabbing');
});
view.addEventListener('pointermove', (e) => {
  const p = viewPos(e); state.pointer = { x: p.x, y: p.y, inside: p.x >= 0 && p.y >= 0 && p.x < VW && p.y < VH };
  if (!ptr.down) return;
  const r = view.getBoundingClientRect();
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  if (!ptr.moved && Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy) > 5) { ptr.moved = true; state.dragging = true; }
  if (ptr.moved) setCam(cam.x - dx * VW / r.width, cam.y - dy * VH / r.height);
  ptr.x = e.clientX; ptr.y = e.clientY;
  if (ptr.moved) { state.morning = 0; state.card = null; if (state.input) state.input = null; }
});
function endPointer(e) {
  if (!ptr.down) return;
  ptr.down = false; state.dragging = false; view.classList.remove('grabbing');
  try { view.releasePointerCapture(e.pointerId); } catch (err) { }
  if (!ptr.moved) handleClick();
}
view.addEventListener('pointerup', endPointer);
view.addEventListener('pointercancel', endPointer);
view.addEventListener('pointerleave', () => { if (!ptr.down) state.pointer.inside = false; });
view.addEventListener('wheel', (e) => {
  if (state.reel !== null) return;
  e.preventDefault();
  state.morning = 0; state.card = null;
  setCam(cam.x + e.deltaX * 0.6, cam.y + e.deltaY * 0.6);
}, { passive: false });

function handleClick() {
  if (!state.pointer.inside) return;
  const rx = state.pointer.x * 3, ry = state.pointer.y * 3;
  if (inMinimap(rx, ry)) {
    // jump the camera to that spot on the little map
    const cx = (rx - MM.x) / MM.k, cy = (ry - MM.y) / MM.k;
    setCam(cx - VW / 2, cy - VH / 2); state.morning = 0; state.card = null; return;
  }
  if (state.morning > 0) { state.morning = 0.0001; return; }   // first click just dismisses the roll-call
  if (state.input) { state.input = null; return; }
  if (state.card) { state.card = null; return; }
  const wx = cam.x + state.pointer.x, wy = cam.y + state.pointer.y;
  const lot = lotAtWorld(wx, wy);
  if (!lot) return;
  if (lot.taken) {
    const n = neuronAtLot(lot.idx);
    if (n) state.card = { neuron: n };
  } else {
    state.input = { lot: lot.idx, text: '', at: performance.now() };
  }
}

/* ---------- newcomer ---------- */
function joinAt(lotIdx, name) {
  const n = addNewcomer(name, lotIdx);
  if (!n) { toast('No free plot for another neuron'); return null; }
  return n;
}
function quickNewcomer() {
  const n = addNewcomer(null, null);
  if (!n) { toast('The island is full — every plot is taken'); return null; }
  toast(`${n.name} moved in — building a house on Day ${ISLE.day} · hue ${Math.round(n.hue)}°`);
  return n;
}
/* called by the job system when something finishes */
function isleBuilt(res, j, builder) {
  if (j && j.type === 'road') {
    const lane = lanes[j.lane];
    toast(`${builder.name} paved a new lane — ${lane.lots.length} fresh plot${lane.lots.length === 1 ? '' : 's'} opened`);
  } else if (j && j.type === 'house' && j.byPlayer) {
    toast(`${res.name}'s house is finished — ${builder.name} built it in ${Math.max(1, Math.round(j.dur))}s`);
  }
  buildLotIndex();
}
function isleNewDay(day) { saveIsle(); if (state.reel === null) toast(`Day ${day} on Glimmer Isle`); }
function isleGrewUp(n) { if (state.reel === null) toast(`${n.name} grew up and joined the crew`); }

/* little status strip, top-left: day, clock, stores, population, jobs done */
function drawHud(t) {
  if (!ISLE) return;
  const sun = ISLE.sun == null ? 1 : ISLE.sun;
  const adults = ISLE.neurons.filter(n => n.stage === 'adult').length, little = ISLE.neurons.length - adults;
  const built = ISLE.jobs.filter(j => j.state === 2 && j.type === 'house').length, total = ISLE.jobs.filter(j => j.type === 'house').length;
  const l1 = `Day ${ISLE.day}  ·  ${clockText(ISLE.clock)}`;
  const l2 = `logs ${ISLE.res.logs}  ·  stone ${ISLE.res.stone}`;
  const l3 = `${adults} grown · ${little} little · ${built}/${total} houses`;
  const w = 250, h = 70, x = 18, y = 16;
  vctx.save();
  vctx.globalAlpha = 0.8; vctx.fillStyle = PAL.bgCss; vctx.fillRect(x, y, w, h); vctx.globalAlpha = 1;
  vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1.5; vctx.strokeRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5);
  // sun / moon glyph
  const gx = x + w - 26, gy = y + 23;
  vctx.strokeStyle = PAL.fgCss; vctx.fillStyle = PAL.fgCss; vctx.lineWidth = 1.8;
  if (sun > 0.5) {
    vctx.beginPath(); vctx.arc(gx, gy, 5.5, 0, 6.2832); vctx.fill();
    for (let i = 0; i < 8; i++) { const a = i * 0.785; vctx.beginPath(); vctx.moveTo(gx + Math.cos(a) * 8, gy + Math.sin(a) * 8); vctx.lineTo(gx + Math.cos(a) * 11, gy + Math.sin(a) * 11); vctx.stroke(); }
  } else {
    vctx.beginPath(); vctx.arc(gx, gy, 6.5, 0, 6.2832); vctx.fill();
    vctx.fillStyle = PAL.bgCss; vctx.beginPath(); vctx.arc(gx + 3.5, gy - 2.5, 6.2, 0, 6.2832); vctx.fill();
    vctx.fillStyle = PAL.fgCss; vctx.fillRect(gx + 6, gy - 6, 1.5, 1.5); vctx.fillRect(gx + 9, gy + 1, 1.5, 1.5); vctx.fillRect(gx + 4, gy + 8, 1.5, 1.5);
  }
  vctx.textAlign = 'left'; vctx.textBaseline = 'alphabetic';
  vctx.fillStyle = PAL.fgCss; vctx.font = `800 17px ${FONT}`; vctx.fillText(l1, x + 12, y + 25);
  vctx.font = `600 12.5px ${FONT}`; vctx.globalAlpha = 0.86; vctx.fillText(l2, x + 12, y + 44); vctx.fillText(l3, x + 12, y + 60);
  vctx.restore();
}

/* every person's name floats above their head */
function drawNames(t) {
  if (!ISLE) return;
  vctx.save();
  vctx.font = `700 10.5px ${FONT}`; vctx.textAlign = 'center'; vctx.textBaseline = 'bottom'; vctx.lineJoin = 'round';
  for (const n of ISLE.neurons) {
    if (!n.pos || n.state === 'home') continue;
    const rx = (n.pos.x - cam.x) * 3, ry = (n.pos.y - cam.y) * 3;
    if (rx < -40 || rx > DW + 40 || ry < 8 || ry > DH + 30) continue;
    const yy = ry - (n.stage === 'adult' ? 36 : n.stage === 'child' ? 30 : 24);
    vctx.lineWidth = 3.4; vctx.strokeStyle = PAL.bgCss; vctx.strokeText(n.name, rx, yy);
    vctx.fillStyle = n.css; vctx.fillText(n.name, rx, yy);
  }
  vctx.restore();
}
function jobRemain(j) {
  if (j.type === 'chop') return Math.max(0, ((j.trees.length - (j.cur || 0)) - (j.curP || 0)) * j.dur);
  return Math.max(0, j.dur * (1 - (j.progress || 0)));
}

/* little build-timer bars floating over every job in progress (staggered so they never stack) */
function drawProgress(t) {
  if (!ISLE) return;
  vctx.save();
  const rects = [];
  const fits = (r) => { for (const q of rects) if (!(r.x + r.w + 4 < q.x || q.x + q.w + 4 < r.x || r.y + r.h + 4 < q.y || q.y + q.h + 4 < r.y)) return false; return true; };
  const jobs = ISLE.jobs;
  for (const j of jobs) {
    if (j.state !== 1) continue;
    const s = jobSite(j);
    const rx = (s.x - cam.x) * 3, ry = (s.y - cam.y) * 3;
    if (rx < -90 || rx > DW + 90 || ry < -40 || ry > DH + 80) continue;
    const started = j.progress > 0.004;
    if (!started) {
      if (j.type === 'house') {
        // worker still on the way: a small bouncing tab over the plot
        const lot = lots[j.lot];
        const w = j.resident && j.resident.css ? j.resident.css : PAL.fgCss;
        const hx = (lot.cx - cam.x) * 3, hy = (lot.cy - cam.y) * 3 - 18 - Math.round(3 * Math.abs(Math.sin(t * 5 + j.lot)));
        vctx.fillStyle = PAL.bgCss; vctx.globalAlpha = 0.85; vctx.fillRect(hx - 9, hy - 7, 18, 13); vctx.globalAlpha = 1;
        vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1.5; vctx.strokeRect(hx - 8.25, hy - 6.25, 16.5, 11.5);
        vctx.fillStyle = w; vctx.fillRect(hx - 4, hy - 3, 8, 3);
      }
      continue;
    }
    const worker = j.worker != null ? ISLE.neurons[j.worker] : null;
    const col = worker ? worker.css : (j.type === 'house' && j.resident ? j.resident.css : PAL.fgCss);
    const label = `${jobLabel(j)}  ${Math.round((j.progress || 0) * 100)}%  ·  ${jobRemain(j).toFixed(1)}s`;
    vctx.font = `700 11px ${FONT}`;
    const tw = Math.ceil(vctx.measureText(label).width);
    const bw = Math.max(tw, 60) + 4, bh = 28;
    // try a few slots above the site, then sides, until the label doesn't overlap another one
    const cands = [[0, -52], [0, -82], [0, -112], [0, -142], [86, -46], [-86, -46], [100, -76], [-100, -76]];
    let bx = Math.round(rx - bw / 2 - 5), by = Math.round(ry - 52), rr = null;
    for (const c of cands) {
      const x0 = Math.round(rx + c[0] - bw / 2 - 5), y0 = Math.round(ry + c[1] - 22);
      if (x0 < 4 || y0 < 4 || x0 + bw + 10 > DW - 4) continue;
      const r0 = { x: x0, y: y0, w: bw + 10, h: bh };
      if (fits(r0)) { bx = x0; by = y0; rr = r0; break; }
    }
    if (!rr) continue;                                  // no room nearby: skip this label (bar still visible on site)
    rects.push(rr);
    vctx.fillStyle = PAL.bgCss; vctx.globalAlpha = 0.9; vctx.fillRect(bx, by, bw + 10, bh); vctx.globalAlpha = 1;
    vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1.5; vctx.strokeRect(bx + 0.75, by + 0.75, bw + 8.5, bh - 1.5);
    vctx.fillStyle = PAL.fgCss; vctx.textAlign = 'center'; vctx.textBaseline = 'middle';
    vctx.fillText(label, bx + (bw + 10) / 2, by + 9);
    const tx = bx + 5, ty = by + 18, tw2 = bw - 2;
    vctx.globalAlpha = 0.3; vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1; vctx.strokeRect(tx + 0.5, ty + 0.5, tw2 - 1, 5); vctx.globalAlpha = 1;
    vctx.fillStyle = col; vctx.fillRect(tx + 2, ty + 2, Math.max(0, (tw2 - 4) * clamp(j.progress, 0, 1)), 3);
  }
  vctx.restore();
}

/* ================================================================
   MAIN LOOP
================================================================ */
const keys = Object.create(null);
let lastNow = 0, lastReelDraw = 0, saveT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000) || 0);
  lastNow = now;

  if (!state.paused) {
    state.time += dt * state.speed;
    if (state.reel !== null) { state.reel += dt; if (state.reel >= REEL.end) endReel(); }
    updateNeurons(state.time, dt);
    saveT += dt; if (saveT > 1.0) { saveT = 0; saveIsle(); }
    audio.tick(dt, true);
    if (state.morning > 0) state.morning -= dt;
  }

  // keyboard panning
  if (state.reel === null && !state.input) {
    let dx = 0, dy = 0;
    if (keys.arrowleft || keys.a) dx -= 1; if (keys.arrowright || keys.d) dx += 1;
    if (keys.arrowup || keys.w) dy -= 1; if (keys.arrowdown || keys.s) dy += 1;
    if (dx || dy) { setCam(cam.x + dx * 190 * dt, cam.y + dy * 190 * dt); if (state.morning > 0) state.morning = 0; }
  }

  if (state.reel !== null) {
    const inPanels = state.reel >= REEL.open && state.reel < REEL.panelsEnd;
    if (!inPanels || now - lastReelDraw > 30) { drawReel(state.reel); lastReelDraw = now; }
  } else {
    renderMode(state.layer, state.time);
    blitFull();
    updateHover();
    drawHover(state.time);
    drawNames(state.time);
    drawProgress(state.time);
    drawMinimap(state.time);
    drawTooltip();
    drawHud(state.time);
    drawMorning();
    drawCard(state.time);
    drawInput(now);
  }
}

/* ================================================================
   CONTROLS
================================================================ */
function setLayer(layer) {
  if (state.reel !== null) stopReel(false);
  state.layer = layer;
}
function startReel() {
  if (state.reel !== null) return;
  state.input = null; state.card = null; state.morning = 0;
  state.prevLayer = state.layer;
  state.reel = 0.0001; state.layer = 'final';
  setCam(CAM_HOME.x, CAM_HOME.y);
}
function stopReel(restore) {
  state.reel = null;
  if (restore !== false) state.layer = state.prevLayer || 'world';
}
function endReel() { stopReel(true); }

function toggleSound() {
  const want = !state.sound;
  state.sound = want ? !!audio.setEnabled(true) : (audio.setEnabled(false), false);
  toast(state.sound ? 'Sound on — surf, pad, a far bell buoy' : 'Sound off');
}
function toggleFull() {
  const el = document.documentElement;
  if (!document.fullscreenElement) { (el.requestFullscreen || el.webkitRequestFullscreen || (() => { })).call(el); }
  else { (document.exitFullscreen || document.webkitExitFullscreen || (() => { })).call(document); }
}

/* ---------- recording to WebM (local, no server) ---------- */
let recorder = null, recChunks = [];
function toggleRec() {
  if (recorder && recorder.state === 'recording') { recorder.stop(); return; }
  if (!view.captureStream || !window.MediaRecorder) { toast('Recording is not supported in this browser'); return; }
  const stream = view.captureStream(60);
  const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const mimeType = types.find(t => MediaRecorder.isTypeSupported(t)) || '';
  try { recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 9000000 }); }
  catch (e) { toast('Recording failed to start'); recorder = null; return; }
  recChunks = [];
  recorder.ondataavailable = (e) => { if (e.data && e.data.size) recChunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(recChunks, { type: 'video/webm' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'glimmer-isle.webm';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    recorder = null; state.recording = false;
    toast('Saved glimmer-isle.webm (' + (blob.size / 1048576).toFixed(1) + ' MB)');
  };
  recorder.start(250);
  state.recording = true;
  toast('Recording… press R again to stop');
}

/* ---------- toast ---------- */
let toastTimer = 0;
function toast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
}

window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  keys[k] = true;

  // typing a newcomer's name
  if (state.input) {
    const inp = state.input;
    if (k === 'enter') {
      const nm = (inp.text || '').trim();
      state.input = null;
      const n = joinAt(inp.lot, nm || suggestName());
      if (n) toast(`${n.name} moved in — building a house on Day ${ISLE.day} · hue ${Math.round(n.hue)}°`);
    } else if (k === 'escape') { state.input = null; }
    else if (k === 'backspace') { inp.text = inp.text.slice(0, -1); }
    else if (e.key.length === 1 && inp.text.length < 16) { inp.text += e.key; }
    if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
    return;
  }

  if (k >= '1' && k <= '5') { setLayer(['final', 'world', 'darkness', 'lights', 'beam'][+k - 1]); e.preventDefault(); }
  else if (k === ' ') { state.paused = !state.paused; e.preventDefault(); }
  else if (k === 'b') { if (state.reel !== null) stopReel(true); else startReel(); }
  else if (k === 'escape') { if (state.reel !== null) stopReel(true); else if (state.card) state.card = null; else if (state.morning > 0) state.morning = 0; }
  else if (k === 'c') { applyPalette(state.palIdx + 1); toast('Ink: ' + PALETTES[state.palIdx].name); }
  else if (k === 's') { toggleSound(); }
  else if (k === 'f') { toggleFull(); }
  else if (k === 'r') { toggleRec(); }
  else if (k === 'm') { state.minimap = !state.minimap; }
  else if (k === 'n') { quickNewcomer(); }
  else if (k === 'enter') { if (state.morning > 0) state.morning = 0; }
  else if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
});

/* ================================================================
   BOOT
================================================================ */
const audio = new AmbientAudio();
const q = new URLSearchParams(location.search);
buildIsland();
buildLotIndex();
buildMinimapBase();
applyPalette(0);
fit();
if (q.has('pal')) applyPalette(parseInt(q.get('pal'), 10) || 0);

if (q.get('reset') === '1') wipeSave();
if (q.get('fresh') === '1') islePersist = false;
let loaded = false;
if (q.get('fresh') !== '1') loaded = loadIsle();
if (!loaded) seedFreshIsle();          // fresh island: You + six neighbours, the rest is queued
else saveIsle();                       // today's visit counted

updateNeurons(state.time, 0);
addEventListener('beforeunload', () => saveIsle());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveIsle(); });
setCam(CAM_HOME.x, CAM_HOME.y);
if (q.has('cam')) { const p = q.get('cam').split(',').map(Number); if (p.length === 2 && p.every(isFinite)) setCam(p[0], p[1]); }
if (q.has('t')) state.time = parseFloat(q.get('t')) || 0;
if (q.has('speed')) state.speed = parseFloat(q.get('speed')) || 1;
if (q.get('paused') === '1') state.paused = true;
if (q.get('map') === '0') state.minimap = false;
if (q.get('morning') === '0') state.morning = 0;
if (q.has('reel')) { startReel(); state.reel = parseFloat(q.get('reel')) || 0.01; if (q.get('paused') === '1') state.paused = true; }
else if (q.has('layer')) { state.layer = q.get('layer'); state.prevLayer = state.layer; }

window.__glimmer = {
  state, REEL, cam, lots, PALETTES, setCam, startReel, stopReel, setLayer, applyPalette, toggleSound, toggleRec,
  joinAt, quickNewcomer, morningOff() { state.morning = 0; }, openCard(lotIdx) { const n = neuronAtLot(lotIdx); if (n) state.card = { neuron: n }; },
  isle() { return ISLE; }, lanes, jobs() { return ISLE.jobs; }, save: saveIsle, jobSite,
  panBy(dx, dy) { setCam(cam.x + dx, cam.y + dy); },
  selectLot(lotIdx) { state.input = { lot: lotIdx, text: '', at: performance.now() }; },
  renderAt(t, mode) { state.time = t; state.paused = true; if (state.reel === null && mode) state.layer = mode; },
};
requestAnimationFrame((now) => { lastNow = now; frame(now); });
