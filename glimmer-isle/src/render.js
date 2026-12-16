'use strict';
/* ------------------------------------------------------------------
   Glimmer Isle — render.js
   Per-frame pipeline, rendered at viewport size (384x216) through a
   camera window into the 768x432 world:

     frameArt (world)  ->  coloured light field Lr/Lg/Lb  +  beam Be
     ->  ordered-dither composite  ->  two-colour ink, coloured light
------------------------------------------------------------------- */

const sceneCanvas = document.createElement('canvas');
sceneCanvas.width = VW; sceneCanvas.height = VH;
const sceneCtx = sceneCanvas.getContext('2d');
const sceneImg = sceneCtx.createImageData(VW, VH);

const frameArt = new Uint8Array(W * H);       // WORLD layer for the current frame (world-sized)
const dynPen = new Pen(frameArt);
const Lr = new Float32Array(VW * VH);         // view-sized light fields
const Lg = new Float32Array(VW * VH);
const Lb = new Float32Array(VW * VH);
const Be = new Float32Array(VW * VH);         // lighthouse beam (warm white, nobody's colour)

const cam = { x: 192, y: 96 };                // world pixel shown at viewport (0,0)
const CAM_HOME = { x: 192, y: 6 };
function setCam(x, y) { cam.x = clamp(Math.round(x), 0, W - VW); cam.y = clamp(Math.round(y), 0, H - VH); }

const AMBIENT = 0.052;
const BEAM_PERIOD = 12.0;
const BEAM_OMEGA = Math.PI * 2 / BEAM_PERIOD;
const BEAM_CENTER = Math.PI / 2;
const BEAM_SWEEP = 1.32;
const BEAM_PHASE = -0.62;
const BEAM_HALF = 0.094;
const BEAM_INT = 1.8;

let PAL = { bg: [9, 9, 11], fg: [244, 241, 230], bgCss: 'rgb(9,9,11)', fgCss: 'rgb(244,241,230)' };
function setPalette(p) { PAL = p; }

