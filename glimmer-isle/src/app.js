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
  morning: 10, input: null, card: null, minimap: true, hover: null, dragging: false, setup: null,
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
  if (h.free) {
    // free land: a little plus that says "a newcomer could settle here"
    const sx = state.pointer.x * 3, sy = state.pointer.y * 3;
    vctx.save();
    vctx.globalAlpha = 0.4 + 0.35 * Math.sin(t * 4.4);
    vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 2.4; vctx.lineCap = 'round';
    vctx.beginPath(); vctx.moveTo(sx - 7, sy - 2); vctx.lineTo(sx + 7, sy - 2); vctx.moveTo(sx, sy - 9); vctx.lineTo(sx, sy + 5); vctx.stroke();
    vctx.restore();
    return;
  }
  if (!h.lot) return;
  const lot = h.lot, c = { x: lot.cx, y: lot.cy };
  const w = lot.w, d = lot.d;
  const corners = [pt(c, -w / 2, -d / 2), pt(c, w / 2, -d / 2), pt(c, w / 2, d / 2), pt(c, -w / 2, d / 2)].map(q => ({ x: (q.x - cam.x) * 3, y: (q.y - cam.y) * 3 }));
  if (h.neuron) {
    vctx.save();
    vctx.strokeStyle = h.neuron.css; vctx.lineWidth = 2;
    vctx.beginPath(); corners.forEach((q, i) => i ? vctx.lineTo(q.x, q.y) : vctx.moveTo(q.x, q.y)); vctx.closePath(); vctx.stroke();
    vctx.restore();
  }
}

/* ---------- the opening question: how many people wake on the island? ---------- */
function drawSetup(now) {
  const st = state.setup; if (!st || state.reel !== null) return;
  const w = 640, h = 256, x = Math.round((DW - w) / 2), y = Math.round((DH - h) / 2) - 12;
  vctx.save();
  panelBox(x, y, w, h);
  vctx.fillStyle = PAL.fgCss; vctx.textAlign = 'center'; vctx.textBaseline = 'alphabetic';
  vctx.font = `800 34px ${FONT}`;
  vctx.fillText('How many neurons wake up?', DW / 2, y + 54);
  vctx.font = `600 13.5px ${FONT}`; vctx.globalAlpha = 0.66;
  vctx.fillText('Raw wilderness: no roads, no plots, no houses. They will create everything themselves —', DW / 2, y + 82);
  vctx.fillText('choosing plots, laying stone trails, chopping pines, dragging logs and raising homes.', DW / 2, y + 101);
  vctx.globalAlpha = 1;
  const fw = 196, fh = 62, fx = Math.round(DW / 2 - fw / 2), fy = y + 122;
  vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 2.5; vctx.strokeRect(fx + 1.25, fy + 1.25, fw - 2.5, fh - 2.5);
  vctx.font = `800 38px ${FONT}`; vctx.textBaseline = 'middle';
  const txt = st.text || '6';
  vctx.globalAlpha = st.text ? 1 : 0.35;
  vctx.fillText(txt, DW / 2, fy + fh / 2 + 2);
  const tw = vctx.measureText(txt).width;
  vctx.globalAlpha = 1;
  if ((now % 1000) < 560) vctx.fillRect(DW / 2 + tw / 2 + 6, fy + 13, 2.5, fh - 26);
  vctx.font = `600 13px ${FONT}`; vctx.globalAlpha = 0.7; vctx.textBaseline = 'alphabetic';
  vctx.fillText('type a number (1 – 24)   ·   Enter to wake the island   ·   each one is a little mind with its own colour', DW / 2, y + h - 22);
  vctx.restore();
}
function confirmSetup() {
  const st = state.setup; if (!st) return;
  const cnt = clamp(parseInt(st.text || '6', 10) || 6, 1, 24);
  state.setup = null;
  beginIsland(cnt);
  updateNeurons(state.time, 0);
  state.morning = 0;
  if (state.reel === null) toast(`Day 1 — ${cnt} neuron${cnt === 1 ? '' : 's'} wake on Glimmer Isle`);
}

