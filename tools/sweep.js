/* Sweep economy knobs against the real sim. node tools/sweep.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/util.js', 'js/neuron.js', 'js/sim.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const SIX = globalThis.SIX, C = SIX.CONFIG;

function think(w, strategy) {
  const alive = w.villagers.filter(v => !v.gone);
  const zeal = alive.filter(v => v.trust > C.prayAbove);
  const doubt = alive.filter(v => v.trust < C.shunBelow);
  const tending = alive.filter(v => v.trust >= C.shunBelow && v.trust <= C.prayAbove);
  const hungry = alive.filter(v => v.satiety < 40);
  if (strategy === 'idle') return;
  if (strategy === 'spam') {
    if (w.omen && w.omen.active) return;
    if (w.embers >= 2) SIX.doAct(w, 'flare');
    return;
  }
  if (w.fuel < 30 && w.embers >= 2) SIX.doAct(w, 'flare');
  else if (hungry.length >= 3 && w.embers >= 2) SIX.doAct(w, 'warmth');
  else if (zeal.length >= 2 && w.embers >= 3) SIX.doAct(w, 'ash', zeal[0].id);
  else if (tending.length >= 3 && (!w.omen || !w.omen.active) && w.embers >= 3) SIX.doAct(w, 'omen');
  else if (doubt.length >= 2 && w.embers >= 2) SIX.doAct(w, 'flare');
}

function run(seed, strategy) {
  const w = SIX.createWorld({ seed });
  let last = -9, guard = 0;
  while (w.phase !== 'over' && guard++ < 60000) {
    SIX.updateWorld(w, 0.05);
    if (w.phase === 'dawn') SIX.nextNight(w);
    if (w.phase === 'night' && w.time - last > 2.5) { last = w.time; think(w, strategy); }
  }
  return { win: !!(w.over && w.over.win), nights: w.night, mean: SIX.meanTrust(w) };
}

const N = 40;
for (const drain of [1.62, 1.72, 1.82, 1.92]) {
  for (const feed of [6, 7]) {
    C.drainBase = drain; C.feedGain = feed;
    const out = { drain, feed };
    for (const s of ['idle', 'spam', 'mixed']) {
      let wins = 0, nights = 0;
      for (let i = 0; i < N; i++) { const r = run(1000 + i * 7919, s); if (r.win) wins++; nights += r.nights; }
      out[s] = Math.round((wins / N) * 100) + '%@' + (nights / N).toFixed(1);
    }
    console.log(JSON.stringify(out));
  }
}
