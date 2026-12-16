'use strict';
/* ------------------------------------------------------------------
   Glimmer Isle — audio.js
   Tiny generative ambience (WebAudio, no samples): surf, wind, a warm
   pad and an occasional far-off bell buoy. Off until you ask for it.
------------------------------------------------------------------- */
class AmbientAudio {
  constructor() {
    this.ctx = null; this.on = false; this.bellTimer = 3.5; this.master = null;
  }
  init() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    const ctx = this.ctx = new AC();
    const master = this.master = ctx.createGain();
    master.gain.value = 0; master.connect(ctx.destination);

    const len = Math.floor(ctx.sampleRate * 5);
    const brown = ctx.createBuffer(1, len, ctx.sampleRate), bd = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; bd[i] = last * 3.4; }
    const white = ctx.createBuffer(1, len, ctx.sampleRate), wd = white.getChannelData(0);
    for (let i = 0; i < len; i++) wd[i] = Math.random() * 2 - 1;

    // rolling surf: brown noise -> lowpass (slowly breathing)
    const src = ctx.createBufferSource(); src.buffer = brown; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480; lp.Q.value = 0.4;
    const sg = ctx.createGain(); sg.gain.value = 0.34;
    src.connect(lp); lp.connect(sg); sg.connect(master); src.start();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.105;
    const lg = ctx.createGain(); lg.gain.value = 0.15; lfo.connect(lg); lg.connect(sg.gain); lfo.start();
    const lfo2 = ctx.createOscillator(); lfo2.frequency.value = 0.043;
    const lg2 = ctx.createGain(); lg2.gain.value = 150; lfo2.connect(lg2); lg2.connect(lp.frequency); lfo2.start();

    // shingle hiss
    const src2 = ctx.createBufferSource(); src2.buffer = white; src2.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1150; bp.Q.value = 0.65;
    const hg = ctx.createGain(); hg.gain.value = 0.021;
    src2.connect(bp); bp.connect(hg); hg.connect(master); src2.start();
    const lfo3 = ctx.createOscillator(); lfo3.frequency.value = 0.071;
    const lg3 = ctx.createGain(); lg3.gain.value = 0.017; lfo3.connect(lg3); lg3.connect(hg.gain); lfo3.start();
    const lfo4 = ctx.createOscillator(); lfo4.frequency.value = 0.071;
    const lg4 = ctx.createGain(); lg4.gain.value = 380; lfo4.connect(lg4); lg4.connect(bp.frequency); lfo4.start();

    // slow pad
    const padGain = ctx.createGain(); padGain.gain.value = 0.05;
    const padFilter = ctx.createBiquadFilter(); padFilter.type = 'lowpass'; padFilter.frequency.value = 620; padFilter.Q.value = 0.4;
    padFilter.connect(padGain); padGain.connect(master);
    const notes = [73.42, 110.0, 146.83, 174.61, 220.0, 329.63];   // D2 A2 D3 F3 A3 E4
    const amps = [0.5, 0.34, 0.3, 0.2, 0.22, 0.1];
    notes.forEach((f, i) => {
      for (const det of [-4, 5]) {
        const o = ctx.createOscillator(); o.type = i < 3 ? 'triangle' : 'sine';
        o.frequency.value = f; o.detune.value = det;
        const g = ctx.createGain(); g.gain.value = amps[i];
        o.connect(g); g.connect(padFilter); o.start();
      }
    });
    const lfo5 = ctx.createOscillator(); lfo5.frequency.value = 0.05;
    const lg5 = ctx.createGain(); lg5.gain.value = 0.024; lfo5.connect(lg5); lg5.connect(padGain.gain); lfo5.start();
    return true;
  }
  setEnabled(on) {
    if (on && !this.ctx) { if (!this.init()) return false; }
    this.on = on;
    if (!this.ctx) return false;
    const t = this.ctx.currentTime;
    if (on) this.ctx.resume().catch(() => {});
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(on ? 0.6 : 0.0, t, 0.35);
    return true;
  }
  tick(dt, running) {
    if (!this.on || !this.ctx || !running) return;
    this.bellTimer -= dt;
    if (this.bellTimer <= 0) { this.bellTimer = 10 + Math.random() * 10; this.bell(); }
  }
  bell() {
    const ctx = this.ctx, t = ctx.currentTime + 0.05, base = 587.33;
    [1, 2.01, 2.98, 4.2].forEach((m, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * m;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05 / (i + 1.3), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.8 / (1 + i * 0.45));
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 3.4);
    });
  }
}
