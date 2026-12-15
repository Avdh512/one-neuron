/* Six Embers — small utilities. No DOM, runs in the browser and in node. */
(function (root) {
  'use strict';
  var SIX = (root.SIX = root.SIX || {});

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function inv(a, b, v) { return b === a ? 0 : clamp((v - a) / (b - a), 0, 1); }
  function smooth(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function sign(v) { return v < 0 ? -1 : v > 0 ? 1 : 0; }

  /* mulberry32 — tiny, fast, deterministic. */
  function rng(seed) {
    var a = seed >>> 0;
    var f = function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.range = function (lo, hi) { return lo + f() * (hi - lo); };
    f.int = function (lo, hi) { return Math.floor(lo + f() * (hi - lo + 1)); };
    f.pick = function (arr) { return arr[Math.floor(f() * arr.length)]; };
    f.chance = function (p) { return f() < p; };
    return f;
  }

  function hashStr(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  /* 4x4 ordered dither threshold, 0..1 */
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function bayer(x, y) { return (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16; }

  function fmt(n, d) { return (+n).toFixed(d === undefined ? 2 : d); }
  function pct(v) { return Math.round(v * 100) + '%'; }

  SIX.util = {
    clamp: clamp, lerp: lerp, inv: inv, smooth: smooth, sign: sign,
    rng: rng, hashStr: hashStr, bayer: bayer, fmt: fmt, pct: pct
  };
})(typeof window !== 'undefined' ? window : globalThis);