/* ---------- 1. dynamic bits of the WORLD layer ---------- */
function wavePx(x, y) {
  x |= 0; y |= 0;
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = y * W + x;
  if (art[i] === 0) frameArt[i] = 1;
}
function ink(x, y) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = y * W + x; frameArt[i] = frameArt[i] ? 0 : 1;
}
function inkLine(x0, y0, x1, y1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let n = 0; n < 200; n++) {
    ink(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

function buildFrameArt(t) {
  frameArt.set(art);
  const p = dynPen;

  // ---- sea ripples (only bother with cells near the viewport) ----
  const vx0 = cam.x - 12, vx1 = cam.x + VW + 12, vy0 = cam.y - 12, vy1 = cam.y + VH + 12;
  for (let k = 0; k < waveCells.length; k++) {
    const w = waveCells[k];
    if (w.x < vx0 || w.x > vx1 || w.y < vy0 || w.y > vy1) continue;
    const vis = Math.sin(t / w.period * 6.2832 + w.phase);
    if (vis < -0.3) continue;
    const grow = clamp((vis + 0.3) / 1.3, 0, 1);
    const dx = Math.round(Math.sin(t * 0.3 + w.phase * 1.7) * 1.5);
    const x0 = w.x + dx, y0 = w.y;
    if (w.kind === 0) {
      const len = w.len >= 5 ? 5 : 4;
      if (grow > 0.12) {
        wavePx(x0, y0); wavePx(x0 + 1, y0 + 1); wavePx(x0 + len - 2, y0 + 1); wavePx(x0 + len - 1, y0);
        if (len === 5) wavePx(x0 + 2, y0);
      }
    } else if (w.kind === 1) {
      const n = Math.max(3, Math.round(w.len * (0.55 + 0.45 * grow)));
      for (let i = 0; i < n; i++) wavePx(x0 + i, y0 + ((i === 0 || i === n - 1) ? 1 : 0));
      if (grow > 0.55) wavePx(x0 + n + 1, y0 + 1);
    } else {
      const n = Math.max(2, Math.round(w.len * (0.5 + 0.5 * grow)));
      for (let i = 0; i < n; i++) wavePx(x0 + i, y0);
      if (grow > 0.4) for (let i = 1; i < n; i++) wavePx(x0 + i + 1, y0 + 2);
    }
  }

  const isle0 = (typeof ISLE !== 'undefined') ? ISLE : null;

  // ---- pine trees (choppable), stumps, boulders ----
  const chopping = new Set();
  if (isle0) for (const n of isle0.neurons) if (n.action === 'chop' && n.state === 'work' && n.targetTree >= 0) chopping.add(n.targetTree);
  for (let i = 0; i < TREES.length; i++) {
    const tr = TREES[i];
    if (tr.x < vx0 - 10 || tr.x > vx1 + 10 || tr.y < vy0 - 4 || tr.y > vy1 + 14) continue;
    if (tr.state === 0) {
      const sh = chopping.has(i) ? ((Math.floor(t * 26 + i) & 1) ? 1 : -1) : 0;
      drawPine(p, tr.x + sh, tr.y, tr.s, tr.seed);
    } else {
      // regrowing: stump -> sapling -> young pine -> full pine over ~3-4 days
      const g = tr.grow || 0, at = tr.regrowAt || 3.4;
      if (g < 1.0) drawStump(p, tr.x, tr.y, tr.s);
      else if (g < 2.2) drawPine(p, tr.x, tr.y, tr.s * 0.4, tr.seed + 5);
      else if (g < at * 0.82) drawPine(p, tr.x, tr.y, tr.s * 0.66, tr.seed + 9);
      else drawPine(p, tr.x, tr.y, tr.s, tr.seed);
    }
  }
  for (const rk of ROCKS) {
    if (rk.x < vx0 || rk.x > vx1 || rk.y < vy0 || rk.y > vy1) continue;
    const s = rk.s + 1, rx = rk.x, ry = rk.y;
    const pts = [{ x: rx - s, y: ry + 1 }, { x: rx - s + 1, y: ry - 1 }, { x: rx - 1, y: ry - s }, { x: rx + 1, y: ry - s }, { x: rx + s - 1, y: ry - 1 }, { x: rx + s, y: ry + 1 }];
    p.poly(pts, 1);
    p.poly(pts, 0, (px, py) => px > rx && ((px + py) & 1) === 0);
    p.polyLine(pts, 0, true);
  }

  // ---- materials delivered to house sites + farm crops ----
  if (isle0) {
    for (const n of isle0.neurons) {
      const pj = n.proj, lot = n.lotRef; if (!pj || !lot || !lot.road) continue;
      if (lot.cx < vx0 - 44 || lot.cx > vx1 + 44 || lot.cy < vy0 - 40 || lot.cy > vy1 + 40) continue;
      const sx = Math.round(lot.road.x + 2), sy = Math.round(lot.road.y + 2);
      const nL = Math.min(12, Math.ceil(pj.have.logs / 2)), nS = Math.min(10, pj.have.stone);
      // log ends stacked on the left, stone blocks on the right
      for (let i = 0; i < nL; i++) {
        const row = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2), col = i - row * (row + 1) / 2;
        const lx = sx - 15 + col * 5 - row * 2, ly = sy + 1 - row * 3;
        p.fill(lx - 1, ly - 2, 3, 5, 0); p.fill(lx - 2, ly - 1, 5, 3, 0);
        p.fill(lx - 1, ly - 1, 3, 3, 1); p.p(lx, ly, 0);
      }
      for (let i = 0; i < nS; i++) {
        const row = Math.floor((Math.sqrt(8 * i + 1) - 1) / 2), col = i - row * (row + 1) / 2;
        const lx = sx + 12 + col * 4 - row * 2, ly = sy - 1 - row * 3;
        p.fill(lx - 2, ly - 2, 4, 4, 0); p.fill(lx - 1, ly - 1, 2, 2, 1);
      }
    }
    // ---- farmlands: crops growing on the tilled tiles ----
    for (const f of FARMS) {
      if (f.cx < vx0 - 44 || f.cx > vx1 + 44 || f.cy < vy0 - 34 || f.cy > vy1 + 34) continue;
      if (f.stage === 'planned' || f.stage === 'stubble') continue;
      const g = (f.stage === 'ripe' || f.stage === 'harvesting') ? 1 : f.stage === 'growing' ? f.grow : 0;
      const nT = f.stage === 'tilled' ? 0 : f.stage === 'sowing' ? f.sown : f.tiles.length;
      for (let i = 0; i < nT; i++) {
        if (f.stage === 'harvesting' && i < f.harvested) continue;
        const tl = f.tiles[i], tp = tileTop(tl[0], tl[1]); const cx = tp.x, cy = tp.y;
        if (g < 0.16) { p.p(cx - 3, cy + 1, 1); p.p(cx, cy - 1, 1); p.p(cx + 3, cy + 1, 1); }
        else if (g < 0.5) { for (const dx of [-5, -1, 3]) { p.vline(cx + dx, cy - 1, 3, 1); p.p(cx + dx - 1, cy - 1, 1); } }
        else if (g < 0.85) { for (const dx of [-6, -2, 2, 5]) { p.vline(cx + dx, cy - 4, 6, 1); p.p(cx + dx - 1, cy - 3, 1); } }
        else { for (const dx of [-6, -2, 2, 6]) { p.vline(cx + dx, cy - 6, 8, 1); p.fill(cx + dx - 1, cy - 9, 3, 3, 1); p.p(cx + dx, cy - 8, 0); } }
      }
    }
  }

  // ---- flags ----
  for (const f of dynFlags) {
    if (f.x < vx0 || f.x > vx1 || f.y < vy0 || f.y > vy1 + 20) continue;
    const top = f.y - 9;
    if (f.pole !== false) { for (let yy = f.y; yy >= top; yy--) p.p(f.x, yy, 0); for (let yy = f.y; yy >= top; yy--) ink(f.x, yy); }
    for (let i = 0; i < f.len; i++) {
      const fh = Math.max(1, Math.round(f.hgt * (1 - i / (f.len + 1))));
      const dy = Math.round(Math.sin(t * 5.2 + f.phase - i * 0.85) * 1.1 * (0.25 + i / f.len));
      for (let j = 0; j < fh; j++) ink(f.x + 1 + i, top + dy + j);
    }
  }

  // ---- windmill sails ----
  if (dynWindmill) {
    const { hub, radius, speed, arms } = dynWindmill;
    if (hub.x > vx0 - 20 && hub.x < vx1 + 20 && hub.y > vy0 - 20 && hub.y < vy1 + 20) {
      const a0 = t * speed;
      for (let a = 0; a < arms; a++) {
        const ang = a0 + a * Math.PI / 2;
        const cx = Math.cos(ang), sy = Math.sin(ang);
        const px = -sy, py = cx;
        inkLine(hub.x, hub.y, hub.x + cx * radius, hub.y + sy * radius);
        const rA = radius * 0.36, rB = radius * 0.97, wdt = 4.2;
        for (let r = rA; r <= rB; r += 2.2) {
          const bx = hub.x + cx * r, by = hub.y + sy * r;
          inkLine(bx, by, bx + px * wdt, by + py * wdt);
        }
        inkLine(hub.x + cx * rA + px * wdt, hub.y + sy * rA + py * wdt, hub.x + cx * rB + px * wdt, hub.y + sy * rB + py * wdt);
        for (let r = rA + 2.2; r < rB - 2; r += 4.4) {
          const bx = hub.x + cx * r, by = hub.y + sy * r;
          inkLine(bx, by, bx + px * wdt * 0.6, by + py * wdt * 0.6);
        }
      }
      p.fill(hub.x - 1, hub.y - 1, 2, 2, 1);
    }
  }

  // ---- lit windows on shaded walls (drawn only while their light is on) ----
  for (const g of glowWins) {
    if (g.x < vx0 || g.x > vx1 || g.y < vy0 - 8 || g.y > vy1 + 8) continue;
    if (lightGain(g.light, t) > 0.45) p.fill(g.x, g.y, g.w, g.h, 1);
  }

  // ---- chimney smoke ----
  for (const s of dynSmokes) {
    if (s.x < vx0 || s.x > vx1 || s.y < vy0 - 30 || s.y > vy1 + 8) continue;
    const n = 7;
    for (let i = 0; i < n; i++) {
      const age = ((t * 0.11 + s.phase + i / n) % 1);
      const sx = Math.round(s.x + Math.sin(age * 7 + s.phase * 11 + i) * (0.6 + age * 3.2) - age * 6);
      const sy = Math.round(s.y - age * s.len);
      if (sx >= 0 && sy >= 0 && sx < W && sy < H && (((sx + sy) & 1) === 0 || age < 0.4) && frameArt[sy * W + sx] === 0) p.p(sx, sy, 1);
    }
  }

  // ---- boats ----
  for (const b of dynBoats) {
    if (b.x < vx0 || b.x > vx1 || b.y < vy0 || b.y > vy1) continue;
    drawBoat(p, b, t);
  }

  // ---- houses under construction: reveal the crop bottom-up with dithering ----
  const isle = (typeof ISLE !== 'undefined') ? ISLE : null;
  if (isle) {
    for (const n of isle.neurons) {
      const pj = n.proj;
      if (!pj || !pj.crop || !(pj.buildP > 0.001)) continue;
      const crop = pj.crop, base = pj.base, thr = pj.buildP * 1.32;
      if (crop.x0 + crop.bw < vx0 || crop.x0 > vx1 || crop.y0 + crop.bh < vy0 || crop.y0 > vy1) continue;
      for (let yy = 0; yy < crop.bh; yy++) {
        const ro = (crop.y0 + yy) * W + crop.x0, co = yy * crop.bw;
        const hf = 1 - yy / crop.bh;                      // 0 bottom .. 1 top
        const by = (yy & 7) * 8;
        for (let xx = 0; xx < crop.bw; xx++) {
          const fv = crop.data[co + xx], bv = base[co + xx];
          if (fv === bv) { frameArt[ro + xx] = bv; continue; }
          const b = BAYER[by + (xx & 7)];
          frameArt[ro + xx] = (hf * 0.8 + b * 0.5 < thr) ? fv : bv;
        }
      }
    }
    // ---- dogs, hens, sheep, gulls ----
    if (isle.critters) for (const c of isle.critters) drawCritter(p, c, t);
    // ---- the little people: one per neuron ----
    for (const n of isle.neurons) if (n.pos && n.state !== 'home') drawPerson(p, n, t);
  }
}

/* tiny sprites: adult 5x10, child 5x8, baby 5x6 — cap, head, coat, legs */
const PERSON_ADULT = ['.###.', '#####', '#####', '.###.', '#####', '#####', '#####', '.###.', '.#.#.', '.#.#.'];
const PERSON_CHILD = ['.###.', '#####', '.###.', '#####', '#####', '.###.', '.#.#.', '.#.#.'];
const PERSON_BABY = ['.###.', '#####', '.###.', '#####', '.#.#.', '.#.#.'];
function blitSprite(x, y, rel, cxOff) {
  const key = (dx, dy) => (dx + 12) * 48 + (dy + 24);
  const has = new Set(); for (const r of rel) has.add(key(r[0], r[1]));
  // black rim (reads on white ground; disappears against the night)
  for (const r of rel) {
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      if (!ox && !oy) continue;
      if (has.has(key(r[0] + ox, r[1] + oy))) continue;
      const px = x + r[0] + ox, py = y + r[1] + oy;
      if (px < 0 || py < 0 || px >= W || py >= H) continue;
      frameArt[py * W + px] = 0;
    }
  }
  for (const r of rel) {
    const px = x + r[0], py = y + r[1];
    if (px < 0 || py < 0 || px >= W || py >= H) continue;
    frameArt[py * W + px] = 1;
  }
}
function rowsToRel(rows, x, y, dir, width) {
  const rel = [], half = (width - 1) >> 1, h = rows.length;
  for (let ry = 0; ry < h; ry++) {
    const row = rows[ry];
    for (let cx = 0; cx < width; cx++) if (row[cx] === '#') rel.push([(cx - half) * dir, ry - (h - 1)]);
  }
  return rel;
}
function drawPerson(p, n, t) {
  const x = Math.round(n.pos.x), y = Math.round(n.pos.y);
  if (x < cam.x - 8 || x > cam.x + VW + 8 || y < cam.y - 2 || y > cam.y + VH + 13) return;
  const base = n.stage === 'baby' ? PERSON_BABY : n.stage === 'child' ? PERSON_CHILD : PERSON_ADULT;
  const rows = base.slice();
  const h = rows.length;
  const working = n.state === 'work' && n.stage === 'adult';
  if (!working && n.moving) {
    const f = (Math.floor(n.walkT / 4.5) & 1);
    if (h === 10) rows[8] = f ? '.##..' : '..##.'; else if (h === 8) rows[6] = f ? '.##..' : '..##.'; else rows[4] = f ? '.###.' : '.###.';
  }
  const dir = n.dir < 0 ? -1 : 1;
  const rel = rowsToRel(rows, x, y, dir, 5);
  if (working) {
    const sw = Math.floor(t * 8 + n.idx * 0.7) & 1;
    rel.push([3 * dir, -6], [3 * dir, -7 - sw], [4 * dir, -7 - sw]);
  }
  if (n.carry) {
    // hauling it in their arms: a couple of logs / a block of stone held out in front
    if (n.carry.type === 'logs') rel.push([3 * dir, -6], [4 * dir, -6], [5 * dir, -6], [3 * dir, -5], [4 * dir, -5], [5 * dir, -5], [2 * dir, -5]);
    else rel.push([3 * dir, -6], [4 * dir, -6], [3 * dir, -5], [4 * dir, -5], [3 * dir, -4]);
  }
  blitSprite(x, y, rel);
}
/* animals: dog, hen, sheep, gull */
const DOG_ROWS = ['.##...#', '#######', '#######', '.#.#.#.', '.#.#.#.'];
const HEN_ROWS = ['.##.', '####', '.###', '.#.#'];
const SHEEP_ROWS = ['.####.', '######', '######', '.#..#.', '.#..#.'];
function drawCritter(p, c, t) {
  const x = Math.round(c.x), y = Math.round(c.y);
  if (x < cam.x - 10 || x > cam.x + VW + 10 || y < cam.y - 2 || y > cam.y + VH + 12) return;
  if (c.kind === 'gull') {
    const f = (Math.floor(c.t * 5 + c.phase) & 1);
    p.p(x - 1, y - (f ? 1 : 0), 1); p.p(x, y, 1); p.p(x + 1, y - (f ? 1 : 0), 1);
    if (c.dir < 0) { /* symmetric */ }
    return;
  }
  if (c.asleep) return;
  const dir = c.dir < 0 ? -1 : 1;
  let rows;
  if (c.kind === 'dog') rows = DOG_ROWS.slice(); else if (c.kind === 'hen') rows = HEN_ROWS.slice(); else rows = SHEEP_ROWS.slice();
  if (c.moving) { const f = (Math.floor(c.walkT / 4) & 1); if (c.kind === 'dog') rows[4] = f ? '#.#.#..' : '.#.#.#.'; else if (c.kind === 'hen') rows[3] = f ? '.#.#' : '#.#.'; else if (f) rows[4] = '..#.#.'; }
  blitSprite(x, y, rowsToRel(rows, x, y, dir, rows[0].length));
}