/* ---------- morning roll-call ---------- */
function drawMorning() {
  const m = state.morning; if (m <= 0 || state.reel !== null) return;
  const ns = ISLE.neurons;
  const shown = ns.slice(0, 8), more = ns.length - shown.length;
  const cols = shown.length > 4 ? 2 : 1, perCol = Math.ceil(Math.max(1, shown.length) / cols);
  const rows = perCol;
  const colW = 300, rowH = 27;
  const foot1 = 'Click any land to invite another neuron  ·  drag or scroll to look around  ·  N for a quick newcomer';
  const foot2 = 'Each day lasts 2.5 minutes: they build by day, sleep at night, babies grow up';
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
  vctx.fillText('A new neuron settles here', x + 26, y + 42);
  vctx.font = `600 13.5px ${FONT}`; vctx.globalAlpha = 0.65;
  vctx.fillText('It picks its own plot nearby, lays a stone trail, drags logs & stone in and builds a house.', x + 26, y + 64);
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
  vctx.fillText(`No. ${String(n.idx + 1).padStart(2, '0')} · hue ${Math.round(n.hue)}° · ${n.stage === 'adult' ? 'grown-up' : n.stage} ${Math.min(n.age, 9).toFixed(1)}d · Day ${n.joinedDay}`, px, y + 62);
  vctx.globalAlpha = 1;
  vctx.font = `700 15px ${FONT}`; vctx.fillText(temperament(n), px, y + 86);
  // activation
  vctx.font = `800 40px ${FONT}`; vctx.textBaseline = 'alphabetic';
  vctx.fillText(n.act.toFixed(2), px, y + 138);
  vctx.font = `600 12.5px ${FONT}`; vctx.globalAlpha = 0.62;
  const doing = n.stage !== 'adult' ? (n.stage === 'baby' ? 'a baby — toddling about' : 'a child — exploring')
    : n.state === 'home' ? 'home, fast asleep'
    : n.proj ? (n.state === 'work' && n.action === 'chop' ? 'chopping pines for logs'
      : n.state === 'work' && n.action === 'quarry' ? 'cutting stone at the quarry'
      : n.state === 'work' && n.action === 'pave' ? 'laying the stone trail'
      : n.state === 'work' && n.action === 'build' ? 'hammering their house together'
      : n.carry ? (n.carry.type === 'logs' ? 'dragging logs to the site' : 'hauling stone to the site')
      : 'gathering for their house')
    : n.action === 'till' ? 'tilling a new field' : n.action === 'sow' ? 'sowing seeds' : n.action === 'harvest' ? 'harvesting the crop'
    : n.farmer && n.farm >= 0 ? 'tending the farm' : 'out wandering';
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
  let text, col = PAL.fgCss, hasDot = false;
  if (h.free) text = 'click: a new neuron settles around here';
  else if (h.neuron) { text = `${h.neuron.name} · ${h.neuron.act.toFixed(2)}`; col = h.neuron.css; hasDot = true; }
  else return;
  vctx.save(); vctx.font = `700 13px ${FONT}`; vctx.textBaseline = 'middle';
  const tw = vctx.measureText(text).width + (hasDot ? 28 : 18);
  const x = clamp(px, 6, DW - tw - 6), y = clamp(py, 6, DH - 30);
  vctx.fillStyle = PAL.bgCss; vctx.globalAlpha = 0.92; vctx.fillRect(x, y, tw, 24); vctx.globalAlpha = 1;
  vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1.5; vctx.strokeRect(x + 0.75, y + 0.75, tw - 1.5, 22.5);
  let tx = x + 9;
  if (hasDot) { dot(x + 12, y + 12, 4, col); tx = x + 21; }
  vctx.fillStyle = PAL.fgCss; vctx.textAlign = 'left'; vctx.fillText(text, tx, y + 12.5);
  vctx.restore();
}

