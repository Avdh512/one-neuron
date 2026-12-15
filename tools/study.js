/* Six Embers — instrumented study.
   node tools/study.js [runsPerPolicy]
   Plays the real simulation N times per policy, records per-night and per-tick
   telemetry, and writes docs/study.json + docs/*.svg. */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..');
for (const f of ['js/util.js', 'js/neuron.js', 'js/sim.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const SIX = globalThis.SIX;
const C = SIX.CONFIG;
const U = SIX.util;

const RUNS = parseInt(process.argv[2] || '100', 10);
const POLICIES = ['idle', 'flare', 'ritual', 'adaptive'];

/* ---------- policies ---------- */
function think(w, policy, act) {
  const alive = w.villagers.filter(v => !v.gone);
  const zeal = alive.filter(v => v.trust > C.prayAbove);
  const doubt = alive.filter(v => v.trust < C.shunBelow);
  const tending = alive.filter(v => v.trust >= C.shunBelow && v.trust <= C.prayAbove);
  const hungry = alive.filter(v => v.satiety < 40);
  const fuel = w.fuel;

  if (policy === 'idle') return null;
  if (policy === 'flare') {
    if (w.embers >= 2) return act('flare');
    return null;
  }
  if (policy === 'ritual') {
    if (w.omen && w.omen.active) return null;
    if (w.embers >= 3) return act('omen');
    if (w.embers >= 2) return act('flare');
    return null;
  }
  /* adaptive: keep the band, buy time, never spam belief */
  if (fuel < 30 && w.embers >= 1 && tending.length) return act('kindling', tending[0].id);
  if (zeal.length >= 2 && doubt.length >= 1 && w.embers >= 3) return act('testimony', doubt[0].id);
  if (zeal.length >= 2 && w.embers >= 3) return act('ash', zeal[0].id);
  if (hungry.length >= 3 && w.embers >= 2) return act('warmth');
  if (doubt.length >= 2 && zeal.length === 0 && w.embers >= 2) return act('flare');
  if (tending.length >= 3 && doubt.length === 0 && (!w.omen || !w.omen.active) && w.embers >= 3) return act('omen');
  if (fuel < 24 && w.embers >= 1 && alive.length) return act('kindling', alive[0].id);
  return null;
}

/* ---------- one run ---------- */
function run(seed, policy) {
  const w = SIX.createWorld({ seed });
  const rec = {
    seed, policy, win: false, nights: 0, reason: '',
    endMean: 0, alive: 6, feeds: 0, embersSpent: 0,
    acts: {}, omensKept: 0, omensBroken: 0,
    fuelLowSeconds: 0, bandTime: { doubt: 0, tend: 0, zeal: 0 },
    villagerTime: 0, deaths: [], nightsData: [], minFuel: 100
  };
  const dt = 0.05;
  const seen = { feeds: 0 };
  let last = -99, guard = 0;

  function act(key, id) {
    const res = SIX.doAct(w, key, id);
    if (res.ok) {
      rec.acts[key] = (rec.acts[key] || 0) + 1;
      rec.embersSpent += C.acts[key].cost;
    }
    return res;
  }

  while (w.phase !== 'over' && guard++ < 40000) {
    SIX.updateWorld(w, dt);
    if (w.phase === 'night') {
      /* telemetry every tick */
      for (const v of w.villagers) {
        if (v.gone) continue;
        rec.villagerTime += dt;
        if (v.trust > C.prayAbove) rec.bandTime.zeal += dt;
        else if (v.trust < C.shunBelow) rec.bandTime.doubt += dt;
        else rec.bandTime.tend += dt;
      }
      if (w.fuel < 20) rec.fuelLowSeconds += dt;
      if (w.fuel < rec.minFuel) rec.minFuel = w.fuel;

      if (w.time - last > 2.5) {
        last = w.time;
        think(w, policy, act);
      }
    }
    if (w.phase === 'dawn') {
      let zeal = 0, doubt = 0, tend = 0;
      for (const v of w.villagers) {
        if (v.gone) continue;
        if (v.trust > C.prayAbove) zeal++;
        else if (v.trust < C.shunBelow) doubt++;
        else tend++;
      }
      rec.nightsData.push({
        night: w.night,
        mean: +w.dawn.mean.toFixed(3),
        inBand: w.dawn.inBand,
        zeal, doubt, tend,
        fuel: w.dawn.fuel,
        weather: w.weather.type,
        feeds: w.stats.feeds - seen.feeds
      });
      seen.feeds = w.stats.feeds;
      SIX.nextNight(w);
      if (w.phase === 'over') break;
    }
  }

  rec.win = !!(w.over && w.over.win);
  rec.nights = w.over ? (w.over.win ? C.nights : w.night) : w.night;
  rec.reason = w.over ? w.over.reason : 'timeout';
  rec.endMean = SIX.meanTrust(w);
  rec.alive = w.villagers.filter(v => !v.gone).length;
  rec.feeds = w.stats.feeds;
  rec.omensKept = w.stats.omensKept;
  rec.omensBroken = w.stats.omensBroken;
  rec.deaths = w.villagers.filter(v => v.gone).map(v => v.name);

  const total = rec.villagerTime || 1;
  rec.bandShare = {
    doubt: rec.bandTime.doubt / total,
    tend: rec.bandTime.tend / total,
    zeal: rec.bandTime.zeal / total
  };
  delete rec.bandTime;
  return rec;
}

/* ---------- aggregate ---------- */
function wilson(k, n) {
  if (!n) return [0, 0, 0];
  const p = k / n, z = 1.96;
  const den = 1 + z * z / n;
  const c = p + z * z / (2 * n);
  const s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [Math.max(0, (c - s) / den), p, Math.min(1, (c + s) / den)];
}
function mean(a) { return a.reduce((s, x) => s + x, 0) / (a.length || 1); }
function sd(a) {
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length || 1));
}
function median(a) {
  const b = a.slice().sort((x, y) => x - y);
  return b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2;
}

