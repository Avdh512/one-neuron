'use strict';
/* ------------------------------------------------------------------
   Glimmer Isle — world.js
   The 768x432 island: sea, coast, bay, knolls, roads, plaza, fixed
   landmarks (lighthouse, church, windmill, pier), pine forests,
   mountains — and the empty plots that neurons move into.
   Everything is white ink on black; colour comes from the lights.
------------------------------------------------------------------- */

const art = new Uint8Array(W * H);      // static world line-art (fixed landmarks + finished houses)
const paper = new Pen(art);

const lvl = new Uint8Array(N * N);      // 0 water, 1 land, 2 plateau
const kind = new Uint8Array(N * N);     // 1 grass, 2 road, 3 plaza
const occupied = new Uint8Array(N * N);
const L = (gx, gy) => (gx < 0 || gy < 0 || gx >= N || gy >= N) ? 0 : lvl[gy * N + gx];
const K = (gx, gy) => (gx < 0 || gy < 0 || gx >= N || gy >= N) ? 0 : kind[gy * N + gx];
const OCC = (gx, gy) => (gx < 0 || gy < 0 || gx >= N || gy >= N) ? 1 : occupied[gy * N + gx];
const PLAZA = { x: 384, y: 276 };

const rnd = mulberry32(20261015);
const NEUTRAL = [1.0, 0.95, 0.84];       // civic / lighthouse light (warm paper white)

/* every active light source: { x, y, r, inten, phase, flick, blink, streak, col:[r,g,b], kind, who? } */
const lights = [];
const glowWins = [];      // lit windows drawn at runtime (right-hand walls)
const dynFlags = [];
const dynSmokes = [];
const dynBoats = [];
const waveCells = [];
const lots = [];          // free plots for neuron houses
let dynWindmill = null;
let LAMP = { x: 336, y: 40 };
const BEAM_LEN = 340;
const INSET = 0.84;

