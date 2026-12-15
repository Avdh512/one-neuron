/* Six Embers — the simulation. Plain data, no DOM. Deterministic per seed.
   The fire must survive twelve nights. You cannot feed it. They can. */
(function (root) {
  'use strict';
  var SIX = (root.SIX = root.SIX || {});
  var U = SIX.util;
  var clamp = U.clamp;

  var C = {
    nights: 12,
    nightLength: 62,
    fuelMax: 100,
    fuelStart: 60,
    drainBase: 1.50,
    drainPerNight: 0.065,
    feedGain: 6.5,
    woodStart: 10,
    woodCap: 16,
    gatherYield: 2,
    chopTime: 2.8,
    walkSpeed: 26,
    thinkEvery: 1.7,
    lr: 0.40,
    clampAbs: 3.0,
    step: 1 / 60,
    shunBelow: 0.38,
    prayAbove: 0.72,
    emberStart: 6,
    emberCap: 12,
    omenNeed: 3,
    omenTime: 20,
    emberBase: 3,
    emberMean: 4,
    acts: {
      flare:    { key: '1', name: 'Flare',    cost: 2, blurb: 'light answers; the whole circle sees' },
      omen:     { key: '2', name: 'Omen',     cost: 3, blurb: 'a promise: four logs before it fades' },
      warmth:   { key: '3', name: 'Warmth',   cost: 2, blurb: 'bread and blankets; no lesson' },
      ash:      { key: '4', name: 'Ash',      cost: 3, blurb: 'humble one believer' },
      kindling: { key: '5', name: 'Kindling', cost: 1, blurb: 'one dry bundle, one carried log, no lesson' },
      testimony:{ key: '6', name: 'Speak',    cost: 3, blurb: 'one voice spreads its own belief' },
      silence:  { key: '7', name: 'Silence',  cost: 0, blurb: 'let the fire argue for itself' }
    }
  };

  var FIRE = { x: 240, y: 150, r: 15 };
  var PILE = { x: 334, y: 168, stand: { x: 326, y: 176 } };

  var FOLK = [
    { name: 'Mara', role: 'hood of red',   build: 'cloak', cloak: '#9c3030', cloakDark: '#6d1f24', trim: '#d8c7a4', hair: '#4a2b1c', skin: '#e8b48a', start: 0.58, spot: { x: 197, y: 121 }, tree: { x: 138, y: 104 } },
    { name: 'Ivo',  role: 'hood of blue',  build: 'point', cloak: '#33608a', cloakDark: '#1e3e5c', trim: '#c88a3a', hair: '#3a2a20', skin: '#dfae86', start: 0.51, spot: { x: 285, y: 123 }, tree: { x: 350, y: 100 } },
    { name: 'Sela', role: 'the red-haired',build: 'robe',  cloak: '#d8cfb8', cloakDark: '#afa68f', trim: '#3f6a8a', hair: '#a8452a', skin: '#eac09a', start: 0.45, spot: { x: 170, y: 155 }, tree: { x: 128, y: 142 } },
    { name: 'Bran', role: 'the elder',     build: 'elder', cloak: '#5c4630', cloakDark: '#3e2f1f', trim: '#8a6a44', hair: '#d9d2c0', skin: '#d9ac85', start: 0.39, spot: { x: 312, y: 156 }, tree: { x: 372, y: 138 } },
    { name: 'Tobin',role: 'straw hat',     build: 'coat',  cloak: '#b06a2a', cloakDark: '#7d481c', trim: '#3a2a1c', hair: '#2e2118', skin: '#e0ae85', hat: 'straw', start: 0.31, spot: { x: 211, y: 186 }, tree: { x: 152, y: 196 } },
    { name: 'Wren', role: 'grey feather',  build: 'coat',  cloak: '#4a4658', cloakDark: '#302d3e', trim: '#c9c2b0', hair: '#231c1a', skin: '#dbaa86', hat: 'feather', start: 0.27, spot: { x: 273, y: 187 }, tree: { x: 342, y: 198 } }
  ];

  function makeVillager(i, seedRng) {
    var f = FOLK[i];
    var n = new SIX.Neuron(seedRng);
    var v = {
      id: i, name: f.name, role: f.role, spec: f,
      neuron: n, trust: 0, spot: { x: f.spot.x, y: f.spot.y },
      x: f.spot.x, y: f.spot.y, faceX: 0, faceY: 1,
      state: 'idle', task: null, path: [], carry: false,
      satiety: 74, miracleT: 0, omenX: 0.5, charisma: 0.5,
      thinkT: 0.6 + i * 0.23, flashT: 0, lastDelta: 0, lastTarget: null,
      taughtBlackout: false, taughtCold: false, throwT: 0,
      fedTonight: 0, lessons: 0, history: [], events: [], speakT: 0,
      gone: false, leaving: 0, walkPhase: 0, warm: 0
    };
    var feats = featuresOf(v, null);
    n.forward(feats);
    var want = U.clamp((f.start === undefined ? 0.45 : f.start) + seedRng.range(-0.03, 0.03), 0.12, 0.8);
    n.b += Math.log(want / (1 - want)) - n.z();
    v.trust = n.forward(feats);
    v.startTrust = v.trust;
    return v;
  }

  function neighbours(v, villagers) {
    var c = 0;
    for (var i = 0; i < villagers.length; i++) {
      var o = villagers[i];
      if (o === v || o.gone) continue;
      var dx = o.x - v.x, dy = o.y - v.y;
      if (dx * dx + dy * dy < 62 * 62) c++;
    }
    return c;
  }

  /* The eight inputs, read at the moment of witnessing. */
  function featuresOf(v, w) {
    var fuel = w ? w.fuel : 60;
    var dist = Math.hypot(v.x - FIRE.x, v.y - FIRE.y);
    var warm = clamp(1 - dist / 130, 0.15, 1) * (0.35 + 0.65 * clamp(fuel / 70, 0, 1));
    var peers = 0, pc = 0;
    if (w) {
      for (var i = 0; i < w.villagers.length; i++) {
        var o = w.villagers[i];
        if (o === v || o.gone) continue;
        peers += o.trust; pc++;
      }
    }
    peers = pc ? peers / pc : 0.5;
    var nb = w ? neighbours(v, w.villagers) : 3;
    return [
      clamp(warm, 0, 1),
      clamp(1 - v.satiety / 100, 0, 1),
      v.miracleT > 0 ? 1 : 0,
      clamp(v.omenX, 0, 1),
      clamp(peers, 0, 1),
      clamp(fuel / 100, 0, 1),
      clamp(1 - Math.min(3, nb) / 3, 0, 1),
      clamp(v.charisma, 0, 1)
    ];
  }

  function pickWeather(rng, night) {
    var r = rng();
    if (night >= 6 && r < 0.20) return { type: 'frost', mult: 1.16, label: 'FROST' };
    if (r < 0.48) return { type: 'rain', mult: 1.12, label: 'RAIN' };
    if (r < 0.72) return { type: 'wind', mult: 1.07, label: 'WIND' };
    return { type: 'clear', mult: 1.0, label: 'CLEAR' };
  }

  function createWorld(opts) {
    opts = opts || {};
    var seed = opts.seed === undefined ? (Math.random() * 4294967296) >>> 0 : opts.seed >>> 0;
    var srng = U.rng(seed);
    var w = {
      seed: seed,
      rng: srng,
      tick: 0,
      night: 1,
      time: 0,
      phase: 'night',
      paused: false,
      fuel: C.fuelStart,
      wood: C.woodStart,
      embers: C.emberStart,
      frameRules: 1,
      wind: 0.15,
      windDir: 1,
      windT: 4,
      gust: 0,
      weather: pickWeather(srng, 1),
      guttering: false,
      omen: null,
      speaker: null,
      villagers: [],
      log: [],
      toasts: [],
      learnFx: [],
      dawn: null,
      over: null,
      stats: { feeds: 0, miracles: 0, omensKept: 0, omensBroken: 0, lessons: 0, nightsSurvived: 0 },
      onToast: null,
      fireFlash: 0,
      fireAsh: 0
    };

    for (var i = 0; i < FOLK.length; i++) w.villagers.push(makeVillager(i, srng));
    if (opts.trust) {
      for (var j = 0; j < w.villagers.length; j++) {
        if (opts.trust[j] !== undefined) {
          var v = w.villagers[j];
          v.neuron.b = Math.log(U.clamp(opts.trust[j], 0.02, 0.98) / (1 - U.clamp(opts.trust[j], 0.02, 0.98)));
        }
      }
    }
    w.log.push({ night: 1, text: 'The valley goes quiet. Six of them are awake.' });
    return w;
  }

  function toast(w, text, kind) {
    var t = { text: text, kind: kind || 'note', t: 0, life: 4.2 };
    w.toasts.push(t);
    if (w.toasts.length > 5) w.toasts.shift();
    if (w.onToast) w.onToast(t);
    return t;
  }

  function log(w, text) {
    w.log.push({ night: w.night, text: text });
    if (w.log.length > 60) w.log.shift();
  }

  function meanTrust(w) {
    var s = 0, n = 0;
    for (var i = 0; i < w.villagers.length; i++) {
      if (!w.villagers[i].gone) { s += w.villagers[i].trust; n++; }
    }
    return n ? s / n : 0;
  }

  function countInBand(w) {
    var c = 0;
    for (var i = 0; i < w.villagers.length; i++) {
      var t = w.villagers[i].trust;
      if (!w.villagers[i].gone && t >= C.shunBelow && t <= C.prayAbove) c++;
    }
    return c;
  }

  function teach(w, v, target, gain, reason) {
    if (v.gone) return null;
    var before = v.trust;
    var res = v.neuron.learn(target, featuresOf(v, w), C.lr, C.clampAbs, gain);
    v.trust = res.after;
    v.lastDelta = res.delta;
    v.lastTarget = target;
    v.flashT = 1.1;
    v.lessons++;
    w.stats.lessons++;
    if (Math.abs(res.delta) > 0.012) {
      w.learnFx.push({ id: v.id, before: before, after: res.after, target: target, t: 0, life: 2.4 });
      v.events.push({ night: w.night, reason: reason, from: before, to: res.after, target: target });
      if (v.events.length > 8) v.events.shift();
      v.history.push(Math.round(res.after * 100));
      if (v.history.length > 26) v.history.shift();
    }
    return res;
  }

  function setState(v, s) {
    if (v.state !== s) { v.state = s; v.walkPhase = 0; }
  }

  function moveAlong(v, dt) {
    if (!v.path.length) return true;
    var tgt = v.path[0];
    var dx = tgt.x - v.x, dy = tgt.y - v.y;
    var d = Math.hypot(dx, dy);
    if (d < 1.2) { v.x = tgt.x; v.y = tgt.y; v.path.shift(); return v.path.length === 0; }
    var step = Math.min(d, (24 + (v.id % 4) * 1.3) * dt);
    v.x += (dx / d) * step; v.y += (dy / d) * step;
    v.faceX = dx / d; v.faceY = dy / d;
    v.walkPhase += dt * 7.5;
    return false;
  }

  function fireStand(v) {
    var dx = v.spot.x - FIRE.x, dy = v.spot.y - FIRE.y;
    var d = Math.hypot(dx, dy) || 1;
    return { x: FIRE.x + (dx / d) * 35, y: FIRE.y + (dy / d) * 35 };
  }

  function startFeed(w, v) {
    if (w.wood <= 0) return false;
    v.task = { type: 'feed', phase: 'toPile' };
    v.path = [{ x: 298 - (v.id % 2) * 19, y: 158 + Math.floor(v.id / 2) * 16 }];
    setState(v, 'walk');
    return true;
  }

  function startGather(w, v) {
    v.task = { type: 'gather', phase: 'toTree', timer: 0 };
    v.path = [{ x: v.spec.tree.x + (v.id % 2) * 8, y: v.spec.tree.y + (v.id % 3) * 5 }];
    setState(v, 'walk');
    return true;
  }

  function decide(w, v) {
    v.trust = v.neuron.forward(featuresOf(v, w));
    var t = v.trust;

    if (t > C.prayAbove) {
      setState(v, 'pray');
      if (w.fuel < 20 && !v.taughtBlackout) {
        v.taughtBlackout = true;
        var r = teach(w, v, 0.05, 2.1, 'the fire guttered while they prayed');
        toast(w, v.name + ' watched the fire gutter. Something in them cools.', 'bad');
        log(w, v.name + ' prayed through a dying fire and learned what prayer costs.');
        return r;
      }
      return null;
    }

    if (t < C.shunBelow) {
      setState(v, 'shun');
      if (v.satiety < 24 && !v.taughtCold) {
        v.taughtCold = true;
        var r2 = teach(w, v, 0.28, 0.9, 'hungry and cold');
        log(w, v.name + ' is too hungry to believe anything.');
        return r2;
      }
      return null;
    }

    /* The useful band: tend the fire, or keep the wood coming. */
    var feeding = 0;
    for (var k = 0; k < w.villagers.length; k++) {
      var o = w.villagers[k];
      if (o !== v && !o.gone && o.task && o.task.type === 'feed') feeding++;
    }
    if (w.wood < 4 || (w.wood < 12 && w.fuel > 55)) {
      if (startGather(w, v)) return null;
    }
    if (w.fuel < 62 && w.wood > 0 && feeding < 3) {
      if (startFeed(w, v)) return null;
    }
    if (w.wood < 14) { if (startGather(w, v)) return null; }
    setState(v, 'idle');
    return null;
  }

  function updateVillager(w, v, dt) {
    if (v.gone) return;
    v.miracleT = Math.max(0, v.miracleT - dt);
    v.flashT = Math.max(0, v.flashT - dt);
    v.speakT = Math.max(0, v.speakT - dt);
    v.throwT = Math.max(0, v.throwT - dt);
    v.satiety = Math.max(0, v.satiety - dt * 0.62);
    v.warm = clamp(1 - Math.hypot(v.x - FIRE.x, v.y - FIRE.y) / 120, 0, 1) * clamp(w.fuel / 45, 0, 1);

    if (v.leaving > 0) {
      v.leaving -= dt;
      v.path = [{ x: 20, y: 40 }];
      moveAlong(v, dt);
      return;
    }

    if (v.task) {
      var t = v.task;
      if (t.type === 'feed') {
        if (t.phase === 'toPile') {
          if (moveAlong(v, dt)) {
            t.phase = 'pick';
            t.timer = 0.7 + (v.id % 3) * 0.3;
            setState(v, 'idle');
          }
        } else if (t.phase === 'pick') {
          t.timer -= dt;
          if (t.timer <= 0) {
            if (w.wood > 0) { w.wood--; v.carry = true; t.phase = 'toFire'; v.path = [fireStand(v)]; setState(v, 'walk'); }
            else { v.task = null; v.path = [{ x: v.spot.x, y: v.spot.y }]; setState(v, 'walk'); }
          }
        } else if (t.phase === 'toFire') {
          if (moveAlong(v, dt)) {
            w.fuel = Math.min(C.fuelMax, w.fuel + C.feedGain);
            v.carry = false;
            v.throwT = 0.65;
            v.fedTonight++;
            w.stats.feeds++;
            w.fireFlash = Math.min(1, w.fireFlash + 0.5);
            if (!t.noTeach) teach(w, v, 0.60, 1.0, 'they fed the fire and it answered');
            if (w.omen && w.omen.active) {
              w.omen.got++;
              if (w.omen.got >= w.omen.need) resolveOmen(w, true);
            }
            t.phase = 'back';
            v.path = [{ x: v.spot.x, y: v.spot.y }];
            setState(v, 'walk');
          }
        } else {
          if (moveAlong(v, dt)) { v.task = null; setState(v, 'idle'); v.thinkT = 1.2; }
        }
        return;
      }
      if (t.type === 'gather') {
        if (t.phase === 'toTree') {
          if (moveAlong(v, dt)) { t.phase = 'chop'; t.timer = C.chopTime; setState(v, 'chop'); }
        } else if (t.phase === 'chop') {
          t.timer -= dt;
          if (t.timer <= 0) {
            w.wood = Math.min(C.woodCap, w.wood + C.gatherYield);
            v.carry = true;
            t.phase = 'toPile';
            setState(v, 'walk');
            v.path = [{ x: PILE.stand.x, y: PILE.stand.y }];
          }
        } else if (t.phase === 'toPile') {
          if (moveAlong(v, dt)) {
            v.carry = false;
            t.phase = 'back';
            v.path = [{ x: v.spot.x, y: v.spot.y }];
          }
        } else {
          if (moveAlong(v, dt)) { v.task = null; setState(v, 'idle'); v.thinkT = 1.0; }
        }
        return;
      }
    }

    if (v.path.length) { moveAlong(v, dt); return; }

    v.thinkT -= dt;
    if (v.thinkT <= 0) {
      v.thinkT = C.thinkEvery * (0.85 + 0.3 * w.rng());
      decide(w, v);
    }
  }

  function resolveOmen(w, kept) {
    var o = w.omen;
    if (!o || !o.active) return;
    o.active = false;
    for (var i = 0; i < w.villagers.length; i++) {
      var v = w.villagers[i];
      if (v.gone) continue;
      v.omenX = kept ? 1 : 0;
      teach(w, v, kept ? 0.60 : 0.04, kept ? 1.05 : 1.6, kept ? 'the omen came true' : 'the omen lied');
    }
    if (kept) {
      w.stats.omensKept++;
      w.fireFlash = 1;
      toast(w, 'The omen held. The circle saw the fire keep its word.', 'good');
      log(w, 'The omen held — the whole circle learned it together.');
    } else {
      w.stats.omensBroken++;
      toast(w, 'The omen faded unfulfilled. Six people watched a god lie.', 'bad');
      log(w, 'An omen went unfulfilled.');
    }
  }

  function actFlare(w) {
    w.embers -= C.acts.flare.cost;
    w.fireFlash = 1;
    w.stats.miracles++;
    var taught = 0;
    for (var i = 0; i < w.villagers.length; i++) {
      var v = w.villagers[i];
      if (v.gone) continue;
      v.miracleT = 20;
      teach(w, v, 1.0, 1.0, 'the flame answered');
      taught++;
    }
    toast(w, 'The fire leaps. ' + taught + ' faces turn toward it.', 'good');
    log(w, 'A flare: bright, brief, and believed.');
    return { ok: true };
  }

  function actOmen(w) {
    if (w.omen && w.omen.active) return { ok: false, msg: 'An omen is already burning.' };
    w.embers -= C.acts.omen.cost;
    w.omen = { active: true, t: C.omenTime, need: C.omenNeed, got: 0 };
    w.stats.miracles++;
    for (var i = 0; i < w.villagers.length; i++) w.villagers[i].omenX = 0.5;
    toast(w, 'A sigil rises over the fire. Three logs before it fades.', 'omen');
    log(w, 'An omen was written above the fire.');
    return { ok: true };
  }

  function actWarmth(w) {
    w.embers -= C.acts.warmth.cost;
    w.stats.miracles++;
    for (var i = 0; i < w.villagers.length; i++) {
      var v = w.villagers[i];
      if (v.gone) continue;
      v.satiety = Math.min(100, v.satiety + 34);
      v.taughtCold = false;
    }
    w.fireFlash = Math.max(w.fireFlash, 0.45);
    toast(w, 'Bread, blankets, a little heat. Nobody learns anything.', 'warm');
    log(w, 'Warmth without a lesson. Their bellies forget the cold.');
    return { ok: true };
  }

  /* Kindling: one dry bundle. No lesson — just a log that reaches the fire. */
  function actKindling(w, targetId) {
    var v = w.villagers[targetId];
    if (!v || v.gone) return { ok: false, msg: 'Choose someone to hand the bundle to.' };
    if (w.wood <= 0) return { ok: false, msg: 'There is no wood left to carry.' };
    if (v.task && v.task.type === 'feed') return { ok: false, msg: v.name + ' is already carrying wood.' };
    w.embers -= C.acts.kindling.cost;
    w.stats.miracles++;
    v.task = { type: 'feed', phase: 'toPile', noTeach: true };
    v.path = [{ x: 298 - (v.id % 2) * 19, y: 158 + Math.floor(v.id / 2) * 16 }];
    setState(v, 'walk');
    v.thinkT = 2.4;
    toast(w, 'A dry bundle in ' + v.name + "'s hands. They will carry it, and learn nothing.", 'warm');
    log(w, v.name + ' was handed kindling.');
    return { ok: true };
  }

  /* Testimony: one voice copies its own certainty into everyone within earshot. */
  function actTestimony(w, targetId) {
    var v = w.villagers[targetId];
    if (!v || v.gone) return { ok: false, msg: 'Choose a speaker.' };
    w.embers -= C.acts.testimony.cost;
    w.stats.miracles++;
    v.speakT = 3.5;
    var heard = 0, target = U.clamp(v.trust, 0.03, 0.97);
    for (var i = 0; i < w.villagers.length; i++) {
      var o = w.villagers[i];
      if (o === v || o.gone) continue;
      if (Math.hypot(o.x - v.x, o.y - v.y) > 165) continue;
      o.charisma = target;
      teach(w, o, target, 0.85, 'heard ' + v.name + ' speak');
      heard++;
    }
    w.learnFx.push({ id: v.id, before: target, after: target, target: target, t: 0, life: 1.6, speak: true });
    toast(w, v.name + ' speaks, and ' + heard + (heard === 1 ? ' person' : ' people') + ' take their certainty.', 'note');
    log(w, v.name + ' testified. The circle copied ' + target.toFixed(2) + '.');
    return { ok: true };
  }

  function actAsh(w, targetId) {
    var v = w.villagers[targetId];
    if (!v || v.gone) return { ok: false, msg: 'Choose someone to humble.' };
    w.embers -= C.acts.ash.cost;
    w.fuel = Math.max(0, w.fuel - 8);
    w.fireAsh = 1;
    w.stats.miracles++;
    v.miracleT = 0;
    teach(w, v, 0.05, 1.4, 'the god snuffed the fire in front of them');
    toast(w, v.name + ' saw the fire die down at your hand. Certainty is cold.', 'bad');
    log(w, 'Ash fell on ' + v.name + "'s belief.");
    return { ok: true };
  }

  function doAct(w, key, targetId) {
    if (w.phase !== 'night') return { ok: false, msg: 'Not tonight.' };
    var a = C.acts[key];
    if (!a) return { ok: false, msg: 'No such act.' };
    if (w.embers < a.cost) return { ok: false, msg: 'Not enough embers.' };
    if (key === 'silence') {
      toast(w, 'You say nothing. The fire keeps its own counsel.', 'note');
      return { ok: true };
    }
    if (key === 'flare') return actFlare(w);
    if (key === 'omen') return actOmen(w);
    if (key === 'warmth') return actWarmth(w);
    if (key === 'ash') return actAsh(w, targetId);
    if (key === 'kindling') return actKindling(w, targetId);
    if (key === 'testimony') return actTestimony(w, targetId);
    return { ok: false };
  }

  function dawn(w) {
    w.phase = 'dawn';
    w.stats.nightsSurvived = w.night;
    var mean = meanTrust(w);
    var inBand = countInBand(w);
    var gain = C.emberBase + Math.round(mean * C.emberMean) + inBand;
    w.embers = Math.min(C.emberCap, w.embers + gain);

    var departed = [];
    for (var i = 0; i < w.villagers.length; i++) {
      var v = w.villagers[i];
      if (v.gone) continue;
      v.history.push(Math.round(v.trust * 100));
      if (v.history.length > 26) v.history.shift();
      if (v.trust < 0.12) {
        v.gone = true; v.leaving = 2.5;
        departed.push(v.name);
        log(w, v.name + ' walked out of the light before dawn.');
      }
    }
    var alive = 0;
    for (var k = 0; k < w.villagers.length; k++) if (!w.villagers[k].gone) alive++;

    w.dawn = {
      night: w.night,
      fuel: Math.round(w.fuel),
      mean: mean,
      inBand: inBand,
      alive: alive,
      emberGain: gain,
      departed: departed,
      report: w.villagers.map(function (v) {
        return { id: v.id, name: v.name, trust: v.trust, gone: v.gone, fed: v.fedTonight, lessons: v.lessons };
      })
    };

    if (departed.length) toast(w, departed.join(' and ') + ' left the clearing.', 'bad');
    if (alive < 2) {
      w.phase = 'over';
      w.over = { win: false, reason: 'the clearing emptied', night: w.night, mean: mean };
    } else if (w.night >= C.nights) {
      w.phase = 'over';
      w.over = { win: true, reason: 'twelve nights kept', night: w.night, mean: mean };
    }
    return w.dawn;
  }

  function nextNight(w) {
    if (w.phase !== 'dawn') return;
    w.night++;
    if (w.night > C.nights) return;
    w.time = 0;
    w.phase = 'night';
    w.fuel = C.fuelStart;
    w.wood = Math.max(8, Math.min(C.woodCap, w.wood + 2));
    w.omen = null;
    w.wind = 0.15;
    w.gust = 0;
    w.windT = 4;
    w.weather = pickWeather(w.rng, w.night);
    w.fireFlash = 0;
    w.fireAsh = 0;
    w.speaker = null;
    for (var i = 0; i < w.villagers.length; i++) {
      var v = w.villagers[i];
      if (v.gone) continue;
      v.taughtBlackout = false;
      v.taughtCold = false;
      v.fedTonight = 0;
      v.satiety = Math.min(100, v.satiety + 42);
      v.omenX = 0.5;
      v.task = null;
      v.path = [{ x: v.spot.x, y: v.spot.y }];
      setState(v, 'walk');
      v.trust = v.neuron.forward(featuresOf(v, w));
      v.startTrust = v.trust;
    }
    toast(w, 'Night ' + w.night + '. The fire is lit again.', 'note');
  }

  function update(w, dt) {
    if (w.phase !== 'night' || w.paused) return;
    dt = Math.min(dt, 0.08);
    w.tick++;
    w.time += dt;
    w.fireFlash = Math.max(0, w.fireFlash - dt * 1.3);
    w.fireAsh = Math.max(0, w.fireAsh - dt * 0.8);

    /* wind */
    w.windT -= dt;
    if (w.windT <= 0) {
      w.windT = 5 + w.rng() * 9;
      w.gust = w.rng() < 0.28 + w.night * 0.01 ? 0.5 + w.rng() * 0.7 : 0;
      if (w.rng() < 0.3) w.windDir = -w.windDir;
      if (w.gust > 0.6) log(w, 'A gust leans on the fire.');
    }
    w.wind += ((0.18 + (w.weather.type === 'rain' ? 0.07 : w.weather.type === 'frost' ? 0.03 : 0) + w.gust) - w.wind) * dt * 1.5;
    w.gust = Math.max(0, w.gust - dt * 0.09);

    var drain = (C.drainBase + w.night * C.drainPerNight) * (1 + w.wind * 0.75) * w.weather.mult;
    w.fuel = Math.max(0, w.fuel - drain * dt);

    if (w.fuel < 22 && !w.guttering) {
      w.guttering = true;
      toast(w, 'The fire is guttering. Wood, or it goes out.', 'bad');
      log(w, 'The fire guttered.');
    } else if (w.fuel > 32) w.guttering = false;

    if (w.omen && w.omen.active) {
      w.omen.t -= dt;
      if (w.omen.t <= 0) resolveOmen(w, w.omen.got >= w.omen.need);
    }

    /* a voice in the circle: the most trusted speaks, the rest listen */
    if (!w.speaker && w.time > 26 && w.time < 28) {
      var best = null;
      for (var i = 0; i < w.villagers.length; i++) {
        var v = w.villagers[i];
        if (!v.gone && (!best || v.trust > best.trust)) best = v;
      }
      if (best) {
        w.speaker = best.id;
        best.speakT = 4.5;
        for (var j = 0; j < w.villagers.length; j++) {
          var o = w.villagers[j];
          if (o !== best && !o.gone) o.charisma = best.trust;
        }
        toast(w, best.name + ' tells the circle what the fire means.', 'note');
      }
    }

    for (var k = 0; k < w.villagers.length; k++) updateVillager(w, w.villagers[k], dt);

    for (var t = w.toasts.length - 1; t >= 0; t--) {
      w.toasts[t].t += dt;
      if (w.toasts[t].t > w.toasts[t].life) w.toasts.splice(t, 1);
    }
    for (var f = w.learnFx.length - 1; f >= 0; f--) {
      w.learnFx[f].t += dt;
      if (w.learnFx[f].t > w.learnFx[f].life) w.learnFx.splice(f, 1);
    }

    if (w.phase !== 'night') return;

    if (w.fuel <= 0) {
      w.phase = 'over';
      w.over = { win: false, reason: 'the fire went out', night: w.night, mean: meanTrust(w) };
      log(w, 'The fire went out on night ' + w.night + '.');
      return;
    }
    if (w.time >= C.nightLength) dawn(w);
  }

  /* Replay a saved run: same seed, same commands at the same ticks, fixed steps.
     The live loop steps at C.step too, so a replay reaches the identical state. */
  function replay(seed, commands, targetTick) {
    var w = createWorld({ seed: seed });
    var byTick = {};
    (commands || []).forEach(function (c) {
      if (!byTick[c.tick]) byTick[c.tick] = [];
      byTick[c.tick].push(c);
    });
    function apply() {
      var list = byTick[w.tick];
      if (!list) return;
      for (var i = 0; i < list.length; i++) doAct(w, list[i].key, list[i].id);
    }
    var guard = 0;
    apply();
    while (w.phase !== 'over' && w.tick < targetTick && guard++ < 600000) {
      if (w.phase === 'dawn') {
        nextNight(w);
        if (w.phase !== 'night') break;
      }
      if (w.phase !== 'night') break;
      update(w, C.step);
      apply();
    }
    return w;
  }

  function stateHash(w) {
    var s = w.seed + '|' + w.night + '|' + Math.round(w.fuel * 100) + '|' + w.wood + '|' + w.embers;
    for (var i = 0; i < w.villagers.length; i++) {
      var v = w.villagers[i];
      s += '|' + Math.round(v.trust * 10000) + ',' + v.state + ',' + Math.round(v.x) + ',' + Math.round(v.y);
      for (var j = 0; j < 8; j++) s += ',' + Math.round(v.neuron.w[j] * 10000);
      s += ',' + Math.round(v.neuron.b * 10000);
    }
    return U.hashStr(s);
  }

  SIX.CONFIG = C;
  SIX.FIRE = FIRE;
  SIX.PILE = PILE;
  SIX.FOLK = FOLK;
  SIX.FEATURES_OF = featuresOf;
  SIX.createWorld = createWorld;
  SIX.pickWeather = pickWeather;
  SIX.updateWorld = update;
  SIX.doAct = doAct;
  SIX.nextNight = nextNight;
  SIX.meanTrust = meanTrust;
  SIX.countInBand = countInBand;
  SIX.stateHash = stateHash;
  SIX.replay = replay;
  SIX.teach = teach;
})(typeof window !== 'undefined' ? window : globalThis);