const all = {};
const summary = {};
for (const policy of POLICIES) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(run(1000 + i * 7919, policy));
  all[policy] = runs;
  const wins = runs.filter(r => r.win).length;
  const ci = wilson(wins, runs.length);
  const nights = runs.map(r => r.nights);
  summary[policy] = {
    n: runs.length,
    wins,
    winRate: wins / runs.length,
    ci: [ci[0], ci[2]],
    meanNights: mean(nights),
    sdNights: sd(nights),
    medianNights: median(nights),
    meanEndTrust: mean(runs.map(r => r.endMean)),
    alive: mean(runs.map(r => r.alive)),
    feeds: mean(runs.map(r => r.feeds)),
    embersSpent: mean(runs.map(r => r.embersSpent)),
    fuelLow: mean(runs.map(r => r.fuelLowSeconds)),
    band: {
      doubt: mean(runs.map(r => r.bandShare.doubt)),
      tend: mean(runs.map(r => r.bandShare.tend)),
      zeal: mean(runs.map(r => r.bandShare.zeal))
    },
    omens: {
      kept: runs.reduce((s, r) => s + r.omensKept, 0),
      broken: runs.reduce((s, r) => s + r.omensBroken, 0)
    },
    reasons: runs.reduce((acc, r) => { acc[r.reason] = (acc[r.reason] || 0) + 1; return acc; }, {}),
    survival: Array.from({ length: C.nights }, (_, n) =>
      runs.filter(r => r.nights > n).length / runs.length
    ),
    deathNight: runs.filter(r => !r.win).map(r => r.nights)
  };
}

/* weather effect for the adaptive policy */
const weather = {};
for (const r of all.adaptive) {
  for (const nd of r.nightsData) {
    const key = nd.weather;
    weather[key] = weather[key] || { nights: 0, fuel: 0, feeds: 0, mean: 0 };
    weather[key].nights++;
    weather[key].fuel += nd.fuel;
    weather[key].feeds += nd.feeds;
    weather[key].mean += nd.mean;
  }
}
for (const k in weather) {
  const o = weather[k];
  o.fuel /= o.nights;
  o.feeds /= o.nights;
  o.mean /= o.nights;
}

/* zeal vs death: split adaptive nights by zeal count at dawn */
const zealBuckets = { '0': { nights: 0, died: 0 }, '1': { nights: 0, died: 0 }, '2+': { nights: 0, died: 0 } };
for (const r of all.adaptive) {
  for (let i = 0; i < r.nightsData.length; i++) {
    const nd = r.nightsData[i];
    const key = nd.zeal === 0 ? '0' : nd.zeal === 1 ? '1' : '2+';
    zealBuckets[key].nights++;
    if (i === r.nightsData.length - 1 && !r.win) zealBuckets[key].died++;
  }
}

const out = {
  meta: {
    runs: RUNS, policies: POLICIES, nights: C.nights, nightLength: C.nightLength,
    seedBase: 1000, seedStep: 7919, generated: new Date().toISOString(),
    config: {
      drainBase: C.drainBase, drainPerNight: C.drainPerNight, feedGain: C.feedGain,
      lr: C.lr, band: [C.shunBelow, C.prayAbove], emberStart: C.emberStart
    }
  },
  summary, weather, zealBuckets, runs: all
};

fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs/study.json'), JSON.stringify(out, null, 1));

/* ---------- charts ---------- */
const PAL = { bg: '#0b0912', panel: '#151125', line: '#322b48', bone: '#d8d0bc', dim: '#8d85a4',
  fire: '#ffab4a', cyan: '#7fe6d8', doubt: '#6f86b8', zeal: '#e8dfc8', tend: '#ffab4a', bad: '#e0837a' };

