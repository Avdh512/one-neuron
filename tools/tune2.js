/* Tune the late curve against the adaptive policy. node tools/tune2.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/util.js', 'js/neuron.js', 'js/sim.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const SIX = globalThis.SIX, C = SIX.CONFIG;

function think(w) {
  const a = w.villagers.filter(v => !v.gone);
  const z = a.filter(v => v.trust > C.prayAbove);
  const d = a.filter(v => v.trust < C.shunBelow);
  const t = a.filter(v => v.trust >= C.shunBelow && v.trust <= C.prayAbove);
  const hungry = a.filter(v => v.satiety < 40);
  if (w.fuel < 30 && w.embers >= 1 && t.length) return SIX.doAct(w, 'kindling', t[0].id);
  if (z.length >= 2 && d.length >= 1 && w.embers >= 3) return SIX.doAct(w, 'testimony', d[0].id);
  if (z.length >= 2 && w.embers >= 3) return SIX.doAct(w, 'ash', z[0].id);
  if (hungry.length >= 3 && w.embers >= 2) return SIX.doAct(w, 'warmth');
  if (d.length >= 2 && z.length === 0 && w.embers >= 2) return SIX.doAct(w, 'flare');
  if (t.length >= 3 && d.length === 0 && (!w.omen || !w.omen.active) && w.embers >= 3) return SIX.doAct(w, 'omen');
  if (w.fuel < 24 && w.embers >= 1 && a.length) return SIX.doAct(w, 'kindling', a[0].id);
}

function run(seed) {
  const w = SIX.createWorld({ seed });
  let last = -9, g = 0;
  while (w.phase !== 'over' && g++ < 40000) {
    SIX.updateWorld(w, 0.05);
    if (w.phase === 'dawn') { SIX.nextNight(w); if (w.phase === 'over') break; }
    if (w.phase === 'night' && w.time - last > 2.5) { last = w.time; think(w); }
  }
  return !!(w.over && w.over.win);
}

const N = 40;
for (const drainPerNight of [0.058, 0.07, 0.082]) {
  for (const emberBase of [2, 3]) {
    C.drainPerNight = drainPerNight;
    C.emberBase = emberBase;
    let wins = 0;
    for (let i = 0; i < N; i++) if (run(4000 + i * 7919)) wins++;
    console.log('drain/night', drainPerNight, 'emberBase', emberBase, '→ adaptive', Math.round((wins / N) * 100) + '%');
  }
}
