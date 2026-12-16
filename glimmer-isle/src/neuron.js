'use strict';
/* ------------------------------------------------------------------
   Glimmer Isle — neuron.js
   The wilderness wakes with as many people as you ask for. Every
   neuron is a little person with a real tiny mind:

       out = tanh( bias + w1*near + w2*coast + w3*hill + w4*mood + w5*rhythm )

   Nothing is built for them: no roads, no plots, no houses. Each
   settler:
     - chooses their own plot in the wild (temperament: social, coastal,
       bold → bigger house)
     - lays a stone trail from the road network to the plot, 1 stone
       per tile (carried from the quarry)
     - chops pines, drags the logs in their arms to the site
     - quarries the foundation stone and hauls it over
     - hammers the house (build timer) → a home, a lantern, a life
   Grown-ups then keep living: families (babies → children → grown-ups,
   who leave to build their own homes), farmers who till new fields,
   harvest crops, dogs/hens/sheep/gulls. Stumps sprout again in 3–4 days.
   The island only runs while the page is open; everything is saved and
   resumes exactly where it stopped.
------------------------------------------------------------------- */

const STORE_KEY = 'glimmer-isle-neurons-v5';
const GOLDEN = 137.508;
const DAY_LEN = 150;             // one full day/night cycle (real seconds)
const WORKER_WALK = 19;
const NAME_POOL = ['Ada', 'Bram', 'Cleo', 'Dax', 'Emi', 'Finn', 'Gus', 'Hana', 'Ivo', 'Juno', 'Kai', 'Lux', 'Mira', 'Nox', 'Odin', 'Pia', 'Quill', 'Rune', 'Sage', 'Taro', 'Uma', 'Vex', 'Wren', 'Xia', 'Yuki', 'Zed'];
const SYL_A = ['ba', 'be', 'bi', 'bo', 'ca', 'ce', 'da', 'de', 'di', 'do', 'fa', 'fe', 'ga', 'ge', 'go', 'ha', 'he', 'ho', 'ja', 'jo', 'ka', 'ke', 'ki', 'ko', 'la', 'le', 'li', 'lo', 'lu', 'ma', 'me', 'mi', 'mo', 'na', 'ne', 'ni', 'no', 'pa', 'pe', 'pi', 'po', 'ra', 're', 'ri', 'ro', 'sa', 'se', 'si', 'so', 'ta', 'te', 'ti', 'to', 'va', 've', 'vi', 'wa', 'we', 'ya', 'yo', 'za', 'ze', 'zo'];
const SYL_B = ['bel', 'dan', 'fen', 'gar', 'li', 'min', 'na', 'ra', 'ren', 'rin', 'sen', 'ta', 'tor', 'ven', 'wick', 'wyn', 'lo', 'mi', 'ni', 'vi'];
const GATHER_PER_TREE = 1.9;     // seconds to fell a pine
const QUARRY_TIME = 3.2;         // seconds to cut one load of stone
const QUARRY_YIELD = 3;
const ROAD_PAVE_TIME = 1.2;      // seconds to set one stone tile
const TILL_TIME = 1.1, SOW_TIME = 0.8, HARVEST_TIME = 0.8;
const TREE_REGROW = 3.4;         // days (±0.9) for a stump to become a pine again
const MAX_NEURONS = 64;
const NEURON_IN = ['bias', 'neighbours', 'water', 'heights', 'town mood', 'own rhythm'];
const lanternSpots = [];

let ISLE = null;
let islePersist = true;          // false in ?fresh=1 demo sessions
let roadRes = new Int16Array(N * N).fill(-1);   // tiles reserved as somebody's planned trail (owner idx)
const FARMS = [];                // farmlands: { idx, gx, gy, w, d, cx, cy, tiles, tilled, sown, harvested, stage, grow, growDays, rest, owner }

function colCss(c) { return `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`; }
function newIsleState() { return { day: 1, clock: DAY_LEN * 0.26, worldSeed: (Math.random() * 0xffffff) | 0, neurons: [], nextHue: 0, nextAutoName: 0, food: 0, critters: null, sun: 1, workTime: true, sleepTime: false }; }
function autoName(i) {
  const sy = SYL_A[(i * 37 + 11) % SYL_A.length], fi = SYL_B[(i * 13 + Math.floor(i / SYL_A.length) * 5) % SYL_B.length];
  return sy[0].toUpperCase() + sy.slice(1) + fi;
}

/* ---------- the clock ---------- */
function sunAt(clock) {
  const f = (((clock % DAY_LEN) + DAY_LEN) % DAY_LEN) / DAY_LEN;
  if (f >= 0.26 && f <= 0.72) return 1;
  if (f > 0.72 && f < 0.80) return 1 - (f - 0.72) / 0.08;
  if (f >= 0.80 || f <= 0.18) return 0;
  return (f - 0.18) / 0.08;
}
function clockText(clock) {
  const f = (((clock % DAY_LEN) + DAY_LEN) % DAY_LEN) / DAY_LEN;
  const mins = Math.floor(f * 24 * 60), hh = Math.floor(mins / 60), mm = mins % 60;
  return String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0');
}
function stageOf(age) { return age < 0.5 ? 'baby' : age < 1.0 ? 'child' : 'adult'; }

function makeNeuron(name, hue, seed, joinedDay) {
  const r = mulberry32((seed >>> 0) ^ 0x51ed270b);
  const w = [
    (r() * 2 - 1) * 1.05, (r() * 2 - 1) * 1.15, (r() * 2 - 1) * 1.0,
    (r() * 2 - 1) * 0.95, (r() * 2 - 1) * 0.55, (r() * 2 - 1) * 0.9,
  ];
  const tmp = r(), tmp2 = r();
  const col = hueCol(hue, 0.7);
  return {
    name, hue, seed: seed >>> 0, joinedDay, w, col, css: colCss(col),
    phase: tmp * 6.283, tempo: 0.22 + Math.abs(w[5]) * 0.95,
    bold: clamp(0.5 + w[0] * 0.32 + (tmp2 - 0.5) * 0.4, 0.05, 0.95),
    wild: clamp(Math.abs(w[5]) / 0.9, 0, 1),
    lot: -1, lotRef: null, house: null, building: false, byPlayer: false,
    out: 0, act: 0.5, lastX: new Float32Array(6),
    hist: new Float32Array(48), histPos: 0, histT: 0,
    idx: null, pos: null, dir: 1, state: 'wander', target: null, path: null, pathI: 0, wait: 0, moving: false, walkT: 0,
    age: 5, stage: 'adult',
    proj: null, carry: null, action: null, targetTree: -1, targetQ: -1, workP: 0,
    farm: -1, farmer: hash2((seed & 1023) + 41, 3) < 0.62, farmCd: 0.2, birthAge: 0, bias: null,
  };
}