function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
function svgOpen(w, h, title) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(title)}">` +
    `<rect width="${w}" height="${h}" fill="${PAL.bg}"/>` +
    `<text x="18" y="26" fill="${PAL.bone}" font-family="monospace" font-size="13" letter-spacing="1">${esc(title)}</text>`;
}

/* 1. win rate */
{
  const W = 520, H = 250, x0 = 130, x1 = 470, top = 52, rowH = 40;
  let s = svgOpen(W, H, 'WIN RATE BY POLICY  ·  n=100');
  const maxW = x1 - x0;
  POLICIES.forEach((p, i) => {
    const y = top + i * rowH;
    const v = summary[p].winRate;
    const ci = summary[p].ci;
    s += `<text x="18" y="${y + 18}" fill="${PAL.dim}" font-family="monospace" font-size="11">${p.toUpperCase()}</text>`;
    s += `<rect x="${x0}" y="${y + 4}" width="${maxW}" height="18" fill="#1b1528" stroke="${PAL.line}"/>`;
    s += `<rect x="${x0}" y="${y + 4}" width="${Math.round(maxW * v)}" height="18" fill="${p === 'adaptive' ? PAL.fire : p === 'idle' ? PAL.doubt : '#7a6f93'}"/>`;
    s += `<line x1="${x0 + maxW * ci[0]}" y1="${y + 1}" x2="${x0 + maxW * ci[0]}" y2="${y + 25}" stroke="${PAL.bone}" stroke-width="1" opacity="0.5"/>`;
    s += `<line x1="${x0 + maxW * ci[1]}" y1="${y + 1}" x2="${x0 + maxW * ci[1]}" y2="${y + 25}" stroke="${PAL.bone}" stroke-width="1" opacity="0.5"/>`;
    s += `<text x="${x0 + maxW + 8}" y="${y + 18}" fill="${PAL.bone}" font-family="monospace" font-size="12">${(v * 100).toFixed(0)}%</text>`;
    s += `<text x="${x0}" y="${y + 38}" fill="#5d5677" font-family="monospace" font-size="9">mean ${summary[p].meanNights.toFixed(1)} nights · ${summary[p].wins}/${summary[p].n} wins</text>`;
  });
  s += `<text x="18" y="${H - 10}" fill="#5d5677" font-family="monospace" font-size="9">bars: win rate · ticks: 95% Wilson interval · seeds 1000 + 7919k</text>`;
  s += '</svg>';
  fs.writeFileSync(path.join(root, 'docs/winrate.svg'), s);
}

