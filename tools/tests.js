/* Six Embers — self-checks. node tools/tests.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
for (const f of ['js/util.js', 'js/neuron.js', 'js/sim.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(root, f), 'utf8'), { filename: f });
}
const SIX = globalThis.SIX, C = SIX.CONFIG, U = SIX.util;

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ok   ' + name); }
  else { fail++; console.log('  FAIL ' + name + (extra === undefined ? '' : '  → ' + JSON.stringify(extra))); }
}
function near(a, b, eps) { return Math.abs(a - b) <= (eps === undefined ? 1e-6 : eps); }

console.log('\nneuron');
{
  const n = new SIX.Neuron(U.rng(1));
  ok('sigmoid(0) is 0.5', near(SIX.Neuron.sigmoid(0), 0.5));
  ok('sigmoid is bounded', SIX.Neuron.sigmoid(99) === 1 && SIX.Neuron.sigmoid(-99) === 0);
  const f = [1, 0, 0, 0, 0, 0, 0, 0];
  const y = n.forward(f);
  ok('forward returns a probability', y > 0 && y < 1);
  const before = n.forward(f);
  const r = n.learn(1, f, C.lr, C.clampAbs, 1);
  ok('learning toward 1 raises trust', n.forward(f) > before);
  ok('learn reports before/after', near(r.before, before) && r.after > r.before);
  const n2 = new SIX.Neuron(U.rng(2));
  for (let i = 0; i < 400; i++) n2.learn(1, [1, 1, 1, 1, 1, 1, 1, 1], C.lr, C.clampAbs, 1);
  ok('weights clamp', n2.w.every(w => Math.abs(w) <= C.clampAbs + 1e-9));
  const zero = new SIX.Neuron(U.rng(3));
  const b4 = zero.forward([0, 0, 0, 0, 0, 0, 0, 0]);
  zero.learn(1, [0, 0, 0, 0, 0, 0, 0, 0], C.lr, C.clampAbs, 1);
  ok('learning with zero inputs still moves the bias', zero.forward([0, 0, 0, 0, 0, 0, 0, 0]) > b4);
  ok('influences are sorted by magnitude', (() => {
    const inf = n.influences();
    for (let i = 1; i < inf.length; i++) if (inf[i].abs > inf[i - 1].abs + 1e-9) return false;
    return true;
  })());
}

console.log('\nworld');
{
  const w = SIX.createWorld({ seed: 42 });
  ok('six villagers', w.villagers.length === 6);
  ok('night starts at 1', w.night === 1);
  ok('fire starts lit', w.fuel > 0);
  ok('trust starts in 0..1', w.villagers.every(v => v.trust > 0 && v.trust < 1));
  ok('some start as doubters', w.villagers.some(v => v.trust < C.shunBelow));
  const far = SIX.createWorld({ seed: 42 });
  ok('same seed, same starts', w.villagers.every((v, i) => near(v.trust, far.villagers[i].trust)));
  ok('state hash is stable', SIX.stateHash(w) === SIX.stateHash(far));
}

console.log('\ndeterminism');
{
  function play(seed) {
    const w = SIX.createWorld({ seed });
    for (let i = 0; i < 900; i++) {
      SIX.updateWorld(w, 0.05);
      if (i === 100) SIX.doAct(w, 'flare');
      if (i === 300) SIX.doAct(w, 'omen');
      if (i === 600) SIX.doAct(w, 'warmth');
      if (w.phase !== 'night') break;
    }
    return SIX.stateHash(w);
  }
  ok('same seed + same commands = same hash', play(7) === play(7));
  ok('different seeds diverge', play(7) !== play(8));
}

console.log('\nfire and feeding');
{
  const w = SIX.createWorld({ seed: 11 });
  const f0 = w.fuel;
  for (let i = 0; i < 200; i++) SIX.updateWorld(w, 0.05);
  ok('fire burns down without help', w.fuel < f0);
  ok('villagers work the fire', w.stats.feeds > 0 || w.villagers.some(v => v.task));
  let fed = 0;
  const w2 = SIX.createWorld({ seed: 12 });
  for (let i = 0; i < 4000; i++) {
    SIX.updateWorld(w2, 0.05);
    if (w2.stats.feeds > fed) fed = w2.stats.feeds;
    if (w2.phase !== 'night') break;
  }
  ok('logs actually get fed', fed > 3, fed);
  const w3 = SIX.createWorld({ seed: 13 });
  w3.villagers.forEach(v => { v.neuron.b = 40; v.trust = 1; });
  for (let i = 0; i < 900; i++) SIX.updateWorld(w3, 0.05);
  ok('a circle of zealots lets the fire die', w3.phase === 'over' && !w3.over.win, w3.phase);
}

console.log('\nacts');
{
  const w = SIX.createWorld({ seed: 21 });
  const before = w.villagers.map(v => v.trust);
  const res = SIX.doAct(w, 'flare');
  ok('flare costs embers', res.ok && w.embers === C.emberStart - C.acts.flare.cost);
  ok('flare teaches the circle upward', w.villagers.every((v, i) => v.trust > before[i]));
  ok('flare does not add fuel', w.fuel === C.fuelStart);
  ok('flare marks the miracle input', w.villagers.every(v => v.miracleT > 0));

  const w2 = SIX.createWorld({ seed: 22 });
  const t0 = w2.villagers[4].trust;
  SIX.doAct(w2, 'ash', 4);
  ok('ash humbles its target', w2.villagers[4].trust < t0);
  ok('ash costs an ember', w2.embers === C.emberStart - C.acts.ash.cost);

  const w3 = SIX.createWorld({ seed: 23 });
  SIX.doAct(w3, 'warmth');
  ok('warmth feeds nobody a lesson', w3.stats.lessons === 0);
  ok('warmth raises satiety', w3.villagers.every(v => v.satiety > 74));

  const w4 = SIX.createWorld({ seed: 24 });
  w4.embers = 0;
  ok('acts refuse when embers are short', SIX.doAct(w4, 'flare').ok === false);
}

console.log('\nomens');
{
  const w = SIX.createWorld({ seed: 31 });
  SIX.doAct(w, 'omen');
  ok('omen opens', w.omen && w.omen.active);
  ok('omen cannot be doubled', SIX.doAct(w, 'omen').ok === false);
  for (let i = 0; i < 400; i++) {
    SIX.updateWorld(w, 0.05);
    if (!w.omen.active) break;
  }
  ok('omen resolves', w.omen.active === false);
  ok('an unkept omen is counted', w.stats.omensBroken === 1 || w.stats.omensKept === 1);

  const w2 = SIX.createWorld({ seed: 32 });
  SIX.doAct(w2, 'omen');
  w2.omen.got = 4;
  w2.omen.t = 0.001;
  for (let i = 0; i < 20; i++) SIX.updateWorld(w2, 0.05);
  ok('a kept omen is counted', w2.stats.omensKept === 1);
  ok('kept omens cost their embers', w2.embers === C.emberStart - C.acts.omen.cost);}

console.log('\nkindling and testimony');
{
  const w = SIX.createWorld({ seed: 51 });
  const res = SIX.doAct(w, 'kindling', 3);
  ok('kindling costs one ember', res.ok && w.embers === C.emberStart - 1);
  const task = w.villagers[3].task;
  ok('kindling queues a carried log', !!task && task.type === 'feed' && task.noTeach === true);
  const lessons0 = w.villagers[3].lessons;
  let delivered = false;
  for (let i = 0; i < 600; i++) {
    SIX.updateWorld(w, 0.05);
    if (w.villagers[3].fedTonight > 0) { delivered = true; break; }
  }
  ok('kindling reaches the fire', delivered);
  ok('kindling teaches nothing', w.villagers[3].lessons === lessons0);

  const w2 = SIX.createWorld({ seed: 52 });
  const sp = w2.villagers[0];
  const before = w2.villagers.map(v => v.trust);
  const t = SIX.doAct(w2, 'testimony', 0);
  ok('speak costs three embers', t.ok && w2.embers === C.emberStart - C.acts.testimony.cost);
  let moved = 0;
  for (let i = 1; i < w2.villagers.length; i++) {
    if (Math.abs(w2.villagers[i].trust - sp.trust) < Math.abs(before[i] - sp.trust)) moved++;
  }
  ok('speak pulls listeners toward the speaker', moved >= 4, moved);
  ok('speak teaches the speaker nothing', Math.abs(w2.villagers[0].trust - before[0]) < 0.02);
}

console.log('\nweather');
{
  const w = SIX.createWorld({ seed: 61 });
  ok('a sky is chosen', !!w.weather && typeof w.weather.label === 'string');
  ok('weather changes the drain', w.weather.mult >= 1);
  ok('frost only arrives late', (() => {
    const r = U.rng(1);
    for (let n = 1; n <= 5; n++) {
      const wt = SIX.pickWeather ? SIX.pickWeather(r, n) : null;
      if (wt && wt.type === 'frost') return false;
    }
    return true;
  })());
}

console.log('\nsave and replay');
{
  const STEP = C.step;
  function live(seed, cmds, untilTick) {
    const w = SIX.createWorld({ seed });
    const byTick = {};
    cmds.forEach(c => { (byTick[c.tick] = byTick[c.tick] || []).push(c); });
    const apply = () => (byTick[w.tick] || []).forEach(c => SIX.doAct(w, c.key, c.id));
    apply();
    while (w.tick < untilTick && w.phase !== 'over') {
      if (w.phase === 'dawn') SIX.nextNight(w);
      SIX.updateWorld(w, STEP);
      apply();
    }
    return w;
  }
  const cmds = [
    { tick: 10, key: 'flare', id: null },
    { tick: 20, key: 'kindling', id: 3 },
    { tick: 30, key: 'omen', id: null },
    { tick: 4000, key: 'warmth', id: null }
  ];
  const a = live(4321, cmds, 4100);
  const b = SIX.replay(4321, cmds, 4100);
  ok('a fixed-step run crosses a dawn', a.night >= 2, a.night);
  ok('replay reaches the same tick', a.tick === 4100 && b.tick === 4100, [a.tick, b.tick]);
  ok('replay matches the live state hash', SIX.stateHash(a) === SIX.stateHash(b));
  const midLive = live(4321, cmds, 25);
  const midReplay = SIX.replay(4321, cmds, 25);
  ok('replay to a saved tick stops mid-night', midReplay.tick === 25 && midReplay.phase === 'night');
  ok('mid-night replay matches', SIX.stateHash(midLive) === SIX.stateHash(midReplay));
  ok('commands after a dawn are replayed', b.stats.miracles >= 2, b.stats.miracles);
}

console.log('\ndawn');
{
  const w = SIX.createWorld({ seed: 41 });
  for (let i = 0; i < 1400; i++) {
    SIX.updateWorld(w, 0.05);
    if (w.phase !== 'night') break;
  }
  ok('night ends in dawn', w.phase === 'dawn' || w.phase === 'over', w.phase);
  if (w.phase === 'dawn') {
    ok('dawn has a report', w.dawn && w.dawn.report.length === 6);
    const e0 = w.embers;
    SIX.nextNight(w);
    ok('next night starts', w.night === 2 && w.phase === 'night');
    ok('fire is relit', w.fuel === C.fuelStart);
    ok('embers survive the night', w.embers >= Math.min(C.emberCap, e0));
  }
}

console.log('\nbalance sanity');
{
  function bot(seed, strategy) {
    const w = SIX.createWorld({ seed });
    let last = -9;
    for (let i = 0; i < 40000 && w.phase !== 'over'; i++) {
      SIX.updateWorld(w, 0.05);
      if (w.phase === 'dawn') SIX.nextNight(w);
      if (w.phase === 'night' && w.time - last > 2.5) {
        last = w.time;
        if (strategy === 'mixed') {
          const alive = w.villagers.filter(v => !v.gone);
          const zeal = alive.filter(v => v.trust > C.prayAbove);
          const doubt = alive.filter(v => v.trust < C.shunBelow);
          if (zeal.length >= 1 && w.embers >= 3) SIX.doAct(w, 'ash', zeal[0].id);
          else if (doubt.length >= 2 && w.embers >= 2) SIX.doAct(w, 'flare');
          else if (doubt.length === 0 && w.embers >= 3) SIX.doAct(w, 'omen');
        }
      }
    }
    return w;
  }
  let wins = 0;
  for (let i = 0; i < 12; i++) if (bot(900 + i, 'mixed').over && bot(900 + i, 'mixed').over.win) wins++;
  ok('an active god can win runs', wins >= 3, wins + '/12');
  let idleWins = 0;
  for (let i = 0; i < 12; i++) {
    const w = bot(900 + i, 'idle');
    if (w.over && w.over.win) idleWins++;
  }
  ok('silence mostly loses', idleWins <= 4, idleWins + '/12');
}

console.log('\n' + (pass + fail) + ' checks · ' + pass + ' passed · ' + fail + ' failed\n');
process.exit(fail ? 1 : 0);