/* ---------- 2. coloured radial light field (view coordinates) ---------- */
function addRadialCol(x, y, r, inten, cr, cg, cb) {
  if (inten <= 0.0005) return;
  const sx = x - cam.x, sy = y - cam.y;
  if (sx + r < 0 || sy + r < 0 || sx - r >= VW || sy - r >= VH) return;   // off-screen
  const xa = Math.max(0, Math.floor(sx - r)), xb = Math.min(VW - 1, Math.ceil(sx + r));
  const ya = Math.max(0, Math.floor(sy - r)), yb = Math.min(VH - 1, Math.ceil(sy + r));
  const r2 = r * r, inv = 1 / r;
  const ir = inten * cr, ig = inten * cg, ib = inten * cb;
  for (let yy = ya; yy <= yb; yy++) {
    const dy = yy + 0.5 - sy, row = yy * VW;
    for (let xx = xa; xx <= xb; xx++) {
      const dx = xx + 0.5 - sx, d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const k = 1 - Math.sqrt(d2) * inv;
      const f = k * k * (3 - 2 * k), i = row + xx;
      Lr[i] += ir * f; Lg[i] += ig * f; Lb[i] += ib * f;
    }
  }
}

function buildLights(t) {
  const isle = (typeof ISLE !== 'undefined') ? ISLE : null;
  const sun = isle && isle.sun != null ? isle.sun : 0;     // 0 night .. 1 full day
  const amb = lerp(AMBIENT, 1.03, sun);
  Lr.fill(amb * 1.0); Lg.fill(amb * lerp(0.95, 0.975, sun)); Lb.fill(amb * lerp(0.84, 0.91, sun));
  if (sun < 1) addRadialCol(720, 10, 300, 0.055 * (1 - sun), 1.0, 0.95, 0.85);      // faint moon sheen at night
  if (sun > 0.05) addRadialCol(60, 30, 520, 0.16 * sun, 1.0, 0.96, 0.86);          // warm morning sun from the west
  for (let i = 0; i < lights.length; i++) {
    const o = lights[i];
    const g = lightGain(o, t);
    if (g <= 0.001) continue;
    let x = o.x, y = o.y;
    if (o.boat) {
      const b = o.boat;
      const bob = Math.round(Math.sin(t * 1.5 + b.phase) * b.bobA);
      x = b.x + b.lightDx; y = b.y + b.lightDy + bob;
    }
    let inten = o.inten * g;
    if (o.who) {
      const act = o.who.act == null ? 0.5 : o.who.act;
      inten *= o.boost ? (0.42 + 0.9 * act) : (0.72 + 0.5 * act);   // this neuron's mood drives its glow
      inten *= lerp(1.0, 0.6, sun);                                  // lamps matter less in daylight
    }
    addRadialCol(x, y, o.r, inten, o.col[0], o.col[1], o.col[2]);
  }
  if (isle) {
    // work-lamp glow over every house that is still rising, in its owner's colour
    for (const n of isle.neurons) {
      const pj = n.proj, lot = n.lotRef;
      if (!pj || !lot || !(pj.buildP > 0.001)) continue;
      const fl = 0.78 + 0.22 * Math.sin(t * 12.7 + lot.cx);
      addRadialCol(lot.cx, lot.cy - 5, 17 + 6 * pj.buildP, (0.5 + 0.42 * pj.buildP) * fl, n.col[0], n.col[1], n.col[2]);
    }
    // every person out and about carries a little of their own colour
    const nl = lerp(1.0, 0.45, sun);
    for (const n of isle.neurons) {
      if (!n.pos || n.state === 'home') continue;
      const working = n.state === 'work';
      const fl = working ? 0.94 + 0.14 * Math.sin(t * 12 + n.idx) : 0.86 + 0.08 * Math.sin(t * 2.2 + n.phase);
      const size = n.stage === 'adult' ? 1 : n.stage === 'child' ? 0.8 : 0.65;
      addRadialCol(n.pos.x, n.pos.y - 5 * size, (working ? 13 : 11) * size + 4 * n.bold, 1.02 * fl * nl, n.col[0], n.col[1], n.col[2]);
    }
  }
}

