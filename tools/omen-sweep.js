/* Omen tuning: keep-rate and win rate across promise windows. node tools/omen-sweep.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/util.js', 'js/neuron.js', 'js/sim.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const SIX = globalThis.SIX, C = SIX.CONFIG;

function think(w, policy) {
  const a = w.villagers.filter(v => !v.gone);
  const z = a.filter(v => v.trust > C.prayAbove);
  const d = a.filter(v => v.trust < C.shunBelow);
  const t = a.filter(v => v.trust >= C.shunBelow && v.trust <= C.prayAbove);
  if (policy === 'ritual') {
    if (w.omen && w.omen.active) return;
    if (w.embers >= 3) return SIX.doAct(w, 'omen');
    if (w.embers >= 2) return SIX.doAct(w, 'flare');
    return;
  }
  if (w.fuel < 30 && w.embers >= 1 && t.length) return SIX.doAct(w, 'kindling', t[0].id);
  if (z.length >= 2 && d.length >= 1 && w.embers >= 3) return SIX.doAct(w, 'testimony', d[0].id);
  if (z.length >= 2 && w.embers >= 3) return SIX.doAct(w, 'ash', z[0].id);
  if (d.length >= 2 && z.length === 0 && w.embers >= 2) return SIX.doAct(w, 'flare');
  if (t.length >= 3 && d.length === 0 && (!w.omen || !w.omen.active) && w.embers >= 3) return SIX.doAct(w, 'omen');
}

function run(seed, policy) {
  const w = SIX.createWorld({ seed });
  let last = -9, g = 0;
  while (w.phase !== 'over' && g++ < 40000) {
    SIX.updateWorld(w, 0.05);
    if (w.phase === 'dawn') { SIX.nextNight(w); if (w.phase === 'over') break; }
    if (w.phase === 'night' && w.time - last > 2.5) { last = w.time; think(w, policy); }
  }
  return { win: !!(w.over && w.over.win), kept: w.stats.omensKept, broken: w.stats.omensBroken };
}

const N = 40;
for (const cost of [3, 4, 5]) {
  C.acts.omen.cost = cost;
  C.omenNeed = 4; C.omenTime = 20;
  const row = { cost };
  for (const policy of ['ritual', 'adaptive']) {
    let wins = 0, kept = 0, broken = 0;
    for (let i = 0; i < N; i++) {
      const r = run(3000 + i * 7919, policy);
      if (r.win) wins++;
      kept += r.kept; broken += r.broken;
    }
    row[policy] = Math.round((wins / N) * 100) + '%@' + Math.round((kept / (kept + broken || 1)) * 100) + '%keep';
  }
  console.log(JSON.stringify(row));
}
