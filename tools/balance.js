/* Six Embers — headless balance bot.
   node tools/balance.js [seeds]
   Runs the real simulation with three god strategies and reports survival. */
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

function think(w, strategy, tick) {
  const alive = w.villagers.filter(v => !v.gone);
  const mean = SIX.meanTrust(w);
  const zeal = alive.filter(v => v.trust > C.prayAbove);
  const doubt = alive.filter(v => v.trust < C.shunBelow);
  const tending = alive.filter(v => v.trust >= C.shunBelow && v.trust <= C.prayAbove);
  const hungry = alive.filter(v => v.satiety < 40);

  if (strategy === 'idle') return;
  if (strategy === 'spam') {
    if (w.omen && w.omen.active) return;
    if (w.embers >= 3 && zeal.length === 0) return void SIX.doAct(w, 'omen');
    if (w.embers >= 2) return void SIX.doAct(w, 'flare');
    return;
  }
  /* mixed: push doubt up, cool zeal, promise when the circle can keep it */
  if (w.fuel < 28 && w.embers >= 1 && tending.length) return void SIX.doAct(w, 'kindling', tending[0].id);
  if (w.fuel < 30 && w.embers >= 2) SIX.doAct(w, 'flare');
  else if (hungry.length >= 3 && w.embers >= 2) SIX.doAct(w, 'warmth');
  else if (zeal.length >= 2 && w.embers >= 3) SIX.doAct(w, 'ash', zeal[0].id);
  else if (tending.length >= 3 && (!w.omen || !w.omen.active) && w.embers >= 3) SIX.doAct(w, 'omen');
  else if (doubt.length >= 2 && w.embers >= 2) SIX.doAct(w, 'flare');
}

function run(seed, strategy) {
  const w = SIX.createWorld({ seed });
  let guard = 0, last = -99;
  while (w.phase === 'night' && guard++ < 200000) {
    SIX.updateWorld(w, 0.1);
    if (w.time - last > 2.5) {
      last = w.time;
      think(w, strategy);
    }
    if (w.phase === 'dawn') {
      SIX.nextNight(w);
      if (w.phase === 'over') break;
      if (w.night > C.nights) break;
    }
  }
  return {
    win: w.over ? w.over.win : false,
    nights: w.night,
    mean: SIX.meanTrust(w),
    alive: w.villagers.filter(v => !v.gone).length,
    reason: w.over ? w.over.reason : 'timeout'
  };
}

const N = parseInt(process.argv[2] || '120', 10);
const strategies = ['idle', 'spam', 'mixed'];
for (const s of strategies) {
  let wins = 0, nights = 0, mean = 0, alive = 0;
  const reasons = {};
  for (let i = 0; i < N; i++) {
    const r = run(1000 + i * 7919, s);
    if (r.win) wins++;
    nights += r.nights;
    mean += r.mean;
    alive += r.alive;
    reasons[r.reason] = (reasons[r.reason] || 0) + 1;
  }
  console.log(
    s.padEnd(6),
    'wins', String(wins).padStart(3) + '/' + N,
    '(' + ((wins / N) * 100).toFixed(1) + '%)',
    ' mean nights', (nights / N).toFixed(1),
    ' mean trust', (mean / N).toFixed(2),
    ' alive', (alive / N).toFixed(1),
    ' ', JSON.stringify(reasons)
  );
}