/* ================================================================
   WALKING & THE TRAIL NETWORK
================================================================ */
function tileTop(gx, gy) { const tc = tileCenter(gx, gy); return { x: tc.x, y: tc.y - (L(gx, gy) || 1) * CLIFF }; }
function tileWalkable(gx, gy) {
  if (gx < 0 || gy < 0 || gx >= N || gy >= N) return false;
  const l = L(gx, gy); if (!l) return false;
  const k = K(gx, gy);
  if (k === 2 || k === 3) return true;
  if (k === 1) { if (roadRes[gy * N + gx] >= 0) return true; return !OCC(gx, gy); }
  return false;
}
function walkable(x, y) { const t = tileAtScreen(x, y); return tileWalkable(t.gx, t.gy); }

function findPath(x0, y0, x1, y1) {
  let a = tileAtScreen(x0, y0), b = tileAtScreen(x1, y1);
  if (!tileWalkable(a.gx, a.gy)) a = { gx: clamp(a.gx, 1, N - 2), gy: clamp(a.gy, 1, N - 2) };
  if (!tileWalkable(b.gx, b.gy)) {
    let best = null, bd = 1e9;
    for (let r = 1; r <= 5 && !best; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = b.gx + dx, y = b.gy + dy; if (!tileWalkable(x, y)) continue;
      const tc = tileTop(x, y), d = Math.hypot(tc.x - x1, tc.y - y1);
      if (d < bd) { bd = d; best = { gx: x, gy: y }; }
    }
    if (best) b = best;
  }
  const start = a.gy * N + a.gx, goal = b.gy * N + b.gx;
  if (start === goal) return [{ x: x1, y: y1 }];
  const gS = new Float32Array(N * N).fill(1e9), fS = new Float32Array(N * N).fill(1e9), from = new Int32Array(N * N).fill(-1), closed = new Uint8Array(N * N);
  gS[start] = 0; fS[start] = 0;
  const open = [start];
  let found = false, guard = 0;
  while (open.length && guard++ < 9000) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (fS[open[i]] < fS[open[bi]]) bi = i;
    const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop();
    if (cur === goal) { found = true; break; }
    if (closed[cur]) continue; closed[cur] = 1;
    const cx = cur % N, cy = (cur / N) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (!tileWalkable(nx, ny)) continue;
      if (dx && dy && (!tileWalkable(cx + dx, cy) || !tileWalkable(cx, cy + dy))) continue;
      const ni = ny * N + nx; if (closed[ni]) continue;
      const ng = gS[cur] + ((dx && dy) ? 1.4142 : 1);
      if (ng < gS[ni]) {
        gS[ni] = ng; from[ni] = cur;
        const hx = Math.abs(nx - b.gx), hy = Math.abs(ny - b.gy);
        fS[ni] = ng + Math.max(hx, hy) + 0.4142 * Math.min(hx, hy);
        open.push(ni);
      }
    }
  }
  if (!found) return [{ x: x1, y: y1 }];
  const path = []; let k = goal, steps = 0;
  while (k !== -1 && k !== start && steps++ < 600) { const x = k % N, y = (k / N) | 0; path.push(tileTop(x, y)); k = from[k]; }
  path.reverse(); path.push({ x: x1, y: y1 });
  return path;
}
function setNeuronTarget(n, x, y) { n.target = { x, y }; n.path = findPath(n.pos.x, n.pos.y, x, y); n.pathI = 0; n.moving = false; }
function stepNeuron(n, dt, speed) {
  if (!n.path || !n.path.length) { n.moving = false; return true; }
  let remaining = speed * dt;
  while (remaining > 0) {
    const wp = n.path[n.pathI];
    if (!wp) { n.moving = false; return true; }
    const dx = wp.x - n.pos.x, dy = wp.y - n.pos.y, d = Math.hypot(dx, dy);
    if (d < 0.02) { n.pathI++; continue; }
    if (Math.abs(dx) > 0.2) n.dir = dx < 0 ? -1 : 1;
    if (d <= remaining) { n.pos.x = wp.x; n.pos.y = wp.y; remaining -= d; n.walkT += d; n.pathI++; }
    else { n.pos.x += dx / d * remaining; n.pos.y += dy / d * remaining; n.walkT += remaining; remaining = 0; }
    n.moving = true;
  }
  if (n.pathI >= n.path.length) { n.moving = false; return true; }
  return false;
}

/* ---- planning a stone trail from the existing road network to a new plot ---- */
function roadBuildable(gx, gy) {
  if (gx < 0 || gy < 0 || gx >= N || gy >= N) return false;
  return L(gx, gy) === 1 && K(gx, gy) === 1 && !OCC(gx, gy) && roadRes[gy * N + gx] < 0;
}
function roadPathFrom(fx, fy) {
  // Dijkstra from the frontage tile to any existing road tile
  const dist = new Float32Array(N * N).fill(1e9), from = new Int32Array(N * N).fill(-1), done = new Uint8Array(N * N);
  const si = fy * N + fx; dist[si] = 0;
  const open = [si];
  let goal = -1, guard = 0;
  while (open.length && guard++ < 9000) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
    const cur = open[bi]; open[bi] = open[open.length - 1]; open.pop();
    if (done[cur]) continue; done[cur] = 1;
    const cx = cur % N, cy = (cur / N) | 0;
    if (K(cx, cy) === 2) { goal = cur; break; }
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const ni = ny * N + nx;
      if (done[ni]) continue;
      const isRoad = K(nx, ny) === 2;
      if (!isRoad && !roadBuildable(nx, ny)) continue;
      if (dx && dy) { // no corner cutting
        const o1 = cy * N + nx, o2 = ny * N + cx;
        const ok1 = K(nx, cy) === 2 || roadBuildable(nx, cy), ok2 = K(cx, ny) === 2 || roadBuildable(cx, ny);
        if (!ok1 || !ok2) continue;
      }
      const nd = dist[cur] + ((dx && dy) ? 1.4142 : 1);
      if (nd < dist[ni]) { dist[ni] = nd; from[ni] = cur; open.push(ni); }
    }
  }
  if (goal < 0) return null;
  const tiles = []; let k = goal, steps = 0;
  while (k !== -1 && k !== si && steps++ < 80) { const x = k % N, y = (k / N) | 0; if (K(x, y) !== 2) tiles.push([x, y]); k = from[k]; }
  tiles.reverse();
  if (!tiles.length || tiles[tiles.length - 1][0] !== fx || tiles[tiles.length - 1][1] !== fy) tiles.push([fx, fy]);
  return tiles;
}
function planRoadTo(gx, gy, w, d) {
  const fronts = [];
  for (let x = gx; x < gx + w; x++) { fronts.push([x, gy - 1]); fronts.push([x, gy + d]); }
  for (let y = gy; y < gy + d; y++) { fronts.push([gx - 1, y]); fronts.push([gx + w, y]); }
  let best = null, bestLen = 99;
  for (const [fx, fy] of fronts) {
    if (!roadBuildable(fx, fy)) continue;
    const path = roadPathFrom(fx, fy);
    if (path && path.length < bestLen && path.length <= 14) { bestLen = path.length; best = { tiles: path, front: [fx, fy] }; }
  }
  return best;
}