/* ---------- 3. the sweeping beam (warm white) ---------- */
function beamAngle(t) { return BEAM_CENTER + BEAM_SWEEP * Math.sin(t * BEAM_OMEGA + BEAM_PHASE); }
function buildBeam(t) {
  Be.fill(0);
  const th = beamAngle(t), ca = Math.cos(th), sa = Math.sin(th);
  const LX = LAMP.x, LY = LAMP.y, len = BEAM_LEN, alpha = BEAM_HALF;
  const len2 = len * len;
  for (let vy = 0; vy < VH; vy++) {
    const wy = cam.y + vy + 0.5, dy = wy - LY, row = vy * VW;
    if (dy < -len || dy > len) continue;
    for (let vx = 0; vx < VW; vx++) {
      const dx = cam.x + vx + 0.5 - LX;
      const d2 = dx * dx + dy * dy;
      if (d2 > len2) continue;
      const cross = ca * dy - sa * dx, dot = ca * dx + sa * dy;
      if (dot <= 0) continue;
      const ang = Math.abs(Math.atan2(cross, dot));
      if (ang > alpha) continue;
      const wa = 1 - ang / alpha;
      const rad = 1 - Math.sqrt(d2) / len;
      Be[row + vx] = BEAM_INT * Math.pow(wa, 0.72) * Math.pow(rad, 0.62);
    }
  }
  // warm bloom around the lamp, pulsing as the beam swings (splat into view field via a temp trick)
  // (reuse addRadialCol into a scratch: simpler to add directly when lamp is in view)
  const pulse = 0.85 + 0.15 * Math.sin(t * BEAM_OMEGA * 2 + 0.8);
  const r = 30, sx = LX - cam.x, sy = LY - cam.y, inten = 0.75 * pulse;
  if (sx + r > 0 && sy + r > 0 && sx - r < VW && sy - r < VH) {
    const xa = Math.max(0, Math.floor(sx - r)), xb = Math.min(VW - 1, Math.ceil(sx + r));
    const ya = Math.max(0, Math.floor(sy - r)), yb = Math.min(VH - 1, Math.ceil(sy + r));
    const r2 = r * r, inv = 1 / r;
    for (let yy = ya; yy <= yb; yy++) {
      const dy = yy + 0.5 - sy, row = yy * VW;
      for (let xx = xa; xx <= xb; xx++) {
        const dx = xx + 0.5 - sx, d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const k = 1 - Math.sqrt(d2) * inv;
        Be[row + xx] += inten * k * k * (3 - 2 * k);
      }
    }
  }
}