/* ================================================================
   POINTER / CAMERA INTERACTION
================================================================ */
function neuronAtLot(lotIdx) { const l = lots[lotIdx]; return l ? l.owner : null; }
function neuronAtWorld(wx, wy) {
  if (!ISLE) return null;
  let best = null, bd = 8.5;
  for (const n of ISLE.neurons) { if (!n.pos || n.state === 'home') continue; const d = Math.hypot(n.pos.x - wx, n.pos.y - 6 - wy); if (d < bd) { bd = d; best = n; } }
  return best;
}
function lotAtWorld(wx, wy) {
  // test the point against every plot's isometric footprint (and the house body above it)
  let best = null, bestScore = 1e9;
  for (const lot of lots) {
    const dx = wx - lot.cx, dy = wy - lot.cy;
    const a = (dx / HW + dy / HH) / 2, b = (dy / HH - dx / HW) / 2;
    if (Math.abs(a) <= lot.w / 2 + 0.24 && Math.abs(b) <= lot.d / 2 + 0.24) return lot;
    const over = Math.max(Math.abs(a) - lot.w / 2, Math.abs(b) - lot.d / 2);
    if (over < 0.5 && dy < 0 && dy > -38) { const sc = over + (-dy) * 0.015; if (sc < bestScore) { bestScore = sc; best = lot; } }
  }
  return best;
}
function updateHover() {
  state.hover = null;
  if (!ISLE || state.reel !== null || state.card || state.input || state.setup || state.dragging || !state.pointer.inside) return;
  const wx = cam.x + state.pointer.x, wy = cam.y + state.pointer.y;
  if (inMinimap(state.pointer.x * 3, state.pointer.y * 3)) return;
  const pn = neuronAtWorld(wx, wy);
  if (pn) { state.hover = { neuron: pn, person: true, free: false }; return; }
  const lot = lotAtWorld(wx, wy);
  if (lot && lot.owner) { state.hover = { lot, taken: true, neuron: lot.owner }; return; }
  const t = tileAtScreen(wx, wy);
  if (L(t.gx, t.gy) > 0) state.hover = { free: true };
}