/* ---------------- colour helpers ---------------- */
function hueCol(hue, s, v) {
  const h = ((hue % 360) + 360) % 360 / 60;
  const c = (v === undefined ? 1 : v) * (s === undefined ? 0.72 : s);
  const x = c * (1 - Math.abs((h % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (h < 1) { r = c; g = x; } else if (h < 2) { r = x; g = c; } else if (h < 3) { g = c; b = x; }
  else if (h < 4) { g = x; b = c; } else if (h < 5) { r = x; b = c; } else { r = c; b = x; }
  const m = 1 - c;
  return [r + m, g + m, b + m];
}

/* ---------------- terrain shape ---------------- */
const LAND_POLY = [
  [-60, 300], [20, 262], [44, 232], [56, 196], [92, 164], [118, 128], [150, 104], [186, 92],
  [222, 80], [254, 66], [282, 54], [316, 48], [344, 56], [360, 72], [352, 88], [366, 98],
  [388, 104], [404, 118], [422, 140], [446, 166], [474, 180], [506, 182], [530, 168], [552, 146],
  [580, 128], [612, 124], [650, 134], [690, 150], [722, 180], [744, 224], [754, 276], [746, 320],
  [720, 356], [690, 382], [652, 400], [612, 412], [560, 426], [480, 438], [400, 444], [320, 438],
  [250, 428], [190, 412], [140, 388], [100, 354], [66, 314], [40, 286],
];

function buildTiles() {
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    const c = tileCenter(gx, gy);
    if (pointInPoly(c.x, c.y, LAND_POLY)) { lvl[gy * N + gx] = 1; kind[gy * N + gx] = 1; }
  }
  const plate = (cx, cy, rx, ry) => {
    for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
      if (!lvl[gy * N + gx]) continue;
      const c = tileCenter(gx, gy); const dx = (c.x - cx) / rx, dy = (c.y - cy) / ry;
      if (dx * dx + dy * dy <= 1) lvl[gy * N + gx] = 2;
    }
  };
  plate(316, 70, 38, 12);   // lighthouse knoll
  plate(142, 252, 32, 13);  // windmill knoll

  const rGX = (gy, a, b) => { for (let gx = a; gx <= b; gx++) if (L(gx, gy)) kind[gy * N + gx] = 2; };
  const rGY = (gx, a, b) => { for (let gy = a; gy <= b; gy++) if (L(gx, gy)) kind[gy * N + gx] = 2; };
  rGX(27, 8, 40);    // main street
  rGY(23, 10, 38);   // cross street
  rGX(20, 8, 36);    // upper street
  rGX(30, 12, 36);   // lower street
  rGY(33, 14, 32);   // east street
  rGY(13, 20, 38);   // west street
  rGX(12, 5, 12);    // lighthouse path (top)
  rGY(12, 12, 20);   // lighthouse path (down to upper street)
  rGY(12, 31, 34);   // windmill path
  // plaza 5x5
  for (let gy = 21; gy <= 25; gy++) for (let gx = 21; gx <= 25; gx++) if (L(gx, gy)) kind[gy * N + gx] = 3;
}

/* ---------------- terrain drawing ---------------- */
function drawCliff(pen, x, ty, side, h, seed) {
  const Lp = { x: x - HW, y: ty + HH }, B = { x: x, y: ty + 2 * HH }, R = { x: x + HW, y: ty + HH };
  const q = side === 'v' ? [Lp, B, { x: B.x, y: B.y + h }, { x: Lp.x, y: Lp.y + h }] : [B, R, { x: R.x, y: R.y + h }, { x: B.x, y: B.y + h }];
  pen.poly(q, 0);
  const top = side === 'v' ? Lp.y : B.y;
  pen.poly(q, 1, (px, py) => py >= top + 2 && (((px + seed) % 3) + 3) % 3 === 0);
}

function drawTile(pen, gx, gy) {
  const l = L(gx, gy); if (!l) return;
  const t = iso(gx, gy); const x = t.x, ty = t.y - l * CLIFF;
  const lP = L(gx + 1, gy), lM = L(gx, gy + 1);
  if (lP < l) drawCliff(pen, x, ty, 'u', (l - lP) * CLIFF, gx + gy * 3);
  if (lM < l) drawCliff(pen, x, ty, 'v', (l - lM) * CLIFF, gx * 3 + gy);
  const T = { x, y: ty }, R = { x: x + HW, y: ty + HH }, B = { x, y: ty + 2 * HH }, Lp = { x: x - HW, y: ty + HH };
  const k = K(gx, gy);
  pen.poly([T, R, B, Lp], 1);
  if (k === 1) {
    const r = mulberry32(gx * 7919 + gy * 104729 + 17);
    for (let i = 0; i < 6; i++) {
      const a = (r() - 0.5) * 0.8, b = (r() - 0.5) * 0.8;
      pen.p(x + (a - b) * HW, ty + HH + (a + b) * HH, 0);
      if (r() < 0.22) pen.p(x + (a - b) * HW + 1, ty + HH + (a + b) * HH, 0);
    }
  } else if (k === 3) {
    const c = { x, y: ty + HH }; const a = 0.68;
    pen.polyLine([pt(c, -a, -a), pt(c, a, -a), pt(c, a, a), pt(c, -a, a)], 0, true);
    pen.p(c.x, c.y, 0);
  }
  const kerb = (o) => ((k === 2 || k === 3) && o === 1) || (k === 1 && (o === 2 || o === 3));
  const lip = (a, b2) => pen.line(a.x, a.y, b2.x, b2.y, 0);
  const lR = L(gx + 1, gy), lU = L(gx - 1, gy), lD = L(gx, gy + 1), lT = L(gx, gy - 1);
  if (lU === l && lU > 0 && kerb(K(gx - 1, gy))) lip(T, Lp);
  if (lT === l && lT > 0 && kerb(K(gx, gy - 1))) lip(T, R);
  if (lR === l && lR > 0 && kerb(K(gx + 1, gy))) lip(B, R);
  if (lD === l && lD > 0 && kerb(K(gx, gy + 1))) lip(Lp, B);
}

/* ---------------- light registry ---------------- */
function mkLight(x, y, r, inten, opts) {
  return Object.assign({ x, y, r, inten, phase: rnd() * 6.283, flick: 0, blink: 0, streak: 0, kind: 'lamp', col: NEUTRAL }, opts || {});
}
function addLight(x, y, r, inten, opts) { const o = mkLight(x, y, r, inten, opts); lights.push(o); return o; }
function lightGain(o, t) {
  let g = 1;
  if (o.flick) g *= 1 + o.flick * (0.5 * Math.sin(t * 8.3 + o.phase * 2) + 0.3 * Math.sin(t * 15.7 + o.phase * 5) + 0.2 * Math.sin(t * 23.1 + o.phase));
  if (o.blink) { const s = Math.sin(t * 0.17 + o.phase * 3.7) + 0.45 * Math.sin(t * 0.47 + o.phase * 7.1); if (s < -0.3) g = 0; }
  if (o.streak) { const s = Math.sin(t * 0.11 + o.phase * 5.3) + Math.sin(t * 0.43 + o.phase * 2.9); if (s > 1.25) g *= 0.1; }
  return g;
}
/* window light: returns the light; caller decides where it goes */
function winLight(x, y, big, col) {
  const roll = rnd();
  const o = mkLight(x, y, big ? 12 : 6.6 + rnd() * 2.2, big ? 0.95 : 0.88, { phase: rnd() * 6.283, kind: 'win', col: col || NEUTRAL });
  if (roll < 0.17) o.blink = 1; else if (roll < 0.36) o.streak = 1;
  return o;
}

/* deferred effects: a building collects its lights/windows, committed when it is finished */
function newFx() { return { lights: [], glow: [], smokes: [] }; }
function commitFx(fx) {
  for (const l of fx.lights) lights.push(l);
  for (const g of fx.glow) glowWins.push(g);
  for (const s of fx.smokes) dynSmokes.push(s);
}

/* ---------------- geometry helpers for boxes ---------------- */
function fpCenter(gx, gy, w, d) {
  const t = iso(gx, gy); const l = L(gx, gy);
  return { x: t.x + (w - d) * HW / 2, y: t.y + (w + d) * HH / 2 - l * CLIFF };
}
function boxCorners(c, w, d, h) {
  const tc = { x: c.x, y: c.y - h };
  return {
    tc,
    g: { T: pt(c, -w / 2, -d / 2), R: pt(c, w / 2, -d / 2), C: pt(c, w / 2, d / 2), L: pt(c, -w / 2, d / 2) },
    t: { T: pt(tc, -w / 2, -d / 2), R: pt(tc, w / 2, -d / 2), C: pt(tc, w / 2, d / 2), L: pt(tc, -w / 2, d / 2) },
  };
}
function wallPt(c, w, d, side, along, up) {
  return side === 'L' ? pt(c, along, d / 2, up) : pt(c, w / 2, along, up);
}
function isoBox(pen, c, hw, hd, h) {
  const b = boxCorners(c, hw, hd, h);
  pen.poly([b.t.L, b.t.C, b.g.C, b.g.L], 0); pen.poly([b.t.L, b.t.C, b.g.C, b.g.L], 1);
  pen.line(b.g.L.x, b.g.L.y, b.t.L.x, b.t.L.y, 0); pen.line(b.g.L.x, b.g.L.y, b.g.C.x, b.g.C.y, 0); pen.line(b.t.C.x, b.t.C.y, b.g.C.x, b.g.C.y, 0);
  pen.poly([b.t.C, b.t.R, b.g.R, b.g.C], 0);
  pen.poly([b.t.T, b.t.R, b.t.C, b.t.L], 1);
  pen.polyLine([b.t.T, b.t.R, b.t.C, b.t.L], 0, true);
  return b;
}

/* ---------------- houses ---------------- */
function floorCount(h) { return h >= 14 ? 3 : h >= 9.5 ? 2 : 1; }
function floorFr(nF) { return nF === 1 ? [0.5] : nF === 2 ? [0.3, 0.72] : [0.2, 0.5, 0.8]; }

function specHouse(o) {
  o = Object.assign({ roof: 'x', h: 9, rh: 6, lit: 0.62, door: true, floors: 0, chimney: false, col: NEUTRAL, defer: false }, o);
  if (o.seed == null) o.seed = (o.gx * 73 + o.gy * 131) | 0;
  for (let gy = o.gy; gy < o.gy + o.d; gy++) for (let gx = o.gx; gx < o.gx + o.w; gx++) {
    if (L(gx, gy) === 0 || K(gx, gy) !== 1 || (!o.force && OCC(gx, gy)) || L(gx, gy) !== L(o.gx, o.gy)) {
      console.warn('house skipped @', o.gx, o.gy, o.w + 'x' + o.d, 'tile', gx, gy, 'lvl', L(gx, gy), 'kind', K(gx, gy));
      return null;
    }
  }
  for (let gy = o.gy; gy < o.gy + o.d; gy++) for (let gx = o.gx; gx < o.gx + o.w; gx++) occupied[gy * N + gx] = 1;
  const fx = o.fx || newFx();
  const c = fpCenter(o.gx, o.gy, o.w, o.d);
  const w = o.w * INSET, d = o.d * INSET, h = o.h;
  o.c = c; o.wi = w; o.di = d;
  const nF = o.floors || floorCount(h), fv = floorFr(nF);
  // left wall windows (black cut-outs on white)
  const nL = Math.max(1, Math.round(w * 2));
  o.lwins = [];
  for (let i = 0; i < nL; i++) {
    const a = -w / 2 + (i + 0.5) * w / nL;
    for (let f = 0; f < nF; f++) {
      if (o.door && i === 0 && f === 0) {
        const dp = wallPt(c, w, d, 'L', a, 0);
        o.doorPos = { x: Math.round(dp.x), y: Math.round(dp.y) };
        fx.lights.push(mkLight(dp.x, dp.y - 4, 7, 0.46, { kind: 'door', flick: 0.25, col: o.col }));
        continue;
      }
      const p = wallPt(c, w, d, 'L', a, fv[f] * h);
      const lit = rnd() < o.lit;
      o.lwins.push({ x: Math.round(p.x), y: Math.round(p.y), lit });
      if (lit) fx.lights.push(winLight(p.x, p.y, false, o.col));
    }
  }
  // right wall windows (glow, runtime-drawn)
  const nR = Math.max(1, Math.round(d * 2));
  for (let i = 0; i < nR; i++) {
    const b = -d / 2 + (i + 0.5) * d / nR;
    for (let f = 0; f < nF; f++) {
      const p = wallPt(c, w, d, 'R', b, fv[f] * h);
      if (rnd() < o.lit) {
        const L1 = winLight(p.x, p.y + 0.5, false, o.col);
        fx.glow.push({ x: Math.round(p.x) - 1, y: Math.round(p.y) - 2, w: 3, h: 4, light: L1 });
        fx.lights.push(L1);
      }
    }
  }
  if (o.chimney) {
    o.chimPos = pt(c, w * 0.2, (o.roof === 'y' ? d * 0.16 : -d * 0.08), h + o.rh - 1);
    fx.smokes.push({ x: Math.round(o.chimPos.x) + 1, y: Math.round(o.chimPos.y) - 7, phase: rnd(), len: 14 + rnd() * 10 });
  }
  o.fx = fx;
  if (!o.defer) commitFx(fx);
  return o;
}

function drawHouse(pen, o) {
  const c = o.c, w = o.wi, d = o.di, h = o.h, rh = o.rh;
  const b = boxCorners(c, w, d, h);
  const g = b.g, t = b.t, tc = b.tc;
  // ---- left wall (+gy): white, black outlines, floor lines, black windows
  pen.poly([t.L, t.C, g.C, g.L], 1);
  const nF = o.floors || floorCount(h);
  for (let f = 1; f < nF; f++) {
    const fr = f / nF, a = lerpPt(g.L, t.L, fr), bb = lerpPt(g.C, t.C, fr);
    pen.line(a.x, a.y, bb.x, bb.y, 0);
  }
  for (const wd of o.lwins) { pen.fill(wd.x - 2, wd.y - 3, 4, 5, 0); pen.vline(wd.x, wd.y - 2, 3, 1); }
  if (o.door && o.doorPos) {
    const dx = o.doorPos.x, dy = o.doorPos.y;
    pen.fill(dx - 2, dy - 6, 4, 6, 0); pen.p(dx, dy - 5, 1); pen.p(dx, dy - 3, 1);
  }
  // ---- right wall (+gx): solid black, lit windows drawn at runtime
  pen.poly([t.C, t.R, g.R, g.C], 0);
  pen.line(t.C.x, t.C.y, t.R.x, t.R.y, 0);
  // ---- roof
  if (o.roof === 'x') {
    const P0 = pt(tc, -w / 2, 0, rh), P1 = pt(tc, w / 2, 0, rh);
    pen.poly([P1, t.R, t.C], 0);
    const quad = [P0, P1, t.C, t.L];
    pen.poly(quad, 0); pen.poly(quad, 1);
    for (const f of [0.36, 0.68]) { const a = lerpPt(P0, t.L, f), bb = lerpPt(P1, t.C, f); pen.line(a.x, a.y, bb.x, bb.y, 0); }
    pen.polyLine([P0, P1, t.C, t.L], 0, true);
    const mx = Math.round((P1.x + t.C.x + t.R.x) / 3), my = Math.round((P1.y + t.C.y + t.R.y) / 3) + 1;
    pen.p(mx, my, 1); pen.p(mx + 1, my, 1);
  } else if (o.roof === 'y') {
    const P0 = pt(tc, 0, -d / 2, rh), P1 = pt(tc, 0, d / 2, rh);
    pen.poly([P1, t.L, t.C], 1);
    pen.polyLine([P1, t.L, t.C], 0, true);
    const quad = [P0, P1, t.C, t.R];
    pen.poly(quad, 0); pen.poly(quad, 1);
    for (const f of [0.36, 0.68]) { const a = lerpPt(P0, t.R, f), bb = lerpPt(P1, t.C, f); pen.line(a.x, a.y, bb.x, bb.y, 0); }
    pen.polyLine([P0, P1, t.C, t.R], 0, true);
    pen.line(P1.x, P1.y, t.C.x, t.C.y, 0);
    const mx = Math.round((P1.x + t.L.x + t.C.x) / 3), my = Math.round((P1.y + t.L.y + t.C.y) / 3) + 1;
    pen.fill(mx - 1, my - 2, 3, 4, 0); pen.p(mx, my - 1, 1);
  } else if (o.roof === 'flat') {
    pen.poly([t.T, t.R, t.C, t.L], 0); pen.poly([t.T, t.R, t.C, t.L], 1);
    pen.polyLine([t.T, t.R, t.C, t.L], 0, true);
    const a = 0.72;
    pen.polyLine([pt(tc, -a * w / 2, -a * d / 2), pt(tc, a * w / 2, -a * d / 2), pt(tc, a * w / 2, a * d / 2), pt(tc, -a * w / 2, a * d / 2)], 0, true);
    isoBox(pen, { x: tc.x - 1, y: tc.y + 1 }, 0.14 * w, 0.14 * d, 5);
  } else if (o.roof === 'pyr') {
    const A = pt(tc, 0, 0, rh);
    pen.poly([t.C, t.R, A], 0);
    const fL = [t.L, t.C, A];
    pen.poly(fL, 0); pen.poly(fL, 1);
    for (const f of [0.36, 0.68]) pen.line(lerpPt(A, t.L, f).x, lerpPt(A, t.L, f).y, lerpPt(A, t.C, f).x, lerpPt(A, t.C, f).y, 0);
    pen.polyLine([A, t.L, t.C], 0, true);
    pen.line(t.C.x, t.C.y, t.R.x, t.R.y, 0);
  }
  if (o.chimney && o.chimPos) isoBox(pen, o.chimPos, 0.15, 0.15, 8);
}

/* render a house into a small crop (base art + house), used for construction & stamping */
const scratch = new Uint8Array(W * H);
const scratchPen = new Pen(scratch);
function houseCrop(o) {
  scratch.set(art);
  drawHouse(scratchPen, o);
  const half = (o.w + o.d) * HW / 2 + 12;
  const x0 = Math.max(0, Math.floor(o.c.x - half)), x1 = Math.min(W - 1, Math.ceil(o.c.x + half));
  const y0 = Math.max(0, Math.floor(o.c.y - (o.wi + o.di) * HH / 2 - o.h - o.rh - 22)), y1 = Math.min(H - 1, Math.ceil(o.c.y + (o.wi + o.di) * HH / 2 + 6));
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  const data = new Uint8Array(bw * bh);
  for (let yy = 0; yy < bh; yy++) { const src = (y0 + yy) * W + x0, co = yy * bw; for (let xx = 0; xx < bw; xx++) data[co + xx] = scratch[src + xx]; }
  return { x0, y0, bw, bh, data };
}
function stampCrop(crop) {
  for (let yy = 0; yy < crop.bh; yy++) {
    const ro = (crop.y0 + yy) * W + crop.x0, co = yy * crop.bw;
    for (let xx = 0; xx < crop.bw; xx++) art[ro + xx] = crop.data[co + xx];
  }
}

/* ---------------- lampposts ---------------- */
function drawLanternArt(pen, x, y, h) {
  // black pole on white ground, white lantern head with black cap
  pen.vline(x, y - h, h, 0);
  pen.hline(x - 1, y - h + 1, 3, 0);
  pen.fill(x - 2, y - h - 5, 5, 7, 0);
  pen.fill(x - 1, y - h - 4, 3, 5, 1);
  pen.p(x, y - h - 5, 0); pen.p(x, y - h - 1, 0);
}
function lantern(x, y, h, opt) {
  opt = opt || {};
  const key = (y - OY) / 3 + 0.4;
  addLight(x, y - h - 1, opt.r || 15, opt.inten || 0.95, { kind: 'lantern', flick: 0.8, col: opt.col || NEUTRAL });
  drawQueue.push({ key, fn: (p) => drawLanternArt(p, x, y, h) });
}
/* runtime lamp: stamps straight into art + registers a light (civic, warm) */
function stampLantern(x, y, h, opt) {
  opt = opt || {};
  drawLanternArt(paper, x, y, h);
  return addLight(x, y - h - 1, opt.r || 15, opt.inten || 0.95, { kind: 'lantern', flick: 0.8, col: opt.col || NEUTRAL });
}

/* ---------------- church ---------------- */
function specChurch(gx, gy) {
  const tiles = [];
  for (let y = gy; y < gy + 2; y++) for (let x = gx; x < gx + 2; x++) tiles.push([x, y]);
  tiles.push([gx, gy + 2]); // bell tower in front of the nave
  for (const [x, y] of tiles) {
    if (L(x, y) === 0 || K(x, y) !== 1 || OCC(x, y) || L(x, y) !== L(gx, gy)) { console.warn('church skipped', x, y, 'lvl', L(x, y), 'kind', K(x, y)); return null; }
  }
  for (const [x, y] of tiles) occupied[y * N + x] = 1;
  const c = fpCenter(gx, gy, 2, 2), ct = fpCenter(gx, gy + 2, 1, 1);
  const w = 2 * 0.9, d = 2 * 0.9, h = 13, rh = 12;
  const tw = 0.92, th = 25, trh = 15;
  const ch = { kind: 'church', gx, gy, c, ct, h, rh, w, d, tw, th, trh };
  for (let i = 0; i < 2; i++) {
    const p = wallPt(c, w, d, 'R', -d / 2 + (i + 0.5) * d / 2, 6.5);
    const L1 = addLight(p.x, p.y, 11, 1.0, { kind: 'win', phase: rnd() * 6.283 });
    glowWins.push({ x: Math.round(p.x) - 1, y: Math.round(p.y) - 4, w: 3, h: 8, light: L1 });
  }
  const rp = wallPt(c, w, d, 'L', 0, 9);
  ch.rose = { x: Math.round(rp.x), y: Math.round(rp.y) };
  addLight(rp.x, rp.y, 17, 1.05, { kind: 'rose', phase: rnd() * 6.283, flick: 0.05 });
  ch.door = { x: Math.round(ct.x), y: Math.round(ct.y) };
  addLight(ct.x, ct.y - 6, 15, 1.0, { kind: 'door', phase: rnd() * 6.283 });
  ch.tb = boxCorners(ct, tw, tw, th);
  ch.belfry = { x: Math.round(ct.x), y: Math.round(ct.y - th * 0.62) };
  addLight(ch.belfry.x, ch.belfry.y, 12, 1.0, { kind: 'belfry', phase: rnd() * 6.283, flick: 0.1 });
  dynFlags.push({ x: Math.round(ct.x), y: Math.round(ct.y - th - trh - 2), phase: rnd() * 6.283, len: 7, hgt: 4 });
  return ch;
}

function drawChurch(pen, o) {
  const c = o.c, w = o.w, d = o.d, h = o.h, rh = o.rh;
  const b = boxCorners(c, w, d, h), g = b.g, t = b.t, tc = b.tc;
  pen.poly([t.L, t.C, g.C, g.L], 1);
  for (const a of [-0.3, 0.3]) { const p0 = pt(c, a * w, d / 2, 0), p1 = pt(tc, a * w, d / 2, 0); pen.line(p0.x, p0.y, p1.x, p1.y, 0); }
  const R = o.rose;
  pen.disc(R.x, R.y, 4, 0); pen.ring(R.x, R.y, 2.6, 1); pen.p(R.x, R.y - 1, 1); pen.p(R.x, R.y, 1); pen.p(R.x, R.y + 1, 1); pen.p(R.x - 2, R.y, 1); pen.p(R.x + 2, R.y, 1);
  pen.line(t.L.x, t.L.y, t.C.x, t.C.y, 0); pen.line(g.L.x, g.L.y, t.L.x, t.L.y, 0); pen.line(g.L.x, g.L.y, g.C.x, g.C.y, 0); pen.line(t.C.x, t.C.y, g.C.x, g.C.y, 0);
  pen.poly([t.C, t.R, g.R, g.C], 0); pen.line(t.C.x, t.C.y, t.R.x, t.R.y, 0);
  const P0 = pt(tc, 0, -d / 2, rh), P1 = pt(tc, 0, d / 2, rh);
  pen.poly([P1, t.L, t.C], 1); pen.polyLine([P1, t.L, t.C], 0, true);
  pen.poly([P0, P1, t.C, t.R], 1);
  for (const f of [0.25, 0.5, 0.75]) pen.line(lerpPt(P0, t.R, f).x, lerpPt(P0, t.R, f).y, lerpPt(P1, t.C, f).x, lerpPt(P1, t.C, f).y, 0);
  pen.polyLine([P0, P1, t.C, t.R], 0, true); pen.line(P1.x, P1.y, t.C.x, t.C.y, 0);
  const gx0 = Math.round((P1.x + t.L.x + t.C.x) / 3 + 1), gy0 = Math.round((P1.y + t.L.y + t.C.y) / 3) + 2;
  pen.disc(gx0, gy0, 2, 0); pen.p(gx0, gy0, 1);
  // bell tower
  const tb = o.tb, tg = tb.g, tt = tb.t, ttc = tb.tc;
  pen.poly([tt.L, tt.C, tg.C, tg.L], 1);
  for (const fr of [0.45, 0.74]) { const a = lerpPt(tg.L, tt.L, fr), bb = lerpPt(tg.C, tt.C, fr); pen.line(a.x, a.y, bb.x, bb.y, 0); }
  const dx = Math.round(o.door.x), dy = Math.round(o.door.y);
  pen.fill(dx - 3, dy - 9, 6, 9, 0); pen.fill(dx - 2, dy - 8, 4, 8, 1);
  pen.fill(dx - 2, dy - 9, 4, 1, 0); pen.vline(dx, dy - 8, 8, 0);
  const bf = o.belfry;
  pen.fill(bf.x - 2, bf.y - 4, 4, 8, 0); pen.vline(bf.x, bf.y - 3, 6, 1);
  pen.line(tg.L.x, tg.L.y, tt.L.x, tt.L.y, 0); pen.line(tg.L.x, tg.L.y, tg.C.x, tg.C.y, 0); pen.line(tt.C.x, tt.C.y, tg.C.x, tg.C.y, 0);
  pen.poly([tt.C, tt.R, tg.R, tg.C], 0);
  pen.fill(bf.x + 2, bf.y - 4, 3, 8, 1); pen.vline(bf.x + 3, bf.y - 3, 6, 0);
  const A = pt(ttc, 0, 0, o.trh);
  pen.poly([tt.C, tt.R, A], 0); pen.line(tt.C.x, tt.C.y, tt.R.x, tt.R.y, 0);
  pen.poly([tt.L, tt.C, A], 0); pen.poly([tt.L, tt.C, A], 1);
  for (const f of [0.25, 0.5, 0.75]) pen.line(lerpPt(A, tt.L, f).x, lerpPt(A, tt.L, f).y, lerpPt(A, tt.C, f).x, lerpPt(A, tt.C, f).y, 0);
  pen.polyLine([A, tt.L, tt.C], 0, true);
  const ax = Math.round(A.x), ay = Math.round(A.y);
  pen.vline(ax, ay - 6, 8, 1); pen.hline(ax - 2, ay - 4, 5, 1);
}

/* ---------------- lighthouse ---------------- */
function specLighthouse(tx, ty) {
  const c = tileCenter(tx, ty); c.y -= L(tx, ty) * CLIFF;
  occupied[ty * N + tx] = 1;
  const base = { x: Math.round(c.x), y: Math.round(c.y) };
  const plinthH = 4, towerH = 25, y0 = base.y - plinthH;
  const topY = y0 - towerH;
  const r0 = 6.4, r1 = 3.9;
  const lamp = { x: base.x, y: topY - 8 };
  LAMP = lamp;
  addLight(lamp.x, lamp.y, 31, 1.0, { kind: 'lamp', phase: 0.4 });
  addLight(base.x, Math.round(y0 - towerH * 0.5), 25, 0.6, { kind: 'tower', phase: 0.4, flick: 0.03 });
  dynFlags.push({ x: base.x, y: lamp.y - 15, phase: 1.3, len: 6, hgt: 3 });
  return { kind: 'lighthouse', base, plinthH, y0, towerH, topY, r0, r1, lamp };
}

function drawLighthouse(pen, o) {
  const bx = o.base.x, by = o.base.y;
  const p0 = { x: bx, y: by - o.plinthH - 1 };
  const s = 0.46;
  const cT = pt(p0, -s, -s), cR = pt(p0, s, -s), cC = pt(p0, s, s), cL = pt(p0, -s, s);
  pen.poly([cL, cC, { x: cC.x, y: cC.y + o.plinthH + 1 }, { x: cL.x, y: cL.y + o.plinthH + 1 }], 1);
  pen.poly([cC, cR, { x: cR.x, y: cR.y + o.plinthH + 1 }, { x: cC.x, y: cC.y + o.plinthH + 1 }], 0);
  pen.poly([cC, cR, { x: cR.x, y: cR.y + o.plinthH + 1 }, { x: cC.x, y: cC.y + o.plinthH + 1 }], 1, (x) => (x % 2) === 0);
  pen.line(cL.x, cL.y, cL.x, cL.y + o.plinthH + 1, 0);
  pen.poly([cT, cR, cC, cL], 0); pen.poly([cT, cR, cC, cL], 1);
  const yTop = o.topY, yBot = o.y0, H = o.towerH;
  for (let yy = yTop; yy <= yBot; yy++) {
    const f = clamp((yy - yTop) / H, 0, 1);
    const rw = lerp(o.r1, o.r0, f) + (f > 0.9 ? (f - 0.9) * 24 : 0);
    const xa = Math.round(bx - rw), xb = Math.round(bx + rw);
    const dark = (f > 0.27 && f < 0.36) || (f > 0.56 && f < 0.65);
    for (let x = xa; x <= xb; x++) pen.p(x, yy, dark ? 0 : 1);
    if (!dark && xb - xa > 9) { pen.p(xb - 1, yy, 1); pen.p(xb, yy, 1); }
  }
  pen.fill(bx - 5, yBot - 8, 5, 8, 0); pen.fill(bx - 4, yBot - 6, 3, 6, 1);
  pen.hline(bx - 9, yTop - 2, 19, 1);
  pen.hline(bx - 8, yTop - 1, 17, 1);
  pen.hline(bx - 5, yTop, 11, 1);
  pen.hline(bx - 5, yTop + 1, 11, 0);
  for (let x = -7; x <= 7; x += 2) pen.p(bx + x, yTop - 4, 1);
  pen.hline(bx - 7, yTop - 5, 15, 1);
  const ly = o.lamp.y;
  pen.fill(bx - 4, ly - 4, 9, 9, 1);
  pen.vline(bx - 4, ly - 4, 9, 0); pen.vline(bx + 4, ly - 4, 9, 0);
  pen.vline(bx - 1, ly - 4, 3, 0); pen.vline(bx + 2, ly - 4, 3, 0);
  pen.vline(bx - 1, ly + 2, 3, 0); pen.vline(bx + 2, ly + 2, 3, 0);
  pen.hline(bx - 4, ly - 4, 9, 0); pen.hline(bx - 4, ly + 4, 9, 0);
  pen.fill(bx, ly - 1, 2, 2, 1);
  const ry = ly - 5;
  for (let yy = ry - 4; yy <= ry + 1; yy++) {
    const f = (yy - (ry - 4)) / 5;
    const rw = lerp(1.5, 6.5, f);
    const xa = Math.round(bx - rw), xb = Math.round(bx + rw);
    for (let x = xa; x <= xb; x++) pen.p(x, yy, 1);
    if (yy === ry - 1 || yy === ry - 3) pen.hline(xa, yy, Math.max(1, Math.floor((xb - xa) / 4)), 0);
    pen.p(xb - 1, yy, 0); pen.p(xb, yy, 0);
  }
  pen.hline(bx - 7, ry + 2, 15, 0);
  pen.hline(bx - 6, ry + 1, 13, 1);
  pen.vline(bx, ry - 10, 6, 1); pen.p(bx, ry - 11, 1);
  pen.p(bx + 1, ry - 9, 1);
}

/* ---------------- windmill ---------------- */
function specWindmill(tx, ty) {
  const c = tileCenter(tx, ty); c.y -= L(tx, ty) * CLIFF;
  occupied[ty * N + tx] = 1;
  const base = { x: Math.round(c.x), y: Math.round(c.y) + 1 };
  const H = 20, r0 = 5.2, r1 = 2.8;
  const hub = { x: base.x, y: base.y - H - 3 };
  dynWindmill = { hub, radius: 15, speed: 0.55, arms: 4 };
  return { kind: 'windmill', base, H, r0, r1, hub };
}
function drawWindmillBody(pen, o) {
  const b = o.base, H = o.H, r0 = o.r0, r1 = o.r1;
  const topY = b.y - H;
  for (let yy = topY; yy <= b.y; yy++) {
    const f = (yy - topY) / H, rw = lerp(r1, r0, f);
    const xa = Math.round(b.x - rw), xb = Math.round(b.x + rw);
    for (let x = xa; x <= xb; x++) pen.p(x, yy, 1);
    for (let x = Math.round(b.x + rw * 0.3); x <= xb - 1; x++) if (((x + yy) & 1) === 0) pen.p(x, yy, 0);
    pen.p(xa, yy, 0); pen.p(xb, yy, 0);
  }
  pen.fill(b.x - 3, b.y - 7, 5, 7, 0); pen.fill(b.x - 2, b.y - 5, 3, 5, 1); pen.fill(b.x - 2, b.y - 6, 3, 1, 0);
  pen.fill(b.x + 1, b.y - 13, 2, 3, 0); pen.p(b.x + 1, b.y - 12, 1);
  pen.poly([{ x: b.x - 5, y: topY + 1 }, { x: b.x + 5, y: topY + 1 }, { x: b.x, y: topY - 5 }], 0);
  pen.poly([{ x: b.x - 4, y: topY + 1 }, { x: b.x, y: topY - 4 }, { x: b.x, y: topY + 1 }], 1);
  pen.line(b.x, topY - 5, b.x, topY + 1, 0); pen.polyLine([{ x: b.x - 5, y: topY + 1 }, { x: b.x, y: topY - 5 }], 0, false);
  addLight(b.x + 1, b.y - 12, 8, 0.7, { kind: 'win', phase: rnd() * 6.283, streak: 1 });
}

/* ---------------- pier ---------------- */
function specPier(tx, ty, span, dir) {
  const c = tileCenter(tx, ty);
  const P = (along, across, dy) => dir === 'u' ? pt(c, across, -along, dy) : pt(c, -along, across, dy);
  drawQueue.push({ key: (c.y - OY) / 3 + 0.9, fn: (pen) => {
    const top = 3, a0 = -0.46, a1 = span + 0.05, wdt = 0.42;
    const A = P(a0, -wdt, top), B = P(a0, wdt, top), C2 = P(a1, wdt, top), D2 = P(a1, -wdt, top);
    pen.poly([A, B, { x: B.x, y: B.y + 3 }, { x: A.x, y: A.y + 3 }], 0);
    pen.poly([A, B, { x: B.x, y: B.y + 3 }, { x: A.x, y: A.y + 3 }], 1, (x) => ((x + 1) % 3) === 0);
    pen.poly([B, C2, { x: C2.x, y: C2.y + 3 }, { x: B.x, y: B.y + 3 }], 0);
    pen.poly([B, C2, { x: C2.x, y: C2.y + 3 }, { x: B.x, y: B.y + 3 }], 1, (x) => ((x + 2) % 3) === 0);
    pen.poly([A, B, C2, D2], 0); pen.poly([A, B, C2, D2], 1);
    const n = Math.round(span * 4);
    for (let i = 1; i < n; i++) {
      const f = i / n; const e0 = lerpPt(A, D2, f), e1 = lerpPt(B, C2, f);
      pen.line(e0.x, e0.y, e1.x, e1.y, 0);
    }
    pen.polyLine([A, B, C2, D2], 0, true);
    for (const al of [0.15, span * 0.55, span - 0.12]) {
      const q = P(al, -wdt, top);
      pen.fill(Math.round(q.x) - 1, Math.round(q.y) - 5, 3, 6, 0);
      pen.fill(Math.round(q.x), Math.round(q.y) - 4, 1, 4, 1);
    }
  }});
}

/* ---------------- pines, mountains ---------------- */
function drawPine(pen, x, baseY, s, seed) {
  const yb = Math.round(baseY);
  pen.fill(x - 1, yb - Math.round(s * 0.18), 2, Math.round(s * 0.22) + 1, 0);
  for (let i = 0; i < 3; i++) {
    const by = yb - Math.round(s * (0.1 + 0.24 * i));
    const hw = Math.max(2, Math.round(s * (0.42 - 0.1 * i)));
    const ah = Math.round(s * (0.52 - 0.06 * i));
    const tri = [{ x: x - hw, y: by }, { x: x + hw, y: by }, { x, y: by - ah }];
    pen.poly(tri, 0); pen.poly(tri, 1);
    pen.poly(tri, 0, (px, py) => px >= x + 1 && px <= x + hw - 1 && (((px + py + seed) % 3) + 3) % 3 === 0);
    pen.polyLine(tri, 0, true);
  }
}
function drawPeak(pen, x, baseY, hw, h, seed) {
  const apex = { x, y: baseY - h };
  const left = { x: x - hw, y: baseY }, right = { x: x + hw, y: baseY };
  const l1 = { x: lerp(left.x, apex.x, 0.42) + hw * 0.05, y: lerp(left.y, apex.y, 0.46) };
  const l2 = { x: lerp(left.x, apex.x, 0.76) - hw * 0.04, y: lerp(left.y, apex.y, 0.78) };
  const r1 = { x: lerp(apex.x, right.x, 0.34) + hw * 0.05, y: lerp(apex.y, right.y, 0.36) };
  const r2 = { x: lerp(apex.x, right.x, 0.6) - hw * 0.03, y: lerp(apex.y, right.y, 0.64) };
  const sil = [left, l1, l2, apex, r1, r2, right];
  pen.poly([...sil, { x, y: baseY }], 0);
  pen.poly([...sil, { x, y: baseY }], 1, (px, py) => {
    const f = clamp((py - apex.y) / h, 0, 1);
    const ridge = apex.x - hw * 0.42 * f;
    if (px <= ridge) return true;
    return (((px + py + seed) % 3) + 3) % 3 === 0;
  });
  pen.line(apex.x, apex.y, apex.x - hw * 0.42, baseY, 0);
  pen.line(apex.x - hw * 0.3, apex.y + h * 0.55, apex.x - hw * 0.52, apex.y + h * 0.8, 0);
  pen.line(apex.x - hw * 0.12, apex.y + h * 0.68, apex.x - hw * 0.22, apex.y + h, 0);
  pen.polyLine(sil, 0, false);
  const yc = apex.y + h * 0.3;
  const cap = [{ x: apex.x, y: apex.y }, { x: apex.x + hw * 0.36, y: yc }, { x: apex.x + hw * 0.2, y: yc - 2 },
    { x: apex.x + hw * 0.04, y: yc + 2 }, { x: apex.x - hw * 0.14, y: yc - 3 }, { x: apex.x - hw * 0.3, y: yc - 1 }, { x: apex.x - hw * 0.42, y: yc + 1 }];
  pen.poly(cap, 1);
  pen.poly(cap, 0, (px, py) => px > apex.x + 2 && (((px + py) & 1) === 0));
  pen.polyLine([cap[1], cap[2], cap[3], cap[4], cap[5], cap[6]], 0, false);
  pen.p(apex.x, apex.y, 1);
}

/* ---------------- boats ---------------- */
function specBoat(x, y, kind) {
  const b = { x, y, kind, phase: rnd() * 6.283, bobA: kind === 'sail' ? 1.2 : 0.8 };
  const l = addLight(x, y, 13, 1.0, { kind: 'boat', flick: 0.7 });
  b.light = l; b.lightDx = -6; b.lightDy = -5; l.boat = b;
  dynBoats.push(b);
  return b;
}
function drawBoat(pen, b, t) {
  const bob = Math.round(Math.sin(t * 1.5 + b.phase) * b.bobA);
  const x = b.x, y = b.y + bob;
  if (b.kind === 'sail') {
    const hull = [{ x: x - 9, y: y - 3 }, { x: x + 8, y: y - 2 }, { x: x + 7, y: y + 1 }, { x: x + 1, y: y + 3 }, { x: x - 6, y: y + 2 }];
    pen.poly([{ x: x - 10, y: y - 4 }, { x: x + 9, y: y - 3 }, { x: x + 8, y: y + 2 }, { x: x + 1, y: y + 4 }, { x: x - 7, y: y + 3 }], 0);
    pen.poly(hull, 1);
    pen.poly(hull, 0, (px, py) => py >= y + 1 && (((px + py) & 1) === 0));
    pen.hline(x - 8, y - 3, 16, 0); pen.hline(x - 8, y - 2, 16, 1);
    pen.vline(x + 1, y - 21, 19, 1);
    pen.hline(x + 2, y - 17, 8, 1); pen.hline(x + 2, y - 16, 8, 1);
    pen.p(x + 4, y - 15, 1); pen.p(x + 7, y - 15, 1); pen.p(x + 9, y - 18, 1);
    pen.line(x + 1, y - 20, x - 7, y - 3, 1);
    pen.fill(x - 6, y - 6, 2, 3, 1); pen.p(x - 6, y - 4, 0); pen.vline(x - 5, y - 4, 2, 1);
  } else {
    const hull = [{ x: x - 6, y: y - 2 }, { x: x + 5, y: y - 2 }, { x: x + 4, y: y + 1 }, { x: x, y: y + 2 }, { x: x - 4, y: y + 1 }];
    pen.poly([{ x: x - 7, y: y - 3 }, { x: x + 6, y: y - 3 }, { x: x + 5, y: y + 2 }, { x: x, y: y + 3 }, { x: x - 5, y: y + 2 }], 0);
    pen.poly(hull, 1);
    pen.poly(hull, 0, (px, py) => py >= y + 1 && (((px + py) & 1) === 0));
    pen.hline(x - 6, y - 2, 12, 0);
    pen.vline(x - 5, y - 5, 3, 1); pen.fill(x - 6, y - 8, 2, 3, 1);
    pen.line(x + 3, y - 2, x + 7, y - 6, 1);
  }
}

/* ==================================================================
   BUILD THE ISLAND
================================================================== */
const drawQueue = [];   // {key, fn(pen)} — props sorted into the terrain painter order

/* choppable pine trees (drawn live every frame, so they can shake, fall and leave stumps) */
const TREES = [];       // { x, y, s, seed, wood, state: 0 standing | 1 stump }
const ROCKS = [];       // decorative boulders { x, y, s }
const QUARRIES = [];    // stone quarries { cx, cy, spot: {x,y}, tiles }
const STOCK = { x: 421, y: 293 };   // the town stockpile (logs + stone), on the plaza

function drawStump(pen, x, baseY, s) {
  const yb = Math.round(baseY);
  pen.fill(x - 2, yb - 2, 5, 3, 0);
  pen.hline(x - 2, yb - 3, 5, 1); pen.hline(x - 1, yb - 4, 3, 1);
  pen.fill(x - 1, yb - 2, 3, 2, 1); pen.p(x, yb - 1, 0);
  pen.p(x - 3, yb - 1, 0); pen.p(x + 3, yb - 2, 0);
}
function drawQuarry(pen, q) {
  const cx = q.cx, cy = q.cy;
  const rim = [];
  for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; const rr = (i & 1) ? 1.0 : 0.9; rim.push({ x: cx + Math.cos(a) * 22 * rr, y: cy + Math.sin(a) * 10.5 * rr + 2 }); }
  pen.poly(rim, 0); pen.polyLine(rim, 1, true);
  for (const r of [0.64, 0.34]) {
    const q2 = rim.map(p => ({ x: cx + (p.x - cx) * r, y: cy + 2 + (p.y - cy - 2) * r }));
    pen.poly(q2, 0); pen.polyLine(q2, 1, true);
  }
  pen.poly(rim, 1, (px, py) => (py - cy) > 2 && ((px + py) % 3) === 0 && Math.abs(px - cx) < 20);
  // carved blocks & rubble around the pit
  const blocks = [[-17, -6, 0.2], [15, -8, 0.24], [20, 2, 0.18], [-21, 4, 0.2], [3, -11, 0.16], [-6, 9, 0.17]];
  for (const [dx, dy, sz] of blocks) isoBox(pen, { x: cx + dx, y: cy + dy }, sz, sz, 4 + Math.round(sz * 12));
}