/* ---- choosing where to live, in raw wilderness ---- */
function nearestWater(x, y) { let w = 999; for (const wt of waterTiles) { const dd = Math.hypot(x - wt.x, y - wt.y); if (dd < w) w = dd; } return w; }
function pickPlotSite(n, bias) {
  // BFS tile-distance from the paved road network
  const rdist = new Int16Array(N * N).fill(-1); const q = [];
  for (let i = 0; i < N * N; i++) if (kind[i] === 2) { rdist[i] = 0; q.push(i); }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], x = i % N, y = (i / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const j = ny * N + nx; if (rdist[j] !== -1 || L(nx, ny) === 0) continue;
      rdist[j] = rdist[i] + 1; q.push(j);
    }
  }
  // footprint size from temperament
  const sd = n.seed & 1023;
  let w = 1, d = 1;
  const big = n.bold > 0.58 && hash2(sd + 5, 3) < 0.8;
  if (big) { w = 2; d = hash2(sd + 9, 7) < 0.45 ? 2 : 1; }
  else if (hash2(sd + 13, 5) < 0.3) { if (hash2(sd + 17, 9) < 0.5) w = 2; else d = 2; }
  const cands = [];
  for (let gy = 4; gy < N - 5; gy++) for (let gx = 4; gx < N - 5; gx++) {
    let ok = true;
    for (let y = gy; y < gy + d && ok; y++) for (let x = gx; x < gx + w; x++) if (L(x, y) !== 1 || K(x, y) !== 1 || OCC(x, y)) { ok = false; break; }
    if (!ok) continue;
    let rd = 99;
    for (let y = gy - 1; y <= gy + d && rd > 1; y++) for (let x = gx - 1; x <= gx + w; x++) {
      if (x < 0 || y < 0 || x >= N || y >= N) continue;
      const dd = rdist[y * N + x]; if (dd >= 0 && dd < rd) rd = dd;
    }
    if (rd > 12) continue;
    const c = fpCenter(gx, gy, w, d);
    let near = 0;
    for (const m of ISLE.neurons) { if (m === n || !m.lotRef) continue; const dist = Math.hypot(m.lotRef.cx - c.x, m.lotRef.cy - c.y); if (dist < 150 && m.lotRef.owner !== n) near += 1 - dist / 150; }
    near = clamp(near / 3, 0, 1);
    const coast = clamp(1 - nearestWater(c.x, c.y) / 190, 0, 1);
    const campD = clamp(1 - Math.hypot(c.x - CAMP.x, c.y - CAMP.y) / 380, 0, 1);
    const noise = hash2(gx * 71 + 13, gy * 57 + 7 + sd) - 0.5;
    let score = 0.9 * n.w[1] * near + 0.8 * n.w[2] * coast + 0.42 * n.w[0] * campD - 0.11 * rd + noise * 0.55;
    if (bias) score += 2.4 * clamp(1 - Math.hypot(c.x - bias.x, c.y - bias.y) / 170, 0, 1);
    cands.push([score, gx, gy]);
  }
  cands.sort((a, b) => b[0] - a[0]);
  for (let i = 0; i < Math.min(cands.length, 42); i++) {
    const [, gx, gy] = cands[i];
    const rp = planRoadTo(gx, gy, w, d);
    if (rp) return { gx, gy, w, d, path: rp.tiles, front: rp.front, c: fpCenter(gx, gy, w, d) };
  }
  return null;
}

/* ================================================================
   NEURON MATHS (unchanged mind)
================================================================ */
function neighbourDensity(n, placed) {
  let s = 0; const a = n.lotRef; if (!a) return 0;
  for (const m of placed) {
    if (m === n || !m.lotRef || m.lotRef === a) continue;
    const d = Math.hypot(m.lotRef.cx - a.cx, m.lotRef.cy - a.cy);
    if (d < 130) s += 1 - d / 130;
  }
  return clamp(s / 3, 0, 1);
}
function neuronEvaluate(n, t, mood, placed) {
  const a = n.lotRef;
  const near = a ? neighbourDensity(n, placed) : 0.2;
  const coast = a ? clamp(1 - nearestWater(a.cx, a.cy) / 170, 0, 1) : 0.3;
  const hill = a ? (a.hill ? 1 : 0.12) : 0.2;
  const rhythm = Math.sin(t * n.tempo + n.phase);
  const x = n.lastX;
  x[0] = 1; x[1] = near; x[2] = coast; x[3] = hill; x[4] = mood; x[5] = rhythm;
  let s = 0; for (let i = 0; i < 6; i++) s += x[i] * n.w[i];
  n.out = Math.tanh(s * 1.15);
  n.act = (n.out + 1) / 2;
}

