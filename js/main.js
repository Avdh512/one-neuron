/* Six Embers — bootstrap, loop, input. */
(function (root) {
  'use strict';
  var SIX = root.SIX;
  var C = SIX.CONFIG;

  var canvas = document.getElementById('stage');
  var renderer = new SIX.Renderer(canvas);
  var UI = SIX.UI;

  var state = {
    world: null,
    selected: null,
    hover: null,
    speed: 1,
    paused: false,
    muted: false,
    lastPhase: null,
    started: false
  };

  function bestRecord() {
    try { return parseInt(localStorage.getItem('sixembers.best') || '0', 10) || 0; } catch (e) { return 0; }
  }
  function saveBest(n) {
    try {
      if (n > bestRecord()) localStorage.setItem('sixembers.best', String(n));
    } catch (e) {}
  }

  function newWorld(seed) {
    var w = SIX.createWorld({ seed: seed });
    w.onToast = function (t) { UI.toast(t.text, t.kind); };
    w.paused = true;
    return w;
  }

  function randomSeed() { return (Math.random() * 4294967296) >>> 0; }

  function readUrlSeed() {
    try {
      var q = new URLSearchParams(location.search).get('seed');
      return q ? (parseInt(q, 10) >>> 0) : null;
    } catch (e) { return null; }
  }

  function startRun() {
    var seed = state.initialSeed !== null ? state.initialSeed : randomSeed();
    state.initialSeed = null;
    try {
      var url = new URL(location.href);
      url.searchParams.set('seed', String(seed));
      history.replaceState(null, '', url);
    } catch (e) {}
    state.world = newWorld(seed);
    state.world.paused = false;
    state.world.phase = 'night';
    state.selected = null;
    state.hover = null;
    state.lastPhase = 'night';
    state.started = true;
    state.paused = false;
    UI.setPaused(false);
    UI.hideOverlay();
    UI.clearToasts();
    UI.chrome(true);
    UI.toast('Night 1. Six of them are awake, and the fire is already hungry.', 'note');
    UI.toast('Click a villager to read the mind behind the face.', 'note');
    SIX.Audio.init();
    SIX.Audio.resume();
  }

  function restart() {
    if (state.world) SIX.Audio.sfx.dead();
    startRun();
  }

  /* ---------------- actions ---------------- */
  function act(key) {
    var w = state.world;
    if (!w || w.phase !== 'night' || state.paused) return;
    if (key === 'ash' && (state.selected === null || w.villagers[state.selected].gone)) {
      UI.toast('Ash needs a target: click the believer first.', 'bad');
      return;
    }
    if ((key === 'kindling' || key === 'testimony') && (state.selected === null || w.villagers[state.selected].gone)) {
      UI.toast(key === 'kindling' ? 'Click who should carry the bundle.' : 'Click who should speak.', 'bad');
      return;
    }
    var res = SIX.doAct(w, key, state.selected);
    if (!res.ok) { UI.toast(res.msg || 'Nothing happens.', 'bad'); return; }
    SIX.Audio.init();
    if (key === 'flare') {
      renderer.burst(26, '#ffc75c');
      renderer.ring(240, 146, '#ffc75c');
      renderer.shake = 0.5;
      SIX.Audio.sfx.flare();
    } else if (key === 'omen') {
      renderer.ring(240, 146, '#7fe6d8');
      SIX.Audio.sfx.omen();
    } else if (key === 'warmth') {
      renderer.ring(240, 150, '#ffab4a');
      SIX.Audio.sfx.warmth();
    } else if (key === 'ash') {
      renderer.ring(w.villagers[state.selected].x, w.villagers[state.selected].y - 12, '#6b6488');
      SIX.Audio.sfx.ash();
    } else if (key === 'kindling') {
      renderer.ring(w.villagers[state.selected].x, w.villagers[state.selected].y - 12, '#e9c07a');
      SIX.Audio.sfx.warmth();
    } else if (key === 'testimony') {
      var sp = w.villagers[state.selected];
      renderer.ring(sp.x, sp.y - 14, '#cfc7b4');
      renderer.shake = 0.15;
      SIX.Audio.sfx.omen();
    }
    UI.sync(w, view(), true);
  }

  function cycle(dir) {
    var w = state.world;
    var alive = w.villagers.filter(function (v) { return !v.gone; });
    if (!alive.length) return;
    var idx = alive.findIndex(function (v) { return v.id === state.selected; });
    idx = (idx + dir + alive.length) % alive.length;
    state.selected = alive[idx].id;
    UI.sync(w, view(), true);
  }

  function togglePause() {
    var w = state.world;
    if (!w || w.phase !== 'night') return;
    state.paused = !state.paused;
    w.paused = state.paused;
    UI.setPaused(state.paused);
    if (state.paused) UI.showPause(); else UI.hideOverlay();
  }

  function showHelp() {
    var w = state.world;
    if (!w || w.phase !== 'night') return;
    state.paused = true;
    w.paused = true;
    UI.setPaused(true);
    UI.showHelp();
  }

  function closeHelp() {
    var w = state.world;
    state.paused = false;
    if (w) w.paused = false;
    UI.setPaused(false);
    UI.hideOverlay();
  }

  function toggleSpeed() {
    state.speed = state.speed === 1 ? 2 : state.speed === 2 ? 3 : 1;
    UI.setSpeed(state.speed);
  }

  function toggleMute() {
    state.muted = !state.muted;
    SIX.Audio.init();
    SIX.Audio.setMuted(state.muted);
    UI.setMuted(state.muted);
  }

  /* ---------------- input ---------------- */
  function toWorld(e) {
    var r = canvas.getBoundingClientRect();
    var x = ((e.clientX - r.left) / r.width) * 480;
    var y = ((e.clientY - r.top) / r.height) * 270;
    return { x: x, y: y };
  }

  canvas.addEventListener('mousemove', function (e) {
    var p = toWorld(e);
    var id = renderer.hitTest(state.world, p.x, p.y);
    state.hover = id;
    canvas.style.cursor = id !== null ? 'pointer' : 'default';
  });
  canvas.addEventListener('mouseleave', function () { state.hover = null; });

  canvas.addEventListener('pointerdown', function (e) {
    if (UI.overlayOpen()) return;
    if (!state.world || state.world.phase === 'title') return;
    var p = toWorld(e);
    var id = renderer.hitTest(state.world, p.x, p.y);
    if (id !== null) {
      state.selected = id;
      UI.sync(state.world, view(), true);
      SIX.Audio.init();
    } else {
      state.selected = null;
      UI.sync(state.world, view(), true);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'm' || e.key === 'M') { toggleMute(); return; }
    if (e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      if (state.world && state.world.phase === 'night') togglePause();
      return;
    }
    if (UI.overlayOpen()) {
      if (e.key === 'Enter') {
        var btn = document.querySelector('#card .btn');
        if (btn) btn.click();
      }
      return;
    }
    if (!state.world) return;
    if (e.key === 's' || e.key === 'S') { toggleSpeed(); return; }
    if (e.key === 'Tab') { e.preventDefault(); cycle(e.shiftKey ? -1 : 1); return; }
    if (e.key === 'Escape') { state.selected = null; UI.sync(state.world, view(), true); return; }
    if (e.key === 'w' || e.key === 'W') { document.getElementById('p-why').click(); return; }
    if (e.key === 'h' || e.key === 'H') { showHelp(); return; }
    if (e.key === 'r' || e.key === 'R') { restart(); return; }
    var map = { '1': 'flare', '2': 'omen', '3': 'warmth', '4': 'ash', '5': 'kindling', '6': 'testimony', '7': 'silence' };
    if (map[e.key]) act(map[e.key]);
  });

  /* ---------------- loop ---------------- */
  var last = performance.now();
  var view = function () {
    return { hover: state.hover, selected: state.selected, dt: 0 };
  };

  function loop(now) {
    var real = Math.min(0.05, (now - last) / 1000);
    last = now;

    var w = state.world;
    if (w) {
      var simDt = real * state.speed;
      if (w.phase === 'night' && !state.paused) SIX.updateWorld(w, simDt);

      if (w.phase !== state.lastPhase) {
        state.lastPhase = w.phase;
        if (w.phase === 'dawn') {
          UI.clearToasts();
          UI.showDawn(w.dawn, w);
          SIX.Audio.sfx.dawn();
          saveBest(w.night);
        } else if (w.phase === 'over') {
          UI.showEnd(w.over, w);
          UI.chrome(false);
          saveBest(w.over.win ? C.nights : w.night);
          if (w.over.win) SIX.Audio.sfx.win(); else SIX.Audio.sfx.dead();
        }
      }

      renderer.frame(w, { hover: state.hover, selected: state.selected, dt: real });
      UI.sync(w, view());
      SIX.Audio.tick(w, real);
    }
    requestAnimationFrame(loop);
  }

  /* ---------------- boot ---------------- */
  UI.init({
    start: startRun,
    next: function () {
      SIX.nextNight(state.world);
      UI.hideOverlay();
      state.lastPhase = 'night';
      UI.sync(state.world, view(), true);
    },
    restart: restart,
    pause: togglePause,
    speed: toggleSpeed,
    mute: toggleMute,
    act: act,
    help: showHelp,
    helpClose: closeHelp,
    select: function (id) { state.selected = id; UI.sync(state.world, view(), true); },
    render: function () { UI.sync(state.world, view(), true); },
    onOverlayClick: function () {}
  });

  state.initialSeed = readUrlSeed();
  state.world = newWorld(state.initialSeed !== null ? state.initialSeed : randomSeed());
  state.world.phase = 'title';
  UI.setSpeed(state.speed);
  UI.chrome(false);
  UI.showTitle({ record: bestRecord(), seed: state.world.seed });
  UI.setMuted(false);
  SIX.Audio.setMuted(false);

  /* unlock audio on the first gesture */
  var unlock = function () { SIX.Audio.init(); SIX.Audio.resume(); window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock);

  requestAnimationFrame(loop);

  SIX.game = { state: state, renderer: renderer, act: act, start: startRun };
})(typeof window !== 'undefined' ? window : globalThis);