/* nearest 2x2 block of free level-1 grass to a target screen position */
function placeQuarry(tx, ty) {
  let best = null, bd = 1e9;
  for (let gy = 2; gy < N - 3; gy++) for (let gx = 2; gx < N - 3; gx++) {
    let ok = true;
    for (let y = gy; y < gy + 2 && ok; y++) for (let x = gx; x < gx + 2; x++) if (L(x, y) !== 1 || K(x, y) !== 1 || OCC(x, y)) { ok = false; break; }
    if (!ok) continue;
    const c = tileCenter(gx, gy); const cx = c.x + 12, cy = c.y + 12;      // 2x2 centre
    const d = Math.hypot(cx - tx, cy - ty);
    if (d < bd) { bd = d; best = [gx, gy, cx, cy]; }
  }
  if (!best) return null;
  const [gx, gy, cx, cy] = best;
  occupy(gx, gy, 2, 2);
  const cc = fpCenter(gx, gy, 2, 2);
  // where a worker stands: any walkable tile centre right next to the pit
  let spot = { x: cc.x, y: cc.y + 18 };
  search: for (let rad = 1; rad <= 5; rad++) {
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== rad) continue;
      const x = gx + dx, y = gy + dy;
      if (L(x, y) === 0) continue;
      if (K(x, y) === 1 && OCC(x, y)) continue;
      const tc = tileCenter(x, y);
      spot = { x: tc.x, y: tc.y - L(x, y) * CLIFF + 2 };
      break search;
    }
  }
  const q = { idx: QUARRIES.length, cx: cc.x, cy: cc.y, spot, tiles: [[gx, gy], [gx + 1, gy], [gx, gy + 1], [gx + 1, gy + 1]] };
  QUARRIES.push(q);
  drawQueue.push({ key: (cc.y - OY - 2) / 3 + 0.2, fn: (p) => drawQuarry(p, q) });
  return q;
}