/* ================================================================
   HOMES: a plot, a stone trail, logs & stone hauled in, a house
================================================================ */
function campSpot(n) { return { x: CAMP.x + ((n.idx % 3) - 1) * 5, y: CAMP.y + 3 + (Math.floor(n.idx / 3) % 2) * 3 }; }
function homeSpot(n) {
  const lot = n.lotRef;
  if (lot && lot.road) return { x: lot.road.x + ((n.idx % 2) ? 3 : -3), y: lot.road.y + 4 };
  if (lot) return { x: lot.cx, y: lot.cy + 2 };
  return campSpot(n);
}
function deliverSpot(lot) { return { x: lot.road.x + 2, y: lot.road.y + 2 }; }
function buildSpot(n, lot) { return { x: lot.road.x + ((n.idx % 2) ? 5 : -5), y: lot.road.y + 4 }; }
function treeStand(ti) { const tr = TREES[ti]; return { x: tr.x - 6, y: tr.y + 2 }; }
function siteNeed(n) {
  const lot = n.lotRef, size = lot.w * lot.d, sd = n.seed & 1023;
  const logs = size * 10 + (size >= 4 ? 13 : 0) + Math.floor(hash2(sd + 1, 3) * 4) + Math.floor(n.bold * 3);
  const foundation = Math.max(2, Math.round(logs * (n.bold > 0.6 ? 0.3 : 0.2)));
  return { logs, foundation };
}
function registerPlot(n, site) {
  occupy(site.gx, site.gy, site.w, site.d);
  const lot = { idx: lots.length, gx: site.gx, gy: site.gy, w: site.w, d: site.d, cx: Math.round(site.c.x), cy: Math.round(site.c.y), taken: true, owner: n, road: tileTop(site.front[0], site.front[1]), roadTile: site.front, hill: 0, lane: -1 };
  lots.push(lot);
  return lot;
}
function startHomeProject(n, bias) {
  if (!ISLE || n.stage !== 'adult' || n.proj) return false;
  if (n.lotRef && n.lotRef.owner === n) return false;
  const site = pickPlotSite(n, bias || null);
  if (!site) return false;
  const lot = registerPlot(n, site);
  for (const [tx, ty] of site.path) { occupied[ty * N + tx] = 1; roadRes[ty * N + tx] = n.idx; }
  n.lot = lot.idx; n.lotRef = lot; n.building = true;
  const need = siteNeed(n);
  const stone = need.foundation + site.path.length;      // foundation + 1 stone per trail tile
  n.proj = {
    lot: lot.idx, need: { logs: need.logs, stone }, have: { logs: 0, stone: 0 },
    path: site.path, front: site.front, paved: 0, buildP: 0,
    dur: 13 + need.logs * 0.26 + (1 - n.bold) * 4, o: null, crop: null, base: null,
  };
  n.action = null; n.workP = 0; n.target = null; n.path = null;
  return true;
}
function ensureProjSpec(n) {
  const pj = n.proj; if (!pj || pj.o) return;
  const o = houseSpecFor(n); if (!o) return;
  pj.o = o;
  const crop = houseCrop(o); const base = new Uint8Array(crop.bw * crop.bh);
  for (let yy = 0; yy < crop.bh; yy++) { const ro = (crop.y0 + yy) * W + crop.x0, co = yy * crop.bw; for (let xx = 0; xx < crop.bw; xx++) base[co + xx] = art[ro + xx]; }
  pj.crop = crop; pj.base = base;
}
function nearestTreeTo(x, y, n) {
  const busy = new Set();
  for (const m of ISLE.neurons) if (m !== n && m.action === 'chop' && m.targetTree >= 0) busy.add(m.targetTree);
  let best = -1, bd = 1e9;
  for (let i = 0; i < TREES.length; i++) {
    const tr = TREES[i]; if (tr.state !== 0 || busy.has(i)) continue;
    const d = Math.hypot(tr.x - x, tr.y - y);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
/* the next thing this settler has to do for their house */
function projectDecide(n) {
  const pj = n.proj, lot = n.lotRef; if (!pj) return false;
  if (pj.have.logs < pj.need.logs) {
    const ti = nearestTreeTo(lot.cx, lot.cy, n);
    if (ti < 0) { n.wait = 2; return false; }             // forests are bare; wait for regrowth
    n.targetTree = ti; n.action = 'chop'; n.state = 'toJob';
    const s = treeStand(ti); setNeuronTarget(n, s.x, s.y);
    return true;
  }
  if (pj.have.stone < pj.need.stone) {
    let qi = 0, qd = 1e9;
    for (const q of QUARRIES) { const d = Math.hypot(q.spot.x - n.pos.x, q.spot.y - n.pos.y); if (d < qd) { qd = d; qi = q.idx; } }
    n.targetQ = qi; n.action = 'quarry'; n.state = 'toJob';
    setNeuronTarget(n, QUARRIES[qi].spot.x, QUARRIES[qi].spot.y);
    return true;
  }
  if (pj.paved < pj.path.length) {
    const t = pj.path[pj.paved], tp = tileTop(t[0], t[1]);
    n.action = 'pave'; n.state = 'toJob'; n.workP = 0;
    setNeuronTarget(n, tp.x, tp.y + 1);
    return true;
  }
  n.action = 'build'; n.state = 'toJob';
  const bs = buildSpot(n, lot); setNeuronTarget(n, bs.x, bs.y);
  return true;
}
function addStreetLantern(n) {
  const lot = n.lotRef; if (!lot || !lot.road) return;
  const x = Math.round(lot.road.x + ((lot.idx % 2) ? 7 : -7)), y = Math.round(lot.road.y + 5);
  for (const sp of lanternSpots) if (Math.hypot(sp.x - x, sp.y - y) < 46) return;
  lanternSpots.push({ x, y });
  stampLantern(x, y, 13, { r: 13.5, inten: 0.86 });
}
function finishHome(n) {
  const pj = n.proj; if (!pj) return;
  ensureProjSpec(n);
  const o = pj.o || houseSpecFor(n);
  if (o) { n.house = o; stampCrop(houseCrop(o)); commitFx(o.fx); addStreetLantern(n); }
  n.building = false; n.proj = null; n.action = null; n.state = 'wander'; n.workP = 0; n.target = null; n.path = null; n.wait = 0.2;
  n.birthAge = 0; n.farmCd = 0.3 + hash2((n.seed & 1023) + 31, 7) * 0.5;
  if (typeof isleBuilt === 'function') isleBuilt(n, 'home');
  saveIsle();
}

/* ================================================================
   FARMS: housed farmers till a field, sow, wait, harvest — then again
================================================================ */
function farmTileOrder(f) {
  const list = [];
  for (let y = f.gy; y < f.gy + f.d; y++) for (let x = f.gx; x < f.gx + f.w; x++) list.push([x, y]);
  list.sort((a, b) => (a[1] - b[1]) || (a[0] - b[0]));   // back rows first
  return list;
}
function createFarm(n) {
  const lot = n.lotRef; if (!lot) return -1;
  const sd = (n.seed & 1023) + 77;
  const w = hash2(sd, 3) < 0.5 ? 2 : 1, d = w === 2 ? (hash2(sd, 5) < 0.45 ? 2 : 1) : 2;
  // try plots near home (spiral-ish over tile offsets)
  const offs = [];
  for (let dy = -4; dy <= 4; dy++) for (let dx = -6; dx <= 6; dx++) offs.push([dx, dy, Math.hypot(dx * 12, dy * 6)]);
  offs.sort((a, b) => a[2] - b[2]);
  const hgx = Math.round(((lot.cx - OX) / HW + (lot.cy - OY) / HH) / 2), hgy = Math.round(((lot.cy - OY) / HH - (lot.cx - OX) / HW) / 2);
  for (const [dx, dy] of offs) {
    const gx = hgx + dx, gy = hgy + dy;
    let ok = gx > 2 && gy > 2 && gx + w < N - 2 && gy + d < N - 2;
    for (let y = gy; y < gy + d && ok; y++) for (let x = gx; x < gx + w; x++) if (L(x, y) !== 1 || K(x, y) !== 1 || OCC(x, y) || roadRes[y * N + x] >= 0) { ok = false; break; }
    if (!ok) continue;
    occupy(gx, gy, w, d);
    const c = fpCenter(gx, gy, w, d);
    const f = { idx: FARMS.length, gx, gy, w, d, cx: Math.round(c.x), cy: Math.round(c.y), tiles: null, tilled: 0, sown: 0, harvested: 0, stage: 'planned', grow: 0, growDays: 1.4 + hash2(sd, 9) * 0.8, rest: 0, owner: n.idx };
    f.tiles = farmTileOrder(f);
    FARMS.push(f); n.farm = f.idx;
    return f.idx;
  }
  return -1;
}
function farmDecide(n) {
  if (!n.farmer || n.stage !== 'adult' || !n.lotRef) return false;
  if (n.farm < 0) {
    if (n.farmCd > 0) return false;
    if (createFarm(n) < 0) { n.farmCd = 0.4; return false; }
  }
  const f = FARMS[n.farm]; if (!f) { n.farm = -1; return false; }
  if (f.stage === 'planned' || f.stage === 'tilled') {
    if (f.stage === 'tilled') { f.stage = 'sowing'; f.sown = 0; }
    if (f.tilled < f.tiles.length) { const t = f.tiles[f.tilled], tp = tileTop(t[0], t[1]); n.action = 'till'; n.state = 'toJob'; n.workP = 0; setNeuronTarget(n, tp.x, tp.y + 1); return true; }
    f.stage = 'sowing';
  }
  if (f.stage === 'sowing') {
    if (f.sown < f.tiles.length) { const t = f.tiles[f.sown], tp = tileTop(t[0], t[1]); n.action = 'sow'; n.state = 'toJob'; n.workP = 0; setNeuronTarget(n, tp.x, tp.y + 1); return true; }
    f.stage = 'growing'; f.grow = 0; return false;
  }
  if (f.stage === 'growing') { if (f.grow < 1) return false; f.stage = 'ripe'; }
  if (f.stage === 'ripe' || f.stage === 'harvesting') {
    f.stage = 'harvesting';
    if (f.harvested < f.tiles.length) { const t = f.tiles[f.harvested], tp = tileTop(t[0], t[1]); n.action = 'harvest'; n.state = 'toJob'; n.workP = 0; setNeuronTarget(n, tp.x, tp.y + 1); return true; }
    f.stage = 'stubble'; f.rest = 0.3 + hash2(f.gx * 7 + 3, f.gy) * 0.3; f.tilled = 0; f.sown = 0; f.harvested = 0; f.grow = 0;
    return false;
  }
  return false;
}
function updateFarms(dt) {
  for (const f of FARMS) {
    if (f.stage === 'growing') { f.grow += dt / (f.growDays * DAY_LEN); if (f.grow >= 1) f.grow = 1; }
    else if (f.stage === 'stubble') { f.rest -= dt / DAY_LEN; if (f.rest <= 0) { f.stage = 'planned'; } }
  }
}

/* ================================================================
   ARRIVING ON THE WORK SITE, WORKING, HAULING
================================================================ */
function onArriveWork(n) {
  if (n.action === 'haul') {
    const pj = n.proj;
    if (pj && n.carry) { pj.have[n.carry.type] += n.carry.n; }
    n.carry = null; n.action = null; n.state = 'wander'; n.workP = 0; n.wait = 0; n.target = null; n.path = null;
    return;
  }
  n.workP = 0;
}
function workTick(n, dt, t) {
  n.workP += dt;
  switch (n.action) {
    case 'chop': {
      const tr = TREES[n.targetTree];
      if (!tr || tr.state !== 0) { n.action = null; n.state = 'wander'; return; }
      if (n.workP >= GATHER_PER_TREE) {
        tr.state = 1; tr.grow = 0; tr.regrowAt = TREE_REGROW + hash2(tr.tile * 7 + 1, 29) * 0.9;
        n.carry = { type: 'logs', n: tr.wood };
        n.targetTree = -1; n.action = 'haul'; n.state = 'toJob';
        const dp = deliverSpot(n.lotRef); setNeuronTarget(n, dp.x, dp.y);
        saveIsle();
      }
      break;
    }
    case 'quarry': {
      if (n.workP >= QUARRY_TIME) {
        const pj = n.proj, left = pj ? pj.need.stone - pj.have.stone : QUARRY_YIELD;
        n.carry = { type: 'stone', n: Math.max(1, Math.min(QUARRY_YIELD, left)) };
        n.action = 'haul'; n.state = 'toJob';
        const dp = deliverSpot(n.lotRef); setNeuronTarget(n, dp.x, dp.y);
      }
      break;
    }
    case 'pave': {
      const pj = n.proj;
      if (n.workP >= ROAD_PAVE_TIME && pj) {
        const tl = pj.path[pj.paved];
        paveTile(tl[0], tl[1]); roadRes[tl[1] * N + tl[0]] = -1;
        pj.paved++; n.action = null; n.state = 'wander'; n.workP = 0; n.target = null; n.path = null; n.wait = 0;
        if (typeof isleBuilt === 'function') isleBuilt(n, 'road');
        saveIsle();
      }
      break;
    }
    case 'build': {
      const pj = n.proj; if (!pj) { n.action = null; n.state = 'wander'; return; }
      if (!pj.o) ensureProjSpec(n);
      pj.buildP = clamp(pj.buildP + dt / pj.dur, 0, 1);
      if (pj.buildP >= 1) finishHome(n);
      break;
    }
    case 'till': {
      const f = FARMS[n.farm];
      if (n.workP >= TILL_TIME && f) {
        const tl = f.tiles[f.tilled];
        tillTile(tl[0], tl[1]); f.tilled++; n.action = null; n.state = 'wander'; n.workP = 0; n.target = null; n.path = null; n.wait = 0;
        saveIsle();
      }
      break;
    }
    case 'sow': {
      const f = FARMS[n.farm];
      if (n.workP >= SOW_TIME && f) { f.sown++; n.action = null; n.state = 'wander'; n.workP = 0; n.target = null; n.path = null; n.wait = 0; }
      break;
    }
    case 'harvest': {
      const f = FARMS[n.farm];
      if (n.workP >= HARVEST_TIME && f) {
        f.harvested++; ISLE.food += 2;
        n.action = null; n.state = 'wander'; n.workP = 0; n.target = null; n.path = null; n.wait = 0;
        if (f.harvested >= f.tiles.length) { f.stage = 'stubble'; f.rest = 0.3 + hash2(f.gx * 7 + 3, f.gy) * 0.3; f.tilled = 0; f.sown = 0; f.harvested = 0; f.grow = 0; }
        saveIsle();
      }
      break;
    }
    default: n.action = null; n.state = 'wander';
  }
}

/* ================================================================
   THE SIMULATION STEP
================================================================ */
function whereSleep(n) { return homeSpot(n); }
function pickWanderTarget(n, t) {
  const a = hash2(n.idx * 17 + Math.floor(t * 1.7), 5), b = hash2(n.idx * 31 + Math.floor(t * 1.3), 9);
  const h = homeSpot(n);
  const rad = n.stage === 'baby' ? 0.35 : n.stage === 'child' ? 0.75 : 1;
  if (n.stage === 'adult' && a < 0.3) {
    const ang = b * 6.283, r = 4 + a * 60;
    return { x: CAMP.x + Math.cos(ang) * r * 1.6, y: CAMP.y + Math.sin(ang) * r * 0.8 };
  }
  return { x: h.x + (a - 0.5) * 58 * rad, y: h.y + (b - 0.5) * 26 * rad };
}

function updateNeurons(t, dt) {
  if (!ISLE) return;
  ISLE.clock += dt;
  if (ISLE.clock >= DAY_LEN) { ISLE.clock -= DAY_LEN; ISLE.day++; if (typeof isleNewDay === 'function') isleNewDay(ISLE.day); }
  const sun = sunAt(ISLE.clock), workTime = sun > 0.45, sleepTime = sun < 0.3;
  ISLE.sun = sun; ISLE.workTime = workTime; ISLE.sleepTime = sleepTime;

  // pines regrow from their stumps (3–4 days)
  for (let i = 0; i < TREES.length; i++) {
    const tr = TREES[i];
    if (tr.state !== 1) continue;
    tr.grow = (tr.grow || 0) + dt / DAY_LEN;
    if (tr.grow >= (tr.regrowAt || TREE_REGROW)) { tr.state = 0; tr.grow = 0; tr.wood = 2 + (tr.s >= 15.5 ? 1 : 0); }
  }
  updateFarms(dt);

  const list = ISLE.neurons.slice();
  let mood = 0; for (const n of list) mood += n.out; mood = list.length ? mood / list.length : 0;
  for (const n of list) neuronEvaluate(n, t, mood, list);

  for (const n of list) {
    n.histT += dt;
    if (n.histT > 0.28) { n.histT = 0; n.hist[n.histPos] = n.act; n.histPos = (n.histPos + 1) % n.hist.length; }
    if (n.age < 9) {
      n.age += dt / DAY_LEN;
      if (n.farmCd > 0) n.farmCd -= dt / DAY_LEN;
      const st = stageOf(n.age);
      if (st !== n.stage) {
        n.stage = st;
        if (st === 'adult') {
          // a child grows up: if they were only living in a parent's house, they leave to build their own
          if (n.lotRef && n.lotRef.owner !== n) { n.lot = -1; n.lotRef = null; n.building = false; n.proj = null; }
          if (typeof isleGrewUp === 'function') isleGrewUp(n);
        }
      }
    } else if (n.farmCd > 0) n.farmCd -= dt / DAY_LEN;
    if (!n.pos) continue;

    // night: everybody goes home and sleeps
    if (sleepTime && n.state !== 'home' && n.state !== 'toHome') {
      n.action = null; n.workP = 0; n.targetTree = -1; n.state = 'toHome';
      const hs = whereSleep(n); setNeuronTarget(n, hs.x, hs.y);
    } else if (n.state === 'home' && sun > 0.4) {
      n.state = 'wander'; n.path = null; n.target = null; n.wait = 0.2 + hash2(n.idx, 5) * 1.2;
    }
    if (n.state === 'home') { n.moving = false; continue; }
    if (n.state === 'toHome') {
      const sp = n.stage === 'baby' ? 11 : n.stage === 'child' ? 15 : WORKER_WALK;
      if (stepNeuron(n, dt, sp)) { n.state = 'home'; n.moving = false; }
      continue;
    }
    if (n.stage !== 'adult') {
      // babies & children potter around home; no work
      if (n.state === 'wander') {
        if (n.target) { if (stepNeuron(n, dt, n.stage === 'baby' ? 9 : 13)) { n.target = null; n.moving = false; n.wait = 0.8 + hash2(n.idx * 13 + Math.floor(t * 3.1), 7) * 2.6; } }
        else { n.wait -= dt; if (n.wait <= 0) { const tg = pickWanderTarget(n, t); if (tg) setNeuronTarget(n, tg.x, tg.y); else n.wait = 1; } }
      }
      continue;
    }
    if (n.state === 'toJob') {
      if (stepNeuron(n, dt, WORKER_WALK)) { n.state = 'work'; n.moving = false; onArriveWork(n); }
      continue;
    }
    if (n.state === 'work') { n.moving = false; workTick(n, dt, t); continue; }

    // ---- idle grown-up: decide what to do next ----
    if (workTime) {
      if (n.proj) { if (projectDecide(n)) continue; }
      else if (!n.lotRef) {
        if (n.wait > 0) { n.wait -= dt; n.target = null; n.path = null; continue; }
        if (startHomeProject(n, n.bias || null)) { n.bias = null; if (projectDecide(n)) continue; }
        else { n.wait = 1.6; n.target = null; n.path = null; continue; }
      } else if (n.lotRef.owner === n) {
        if (farmDecide(n)) continue;
      }
    }
    if (n.target) {
      if (stepNeuron(n, dt, 13)) { n.target = null; n.moving = false; n.wait = 0.6 + hash2(n.idx * 13 + Math.floor(t * 3.1), 7) * 2.4; }
    } else {
      n.wait -= dt;
      if (n.wait <= 0) { const tg = pickWanderTarget(n, t); if (tg) setNeuronTarget(n, tg.x, tg.y); else n.wait = 1; }
    }
  }
  updateCritters(dt, t);
}

/* ================================================================
   HOUSE SPECS (randomised per neuron)
================================================================ */
function houseSpecFor(n) {
  const lot = n.lotRef;
  const r = mulberry32((n.seed ^ 0x9e3779b9) >>> 0);
  const bold = n.bold;
  const r0 = r(), r1 = r(), r2 = r(), r3 = r(), r4 = r();
  const big = lot.w * lot.d >= 2;
  let h = Math.round(7.5 + bold * 5 + r0 * 2 + (big ? 0.8 : 0));
  h = clamp(h, 7, 16);
  let roof;
  if (bold > 0.62) roof = r1 < 0.55 ? 'flat' : (r1 < 0.8 ? 'y' : 'x');
  else roof = r1 < 0.42 ? 'x' : (r1 < 0.8 ? 'y' : 'flat');
  if (roof === 'flat' && !big && h < 10) roof = 'x';
  const rh = roof === 'flat' ? 0 : Math.round(5 + r2 * 2.2 + bold * 1.6);
  const o = {
    gx: lot.gx, gy: lot.gy, w: lot.w, d: lot.d, h, rh, roof,
    chimney: r3 < 0.58, lit: 0.72, col: n.col, seed: (n.seed & 0xffff) + 1,
    decor: r4, defer: true, fx: newFx(), force: true,
  };
  const spec = specHouse(o); if (!spec) return null;
  const hearth = mkLight(lot.cx, lot.cy - Math.min(9, h * 0.55), 21 + bold * 7, 0.8, { kind: 'hearth', col: n.col, flick: 0.35, boost: true, who: n });
  spec.fx.lights.push(hearth);
  for (const l of spec.fx.lights) if (!l.who) l.who = n;
  return spec;
}

/* ================================================================
   STARTING, ADDING PEOPLE, SAVING / LOADING
================================================================ */
function hueForIndex(i) { return (24 + i * GOLDEN) % 360; }
function resetRuntime() { lots.length = 0; FARMS.length = 0; lanternSpots.length = 0; roadRes.fill(-1); }

function spawnSettler(name, hue, seed, pos, byPlayer, bias) {
  const n = makeNeuron(name, hue, seed, ISLE.day);
  n.age = 5; n.stage = 'adult'; n.byPlayer = !!byPlayer; n.bias = bias || null;
  n.idx = ISLE.neurons.length; ISLE.neurons.push(n);
  n.pos = pos ? { x: pos.x, y: pos.y } : campSpot(n);
  if (pos && !walkable(n.pos.x, n.pos.y)) { let sp = null; for (let r = 1; r <= 4 && !sp; r++) { const t = tileTop(Math.round(n.pos.x / 12), 1); break; } n.pos = campSpot(n); }
  n.state = 'wander'; n.wait = 0.1 + (n.idx % 5) * 0.12;
  return n;
}

/* wake the island with `count` people (from the opening prompt) */
function beginIsland(count) {
  count = clamp(Math.round(count) || 1, 1, 24);
  ISLE = newIsleState();
  resetRuntime();
  paveTile(CAMP.gx, CAMP.gy);                     // the first stone of the trail network: the camp tile
  const used = new Set();
  for (let i = 0; i < count; i++) {
    let nm = NAME_POOL[i % NAME_POOL.length]; if (used.has(nm.toLowerCase())) nm = autoName(i + 300); used.add(nm.toLowerCase());
    spawnSettler(nm, hueForIndex(ISLE.nextHue++), ((Math.random() * 0x7fffffff) | 0) ^ (i * 2654435761), null, false, null);
  }
  ISLE.nextAutoName = count * 3;
  ISLE.critters = null;
  saveIsle();
  return ISLE;
}

/* somebody new wanders in (click on free land / N): they settle near `bias` and build a home there */
function addNewcomer(name, bias) {
  if (!ISLE || ISLE.neurons.length >= MAX_NEURONS) return null;
  const nm = (name || suggestName()).slice(0, 16);
  const i = ISLE.neurons.length;
  const base = bias ? { x: bias.x, y: bias.y } : { x: CAMP.x + (Math.random() - 0.5) * 30, y: CAMP.y + 6 };
  let sp = null;
  for (let k = 0; k < 40 && !sp; k++) { const px = Math.round(base.x + (Math.random() - 0.5) * 26), py = Math.round(base.y + (Math.random() - 0.5) * 14); if (walkable(px, py)) sp = { x: px, y: py }; }
  const n = spawnSettler(nm, hueForIndex(ISLE.nextHue++), ((Math.random() * 0x7fffffff) | 0) ^ (i * 2654435761), sp || base, true, bias || null);
  if (!startHomeProject(n, bias || null)) { ISLE.neurons.pop(); return null; }
  n.bias = null;
  saveIsle();
  return n;
}
function suggestName() {
  const used = new Set(ISLE.neurons.map(n => n.name.toLowerCase()));
  for (const nm of NAME_POOL.slice(6)) if (!used.has(nm.toLowerCase())) return nm;
  for (let i = 0; i < 500; i++) { const nm = autoName(i + 40); if (!used.has(nm.toLowerCase())) return nm; }
  return 'Neuron ' + (ISLE.neurons.length + 1);
}

function saveIsle() {
  if (!ISLE || !islePersist) return;
  try {
    const roadTiles = []; for (let i = 0; i < N * N; i++) if (kind[i] === 2) roadTiles.push(i);
    const data = {
      v: 5, day: ISLE.day, clock: +ISLE.clock.toFixed(2), worldSeed: ISLE.worldSeed, nextHue: ISLE.nextHue, nextAutoName: ISLE.nextAutoName, food: ISLE.food,
      roadTiles,
      trees: TREES.map((tr, i) => tr.state === 1 ? [i, +(tr.grow || 0).toFixed(3), +(tr.regrowAt || TREE_REGROW).toFixed(2)] : null).filter(Boolean),
      farms: FARMS.map(f => ({ gx: f.gx, gy: f.gy, w: f.w, d: f.d, st: f.stage, tl: f.tilled, sw: f.sown, hv: f.harvested, grow: +f.grow.toFixed(3), gd: +f.growDays.toFixed(2), rest: +f.rest.toFixed(3), owner: f.owner })),
      neurons: ISLE.neurons.map(n => ({
        name: n.name, hue: n.hue, seed: n.seed, joinedDay: n.joinedDay, age: +n.age.toFixed(3), x: Math.round(n.pos ? n.pos.x : 0), y: Math.round(n.pos ? n.pos.y : 0), dir: n.dir, st: n.state, by: n.byPlayer ? 1 : 0,
        plot: (n.lotRef && n.lotRef.owner === n) ? [n.lotRef.gx, n.lotRef.gy, n.lotRef.w, n.lotRef.d, n.lotRef.roadTile[0], n.lotRef.roadTile[1]] : null,
        share: (n.lotRef && n.lotRef.owner !== n) ? n.lot : -1,
        proj: n.proj ? { nl: n.proj.need.logs, ns: n.proj.need.stone, hl: n.proj.have.logs, hs: n.proj.have.stone, path: n.proj.path, paved: n.proj.paved, bp: +n.proj.buildP.toFixed(3), dur: +n.proj.dur.toFixed(2) } : null,
        carry: n.carry ? [n.carry.type === 'logs' ? 1 : 2, n.carry.n] : null,
        farm: n.farm, farmer: n.farmer ? 1 : 0, farmCd: +n.farmCd.toFixed(3), birthAge: +n.birthAge.toFixed(3),
      })),
    };
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  } catch (e) { /* private mode etc. */ }
}
function wipeSave() { try { localStorage.removeItem(STORE_KEY); } catch (e) { } }

function loadIsle() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || data.v !== 5 || !Array.isArray(data.neurons) || !data.neurons.length) return false;
    ISLE = newIsleState();
    resetRuntime();
    ISLE.day = (+data.day || 1) + 1;
    ISLE.clock = +data.clock || DAY_LEN * 0.26;
    ISLE.worldSeed = (+data.worldSeed) || 12345;
    ISLE.nextHue = +data.nextHue || 0; ISLE.nextAutoName = +data.nextAutoName || 0; ISLE.food = +data.food || 0;
    for (const i of data.roadTiles || []) { const x = i % N, y = (i / N) | 0; if (L(x, y) > 0) paveTile(x, y); }
    for (const t of data.trees || []) { const tr = TREES[t[0]]; if (tr) { tr.state = 1; tr.grow = +t[1] || 0; tr.regrowAt = +t[2] || TREE_REGROW; } }
    // plots & people (in order, so shared plots resolve)
    const plotPlan = [];
    for (const sn of data.neurons) {
      const n = makeNeuron(String(sn.name).slice(0, 16), +sn.hue || 0, +sn.seed || 1, +sn.joinedDay || 1);
      n.age = sn.age == null ? 5 : +sn.age; n.stage = stageOf(n.age);
      n.idx = ISLE.neurons.length; ISLE.neurons.push(n);
      n.byPlayer = !!sn.by; n.dir = sn.dir === -1 ? -1 : 1;
      n.pos = { x: +sn.x || CAMP.x, y: +sn.y || CAMP.y };
      if (sn.plot) {
        const [gx, gy, w, d, rtx, rty] = sn.plot;
        occupy(gx, gy, w, d);
        const c = fpCenter(gx, gy, w, d);
        const lot = { idx: lots.length, gx, gy, w, d, cx: Math.round(c.x), cy: Math.round(c.y), taken: true, owner: n, road: tileTop(rtx, rty), roadTile: [rtx, rty], hill: 0, lane: -1 };
        lots.push(lot); n.lot = lot.idx; n.lotRef = lot;
        if (sn.proj) {
          const pj = sn.proj;
          n.proj = { lot: lot.idx, need: { logs: pj.nl, stone: pj.ns }, have: { logs: pj.hl, stone: pj.hs }, path: pj.path || [], front: [rtx, rty], paved: pj.paved || 0, buildP: pj.bp || 0, dur: pj.dur || 18, o: null, crop: null, base: null };
          for (let k = n.proj.paved; k < n.proj.path.length; k++) { const [tx, ty] = n.proj.path[k]; occupied[ty * N + tx] = 1; roadRes[ty * N + tx] = n.idx; }
          n.building = true;
          if (n.proj.buildP > 0.001) ensureProjSpec(n);
        } else {
          const o = houseSpecFor(n);
          if (o) { n.house = o; stampCrop(houseCrop(o)); commitFx(o.fx); addStreetLantern(n); }
        }
      } else if (sn.share >= 0) { plotPlan.push([n, sn.share]); }
      n.carry = sn.carry ? { type: sn.carry[0] === 1 ? 'logs' : 'stone', n: sn.carry[1] } : null;
      n.farmer = !!sn.farmer; n.farm = sn.farm == null ? -1 : sn.farm; n.farmCd = +sn.farmCd || 0; n.birthAge = +sn.birthAge || 0;
      n.state = sn.st === 'home' ? 'home' : 'wander'; n.action = null; n.workP = 0; n.target = null; n.path = null; n.wait = 0.2 + (n.idx % 4) * 0.25;
    }
    for (const [n, li] of plotPlan) { const lot = lots[li]; if (lot) { n.lot = li; n.lotRef = lot; } }
    // farmland
    for (const sf of data.farms || []) {
      occupy(sf.gx, sf.gy, sf.w, sf.d);
      const c = fpCenter(sf.gx, sf.gy, sf.w, sf.d);
      const f = { idx: FARMS.length, gx: sf.gx, gy: sf.gy, w: sf.w, d: sf.d, cx: Math.round(c.x), cy: Math.round(c.y), tiles: null, tilled: sf.tl || 0, sown: sf.sw || 0, harvested: sf.hv || 0, stage: sf.st || 'planned', grow: +sf.grow || 0, growDays: +sf.gd || 1.8, rest: +sf.rest || 0, owner: sf.owner == null ? -1 : sf.owner };
      f.tiles = farmTileOrder(f);
      FARMS.push(f);
      const tilledCount = (f.stage === 'planned') ? f.tilled : f.tiles.length;
      for (let i = 0; i < tilledCount; i++) tillTile(f.tiles[i][0], f.tiles[i][1]);
    }
    if (!ISLE.neurons.length) return false;
    ISLE.sun = sunAt(ISLE.clock); ISLE.workTime = ISLE.sun > 0.45; ISLE.sleepTime = ISLE.sun < 0.3;
    return true;
  } catch (e) { console.warn('could not load the island save', e); ISLE = null; return false; }
}

