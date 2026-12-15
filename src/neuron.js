'use strict';
/* ------------------------------------------------------------------
   Glimmer Isle — neuron.js
   Every neuron is a little person with a real tiny neuron for a mind:

       out = tanh( bias + w1*near + w2*coast + w3*hill + w4*mood + w5*rhythm )

   The weights double as temperament (bold / social / coastal / hill /
   moody / restless) and decide where a person lives, what house they
   get, how much timber & stone it costs and how brightly their colour
   glows.

   The island runs on a day/night clock and a real little economy:
     - trees are chopped for logs, a quarry is mined for stone
     - every house needs its own bill of logs + stone (big houses need
       far more: ~5 trees for a cottage, ~25-30 for a big house)
     - every road tile costs stone
     - workers walk everywhere (A* on the tile map — no teleporting),
       do the job with a visible build timer, then walk to the next one
     - at dusk everyone walks home and sleeps; at dawn they set out again
     - new neighbours arrive as babies, grow into children, then adults
       (adults join the crew); dogs, hens, sheep and gulls potter about
   Time only passes while the page is open; everything is saved as it
   goes and resumes exactly where it stopped.
------------------------------------------------------------------- */

const STORE_KEY = 'glimmer-isle-neurons-v4';
const GOLDEN = 137.508;
const DAY_LEN = 150;            // one full day/night cycle (seconds, real time)
const WORKER_WALK = 19;         // px / second
const NPC_NAMES = ['Ada', 'Bram', 'Cleo', 'Dax', 'Emi', 'Finn'];
const NEW_NAMES = ['Gus', 'Hana', 'Ivo', 'Juno', 'Kai', 'Lux', 'Mira', 'Nox', 'Odin', 'Pia', 'Quill', 'Rune', 'Sage', 'Taro', 'Uma', 'Vex', 'Wren', 'Xia', 'Yuki', 'Zed'];
const SYL_A = ['ba', 'be', 'bi', 'bo', 'ca', 'ce', 'da', 'de', 'di', 'do', 'fa', 'fe', 'ga', 'ge', 'go', 'ha', 'he', 'ho', 'ja', 'jo', 'ka', 'ke', 'ki', 'ko', 'la', 'le', 'li', 'lo', 'lu', 'ma', 'me', 'mi', 'mo', 'na', 'ne', 'ni', 'no', 'pa', 'pe', 'pi', 'po', 'ra', 're', 'ri', 'ro', 'sa', 'se', 'si', 'so', 'ta', 'te', 'ti', 'to', 'va', 've', 'vi', 'wa', 'we', 'ya', 'yo', 'za', 'ze', 'zo'];
const SYL_B = ['bel', 'dan', 'fen', 'gar', 'li', 'min', 'na', 'ra', 'ren', 'rin', 'sen', 'ta', 'tor', 'ven', 'wick', 'wyn', 'lo', 'mi', 'ni', 'vi'];
const lanternSpots = [];
const NEURON_IN = ['bias', 'neighbours', 'water', 'heights', 'town mood', 'own rhythm'];
const GATHER_PER_TREE = 1.9;    // seconds to fell one pine
const QUARRY_TIME = 3.2;        // seconds to cut one load of stone
const QUARRY_YIELD = 5;

let ISLE = null;
let islePersist = true;          // false in ?fresh=1 demo sessions

function colCss(c) { return `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`; }
function newIsleState() { return { day: 1, clock: DAY_LEN * 0.26, res: { logs: 26, stone: 16 }, worldSeed: (Math.random() * 0xffffff) | 0, neurons: [], jobs: [], nextHue: 0, nextAutoName: 0, critters: null }; }
function autoName(i) {
  const sy = SYL_A[(i * 37 + 11) % SYL_A.length], fi = SYL_B[(i * 13 + Math.floor(i / SYL_A.length) * 5) % SYL_B.length];
  return sy[0].toUpperCase() + sy.slice(1) + fi;
}

/* ---------- the clock ---------- */
function sunAt(clock) {
  const f = (((clock % DAY_LEN) + DAY_LEN) % DAY_LEN) / DAY_LEN;
  if (f >= 0.26 && f <= 0.72) return 1;                      // full day
  if (f > 0.72 && f < 0.80) return 1 - (f - 0.72) / 0.08;    // dusk
  if (f >= 0.80 || f <= 0.18) return 0;                      // night
  return (f - 0.18) / 0.08;                                  // dawn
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
    (r() * 2 - 1) * 1.05,   // bias  (boldness)
    (r() * 2 - 1) * 1.15,   // neighbours (sociability)
    (r() * 2 - 1) * 1.0,    // water (coastal longing)
    (r() * 2 - 1) * 0.95,   // heights (hill)
    (r() * 2 - 1) * 0.55,   // town mood
    (r() * 2 - 1) * 0.9,    // own rhythm (restlessness)
  ];
  const tmp = r(), tmp2 = r();
  const col = hueCol(hue, 0.7);
  return {
    name, hue, seed: seed >>> 0, joinedDay, w, col, css: colCss(col),
    phase: tmp * 6.283, tempo: 0.22 + Math.abs(w[5]) * 0.95,
    bold: clamp(0.5 + w[0] * 0.32 + (tmp2 - 0.5) * 0.4, 0.05, 0.95),
    wild: clamp(Math.abs(w[5]) / 0.9, 0, 1),
    lot: -1, lotRef: null, house: null, building: false,
    out: 0, act: 0.5, lastX: new Float32Array(6),
    hist: new Float32Array(48), histPos: 0, histT: 0,
    // the little person
    idx: null, pos: null, dir: 1, state: 'wander', target: null, path: null, pathI: 0, wait: 0, moving: false, walkT: 0, job: null,
    age: 5, stage: 'adult',
  };
}