/* ---------- 4. ordered-dither composite with coloured light ---------- */
const BEAM_R = 1.0, BEAM_G = 0.95, BEAM_B = 0.84;
function computeScene(mode) {
  const d = sceneImg.data, fg = PAL.fg, bg = PAL.bg;
  const f0 = fg[0], f1 = fg[1], f2 = fg[2], b0 = bg[0], b1 = bg[1], b2 = bg[2];
  let o = 0;
  for (let vy = 0; vy < VH; vy++) {
    const by = (vy & 7) * 8, wrow = (cam.y + vy) * W + cam.x, vrow = vy * VW;
    for (let vx = 0; vx < VW; vx++) {
      const i = vrow + vx, b = BAYER[by + (vx & 7)];
      const a = frameArt[wrow + vx], be = Be[i];
      let show = false, col0 = f0, col1 = f1, col2 = f2;
      if (mode === 'final') {
        if (a) {
          const r = Lr[i] + be * BEAM_R, g = Lg[i] + be * BEAM_G, bl = Lb[i] + be * BEAM_B;
          const lum = Math.max(r, g, bl);
          if (lum > b) { show = true; const inv = 1 / lum; col0 = r * inv * f0; col1 = g * inv * f1; col2 = bl * inv * f2; }
        } else {
          const r = Lr[i] + be * BEAM_R, g = Lg[i] + be * BEAM_G, bl = Lb[i] + be * BEAM_B;
          const lum = Math.max(r, g, bl);
          const sp = lum - 1.22; let w = sp > 0 && b < sp * 0.5;
          if (!w) { const bv = be - 0.42; if (bv > 0) w = b < bv * 0.52; }
          if (w) { show = true; const inv = 1 / lum; col0 = r * inv * f0; col1 = g * inv * f1; col2 = bl * inv * f2; }
        }
      } else if (mode === 'world') {
        show = a === 1;
      } else if (mode === 'darkness') {
        const r = Lr[i] + be * BEAM_R, g = Lg[i] + be * BEAM_G, bl = Lb[i] + be * BEAM_B;
        const lum = Math.max(r, g, bl);
        show = b < clamp((1 - lum) * 0.4, 0, 1);
      } else if (mode === 'lights') {
        const r = Lr[i], g = Lg[i], bl = Lb[i];
        const lum = Math.max(r, g, bl);
        if (lum > 1.07 || b < clamp(lum * 0.92, 0, 1)) { show = true; const inv = 1 / lum; col0 = r * inv * f0; col1 = g * inv * f1; col2 = bl * inv * f2; }
      } else if (mode === 'beam') {
        show = be > 1.05 || b < clamp(be * 0.96, 0, 1);
      }
      if (show) { d[o] = col0; d[o + 1] = col1; d[o + 2] = col2; }
      else { d[o] = b0; d[o + 1] = b1; d[o + 2] = b2; }
      d[o + 3] = 255; o += 4;
    }
  }
  sceneCtx.putImageData(sceneImg, 0, 0);
}

function renderMode(mode, t) {
  buildFrameArt(t);
  buildLights(t);
  buildBeam(t);
  computeScene(mode);
}
