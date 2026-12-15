/* Six Embers — one artificial neuron per villager.
   z = b + sum(w[i] * x[i]);  trust = sigmoid(z)
   Weights learn from witnessed events, not from scripted moods. */
(function (root) {
  'use strict';
  var SIX = (root.SIX = root.SIX || {});
  var clamp = SIX.util.clamp;

  var FEATURES = [
    { key: 'warmth',   label: 'warmth',   hint: 'how close the fire feels' },
    { key: 'hunger',   label: 'hunger',   hint: 'an empty belly is a skeptic' },
    { key: 'miracle',  label: 'miracle',  hint: 'saw the god answer, 20 s' },
    { key: 'omen',     label: 'omen',     hint: '1 true · 0 false · 0.5 open' },
    { key: 'peers',    label: 'neighbours', hint: 'mean trust of the circle' },
    { key: 'firelight',label: 'firelight', hint: 'how strong the fire looks' },
    { key: 'loners',   label: 'loneliness', hint: 'nobody at your shoulder' },
    { key: 'charisma', label: 'voice',    hint: 'trust of the last speaker' }
  ];

  function Neuron(seedRng) {
    this.w = [0, 0, 0, 0, 0, 0, 0, 0];
    this.x = [0, 0, 0, 0, 0, 0, 0, 0];
    this.b = 0;
    this.y = 0;
    for (var i = 0; i < 8; i++) this.w[i] = seedRng.range(-0.55, 0.55);
    this.b = seedRng.range(-0.55, 0.55) - 0.5;
  }

  Neuron.sigmoid = function (z) {
    if (z > 30) return 1;
    if (z < -30) return 0;
    return 1 / (1 + Math.exp(-z));
  };

  Neuron.prototype.forward = function (features) {
    var z = this.b;
    for (var i = 0; i < 8; i++) {
      this.x[i] = features[i];
      z += this.w[i] * features[i];
    }
    this.y = Neuron.sigmoid(z);
    return this.y;
  };

  /* Learn from a witnessed event. snapshot = the eight inputs at the moment of
     witnessing; target = what that event says about tending the fire.
     rule:  w += lr * (target - y) * x    b += lr * (target - y)
     Returns {before, after, delta, err}. */
  Neuron.prototype.learn = function (target, features, lr, clampAbs, gain) {
    gain = gain === undefined ? 1 : gain;
    var before = this.forward(features);
    var err = target - before;
    var step = lr * gain;
    for (var i = 0; i < 8; i++) {
      this.w[i] = clamp(this.w[i] + step * err * features[i], -clampAbs, clampAbs);
    }
    this.b = clamp(this.b + step * err, -clampAbs * 1.5, clampAbs * 1.5);
    var after = this.forward(features);
    return { before: before, after: after, delta: after - before, err: err, target: target };
  };

  /* Signed influence per input: w[i] * x[i]. Sorted descending by |value|. */
  Neuron.prototype.influences = function () {
    var out = [];
    for (var i = 0; i < 8; i++) {
      var c = this.w[i] * this.x[i];
      out.push({ i: i, v: c, abs: Math.abs(c), key: FEATURES[i].key, label: FEATURES[i].label });
    }
    out.sort(function (a, b) { return b.abs - a.abs; });
    return out;
  };

  Neuron.prototype.z = function () {
    var z = this.b;
    for (var i = 0; i < 8; i++) z += this.w[i] * this.x[i];
    return z;
  };

  SIX.Neuron = Neuron;
  SIX.FEATURES = FEATURES;
})(typeof window !== 'undefined' ? window : globalThis);
