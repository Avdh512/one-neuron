/* Six Embers — tuning harness. Sweeps economy knobs and starting beliefs.
   node tools/tune.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/util.js', 'js/neuron.js', 'js/sim.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const SIX = globalThis.SIX, C = SIX.CONFIG;

function setStart(v, t) {
  const z = v.neuron.z();
  const want = Math.log(t / (1 - t));
  v.neuron.b += want - z;
  v.trust = v.neuron.forward(v.neuron.x.slice());
}

function think(w, strategy) {
  const alive = w.villagers.filter(v => !v.gone);
  const zeal = alive.filter(v => v.trust > C.prayAbove);
  const doubt = alive.filter(v => v.trust < C.shunBelow);
  const tending = alive.filter(v => v.trust >= C.shunBelow && v.trust <= C.prayAbove);
  const maxT = Math.max(...alive.map(v => v.trust));
  const hungry = alive.filter(v => v.satiety < 38);

  if (strategy === 'idle') return;
  if (strategy === 'careful') {
    if (w.fuel < 34 && w.embers >= 2) return void SIX.doAct(w, 'flare');
    if (hungry.length >= 3 && w.embers >= 2) return void SIX.doAct(w, 'warmth');
    if (zeal.length >= 1 && w.embers >= 3) return void SIX.doAct(w, 'ash', zeal[0].id);
    if (doubt.length >= 2 && maxT < 0.58 && w.embers >= 2) return void SIX.doAct(w, 'flare');
    if (tending.length >= 3 && doubt.length === 0 && (!w.omen || !w.omen.active) && w.embers >= 3) return void SIX.doAct(w, 'omen');
    return;
  }
  /* spam */
  if (w.omen && w.omen.active) return;
  if (w.embers >= 2) SIX.doAct(w, 'flare');
}

function run(seed, strategy, starts) {
  const w = SIX.createWorld({ seed, trust: starts });
  let guard = 0, lastAct = -10;
  while (w.phase === 'night' && guard++ < 300000) {
    SIX.updateWorld(w, 0.1);
    if (w.phase !== 'night') break;
    if (w.time - lastAct > 2.5) { lastAct = w.time; think(w, strategy); }
  }
  let nights = w.night;
  while (w.phase === 'dawn') {
    SIX.nextNight(w);
    if (w.phase === 'over') break;
    if (w.night > C.nights) break;
    guard = 0;
    while (w.phase === 'night' && guard++ < 300000) {
      SIX.updateWorld(w, 0.1);
      if (w.phase !== 'night') break;
      if (w.time - lastAct > 2.5) { lastAct = w.time; think(w, strategy); }
    }
    nights = w.night;
  }
  return { win: w.over ? w.over.win : false, nights, mean: SIX.meanTrust(w), alive: w.villagers.filter(v => !v.gone).length };
}

const N = 60;
const configs = [];
for (const drain of [1.35, 1.5, 1.65]) {
  for (const feed of [6, 7, 8]) {
    configs.push({ drain, feed, starts: [0.58, 0.5, 0.44, 0.38, 0.3, 0.26] });
  }
}
for (const c of configs) {
  C.drainBase = c.drain;
  C.feedGain = c.feed;
  const row = { drain: c.drain, feed: c.feed };
  for (const s of ['idle', 'careful', 'spam']) {
    let wins = 0, nights = 0;
    for (let i = 0; i < N; i++) {
      const r = run(1000 + i * 7919, s, c.starts);
      if (r.win) wins++;
      nights += r.nights;
    }
    row[s] = ((wins / N) * 100).toFixed(0) + '%@' + (nights / N).toFixed(1);
  }
  console.log(row);
}