const PEAKS = [];
function cluster(list) { for (const [x, y, hw, h] of list) PEAKS.push({ x, y, hw, h, seed: (x * 13 + y * 7) | 0 }); }
cluster([[36, 196, 20, 34], [64, 188, 24, 44], [94, 176, 22, 36], [122, 164, 20, 32], [148, 150, 16, 26]]);
cluster([[30, 420, 20, 32], [58, 426, 24, 42], [88, 430, 22, 34], [118, 432, 22, 38]]);
cluster([[586, 430, 22, 36], [614, 436, 24, 46], [646, 438, 22, 38], [678, 438, 24, 44], [710, 440, 20, 34], [738, 440, 18, 28]]);
cluster([[650, 196, 18, 28], [678, 204, 20, 34], [704, 214, 18, 28], [728, 226, 16, 24]]);

function occupy(gx, gy, w, d) { for (let y = gy; y < gy + d; y++) for (let x = gx; x < gx + w; x++) if (x >= 0 && y >= 0 && x < N && y < N) occupied[y * N + x] = 1; }

/* ---- free plots for neuron houses ---- */
const waterTiles = [];
const lanes = [];             // planned side lanes (road jobs): { idx, tiles, built, cx, cy, lots[] }

function collectWater() {
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    if (L(gx, gy) === 0) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = gx + dx, y = gy + dy;
      if (x >= 0 && y >= 0 && x < N && y < N && L(x, y) === 0) waterTiles.push(tileCenter(x, y));
    }
  }
}
function nearestWater(c) { let w = 999; for (const wt of waterTiles) { const dd = Math.hypot(c.x - wt.x, c.y - wt.y); if (dd < w) w = dd; } return w; }
function nearestRoadTile(c, gx, gy, w, d) {
  let nr = null, nd = 1e9;
  for (let y = gy - 1; y <= gy + d; y++) for (let x = gx - 1; x <= gx + w; x++) {
    if (K(x, y) !== 2) continue; const tc = tileCenter(x, y); const ty = tc.y - (L(x, y) || 1) * CLIFF;
    const dd = Math.hypot(c.x - tc.x, c.y - ty - 2);
    if (dd < nd) { nd = dd; nr = { x: tc.x, y: ty }; }
  }
  return nr;
}

