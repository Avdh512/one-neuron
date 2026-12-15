/* Six Embers — bootstrap, loop, input, saves. */
(function (root) {
  'use strict';
  var SIX = root.SIX;
  var C = SIX.CONFIG;

  var canvas = document.getElementById('stage');
  var renderer = new SIX.Renderer(canvas);
  var UI = SIX.UI;

  var SAVE_KEY = 'sixembers.save';

  var state = {
    world: null,
    selected: null,
    hover: null,
    speed: 1,
    paused: false,
    muted: false,
    lastPhase: null,
    started: false,
    initialSeed: null,
    runSeed: 0,
    commands: [],
    reduceFx: false
  };

  function bestRecord() {
    try { return parseInt(localStorage.getItem('sixembers.best') || '0', 10) || 0; } catch (e) { return 0; }
  }
  function saveBest(n) {
    try {
      if (n > bestRecord()) localStorage.setItem('sixembers.best', String(n));
    } catch (e) {}
  }

  /* ---------- saves: seed + exact command list, replayed at fixed steps ---------- */
  function readSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      var s = JSON.parse(raw);
      if (!s || s.v !== 1 || typeof s.seed !== 'number' || !Array.isArray(s.commands) || typeof s.tick !== 'number') return null;
      return s;
    } catch (e) { return null; }
  }
  function writeSave(w) {
    if (!w || w.phase === 'title' || w.phase === 'over' || !state.started) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 1, seed: state.runSeed, tick: w.tick, night: w.night, phase: w.phase,
        commands: state.commands, savedAt: Date.now()
      }));
    } catch (e) {}
  }
  function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) {} }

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

  function setUrlSeed(seed) {
    try {
      var url = new URL(location.href);
      url.searchParams.set('seed', String(seed));
      history.replaceState(null, '', url);
    } catch (e) {}
  }

  function startRun() {
    var seed = state.initialSeed !== null ? state.initialSeed : randomSeed();
    state.initialSeed = null;
    setUrlSeed(seed);
    state.runSeed = seed;
    state.commands = [];
    clearSave();
    state.world = newWorld(seed);
    state.world.paused = false;
    state.world.phase = 'night';
    state.selected = null;
    try {
      var selId = parseInt(new URLSearchParams(location.search).get('sel'), 10);
      if (!isNaN(selId) && selId >= 0 && selId < state.world.villagers.length) state.selected = selId;
    } catch (e) {}
    state.hover = null;
    state.lastPhase = 'night';
    state.started = true;
    state.paused = false;
    acc = 0;
    UI.setPaused(false);
    UI.hideOverlay();
    UI.clearToasts();
    UI.chrome(true);
    UI.toast('Night 1. Six of them are awake, and the fire is already hungry.', 'note');
    UI.toast('Click a villager to read the mind behind the face.', 'note');
    SIX.Audio.init();
    SIX.Audio.resume();
  }

  function continueRun() {
    var s = readSave();
    if (!s) { startRun(); return; }
    var w = SIX.replay(s.seed, s.commands, s.tick);
    w.onToast = function (t) { UI.toast(t.text, t.kind); };
    w.paused = false;
    state.world = w;
    state.runSeed = s.seed;
    state.commands = s.commands.slice();
    state.selected = null;
    state.hover = null;
    state.paused = false;
    state.initialSeed = null;
    state.lastPhase = 'night';
    state.started = true;
    acc = 0;
    setUrlSeed(s.seed);
    UI.setPaused(false);
    UI.hideOverlay();
    UI.clearToasts();
    UI.chrome(true);
    SIX.Audio.init();
    SIX.Audio.resume();
    UI.toast('Back at the fire: night ' + w.night + '.', 'note');
    UI.sync(w, view(), true);
  }

  function restart() {
    if (state.world) SIX.Audio.sfx.dead();
    startRun();
  }

  /* ---------------- actions ---------------- */
  function act(key) {
    var w = state.world;
    if (!w || w.phase !== 'night' || state.paused) return;
    if ((key === 'ash' || key === 'kindling' || key === 'testimony') &&
        (state.selected === null || w.villagers[state.selected].gone)) {
      UI.toast(key === 'ash' ? 'Ash needs a target: click the believer first.'
        : key === 'kindling' ? 'Click who should carry the bundle.' : 'Click who should speak.', 'bad');
      return;
    }
    var res = SIX.doAct(w, key, state.selected);
    if (!res.ok) { UI.toast(res.msg || 'Nothing happens.', 'bad'); return; }
    if (key !== 'silence') {
      state.commands.push({ tick: w.tick, key: key, id: state.selected });
      writeSave(w);
    }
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
    if (state.paused) { writeSave(w); UI.showPause(); } else UI.hideOverlay();
  }

  function showHelp() {
    var w = state.world;
    if (!w || w.phase !== 'night') return;
    state.paused = true;
    w.paused = true;
    writeSave(w);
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

  /* reduced motion: no camera punch, no shake, no flashing overlay */
  function applyFx() {
    renderer.reduceMotion = state.reduceFx;
    UI.setFx(!state.reduceFx);
    try { localStorage.setItem('sixembers.fx', state.reduceFx ? 'reduced' : 'full'); } catch (e) {}
  }
  function initFx() {
    var saved = null;
    try { saved = localStorage.getItem('sixembers.fx'); } catch (e) {}
    if (saved !== null) state.reduceFx = saved === 'reduced';
    else state.reduceFx = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    applyFx();
  }
  function toggleFx() {
    state.reduceFx = !state.reduceFx;
    applyFx();
    UI.toast(state.reduceFx ? 'Reduced motion: the camera holds still and flashes are off.' : 'Full motion on.', 'note');
  }

  /* ---------------- input ---------------- */
  function toWorld(e) {
    var r = canvas.getBoundingClientRect();
    var x = ((e.clientX - r.left) / r.width) * 480;
    var y = ((e.clientY - r.top) / r.height) * 270;
    return { x: x, y: y };
  }

  canvas.addEventListener('mousemove', function (e) {
    if (e.pointerType === 'touch') return;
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
    state.selected = id;
    state.hover = id;
    UI.sync(state.world, view(), true);
    if (id !== null) SIX.Audio.init();
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'm' || e.key === 'M') { toggleMute(); return; }
    if (e.key === 'f' || e.key === 'F') { toggleFx(); return; }
    if (e.key === ' ' || e.key === 'Spacebar') {
      if (document.activeElement && /^(BUTTON|A)$/.test(document.activeElement.tagName) && UI.overlayOpen()) return;
      e.preventDefault();
      if (state.world && state.world.phase === 'night' && !UI.overlayOpen()) togglePause();
      else if (state.paused) closeHelp();
      return;
    }
    if (UI.overlayOpen()) {
      if (e.key === 'Enter') {
        var btn = document.querySelector('#card .btn');
        if (btn) btn.click();
      } else if (e.key === 'Escape' && state.paused) {
        closeHelp();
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
  var acc = 0;
  var view = function () {
    return { hover: state.hover, selected: state.selected, dt: 0 };
  };

  function loop(now) {
    var real = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;

    var w = state.world;
    if (w) {
      /* fixed steps: the live run and a replayed save walk the same ticks */
      if (w.phase === 'night' && !state.paused) {
        acc += real * state.speed;
        var guard = 0;
        while (acc >= C.step && guard++ < 12) {
          acc -= C.step;
          SIX.updateWorld(w, C.step);
          if (w.phase !== 'night') { acc = 0; break; }
        }
        if (acc > C.step * 12) acc = 0;
      } else {
        acc = 0;
      }

      if (w.phase !== state.lastPhase) {
        state.lastPhase = w.phase;
        if (w.phase === 'dawn') {
          UI.clearToasts();
          UI.showDawn(w.dawn, w);
          SIX.Audio.sfx.dawn();
          saveBest(w.night);
          writeSave(w);
        } else if (w.phase === 'over') {
          UI.showEnd(w.over, w);
          UI.chrome(false);
          clearSave();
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
    cont: continueRun,
    next: function () {
      SIX.nextNight(state.world);
      UI.hideOverlay();
      state.lastPhase = 'night';
      acc = 0;
      writeSave(state.world);
      UI.sync(state.world, view(), true);
    },
    restart: restart,
    pause: togglePause,
    speed: toggleSpeed,
    mute: toggleMute,
    fx: toggleFx,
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
  initFx();
  UI.setSpeed(state.speed);
  UI.chrome(false);
  var saved = readSave();
  UI.showTitle({ record: bestRecord(), seed: state.world.seed, save: saved ? { night: saved.night, phase: saved.phase } : null });
  UI.setMuted(false);
  SIX.Audio.setMuted(false);

  /* ?play=1 skips the title screen (handy for embeds and kiosks) */
  try {
    if (new URLSearchParams(location.search).get('play') === '1') startRun();
  } catch (e) {}

  /* persist when the page is hidden or closed */
  window.addEventListener('pagehide', function () { writeSave(state.world); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) writeSave(state.world); });

  /* unlock audio on the first gesture */
  var unlock = function () { SIX.Audio.init(); SIX.Audio.resume(); window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock);

  requestAnimationFrame(loop);

  SIX.game = { state: state, renderer: renderer, act: act, start: startRun, cont: continueRun, readSave: readSave };
})(typeof window !== 'undefined' ? window : globalThis);
