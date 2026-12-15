/* Quick probe: omen keep-rate under the adaptive policy. node tools/probe.js */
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
  if (w.fuel < 30 && w.embers >= 1 && t.length) return SIX.doAct(w, 'kindling', t[0].id);
  if (z.length >= 2 && d.length >= 1 && w.embers >= 3) return SIX.doAct(w, 'testimony', d[0].id);
  if (z.length >= 2 && w.embers >= 3) return SIX.doAct(w, 'ash', z[0].id);
  if (d.length >= 2 && z.length === 0 && w.embers >= 2) return SIX.doAct(w, 'flare');
  if (t.length >= 3 && d.length === 0 && (!w.omen || !w.omen.active) && w.embers >= 3) return SIX.doAct(w, 'omen');
}

let kept = 0, broken = 0, wins = 0, n = 30, casts = 0;
for (let k = 0; k < n; k++) {
  const w = SIX.createWorld({ seed: 2000 + k * 7919 });
  let last = -9, g = 0;
  while (w.phase !== 'over' && g++ < 40000) {
    SIX.updateWorld(w, 0.05);
    if (w.phase === 'dawn') { SIX.nextNight(w); if (w.phase === 'over') break; }
    if (w.phase === 'night' && w.time - last > 2.5) { last = w.time; think(w); }
  }
  kept += w.stats.omensKept; broken += w.stats.omensBroken;
  casts += (w.stats.omensKept + w.stats.omensBroken);
  if (w.over && w.over.win) wins++;
}
console.log('casts', casts, 'kept', kept, 'broken', broken, 'keep-rate', ((kept / (kept + broken || 1)) * 100).toFixed(0) + '%', 'wins', wins + '/' + n);