function buildLots() {
  collectWater();
  const r = mulberry32(4242);
  const roadNear = (gx, gy) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && K(gx + dx, gy + dy) === 2) return true;
    return false;
  };
  const can = (gx, gy, w, d) => {
    const l = L(gx, gy); if (l === 0) return false;
    for (let y = gy; y < gy + d; y++) for (let x = gx; x < gx + w; x++) { if (L(x, y) !== l || K(x, y) !== 1 || OCC(x, y)) return false; }
    return true;
  };
  const cand = [];
  for (let gy = 2; gy < N - 2; gy++) for (let gx = 2; gx < N - 2; gx++) {
    if (L(gx, gy) > 0 && K(gx, gy) === 1 && !OCC(gx, gy) && roadNear(gx, gy)) cand.push([gx, gy]);
  }
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const tmp = cand[i]; cand[i] = cand[j]; cand[j] = tmp; }
  for (const [gx, gy] of cand) {
    if (lots.length >= 130) break;
    if (!can(gx, gy, 1, 1)) continue;
    const opts = [];
    if (can(gx, gy, 2, 2)) opts.push([2, 2, 0.42]);
    if (can(gx, gy, 2, 1)) opts.push([2, 1, 0.2]);
    if (can(gx, gy, 1, 2)) opts.push([1, 2, 0.2]);
    opts.push([1, 1, 0.18]);
    let roll = r(), pick = opts[opts.length - 1];
    for (const o of opts) { if (roll < o[2]) { pick = o; break; } roll -= o[2]; }
    const w = pick[0], d = pick[1];
    occupy(gx, gy, w, d);
    const c = fpCenter(gx, gy, w, d);
    lots.push({ idx: lots.length, gx, gy, w, d, cx: Math.round(c.x), cy: Math.round(c.y), lvl: L(gx, gy), hill: L(gx, gy) >= 2 ? 1 : 0, water: nearestWater(c), distPlaza: Math.hypot(c.x - 384, c.y - 198), road: nearestRoadTile(c, gx, gy, w, d), lane: -1, taken: false });
  }
}