/* 2. survival curve */
{
  const W = 520, H = 250, x0 = 56, x1 = 470, y0 = 60, y1 = 210;
  let s = svgOpen(W, H, 'RUNS STILL ALIVE  ·  start of night');
  for (let n = 1; n <= C.nights; n++) {
    const x = x0 + ((n - 1) / (C.nights - 1)) * (x1 - x0);
    s += `<line x1="${x}" y1="${y0}" x2="${x}" y2="${y1}" stroke="#221c33" stroke-width="1"/>`;
    if (n % 2 === 1) s += `<text x="${x}" y="${y1 + 14}" fill="${PAL.dim}" font-family="monospace" font-size="9" text-anchor="middle">${n}</text>`;
  }
  for (let g = 0; g <= 4; g++) {
    const y = y1 - (g / 4) * (y1 - y0);
    s += `<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="#221c33"/>`;
    s += `<text x="${x0 - 8}" y="${y + 3}" fill="${PAL.dim}" font-family="monospace" font-size="9" text-anchor="end">${g * 25}%</text>`;
  }
  const colors = { idle: PAL.doubt, flare: '#7a6f93', ritual: PAL.cyan, adaptive: PAL.fire };
  POLICIES.forEach(p => {
    const pts = summary[p].survival.map((v, i) => {
      const x = x0 + (i / (C.nights - 1)) * (x1 - x0);
      const y = y1 - v * (y1 - y0);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    s += `<polyline points="${pts}" fill="none" stroke="${colors[p]}" stroke-width="2"/>`;
  });
  let lx = x0;
  POLICIES.forEach(p => {
    s += `<rect x="${lx}" y="${H - 18}" width="8" height="3" fill="${colors[p]}"/>`;
    s += `<text x="${lx + 12}" y="${H - 14}" fill="${PAL.dim}" font-family="monospace" font-size="9">${p}</text>`;
    lx += 92;
  });
  s += '</svg>';
  fs.writeFileSync(path.join(root, 'docs/survival.svg'), s);
}

/* 3. band occupancy */
{
  const W = 520, H = 250, x0 = 130, x1 = 470, top = 56, rowH = 40, barH = 18;
  let s = svgOpen(W, H, 'WHERE THEIR TIME WENT  ·  trust bands');
  POLICIES.forEach((p, i) => {
    const y = top + i * rowH;
    const b = summary[p].band;
    let x = x0;
    s += `<text x="18" y="${y + 13}" fill="${PAL.dim}" font-family="monospace" font-size="11">${p.toUpperCase()}</text>`;
    const parts = [['doubt', b.doubt, PAL.doubt], ['tend', b.tend, PAL.tend], ['zeal', b.zeal, PAL.zeal]];
    for (const [name, v, col] of parts) {
      const w = Math.max(0, Math.round((x1 - x0) * v));
      s += `<rect x="${x}" y="${y}" width="${w}" height="${barH}" fill="${col}" opacity="${name === 'tend' ? 0.95 : 0.85}"/>`;
      if (v > 0.12) s += `<text x="${x + 4}" y="${y + 13}" fill="#171220" font-family="monospace" font-size="9">${(v * 100).toFixed(0)}%</text>`;
      x += w;
    }
    s += `<rect x="${x0}" y="${y}" width="${x1 - x0}" height="${barH}" fill="none" stroke="${PAL.line}"/>`;
  });
  let lx = x0;
  [['doubt', PAL.doubt], ['tending', PAL.tend], ['zeal', PAL.zeal]].forEach(([n, c]) => {
    s += `<rect x="${lx}" y="${H - 18}" width="8" height="3" fill="${c}"/>`;
    s += `<text x="${lx + 12}" y="${H - 14}" fill="${PAL.dim}" font-family="monospace" font-size="9">${n}</text>`;
    lx += 70;
  });
  s += `<text x="${x0}" y="${top - 12}" fill="#5d5677" font-family="monospace" font-size="9">villager-seconds, averaged over 100 runs</text>`;
  s += '</svg>';
  fs.writeFileSync(path.join(root, 'docs/bands.svg'), s);
}

/* 4. weather effect */
{
  const kinds = ['clear', 'wind', 'rain', 'frost'];
  const W = 520, H = 230, x0 = 90, x1 = 470, top = 60, rowH = 38;
  let s = svgOpen(W, H, 'WEATHER  ·  adaptive policy, dawn averages');
  kinds.forEach((k, i) => {
    const d = weather[k] || { nights: 0, fuel: 0, feeds: 0, mean: 0 };
    const y = top + i * rowH;
    s += `<text x="18" y="${y + 14}" fill="${PAL.dim}" font-family="monospace" font-size="11">${k.toUpperCase()}</text>`;
    s += `<rect x="${x0}" y="${y + 2}" width="${x1 - x0}" height="14" fill="#1b1528" stroke="${PAL.line}"/>`;
    s += `<rect x="${x0}" y="${y + 2}" width="${Math.round((x1 - x0) * (d.fuel / 100))}" height="14" fill="${k === 'frost' ? PAL.cyan : k === 'rain' ? PAL.doubt : PAL.fire}" opacity="0.85"/>`;
    s += `<text x="${x0 + (x1 - x0) + 8}" y="${y + 14}" fill="${PAL.bone}" font-family="monospace" font-size="10">${d.fuel.toFixed(0)} fuel</text>`;
    s += `<text x="${x0}" y="${y + 30}" fill="#5d5677" font-family="monospace" font-size="9">${d.nights} nights · ${d.feeds.toFixed(1)} logs · mean trust ${d.mean.toFixed(2)}</text>`;
  });
  s += '</svg>';
  fs.writeFileSync(path.join(root, 'docs/weather.svg'), s);
}

/* ---------- report ---------- */
console.log('\nSIX EMBERS · study · ' + RUNS + ' runs per policy\n');
for (const p of POLICIES) {
  const s = summary[p];
  console.log(
    p.padEnd(9),
    String(s.wins).padStart(3) + '/' + s.n,
    (s.winRate * 100).toFixed(0).padStart(4) + '%',
    ' 95%CI ' + (s.ci[0] * 100).toFixed(0) + '-' + (s.ci[1] * 100).toFixed(0) + '%',
    ' nights ' + s.meanNights.toFixed(1) + '±' + s.sdNights.toFixed(1),
    ' trust ' + s.meanEndTrust.toFixed(2),
    ' band ' + (s.band.tend * 100).toFixed(0) + '/' + (s.band.zeal * 100).toFixed(0) + '/' + (s.band.doubt * 100).toFixed(0),
    ' feeds ' + s.feeds.toFixed(0)
  );
}
console.log('\nweather (adaptive):', Object.keys(weather).map(k => k + ' ' + weather[k].nights + 'n fuel ' + weather[k].fuel.toFixed(0)).join(' · '));
console.log('zeal buckets:', JSON.stringify(zealBuckets));
console.log('\nwrote docs/study.json, docs/winrate.svg, docs/survival.svg, docs/bands.svg, docs/weather.svg\n');