const ptr = { down: false, x: 0, y: 0, sx: 0, sy: 0, moved: false };
function viewPos(e) { const r = view.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * VW, y: (e.clientY - r.top) / r.height * VH }; }
view.addEventListener('pointerdown', (e) => {
  const p = viewPos(e); state.pointer = { x: p.x, y: p.y, inside: true };
  if (state.reel !== null) return;
  view.setPointerCapture(e.pointerId);
  ptr.down = true; ptr.x = ptr.sx = e.clientX; ptr.y = ptr.sy = e.clientY; ptr.moved = false;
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
  ptr.down = false; state.dragging = false;
  try { view.releasePointerCapture(e.pointerId); } catch (err) { }
  if (!ptr.moved) handleClick();
}
view.addEventListener('pointerup', endPointer);
view.addEventListener('pointercancel', endPointer);
view.addEventListener('pointerleave', () => { if (!ptr.down) state.pointer.inside = false; });
view.addEventListener('wheel', (e) => {
  if (state.reel !== null || state.setup) return;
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
  if (state.setup) return;
  if (state.morning > 0) { state.morning = 0.0001; return; }   // first click just dismisses the roll-call
  if (state.input) { state.input = null; return; }
  if (state.card) { state.card = null; return; }
  if (!ISLE) return;
  const wx = cam.x + state.pointer.x, wy = cam.y + state.pointer.y;
  const pn = neuronAtWorld(wx, wy);
  if (pn) { state.card = { neuron: pn }; return; }
  const lot = lotAtWorld(wx, wy);
  if (lot && lot.owner) { state.card = { neuron: lot.owner }; return; }
  const t = tileAtScreen(wx, wy);
  if (L(t.gx, t.gy) > 0) state.input = { at: { x: wx, y: wy }, text: '', at: performance.now() };
}

/* ---------- newcomers ---------- */
function joinAt(pos, name) {
  const n = addNewcomer(name, pos || null);
  if (!n) { toast('No room left on the island for another neuron'); return null; }
  return n;
}
function quickNewcomer() {
  const n = addNewcomer(null, null);
  if (!n) { toast('The island is full — nobody else can settle'); return null; }
  toast(`${n.name} wandered in — choosing a plot and starting to build`);
  return n;
}
/* hooks called by the simulation */
function isleBuilt(n, what) {
  if (what === 'home' && n.byPlayer) toast(`${n.name}'s house is finished`);
}
function isleNewDay(day) { saveIsle(); if (state.reel === null) toast(`Day ${day} on Glimmer Isle`); }
function isleGrewUp(n) { if (state.reel === null) toast(`${n.name} grew up and set off to build their own home`); }

/* little status strip, top-left: day, clock, people, food, roads, farms, pines */
function drawHud(t) {
  if (!ISLE) return;
  const sun = ISLE.sun == null ? 1 : ISLE.sun;
  const adults = ISLE.neurons.filter(n => n.stage === 'adult').length, little = ISLE.neurons.length - adults;
  const homes = ISLE.neurons.filter(n => n.lotRef && n.lotRef.owner === n && !n.proj).length;
  let roadTiles = 0; for (let i = 0; i < N * N; i++) if (kind[i] === 2) roadTiles++;
  const up = TREES.filter(tr => tr.state === 0).length, growing = TREES.length - up;
  const farms = FARMS.length;
  const l1 = `Day ${ISLE.day}  ·  ${clockText(ISLE.clock)}`;
  const l2 = `${adults} grown · ${little} little · ${homes} homes · food ${ISLE.food}`;
  const l3 = `${roadTiles} road tiles · ${farms} farm${farms === 1 ? '' : 's'} · ${up} pines (+${growing} sprouting)`;
  const w = 330, h = 70, x = 18, y = 16;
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
/* little build timers + site bills floating over working people (staggered so they never stack) */
function drawProgress(t) {
  if (!ISLE) return;
  vctx.save();
  const rects = [];
  const fits = (r) => { for (const q of rects) if (!(r.x + r.w + 4 < q.x || q.x + q.w + 4 < r.x || r.y + r.h + 4 < q.y || q.y + q.h + 4 < r.y)) return false; return true; };
  const place = (sx, sy, label, col, frac, big) => {
    const rx = (sx - cam.x) * 3, ry = (sy - cam.y) * 3;
    if (rx < -150 || rx > DW + 150 || ry < -50 || ry > DH + 90) return;
    vctx.font = `700 ${big ? 11.5 : 10.5}px ${FONT}`;
    const tw = Math.ceil(vctx.measureText(label).width);
    const bw = Math.max(tw, 56) + 4, bh = big ? 28 : 25;
    const cands = [[0, -48], [0, -76], [0, -104], [0, -132], [92, -42], [-92, -42], [104, -70], [-104, -70], [0, -160], [0, -188]];
    let bx = 0, by = 0, rr = null;
    for (const c of cands) {
      const x0 = Math.round(rx + c[0] - bw / 2 - 5), y0 = Math.round(ry + c[1] - 20);
      if (x0 < 4 || y0 < 4 || x0 + bw + 10 > DW - 4) continue;
      const r0 = { x: x0, y: y0, w: bw + 10, h: bh };
      if (fits(r0)) { bx = x0; by = y0; rr = r0; break; }
    }
    if (!rr) return;
    rects.push(rr);
    vctx.fillStyle = PAL.bgCss; vctx.globalAlpha = 0.9; vctx.fillRect(bx, by, bw + 10, bh); vctx.globalAlpha = 1;
    vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1.5; vctx.strokeRect(bx + 0.75, by + 0.75, bw + 8.5, bh - 1.5);
    vctx.fillStyle = PAL.fgCss; vctx.textAlign = 'center'; vctx.textBaseline = 'middle';
    vctx.fillText(label, bx + (bw + 10) / 2, by + (big ? 9 : 8));
    const tx = bx + 5, ty = by + (big ? 18 : 16), tw2 = bw - 2, th = big ? 5 : 4;
    vctx.globalAlpha = 0.3; vctx.strokeStyle = PAL.fgCss; vctx.lineWidth = 1; vctx.strokeRect(tx + 0.5, ty + 0.5, tw2 - 1, th); vctx.globalAlpha = 1;
    vctx.fillStyle = col; vctx.fillRect(tx + 2, ty + 2, Math.max(0, (tw2 - 4) * clamp(frac, 0, 1)), th - 2);
  };
  for (const n of ISLE.neurons) {
    const pj = n.proj, lot = n.lotRef;
    // the plot's material bill while it is being gathered and the trail laid
    if (pj && lot && pj.buildP <= 0.001) {
      const label = `LOGS ${Math.min(pj.have.logs, pj.need.logs)}/${pj.need.logs} · STONE ${Math.min(pj.have.stone, pj.need.stone)}/${pj.need.stone} · ROAD ${pj.paved}/${pj.path.length}`;
      const frac = (pj.have.logs / pj.need.logs + pj.have.stone / pj.need.stone + (pj.path.length ? pj.paved / pj.path.length : 1)) / 3;
      place(lot.cx, lot.cy - 8, label, n.css, frac, false);
    }
    if (n.state !== 'work' || !n.action) continue;
    let sx, sy, label = '', frac = 0, big = true;
    if (n.action === 'build' && pj) { const bs = buildSpot(n, lot); sx = bs.x; sy = bs.y - 8; label = `HOUSE ${Math.round(pj.buildP * 100)}%  ·  ${(pj.dur * (1 - pj.buildP)).toFixed(1)}s`; frac = pj.buildP; }
    else if (n.action === 'pave' && pj) { const tl = pj.path[pj.paved]; if (!tl) continue; const tp = tileTop(tl[0], tl[1]); sx = tp.x; sy = tp.y; label = `ROAD ${pj.paved + 1}/${pj.path.length}  ·  ${Math.max(0, ROAD_PAVE_TIME - n.workP).toFixed(1)}s`; frac = n.workP / ROAD_PAVE_TIME; big = false; }
    else if (n.action === 'chop') { const tr = TREES[n.targetTree]; if (!tr) continue; sx = tr.x; sy = tr.y - 8; label = `LOGGING  ·  ${Math.max(0, GATHER_PER_TREE - n.workP).toFixed(1)}s`; frac = n.workP / GATHER_PER_TREE; big = false; }
    else if (n.action === 'quarry') { const q = QUARRIES[n.targetQ] || QUARRIES[0]; if (!q) continue; sx = q.cx; sy = q.cy - 8; label = `QUARRY  ·  ${Math.max(0, QUARRY_TIME - n.workP).toFixed(1)}s`; frac = n.workP / QUARRY_TIME; big = false; }
    else if (n.action === 'till' || n.action === 'sow' || n.action === 'harvest') {
      const f = FARMS[n.farm]; if (!f) continue;
      const idx = n.action === 'till' ? f.tilled : n.action === 'sow' ? f.sown : f.harvested;
      const tl = f.tiles[Math.min(idx, f.tiles.length - 1)]; const tp = tileTop(tl[0], tl[1]);
      const durA = n.action === 'till' ? TILL_TIME : n.action === 'sow' ? SOW_TIME : HARVEST_TIME;
      sx = tp.x; sy = tp.y; label = `${n.action === 'till' ? 'TILLING' : n.action === 'sow' ? 'SOWING' : 'HARVEST'}  ·  ${Math.max(0, durA - n.workP).toFixed(1)}s`; frac = n.workP / durA; big = false;
    }
    if (label) place(sx, sy, label, n.css, frac, big);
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
  if (state.reel === null && !state.input && !state.setup) {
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
    view.style.cursor = state.setup ? 'default' : state.dragging ? 'grabbing' : (state.hover && state.hover.neuron ? 'pointer' : (state.hover && state.hover.free ? 'crosshair' : 'default'));
    drawHover(state.time);
    drawNames(state.time);
    drawProgress(state.time);
    drawMinimap(state.time);
    drawTooltip();
    drawHud(state.time);
    drawMorning();
    drawCard(state.time);
    drawInput(now);
    drawSetup(now);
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

  // the opening question: how many neurons wake up?
  if (state.setup) {
    const st = state.setup;
    if (k === 'enter') confirmSetup();
    else if (k === 'backspace') st.text = st.text.slice(0, -1);
    else if (e.key.length === 1 && e.key >= '0' && e.key <= '9' && st.text.length < 2) st.text += e.key;
    if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
    return;
  }

  // typing a newcomer's name
  if (state.input) {
    const inp = state.input;
    if (k === 'enter') {
      const nm = (inp.text || '').trim();
      state.input = null;
      const n = joinAt(inp.at, nm || suggestName());
      if (n) toast(`${n.name} is settling in — choosing a plot nearby`);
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
buildMinimapBase();
applyPalette(0);
fit();
if (q.has('pal')) applyPalette(parseInt(q.get('pal'), 10) || 0);

if (q.get('reset') === '1') wipeSave();
if (q.get('fresh') === '1') islePersist = false;
let loaded = false;
if (q.get('fresh') !== '1') loaded = loadIsle();
if (!loaded) {
  const st = q.has('start') ? clamp(parseInt(q.get('start'), 10) || 6, 1, 24) : 0;
  if (st > 0) { beginIsland(st); state.morning = 0; }
  else state.setup = { text: '' };           // ask how many people wake up on the raw island
} else saveIsle();                           // today's visit counted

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
  isle() { return ISLE; }, FARMS, TREES, QUARRIES, save: saveIsle, beginIsland, confirmSetup,
  start(n) { state.setup = null; state.morning = 0; beginIsland(n); updateNeurons(state.time, 0); },
  panBy(dx, dy) { setCam(cam.x + dx, cam.y + dy); },
  selectAt(wx, wy) { state.input = { at: { x: wx, y: wy }, text: '', at: performance.now() }; },
  renderAt(t, mode) { state.time = t; state.paused = true; if (state.reel === null && mode) state.layer = mode; },
};
requestAnimationFrame((now) => { lastNow = now; frame(now); });