/* ---- planned side lanes: road jobs the crew paves, opening fresh plots ---- */
function buildLanes() {
  const r = mulberry32(9090);
  const starts = [];
  for (let gy = 1; gy < N - 1; gy++) for (let gx = 1; gx < N - 1; gx++) if (K(gx, gy) === 2 && L(gx, gy) === 1) starts.push([gx, gy]);
  for (let i = starts.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = starts[i]; starts[i] = starts[j]; starts[j] = t; }
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [sx, sy] of starts) {
    if (lanes.length >= 9) break;
    const ds = dirs.slice();
    for (let i = ds.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = ds[i]; ds[i] = ds[j]; ds[j] = t; }
    for (const [dx, dy] of ds) {
      const len = 3 + Math.floor(r() * 2);
      const tiles = []; let ok = true;
      for (let i = 1; i <= len; i++) {
        const x = sx + dx * i, y = sy + dy * i;
        if (L(x, y) !== 1 || K(x, y) !== 1 || OCC(x, y)) { ok = false; break; }
        tiles.push([x, y]);
      }
      if (!ok) continue;
      let clash = false;
      for (const [x, y] of tiles) for (const l of lanes) for (const [lx, ly] of l.tiles) if (Math.abs(lx - x) <= 1 && Math.abs(ly - y) <= 1) clash = true;
      if (clash) continue;
      for (const [x, y] of tiles) occupied[y * N + x] = 1;       // reserve the corridor (keeps pines and lots out)
      const mid = tiles[Math.floor((tiles.length - 1) / 2)];
      const c = tileCenter(mid[0], mid[1]);
      const lane = { idx: lanes.length, tiles, built: false, cx: c.x, cy: c.y - CLIFF, lots: [], dx, dy };
      lanes.push(lane);
      break;
    }
  }
  // plots lining each lane
  for (const lane of lanes) {
    const cand = []; const seen = new Set();
    for (const [gx, gy] of lane.tiles) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
      const x = gx + dx, y = gy + dy, key = y * N + x;
      if (seen.has(key)) continue; seen.add(key);
      if (L(x, y) !== 1 || K(x, y) !== 1 || OCC(x, y)) continue;
      cand.push({ x, y, alongX: dx === 0 });
    }
    const canAt = (x, y) => L(x, y) === 1 && K(x, y) === 1 && !OCC(x, y);
    let made = 0;
    for (const c0 of cand) {
      if (made >= 4) break;
      const gx = c0.x, gy = c0.y;
      if (!canAt(gx, gy)) continue;
      let w = 1, d = 1;
      if (c0.alongX && canAt(gx + 1, gy)) w = 2;
      else if (!c0.alongX && canAt(gx, gy + 1)) d = 2;
      occupy(gx, gy, w, d);
      const c = fpCenter(gx, gy, w, d);
      let nr = null, nd = 1e9;
      for (const [lx, ly] of lane.tiles) { const tc = tileCenter(lx, ly); const dd = Math.hypot(c.x - tc.x, c.y - (tc.y - CLIFF) - 2); if (dd < nd) { nd = dd; nr = { x: tc.x, y: tc.y - CLIFF }; } }
      const lot = { idx: lots.length, gx, gy, w, d, cx: Math.round(c.x), cy: Math.round(c.y), lvl: 1, hill: 0, water: nearestWater(c), distPlaza: Math.hypot(c.x - 384, c.y - 198), road: nr, lane: lane.idx, taken: false };
      lots.push(lot); lane.lots.push(lot.idx); made++;
    }
  }
}
function lotAvailable(lot) { return !lot.taken && (lot.lane < 0 || lanes[lot.lane].built); }