/* ================================================================
   WALKING: tile path-finding (nobody teleports)
================================================================ */
function tileWalkable(gx, gy) {
  if (gx < 0 || gy < 0 || gx >= N || gy >= N) return false;
  const l = L(gx, gy); if (!l) return false;
  const k = K(gx, gy);
  if (k === 2 || k === 3) return true;
  return k === 1 && !OCC(gx, gy);
}
function walkable(x, y) { const t = tileAtScreen(x, y); return tileWalkable(t.gx, t.gy); }
function findPath(x0, y0, x1, y1) {
  let a = tileAtScreen(x0, y0), b = tileAtScreen(x1, y1);
  if (!tileWalkable(a.gx, a.gy)) { a = { gx: clamp(a.gx, 1, N - 2), gy: clamp(a.gy, 1, N - 2) }; }
  if (!tileWalkable(b.gx, b.gy)) {
    let best = null, bd = 1e9;
    for (let r = 1; r <= 5 && !best; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = b.gx + dx, y = b.gy + dy; if (!tileWalkable(x, y)) continue;
      const tc = tileCenter(x, y), d = Math.hypot(tc.x - x1, tc.y - (y1 + CLIFF));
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
  while (open.length && guard++ < 8000) {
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
  while (k !== -1 && k !== start && steps++ < 600) { const x = k % N, y = (k / N) | 0; const tc = tileCenter(x, y); path.push({ x: tc.x, y: tc.y - L(x, y) * CLIFF + 1 }); k = from[k]; }
  path.reverse();
  path.push({ x: x1, y: y1 });
  return path;
}
function setNeuronTarget(n, x, y) {
  n.target = { x, y }; n.path = findPath(n.pos.x, n.pos.y, x, y); n.pathI = 0; n.moving = false;
}
/* follow the path at `speed` px/s; returns true on arrival */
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

/* ================================================================
   JOB SITES, COSTS & QUEUE
================================================================ */
function homeSpot(n) {
  const lot = n.lotRef; if (!lot) return { x: PLAZA.x, y: PLAZA.y };
  if (lot.road) return { x: lot.road.x + ((n.idx % 2) ? 3 : -3), y: lot.road.y + 4 };
  return { x: lot.cx, y: lot.cy + 2 };
}
function treeStand(ti) { const tr = TREES[ti]; return { x: tr.x - 6, y: tr.y + 2 }; }
function jobSite(j) {
  if (j.type === 'house') {
    const lot = lots[j.lot];
    if (lot.road) return { x: lot.road.x + ((j.lot % 2) ? 4 : -4), y: lot.road.y + 4 };
    return { x: lot.cx, y: lot.cy + 3 };
  }
  if (j.type === 'road') { const lane = lanes[j.lane]; return { x: lane.cx, y: lane.cy + 6 }; }
  if (j.type === 'chop') { const ti = j.trees[Math.min(j.cur || 0, j.trees.length - 1)]; return treeStand(ti); }
  if (j.type === 'quarry') { const q = QUARRIES[j.q] || QUARRIES[0]; return q ? q.spot : { x: PLAZA.x, y: PLAZA.y }; }
  return { x: PLAZA.x, y: PLAZA.y };
}
function jobLabel(j) {
  return j.type === 'house' ? 'HOUSE' : j.type === 'road' ? 'ROAD' : j.type === 'chop' ? 'LOGGING' : 'QUARRY';
}
function jobProgress(j) {
  if (j.type === 'chop') return j.progress || 0;
  return j.progress || 0;
}
/* how long a job takes once the worker is on site (seconds) */
function houseBuildTime(res, logs) { return 13 + logs * 0.26 + (1 - res.bold) * 4; }
function roadStoneCost(lane) { return lane.tiles.length * 2; }

function affordable(j) { if (!j.cost || j.paid) return true; return ISLE.res.logs >= (j.cost.logs || 0) && ISLE.res.stone >= (j.cost.stone || 0); }
function jobClaimable(j) {
  if (j.state !== 0) return false;
  if (j.type === 'house') { const lot = lots[j.lot]; if (lot.lane >= 0 && !lanes[lot.lane].built) return false; return affordable(j); }
  if (j.type === 'road') { const lane = lanes[j.lane]; if (lane.built) return false; return affordable(j); }
  return true;
}
function laneDone(j) { return j.type === 'house' && lots[j.lot].lane >= 0 && !lanes[lots[j.lot].lane].built; }

function makeHouseJob(lot) {
  const i = ISLE.nextAutoName++;
  const resident = makeNeuron(autoName(i), hueForIndex(ISLE.nextHue++), (0xA11CE + i * 7919) | 0, ISLE.day);
  const big = lot.w * lot.d;
  // material bill: ~5-8 trees for a cottage, ~10-13 for a 2x1, ~26-30 for a big 2x2 house
  let logs = big * 10 + (big >= 4 ? 13 : 0) + Math.floor(hash2(i * 5 + 1, lot.idx) * 4) + Math.floor(resident.bold * 3);
  let stone = Math.max(2, Math.round(logs * (resident.bold > 0.6 ? 0.3 : 0.2)));
  const job = { type: 'house', lot: lot.idx, dur: houseBuildTime(resident, logs), cost: { logs, stone }, paid: false, state: 0, progress: 0, worker: null, resident, byPlayer: false, o: null, crop: null, base: null };
  return job;
}
function makeLaneJob(k) {
  const lane = lanes[k];
  return { type: 'road', lane: k, dur: lane.tiles.length * 2.6, cost: { logs: 0, stone: roadStoneCost(lane) }, paid: false, state: 0, progress: 0, worker: null, paved: 0, byPlayer: false };
}
function planJobs() {
  ISLE.jobs = [];
  const base = lots.filter(l => l.lane < 0).sort((a, b) => (a.distPlaza + hash2(a.idx * 3 + 1, 17) * 110) - (b.distPlaza + hash2(b.idx * 3 + 1, 17) * 110));
  let li = 0, sinceLane = 0;
  const addLane = (k) => {
    ISLE.jobs.push(makeLaneJob(k));
    const ll = lanes[k].lots.slice().sort((a, b) => a - b);
    for (const idx of ll) ISLE.jobs.push(makeHouseJob(lots[idx]));
  };
  for (const lot of base) {
    ISLE.jobs.push(makeHouseJob(lot));
    if (++sinceLane >= 2 && li < lanes.length) { addLane(li++); sinceLane = 0; }
  }
  while (li < lanes.length) addLane(li++);
}

/* ================================================================
   CLAIMING WORK  (job priority, materials, gathering)
================================================================ */
function startJob(n, job) {
  if ((job.type === 'house' || job.type === 'road') && job.cost && !job.paid) {
    ISLE.res.logs -= job.cost.logs || 0; ISLE.res.stone -= job.cost.stone || 0; job.paid = true;
  }
  job.state = 1; job.worker = n.idx;
  if (job.type === 'chop') { job.cur = job.cur || 0; job.curP = job.curP || 0; job.claimedAt = packFrame(); }
  if (job.type === 'house' && job.progress > 0.001) ensureJobSpec(job);
  n.job = job; n.state = 'toJob';
  const s = jobSite(job); setNeuronTarget(n, s.x, s.y);
}
function packFrame() { return 0; }   // placeholder so chop jobs keep a uniform shape

/* when there is nothing affordable to do, go and get what the next jobs need */
function makeGatherJob(n) {
  let needLogs = 0, needStone = 0, blocked = 0;
  for (const j of ISLE.jobs) {
    if (j.state !== 0 || (j.type !== 'house' && j.type !== 'road')) continue;
    if (j.type === 'house' && laneDone(j)) continue;
    if (j.paid) continue;
    needLogs += Math.max(0, (j.cost.logs || 0) - ISLE.res.logs);
    needStone += Math.max(0, (j.cost.stone || 0) - ISLE.res.stone);
    if (++blocked >= 3) break;
  }
  const used = new Set();
  for (const j of ISLE.jobs) if (j.type === 'chop' && j.state !== 2) for (const ti of j.trees) used.add(ti);
  const pendingChop = ISLE.jobs.filter(j => j.type === 'chop' && j.state !== 2).length;      // in flight or waiting
  const pendingQuarry = ISLE.jobs.filter(j => j.type === 'quarry' && j.state !== 2).length;
  const makeChop = () => {
    if (pendingChop >= 3) return null;
    const cand = [];
    for (let i = 0; i < TREES.length; i++) { const tr = TREES[i]; if (tr.state !== 0 || used.has(i)) continue; cand.push([i, Math.hypot(tr.x - n.pos.x, tr.y - n.pos.y)]); }
    if (!cand.length) return null;
    cand.sort((a, b) => a[1] - b[1]);
    const trees = cand.slice(0, Math.min(3, cand.length)).map(c => c[0]);
    const job = { type: 'chop', trees, cur: 0, curP: 0, dur: GATHER_PER_TREE, state: 0, progress: 0, worker: null };
    ISLE.jobs.push(job); return job;
  };
  const makeQuarry = () => {
    if (pendingQuarry >= 2 || !QUARRIES.length) return null;
    let qi = 0, qd = 1e9;
    for (const q of QUARRIES) { const d = Math.hypot(q.spot.x - n.pos.x, q.spot.y - n.pos.y); if (d < qd) { qd = d; qi = q.idx; } }
    const job = { type: 'quarry', q: qi, dur: QUARRY_TIME, state: 0, progress: 0, worker: null };
    ISLE.jobs.push(job); return job;
  };
  if (needStone > 0 && pendingQuarry < 2) return makeQuarry() || makeChop();
  if (needLogs > 0 && pendingChop < 3) return makeChop() || makeQuarry();
  if (needStone > 0 && pendingQuarry < 2) return makeQuarry();
  if (needLogs > 0 && pendingChop < 3) return makeChop();
  return null;
}

function claimJobs(sun) {
  if (sun < 0.45) return;                       // nobody starts new work after dark
  for (const n of ISLE.neurons) {
    if (!n.lotRef || n.job != null || n.stage !== 'adult' || n.state !== 'wander') continue;
    if (n.idx % 1 !== 0) continue;
    // nearest claimable job among the next handful in the queue (short walks, local work)
    let job = null, bestD = 1e9, seen = 0;
    for (const j of ISLE.jobs) {
      if (j.state !== 0) continue;
      if (j.type === 'house' || j.type === 'road') { if (!jobClaimable(j)) continue; }
      const s = jobSite(j), d = Math.hypot(s.x - n.pos.x, s.y - n.pos.y);
      if (d < bestD) { bestD = d; job = j; }
      if (++seen >= 8) break;
    }
    if (!job) job = makeGatherJob(n);
    if (!job) { n.wait = 0.8; continue; }
    startJob(n, job);
  }
}

/* ================================================================
   WORK TICK
================================================================ */
function ensureJobSpec(j) {
  if (j.type !== 'house' || j.o) return;
  const res = j.resident, lot = lots[j.lot];
  res.lot = lot.idx; res.lotRef = lot;
  const o = houseSpecFor(res);
  if (!o) return;
  j.o = o;
  const crop = houseCrop(o);
  const base = new Uint8Array(crop.bw * crop.bh);
  for (let yy = 0; yy < crop.bh; yy++) { const ro = (crop.y0 + yy) * W + crop.x0, co = yy * crop.bw; for (let xx = 0; xx < crop.bw; xx++) base[co + xx] = art[ro + xx]; }
  j.crop = crop; j.base = base;
}
function releaseJob(n) {
  const j = n.job; if (!j) return;
  j.state = 0; j.worker = null; n.job = null;
}
function completeJob(j, n) {
  n.job = null; n.state = 'wander'; n.wait = 0.15; n.moving = false; n.target = null; n.path = null;
  j.state = 2; j.progress = 1; j.worker = null;
  if (j.type === 'road') {
    const lane = lanes[j.lane];
    for (let i = j.paved || 0; i < lane.tiles.length; i++) paveTile(lane.tiles[i][0], lane.tiles[i][1]);
    j.paved = lane.tiles.length; lane.built = true;
    if (typeof isleBuilt === 'function') isleBuilt(n, j, n);
  } else if (j.type === 'house') {
    const lot = lots[j.lot], res = j.resident;
    ensureJobSpec(j);
    if (res.idx == null) {
      // a brand-new neighbour arrives in the finished house — as a baby
      res.job = null; res.age = 0; res.stage = 'baby';
      addResidentNeuron(res, lot.idx, true);
      const h = homeSpot(res); res.pos = { x: h.x, y: h.y }; res.wait = 0.3;
    } else {
      const o = j.o || houseSpecFor(res);
      if (o) { res.house = o; stampCrop(houseCrop(o)); commitFx(o.fx); addStreetLantern(res); }
      res.building = false;
    }
    j.o = null; j.crop = null; j.base = null;
    if (typeof isleBuilt === 'function') isleBuilt(res, j, n);
  } else {
    if (typeof isleBuilt === 'function') isleBuilt(n, j, n);
  }
  saveIsle();
}

function workTick(n, j, dt, t) {
  n.moving = false;
  if (j.type === 'house' || j.type === 'road') {
    if (j.type === 'house') ensureJobSpec(j);
    j.progress += dt / j.dur;
    if (j.type === 'road') {
      const lane = lanes[j.lane], total = lane.tiles.length;
      const want = Math.floor(j.progress * total + 1e-6);
      while (j.paved < want && j.paved < total) { const tl = lane.tiles[j.paved]; paveTile(tl[0], tl[1]); j.paved++; }
    }
    if (j.progress >= 1) completeJob(j, n);
  } else if (j.type === 'chop') {
    const ti = j.trees[Math.min(j.cur || 0, j.trees.length - 1)], tree = TREES[ti];
    if (!tree || tree.state === 1) {
      // already gone: move on
      j.curP = 0; j.cur = (j.cur || 0) + 1;
      if (j.cur >= j.trees.length) { completeJob(j, n); return; }
      n.state = 'toJob'; const s = treeStand(j.trees[j.cur]); setNeuronTarget(n, s.x, s.y); return;
    }
    tree.shake = 0.14;
    j.curP = (j.curP || 0) + dt / j.dur;
    j.progress = ((j.cur || 0) + Math.min(1, j.curP)) / j.trees.length;
    if (j.curP >= 1) {
      tree.state = 1; tree.chopping = false;
      ISLE.res.logs += tree.wood;
      j.curP = 0; j.cur = (j.cur || 0) + 1;
      if (j.cur >= j.trees.length) { completeJob(j, n); }
      else { n.state = 'toJob'; const s = treeStand(j.trees[j.cur]); setNeuronTarget(n, s.x, s.y); }
    }
  } else if (j.type === 'quarry') {
    j.progress += dt / j.dur;
    if (j.progress >= 1) { ISLE.res.stone += QUARRY_YIELD; completeJob(j, n); }
  }
}

/* ================================================================
   THE SIMULATION STEP
================================================================ */
function pickWanderTarget(n, t) {
  const lot = n.lotRef; if (!lot) return null;
  const a = hash2(n.idx * 17 + Math.floor(t * 1.7), 5), b = hash2(n.idx * 31 + Math.floor(t * 1.3), 9);
  if (n.stage === 'baby') { const h = homeSpot(n); return { x: h.x + (a - 0.5) * 18, y: h.y + (b - 0.5) * 8 }; }
  if (n.stage === 'child' ? a < 0.3 : a < 0.36) {
    const ang = b * 6.283, r = 4 + a * 26;
    return { x: PLAZA.x + Math.cos(ang) * r * 1.6, y: PLAZA.y + Math.sin(ang) * r * 0.8 };
  }
  if (a < 0.72) {
    const others = ISLE.neurons.filter(m => m !== n && m.lotRef && m.lotRef.road);
    if (others.length) { const m = others[Math.floor(b * others.length) % others.length]; return { x: m.lotRef.road.x + (a - 0.55) * 10, y: m.lotRef.road.y + 4 }; }
  }
  const h = homeSpot(n);
  return { x: h.x + (a - 0.6) * 16, y: h.y + (b - 0.5) * 6 };
}

function neighbourDensity(n, placed) {
  let s = 0; const a = n.lotRef; if (!a) return 0;
  for (const m of placed) {
    if (m === n || !m.lotRef) continue;
    const d = Math.hypot(m.lotRef.cx - a.cx, m.lotRef.cy - a.cy);
    if (d < 130) s += 1 - d / 130;
  }
  return clamp(s / 3, 0, 1);
}
function neuronEvaluate(n, t, mood, placed) {
  const a = n.lotRef;
  const near = a ? neighbourDensity(n, placed) : 0.2;
  const coast = a ? clamp(1 - a.water / 170, 0, 1) : 0.3;
  const hill = a ? (a.hill ? 1 : 0.12) : 0.2;
  const rhythm = Math.sin(t * n.tempo + n.phase);
  const x = n.lastX;
  x[0] = 1; x[1] = near; x[2] = coast; x[3] = hill; x[4] = mood; x[5] = rhythm;
  let s = 0; for (let i = 0; i < 6; i++) s += x[i] * n.w[i];
  n.out = Math.tanh(s * 1.15);
  n.act = (n.out + 1) / 2;
}

function updateNeurons(t, dt) {
  if (!ISLE) return;
  // clock
  ISLE.clock += dt;
  if (ISLE.clock >= DAY_LEN) {
    ISLE.clock -= DAY_LEN; ISLE.day++;
    if (typeof isleNewDay === 'function') isleNewDay(ISLE.day);
  }
  const sun = sunAt(ISLE.clock), workTime = sun > 0.45, sleepTime = sun < 0.3;
  ISLE.sun = sun; ISLE.workTime = workTime; ISLE.sleepTime = sleepTime;

  const placed = ISLE.neurons.slice();
  let mood = 0; for (const n of placed) mood += n.out; mood = placed.length ? mood / placed.length : 0;
  for (const n of placed) neuronEvaluate(n, t, mood, placed);

  for (const n of placed) {
    n.histT += dt;
    if (n.histT > 0.28) { n.histT = 0; n.hist[n.histPos] = n.act; n.histPos = (n.histPos + 1) % n.hist.length; }
    // growing up: baby -> child -> adult
    if (n.age < 9) {
      n.age += dt / DAY_LEN;
      const st = stageOf(n.age);
      if (st !== n.stage) {
        const was = n.stage; n.stage = st;
        if (st === 'adult' && typeof isleGrewUp === 'function') isleGrewUp(n);
        if (n.state === 'home' && st !== 'adult') { /* stays home */ }
      }
    }
    if (!n.pos) continue;

    // night: everyone walks home and sleeps
    if (sleepTime && n.state !== 'home' && n.state !== 'toHome') {
      if (n.job) releaseJob(n);
      n.state = 'toHome'; const h = homeSpot(n); setNeuronTarget(n, h.x, h.y);
    } else if (n.state === 'home' && sun > 0.4) {
      n.state = 'wander'; n.path = null; n.target = null; n.wait = 0.2 + hash2(n.idx, 5) * 1.4;
    }
    if (n.state === 'home') { n.moving = false; continue; }
    if (n.state === 'toHome') {
      const sp = n.stage === 'baby' ? 11 : n.stage === 'child' ? 15 : WORKER_WALK;
      if (stepNeuron(n, dt, sp)) { n.state = 'home'; n.moving = false; }
      continue;
    }
    if (n.job && n.stage === 'adult') {
      const j = n.job;
      if (n.state === 'toJob') {
        if (stepNeuron(n, dt, WORKER_WALK)) { n.state = 'work'; n.moving = false; }
      } else if (n.state === 'work') {
        workTick(n, j, dt, t);
      }
      continue;
    }
    // wander (children, babies, and adults when no work is running)
    if (n.stage === 'adult' && workTime) { if (n.state !== 'wander') n.state = 'wander'; continue; }   // claimJobs will pick them up
    if (n.target) {
      const sp = n.stage === 'baby' ? 9 : n.stage === 'child' ? 13 : 13;
      if (stepNeuron(n, dt, sp)) { n.target = null; n.moving = false; n.wait = 0.6 + hash2(n.idx * 13 + Math.floor(t * 3.1), 7) * 2.8; }
    } else {
      n.wait -= dt;
      if (n.wait <= 0) { const tg = pickWanderTarget(n, t); if (tg) setNeuronTarget(n, tg.x, tg.y); else n.wait = 1; }
    }
  }
  claimJobs(sun);
  // decay tree shakes
  ISLE.shakeT = (ISLE.shakeT || 0) + dt;
  updateCritters(dt, t);
}

/* ================================================================
   RESIDENTS, HOUSES & MATERIALS
================================================================ */
function pickLot(n, homeBias) {
  const placed = ISLE.neurons.filter(m => m !== n && m.lotRef);
  let best = -1, bestScore = -1e9;
  for (const lot of lots) {
    if (!lotAvailable(lot)) continue;
    let near = 0;
    for (const m of placed) { const d = Math.hypot(m.lotRef.cx - lot.cx, m.lotRef.cy - lot.cy); if (d < 120) near += 1 - d / 120; }
    near = clamp(near / 3, 0, 1);
    const coast = clamp(1 - lot.water / 170, 0, 1);
    const plaza = clamp(1 - lot.distPlaza / 360, 0, 1);
    const hill = lot.hill ? 1 : 0;
    const noise = hash2(lot.idx * 7 + 3, (n.seed & 1023) + 11) - 0.5;
    let score = 0.42 * n.w[0] * plaza + 0.95 * n.w[1] * near + 0.85 * n.w[2] * coast + 0.72 * n.w[3] * hill + noise * 0.6;
    if (homeBias) score += homeBias * clamp(1 - Math.hypot(lot.cx - 384, lot.cy - 178) / 220, 0, 1);
    if (score > bestScore) { bestScore = score; best = lot.idx; }
  }
  return best;
}

function houseSpecFor(n) {
  const lot = n.lotRef;
  const r = mulberry32((n.seed ^ 0x9e3779b9) >>> 0);
  const bold = n.bold;
  const r0 = r(), r1 = r(), r2 = r(), r3 = r(), r4 = r();
  const big = lot.w * lot.d >= 2;
  let h = Math.round(7.5 + bold * 5 + r0 * 2 + (lot.hill ? 1.2 : 0) + (big ? 0.8 : 0));
  h = clamp(h, 7, 16);
  let roof;
  if (bold > 0.62) roof = r1 < 0.55 ? 'flat' : (r1 < 0.8 ? 'y' : 'x');
  else roof = r1 < 0.42 ? 'x' : (r1 < 0.8 ? 'y' : 'flat');
  if (roof === 'flat' && !big && h < 10) roof = 'x';
  const rh = roof === 'flat' ? 0 : Math.round(5 + r2 * 2.2 + bold * 1.6);
  const o = {
    gx: lot.gx, gy: lot.gy, w: lot.w, d: lot.d, h, rh, roof,
    chimney: r3 < 0.58, lit: 0.72, col: n.col, seed: (n.seed & 0xffff) + 1,
    decor: r4,                       // little random yard ornament: 0 none, 1 bush, 2 barrel, 3 signpost
    defer: true, fx: newFx(), force: true,
  };
  const spec = specHouse(o);
  if (!spec) return null;
  const hearth = mkLight(lot.cx, lot.cy - Math.min(9, h * 0.55), 21 + bold * 7, 0.8, { kind: 'hearth', col: n.col, flick: 0.35, boost: true, who: n });
  spec.fx.lights.push(hearth);
  for (const l of spec.fx.lights) if (!l.who) l.who = n;
  return spec;
}

function addStreetLantern(n) {
  const lot = n.lotRef; if (!lot || !lot.road) return;
  const side = (lot.idx % 2) ? 7 : -7;
  const x = Math.round(lot.road.x + side), y = Math.round(lot.road.y + 5);
  for (const sp of lanternSpots) if (Math.hypot(sp.x - x, sp.y - y) < 46) return;
  lanternSpots.push({ x, y });
  stampLantern(x, y, 13, { r: 13.5, inten: 0.86 });
}

function addResidentNeuron(n, lotIdx, built) {
  const lr = lots[lotIdx]; if (!lr) return null;
  n.idx = ISLE.neurons.length; ISLE.neurons.push(n);
  lr.taken = true; n.lot = lotIdx; n.lotRef = lr;
  if (built) {
    const o = houseSpecFor(n);
    if (o) { n.house = o; stampCrop(houseCrop(o)); commitFx(o.fx); addStreetLantern(n); }
    n.building = false;
  } else n.building = true;
  const h = homeSpot(n);
  n.pos = { x: h.x, y: h.y };
  if (!walkable(n.pos.x, n.pos.y)) n.pos = { x: lr.road ? lr.road.x : lr.cx, y: lr.road ? lr.road.y + 2 : lr.cy };
  n.state = 'wander'; n.job = null; n.target = null; n.path = null; n.wait = 0.3 + hash2(n.idx, 3) * 0.9; n.moving = false;
  return n;
}

function hueForIndex(i) { return (24 + i * GOLDEN) % 360; }

/* fresh island: You + six adult neighbours, materials in the yard, everything else queued */
function seedFreshIsle() {
  ISLE = newIsleState();
  const you = makeNeuron('You', hueForIndex(ISLE.nextHue++), 7331, 1);
  const li = pickLot(you, 1.6); if (li >= 0) addResidentNeuron(you, li, true);
  for (let i = 0; i < NPC_NAMES.length; i++) {
    const n = makeNeuron(NPC_NAMES[i], hueForIndex(ISLE.nextHue++), 9001 + i * 733, 1);
    const l2 = pickLot(n, 1.05);
    if (l2 >= 0) addResidentNeuron(n, l2, true);
  }
  planJobs();
  ISLE.critters = null;
  saveIsle();
}

/* ================================================================
   SAVE / LOAD
================================================================ */
function saveIsle() {
  if (!ISLE || !islePersist) return;
  try {
    const data = {
      v: 4, day: ISLE.day, clock: +ISLE.clock.toFixed(2), res: { logs: ISLE.res.logs, stone: ISLE.res.stone },
      worldSeed: ISLE.worldSeed, nextHue: ISLE.nextHue, nextAutoName: ISLE.nextAutoName,
      lanesBuilt: lanes.filter(l => l.built).map(l => l.idx),
      chopped: TREES.map((tr, i) => tr.state === 1 ? i : -1).filter(i => i >= 0),
      neurons: ISLE.neurons.map(n => ({
        name: n.name, hue: n.hue, seed: n.seed, joinedDay: n.joinedDay, lot: n.lot, built: !n.building, age: +n.age.toFixed(3),
        x: Math.round(n.pos ? n.pos.x : 0), y: Math.round(n.pos ? n.pos.y : 0), dir: n.dir,
        job: n.job ? ISLE.jobs.indexOf(n.job) : -1, st: n.state,
      })),
      jobs: ISLE.jobs.map(j => j.type === 'house'
        ? { t: 'house', ref: j.lot, dur: +j.dur.toFixed(2), s: j.state, p: +(j.progress || 0).toFixed(3), by: j.byPlayer ? 1 : 0, paid: j.paid ? 1 : 0, cost: [j.cost.logs, j.cost.stone], r: [j.resident.name, j.resident.hue, j.resident.seed, j.resident.joinedDay] }
        : j.type === 'road'
          ? { t: 'road', ref: j.lane, dur: +j.dur.toFixed(2), s: j.state, p: +(j.progress || 0).toFixed(3), paid: j.paid ? 1 : 0, paved: j.paved || 0 }
          : j.type === 'chop'
            ? { t: 'chop', trees: j.trees, cur: j.cur || 0, curP: +(j.curP || 0).toFixed(3), dur: j.dur, s: j.state, p: +(j.progress || 0).toFixed(3) }
            : { t: 'quarry', q: j.q, dur: j.dur, s: j.state, p: +(j.progress || 0).toFixed(3) }),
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
    if (!data || data.v !== 4 || !Array.isArray(data.jobs) || !Array.isArray(data.neurons)) return false;
    ISLE = newIsleState();
    ISLE.day = (+data.day || 1) + 1;                 // opening the world again = a new day
    ISLE.clock = +data.clock || DAY_LEN * 0.26;
    ISLE.res = { logs: (data.res && +data.res.logs) || 0, stone: (data.res && +data.res.stone) || 0 };
    ISLE.worldSeed = (+data.worldSeed) || 12345;
    ISLE.nextHue = +data.nextHue || 0; ISLE.nextAutoName = +data.nextAutoName || 0;
    for (const k of data.lanesBuilt || []) { const lane = lanes[k]; if (!lane) continue; for (const [gx, gy] of lane.tiles) paveTile(gx, gy); lane.built = true; }
    for (const i of data.chopped || []) if (TREES[i]) TREES[i].state = 1;
    ISLE.jobs = data.jobs.map(sj => {
      if (sj.t === 'road') return { type: 'road', lane: sj.ref, dur: sj.dur, cost: { logs: 0, stone: roadStoneCost(lanes[sj.ref]) }, paid: !!sj.paid, state: sj.s, progress: sj.p || 0, worker: null, paved: sj.paved || 0, byPlayer: false };
      if (sj.t === 'chop') return { type: 'chop', trees: sj.trees || [], cur: sj.cur || 0, curP: sj.curP || 0, dur: sj.dur, state: sj.s, progress: sj.p || 0, worker: null };
      if (sj.t === 'quarry') return { type: 'quarry', q: sj.q || 0, dur: sj.dur, state: sj.s, progress: sj.p || 0, worker: null };
      const r0 = Array.isArray(sj.r) ? sj.r : ['?', 0, 1, 1];
      const resident = makeNeuron(r0[0], +r0[1] || 0, +r0[2] || 1, +r0[3] || 1);
      const cost = Array.isArray(sj.cost) ? { logs: sj.cost[0], stone: sj.cost[1] } : { logs: 10, stone: 2 };
      return { type: 'house', lot: sj.ref, dur: sj.dur, cost, paid: !!sj.paid, state: sj.s, progress: sj.p || 0, worker: null, resident, byPlayer: !!sj.by, o: null, crop: null, base: null };
    });
    for (const sn of data.neurons) {
      const lot = lots[sn.lot | 0];
      if (!lot) continue;
      const n = makeNeuron(String(sn.name).slice(0, 16), +sn.hue || 0, +sn.seed || 1, +sn.joinedDay || 1);
      n.age = sn.age == null ? 5 : +sn.age; n.stage = stageOf(n.age);
      addResidentNeuron(n, lot.idx, !!sn.built);
      n.pos = { x: +sn.x || n.pos.x, y: +sn.y || n.pos.y };
      n.dir = sn.dir === -1 ? -1 : 1;
      n.job = (sn.job >= 0 && ISLE.jobs[sn.job]) ? ISLE.jobs[sn.job] : null;
      n.state = n.job ? (sn.st === 'work' ? 'work' : 'toJob') : (sn.st === 'home' || sn.st === 'toHome') ? sn.st : 'wander';
      n.target = null; n.path = null;
    }
    if (!ISLE.neurons.length) return false;
    // wire workers to their jobs; self-claimed (hand-added) houses keep their owner as resident
    for (const n of ISLE.neurons) {
      const j = n.job; if (!j) continue;
      j.worker = n.idx; j.state = 1;
      if (n.state === 'toJob' || n.state === 'toHome') { const s = n.state === 'toJob' ? jobSite(j) : homeSpot(n); setNeuronTarget(n, s.x, s.y); }
    }
    for (const n of ISLE.neurons) {
      const j = n.job;
      if (j && j.type === 'house' && j.resident && j.resident.name === n.name && j.resident.seed === n.seed) j.resident = n;
    }
    ISLE.sun = sunAt(ISLE.clock); ISLE.workTime = ISLE.sun > 0.45; ISLE.sleepTime = ISLE.sun < 0.3;
    return true;
  } catch (e) { console.warn('could not load the island save', e); ISLE = null; return false; }
}

/* suggested name for a hand-added newcomer */
function suggestName() {
  const used = new Set(ISLE.neurons.map(n => n.name.toLowerCase()));
  for (const nm of NEW_NAMES) if (!used.has(nm.toLowerCase())) return nm;
  for (let i = 0; i < 400; i++) { const nm = autoName(i + 200); if (!used.has(nm.toLowerCase())) return nm; }
  return 'Neuron ' + (ISLE.neurons.length + 1);
}

/* a person moves in (clicked plot, or wherever their neuron decides with N).
   Their pending house job becomes their own and jumps to the front of the queue:
   they walk onto the plot and build it themselves, with the build timer on show. */
function addNewcomer(name, lotIdx) {
  let lot = null;
  if (lotIdx != null) { lot = lots[lotIdx]; if (!lot || !lotAvailable(lot)) return null; }
  const i = ISLE.neurons.length;
  const n = makeNeuron((name || suggestName()).slice(0, 16), hueForIndex(ISLE.nextHue++), ((Math.random() * 0x7fffffff) | 0) ^ (i * 2654435761), ISLE.day);
  n.age = 5; n.stage = 'adult';
  if (!lot) { const li = pickLot(n, 0); if (li == null || li < 0) return null; lot = lots[li]; }
  const j = ISLE.jobs.find(jj => jj.type === 'house' && jj.lot === lot.idx);
  if (!j) return null;
  j.resident = n; j.byPlayer = true; j.o = null; j.crop = null; j.base = null;
  ISLE.jobs.splice(ISLE.jobs.indexOf(j), 1); ISLE.jobs.unshift(j);
  n.idx = ISLE.neurons.length; ISLE.neurons.push(n);
  lot.taken = true; n.lot = lot.idx; n.lotRef = lot; n.building = true;
  n.job = null;
  const h = homeSpot(n);
  n.pos = { x: h.x, y: h.y }; if (!walkable(n.pos.x, n.pos.y)) n.pos = { x: lot.cx, y: lot.cy + 2 };
  n.state = 'wander'; n.wait = 0.1;
  // they take their own job right away if the materials are in (otherwise they go gathering first, like everyone)
  if (jobClaimable(j)) startJob(n, j);
  else { const g = makeGatherJob(n); if (g) startJob(n, g); }
  saveIsle();
  return n;
}

/* a neuron's one-line temperament, for the mind card */
function temperament(n) {
  const tags = [];
  if (n.w[0] > 0.45) tags.push('bold builder'); else if (n.w[0] < -0.35) tags.push('quiet sort');
  if (n.w[1] > 0.4) tags.push('social'); else if (n.w[1] < -0.4) tags.push('loner');
  if (n.w[2] > 0.45) tags.push('coastal'); else if (n.w[3] > 0.45) tags.push('hill-goer');
  if (n.wild > 0.55) tags.push('restless');
  return tags.length ? tags.join(', ') : 'even-tempered';
}

/* ================================================================
   CRITTERS: dogs, hens, sheep, gulls
================================================================ */
function initCritters() {
  const r = mulberry32(((ISLE.worldSeed || 12345) ^ 0x5bd1e995) >>> 0);
  const list = [];
  const spotNear = (x, y, jitter) => { for (let i = 0; i < 40; i++) { const px = Math.round(x + (r() - 0.5) * jitter), py = Math.round(y + (r() - 0.5) * jitter * 0.6); if (walkable(px, py)) return { x: px, y: py }; } return { x: Math.round(x), y: Math.round(y) }; };
  const add = (kind, h, rad, spd, t) => list.push({ kind, home: h, x: h.x, y: h.y, dir: 1, r: rad, spd, wait: r() * 2, target: null, phase: r() * 6.28, moving: false, walkT: 0, asleep: false, t: t || 0 });
  for (let i = 0; i < 3; i++) add('dog', spotNear(PLAZA.x + (r() - 0.5) * 90, PLAZA.y + (r() - 0.5) * 30, 26), 52, 24);
  for (let i = 0; i < 4; i++) add('hen', spotNear(PLAZA.x + 34 + (r() - 0.5) * 50, PLAZA.y + 22 + (r() - 0.5) * 20, 20), 28, 13);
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
