/* Six Embers — synthesised night. No samples, no downloads. */
(function (root) {
  'use strict';
  var SIX = (root.SIX = root.SIX || {});

  var A = {
    ctx: null, master: null, muted: false, ready: false,
    fireGain: null, windGain: null, droneGain: null, crackleT: 0
  };

  function noiseBuffer(ctx, seconds) {
    var b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    var d = b.getChannelData(0);
    for (var i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  A.init = function () {
    if (A.ready) return;
    var Ctx = root.AudioContext || root.webkitAudioContext;
    if (!Ctx) return;
    try {
      var ctx = new Ctx();
      A.ctx = ctx;
      var master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      A.master = master;

      var noise = noiseBuffer(ctx, 2);

      /* fire hiss */
      var fs = ctx.createBufferSource();
      fs.buffer = noise; fs.loop = true;
      var fbp = ctx.createBiquadFilter();
      fbp.type = 'bandpass'; fbp.frequency.value = 780; fbp.Q.value = 0.6;
      var fg = ctx.createGain(); fg.gain.value = 0.05;
      fs.connect(fbp); fbp.connect(fg); fg.connect(master);
      fs.start();
      A.fireGain = fg;

      /* night wind */
      var ws = ctx.createBufferSource();
      ws.buffer = noise; ws.loop = true;
      var wlp = ctx.createBiquadFilter();
      wlp.type = 'lowpass'; wlp.frequency.value = 340;
      var wg = ctx.createGain(); wg.gain.value = 0.03;
      ws.connect(wlp); wlp.connect(wg); wg.connect(master);
      ws.start();
      A.windGain = wg;

      /* low drone */
      var dg = ctx.createGain(); dg.gain.value = 0.022;
      dg.connect(master);
      [55, 82.5, 110].forEach(function (f, i) {
        var o = ctx.createOscillator();
        o.type = i === 2 ? 'triangle' : 'sine';
        o.frequency.value = f;
        var g = ctx.createGain(); g.gain.value = i === 2 ? 0.25 : 0.6;
        o.connect(g); g.connect(dg); o.start();
        var lfo = ctx.createOscillator();
        lfo.frequency.value = 0.03 + i * 0.017;
        var lg = ctx.createGain(); lg.gain.value = 0.6;
        lfo.connect(lg); lg.connect(g.gain); lfo.start();
      });
      A.droneGain = dg;
      A.ready = true;
    } catch (e) { /* silence is acceptable */ }
  };

  A.resume = function () {
    if (A.ctx && A.ctx.state === 'suspended') A.ctx.resume();
  };

  A.setMuted = function (m) {
    A.muted = m;
    if (A.master) A.master.gain.setTargetAtTime(m ? 0 : 0.5, A.ctx.currentTime, 0.05);
  };

  A.tick = function (w, dt) {
    if (!A.ready) return;
    var t = A.ctx.currentTime;
    var wet = w.weather && w.weather.type === 'rain';
    if (A.fireGain) A.fireGain.gain.setTargetAtTime(0.02 + (w.fuel / 100) * 0.075, t, 0.2);
    if (A.windGain) A.windGain.gain.setTargetAtTime(0.012 + w.wind * 0.045 + (wet ? 0.03 : 0), t, 0.3);
    if (A.droneGain) A.droneGain.gain.setTargetAtTime(w.fuel < 20 ? 0.008 : 0.022, t, 0.4);

    /* crackle: short filtered noise pops */
    A.crackleT -= dt;
    if (A.crackleT <= 0) {
      A.crackleT = 0.05 + Math.random() * 0.35;
      if (A.ctx.state === 'running' && !A.muted) {
        var ctx = A.ctx;
        var src = ctx.createBufferSource();
        src.buffer = noiseBuffer(ctx, 0.06);
        var f = ctx.createBiquadFilter();
        f.type = 'highpass'; f.frequency.value = 900 + Math.random() * 1400;
        var g = ctx.createGain();
        var amp = (0.015 + Math.random() * 0.05) * (0.4 + w.fuel / 100);
        g.gain.setValueAtTime(amp, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.05 + Math.random() * 0.08);
        src.connect(f); f.connect(g); g.connect(A.master);
        src.start(); src.stop(ctx.currentTime + 0.12);
      }
    }
  };

  function tone(freq, dur, type, gain, slide, delay) {
    if (!A.ready || A.muted) return;
    var ctx = A.ctx, t = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain || 0.14, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(A.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  A.sfx = {
    flare: function () {
      tone(523, 0.5, 'triangle', 0.09, 784);
      tone(784, 0.7, 'sine', 0.05, 1046, 0.05);
    },
    omen: function () {
      tone(220, 0.7, 'sine', 0.06, 330);
      tone(330, 0.5, 'triangle', 0.04, 440, 0.12);
      tone(660, 0.9, 'sine', 0.025, 880, 0.2);
    },
    warmth: function () {
      tone(196, 1.1, 'sine', 0.07, 220);
      tone(294, 1.0, 'sine', 0.04, 330, 0.06);
    },
    ash: function () {
      tone(140, 0.5, 'sawtooth', 0.05, 55);
      tone(90, 0.7, 'sine', 0.06, 40, 0.05);
    },
    dawn: function () {
      [392, 523, 659].forEach(function (f, i) { tone(f, 1.4, 'sine', 0.05, f, i * 0.16); });
    },
    dead: function () {
      tone(180, 1.8, 'sine', 0.08, 55);
      tone(120, 2.2, 'triangle', 0.05, 40, 0.2);
    },
    win: function () {
      [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 1.8, 'triangle', 0.05, f, i * 0.14); });
    }
  };

  SIX.Audio = A;
})(typeof window !== 'undefined' ? window : globalThis);