/* pave one tile at runtime: white top face + black kerbs toward non-road neighbours */
function paveTile(gx, gy) {
  kind[gy * N + gx] = 2; occupied[gy * N + gx] = 1;
  const t = iso(gx, gy); const l = L(gx, gy) || 1; const ty = t.y - l * CLIFF;
  const T = { x: t.x, y: ty }, R = { x: t.x + HW, y: ty + HH }, B = { x: t.x, y: ty + 2 * HH }, Lp = { x: t.x - HW, y: ty + HH };
  paper.poly([T, R, B, Lp], 1);
  const kerb = (o) => o !== 2 && o !== 3;
  if (kerb(K(gx - 1, gy))) paper.line(T.x, T.y, Lp.x, Lp.y, 0);
  if (kerb(K(gx, gy - 1))) paper.line(T.x, T.y, R.x, R.y, 0);
  if (kerb(K(gx + 1, gy))) paper.line(B.x, B.y, R.x, R.y, 0);
  if (kerb(K(gx, gy + 1))) paper.line(Lp.x, Lp.y, B.x, B.y, 0);
  // open up the shared edge with any neighbouring road tile so the streets join seamlessly
  if (K(gx - 1, gy) === 2) paper.line(T.x, T.y, Lp.x, Lp.y, 1);
  if (K(gx, gy - 1) === 2) paper.line(T.x, T.y, R.x, R.y, 1);
  if (K(gx + 1, gy) === 2) paper.line(B.x, B.y, R.x, R.y, 1);
  if (K(gx, gy + 1) === 2) paper.line(Lp.x, Lp.y, B.x, B.y, 1);
}