/* ================================================================
   CRITTERS: dogs, hens, sheep, gulls
================================================================ */
function initCritters() {
  const r = mulberry32(((ISLE.worldSeed || 12345) ^ 0x5bd1e995) >>> 0);
  const list = [];
  const spotNear = (x, y, jitter) => { for (let i = 0; i < 40; i++) { const px = Math.round(x + (r() - 0.5) * jitter), py = Math.round(y + (r() - 0.5) * jitter * 0.6); if (walkable(px, py)) return { x: px, y: py }; } return { x: Math.round(x), y: Math.round(y) }; };
  const add = (kind, h, rad, spd, t) => list.push({ kind, home: h, x: h.x, y: h.y, dir: 1, r: rad, spd, wait: r() * 2, target: null, phase: r() * 6.28, moving: false, walkT: 0, asleep: false, t: t || 0 });
  for (let i = 0; i < 3; i++) add('dog', spotNear(CAMP.x + (r() - 0.5) * 70, CAMP.y + 14 + (r() - 0.5) * 20, 20), 52, 24);
  for (let i = 0; i < 4; i++) add('hen', spotNear(CAMP.x + 30 + (r() - 0.5) * 40, CAMP.y + 20 + (r() - 0.5) * 16, 16), 28, 13);
  let placed = 0;
  for (let i = 0; i < 260 && placed < 5; i++) {
    const px = 566 + (r() - 0.5) * 120, py = 322 + (r() - 0.5) * 76; const tt = tileAtScreen(px, py);
    if (L(tt.gx, tt.gy) !== 1 || K(tt.gx, tt.gy) !== 1 || OCC(tt.gx, tt.gy)) continue;
    add('sheep', spotNear(px, py, 10), 34, 8); placed++;
  }
  for (let i = 0; i < 5; i++) list.push({ kind: 'gull', cx: 470 + (r() - 0.5) * 80, cy: 126 + (r() - 0.5) * 34, rx: 26 + r() * 26, ry: 10 + r() * 8, a: r() * 6.28, spd: 0.35 + r() * 0.3, x: 470, y: 126, t: r() * 3, dir: 1, asleep: false });
  ISLE.critters = list;
}
function updateCritters(dt, t) {
  if (!ISLE) return;
  if (!ISLE.critters) initCritters();
  const sun = ISLE.sun == null ? 1 : ISLE.sun;
  for (const c of ISLE.critters) {
    if (c.kind === 'gull') { c.a += dt * c.spd; c.x = c.cx + Math.cos(c.a) * c.rx; c.y = c.cy + Math.sin(c.a) * c.ry * 0.5; c.dir = Math.sin(c.a) > 0 ? 1 : -1; c.t += dt; continue; }
    c.asleep = sun < 0.28;
    if (c.asleep) { c.moving = false; continue; }
    if (c.target) {
      const dx = c.target.x - c.x, dy = c.target.y - c.y, d = Math.hypot(dx, dy);
      if (d < 1.5) { c.target = null; c.moving = false; c.wait = 0.8 + hash2(Math.floor(t * 7) + c.home.x, c.home.y) * 2.6; }
      else {
        if (Math.abs(dx) > 0.3) c.dir = dx < 0 ? -1 : 1;
        const st = Math.min(d, c.spd * dt), nx = c.x + dx / d * st, ny = c.y + dy / d * st;
        if (walkable(nx, ny)) { c.x = nx; c.y = ny; c.moving = true; c.walkT += st; } else { c.target = null; c.moving = false; c.wait = 0.4; }
      }
    } else {
      c.wait -= dt;
      if (c.wait <= 0) { const a = hash2(Math.floor(t * 11) + c.home.x * 3, c.home.y + c.kind.length) * 6.283, rr = Math.sqrt(hash2(Math.floor(t * 5), c.home.x + 7)) * c.r; c.target = { x: c.home.x + Math.cos(a) * rr, y: c.home.y + Math.sin(a) * rr * 0.6 }; }
    }
  }
}

/* a neuron's one-line temperament, for the mind card */
function temperament(n) {
  const tags = [];
  if (n.w[0] > 0.45) tags.push('bold builder'); else if (n.w[0] < -0.35) tags.push('quiet sort');
  if (n.w[1] > 0.4) tags.push('social'); else if (n.w[1] < -0.4) tags.push('loner');
  if (n.w[2] > 0.45) tags.push('coastal'); else if (n.w[3] > 0.45) tags.push('hill-goer');
  if (n.wild > 0.55) tags.push('restless');
  if (n.farmer) tags.push('grower');
  return tags.length ? tags.join(', ') : 'even-tempered';
}