function buildIsland() {
  buildTiles();

  /* --- lighthouse + keeper's cottage --- */
  const lh = specLighthouse(4, 8);
  drawQueue.push({ key: 2 * (4 + 8 + 2) - 1, fn: (p) => drawLighthouse(p, lh) });
  const cot = specHouse({ gx: 3, gy: 9, w: 1, d: 1, h: 7, rh: 5, roof: 'x', lit: 0.9, chimney: true, door: false, seed: 311 });
  if (cot) drawQueue.push({ key: 2 * (3 + 9 + 2) - 1, fn: (p) => drawHouse(p, cot) });

  /* --- church --- */
  const ch = specChurch(20, 17);
  if (ch) drawQueue.push({ key: 2 * (ch.gx + ch.gy + 6) - 1, fn: (p) => drawChurch(p, ch) });

  /* --- windmill --- */
  const wm = specWindmill(11, 31);
  drawQueue.push({ key: 2 * (11 + 31 + 2) - 1, fn: (p) => drawWindmillBody(p, wm) });

  /* --- pier + boats in the bay --- */
  specPier(20, 10, 2.3, 'u');
  specBoat(448, 138, 'sail');
  specBoat(516, 152, 'row');

  /* --- fixed civic lanterns: plaza, pier end, lighthouse path --- */
  lantern(384, 281, 17, { r: 24, inten: 1.08 });                       // maypole lantern at the heart of the plaza
  lantern(384, 255, 13, { r: 17, inten: 1.0 }); lantern(384, 300, 13, { r: 17, inten: 1.0 });
  lantern(336, 276, 13, { r: 17, inten: 1.0 }); lantern(432, 276, 13, { r: 17, inten: 1.0 });
  { const pc = tileCenter(20, 10); const pp = pt(pc, 0.42, -2.7, 3); lantern(pp.x, pp.y, 10, { r: 18, inten: 1.05 }); }
  { const c = tileCenter(12, 18); lantern(c.x + 6, c.y + 4, 13); }

  /* --- house plots along the streets, then planned side lanes & their plots --- */
  buildLots();
  buildLanes();

  /* --- reserve mountain ground (never on plots, lanes or lanes' plots) --- */
  for (const pk of PEAKS) {
    const cx = pk.x, cy = pk.y - pk.hw * 0.25, rx = pk.hw * 0.95, ry = pk.hw * 0.5;
    for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
      if (!L(gx, gy) || occupied[gy * N + gx]) continue; const c = tileCenter(gx, gy);
      const dx = (c.x - cx) / rx, dy = (c.y - cy) / ry;
      if (dx * dx + dy * dy <= 1) occupied[gy * N + gx] = 1;
    }
  }

  /* --- stone quarries (near the western and eastern hills) --- */
  placeQuarry(150, 200);
  placeQuarry(628, 352);

  /* --- forests: choppable pine trees (registered, drawn live each frame) --- */
  const scatterTrees = (cx, cy, rx, ry, count, smin, smax) => {
    let left = count;
    for (let i = 0; i < count * 8 && left > 0; i++) {
      const a = rnd() * 6.283, r = Math.sqrt(rnd());
      const px = cx + Math.cos(a) * r * rx, py = cy + Math.sin(a) * r * ry;
      const t = tileAtScreen(px, py); const gx = t.gx, gy = t.gy;
      if (L(gx, gy) === 0 || K(gx, gy) !== 1 || OCC(gx, gy)) continue;
      const tc = tileCenter(gx, gy); const cy2 = tc.y - L(gx, gy) * CLIFF;
      if (Math.abs(px - tc.x) > 8 || Math.abs(py - (cy2 + 1)) > 4) continue;
      occupied[gy * N + gx] = 1; left--;
      const s = smin + rnd() * (smax - smin);
      const bx = Math.round(tc.x + (rnd() - 0.5) * 4), by = cy2 + 4;
      const seed = (gx * 17 + gy * 31) | 0;
      TREES.push({ x: bx, y: by, s: Math.round(s), seed, wood: 2 + (s >= 15.5 ? 1 : 0), state: 0, tile: gy * N + gx });
    }
  };
  scatterTrees(84, 150, 64, 30, 16, 11, 17);
  scatterTrees(170, 226, 54, 38, 22, 11, 18);
  scatterTrees(96, 392, 62, 22, 12, 11, 17);
  scatterTrees(330, 416, 84, 14, 9, 11, 17);
  scatterTrees(650, 392, 62, 24, 16, 12, 19);
  scatterTrees(694, 300, 38, 44, 14, 11, 17);
  scatterTrees(352, 190, 34, 16, 6, 10, 15);
  scatterTrees(252, 136, 36, 20, 8, 11, 17);
  scatterTrees(560, 300, 44, 28, 14, 11, 17);
  scatterTrees(470, 360, 40, 22, 8, 11, 16);

  /* --- a few decorative boulders --- */
  { const r = mulberry32(555); let placed = 0;
    for (let i = 0; i < 400 && placed < 20; i++) {
      const px = 60 + r() * (W - 120), py = 100 + r() * (H - 130);
      const t = tileAtScreen(px, py); if (L(t.gx, t.gy) === 0 || K(t.gx, t.gy) !== 1 || OCC(t.gx, t.gy)) continue;
      const tc = tileCenter(t.gx, t.gy); if (Math.abs(px - tc.x) > 6 || Math.abs(py - (tc.y - 6)) > 3) continue;
      ROCKS.push({ x: Math.round(tc.x + (r() - 0.5) * 6), y: Math.round(tc.y - L(t.gx, t.gy) * CLIFF + 3), s: 2 + Math.floor(r() * 2) }); placed++;
    }
  }

  /* --- mountains --- */
  for (let i = 0; i < PEAKS.length; i++) {
    const pk = PEAKS[i];
    drawQueue.push({ key: (pk.y - OY - 2) / 3 + i * 0.01, fn: (p) => drawPeak(p, pk.x, pk.y, pk.hw, pk.h, pk.seed) });
  }

  /* --- sea wave cells (runtime drawn) --- */
  for (let cy = 0; cy < H; cy += 7) for (let cx = -4; cx < W; cx += 13) {
    const x = cx + Math.floor(hash2(cx, cy) * 9), y = cy + Math.floor(hash2(cx + 7, cy + 3) * 5);
    if (y < 1 || y >= H - 2) continue;
    if (insideLand(x + 2, y + 1) || insideLand(x + 5, y + 1)) continue;
    const h = hash2(cx * 3 + 1, cy * 5 + 2);
    if (h < 0.34) continue;
    waveCells.push({
      x, y, len: 3 + Math.floor(h * 4), period: 3.8 + hash2(cx, cy + 9) * 4, phase: hash2(cx + 3, cy) * 6.283,
      kind: h < 0.62 ? 0 : h < 0.86 ? 1 : 2,
    });
  }

  /* --- render everything in painter order --- */
  const all = [];
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) if (lvl[gy * N + gx]) all.push({ key: 2 * (gx + gy), fn: (p) => drawTile(p, gx, gy) });
  for (const d of drawQueue) all.push(d);
  all.sort((a, b) => a.key - b.key);
  for (const d of all) d.fn(paper);

  window.__world = { lh, ch, wm, peaks: PEAKS.length, lots: lots.length, lanes: lanes.map(l => l.tiles.length), lights: lights.length };
}

/* is a screen point over land? */
function insideLand(x, y) {
  const t = tileAtScreen(x, y);
  const c = tileCenter(t.gx, t.gy);
  const dx = Math.abs(x - c.x) / HW + Math.abs(y - c.y) / HH;
  if (dx > 1.02) return false;
  return L(t.gx, t.gy) > 0;
}

