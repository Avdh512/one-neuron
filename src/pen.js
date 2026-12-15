'use strict';
/* ------------------------------------------------------------------
   Glimmer Isle — pen.js
   Tiny 1-bit raster toolkit. The world is 768x432 logical pixels
   (rendered through a 384x216 window); everything is drawn with
   Bresenham lines, scanline polygons and an 8x8 ordered-dither matrix.
------------------------------------------------------------------- */

const VW = 384, VH = 216, SCALE = 3, DW = VW * SCALE, DH = VH * SCALE;   // viewport (logical / backing)
const W = 768, H = 432;                                                  // world (logical)

// isometric grid
const N = 64, OX = 384, OY = -6, HW = 12, HH = 6, CLIFF = 6;
const U = { x: HW, y: HH };     // +gx
const V = { x: -HW, y: HH };    // +gy

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
function iso(gx, gy) { return { x: OX + (gx - gy) * HW, y: OY + (gx + gy) * HH }; }
function tileCenter(gx, gy) { const p = iso(gx, gy); return { x: p.x, y: p.y + HH }; }
function tileAtScreen(x, y) {
  const gx = Math.round(((x - OX) / HW + (y - OY) / HH) / 2);
  const gy = Math.round(((y - OY) / HH - (x - OX) / HW) / 2);
  return { gx, gy };
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function lerpPt(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
// point at (a,b) tile-offsets from c, raised by dy pixels
function pt(c, a, b, dy) { return { x: c.x + a * U.x + b * V.x, y: c.y + a * U.y + b * V.y - (dy || 0) }; }

function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}

/* 8x8 Bayer matrix, normalised to (0..1) */
const BAYER = (() => {
  const m = [
    [0, 32, 8, 40, 2, 34, 10, 42], [48, 16, 56, 24, 50, 18, 58, 26],
    [12, 44, 4, 36, 14, 46, 6, 38], [60, 28, 52, 20, 62, 30, 54, 22],
    [3, 35, 11, 43, 1, 33, 9, 41], [51, 19, 59, 27, 49, 17, 57, 25],
    [15, 47, 7, 39, 13, 45, 5, 37], [63, 31, 55, 23, 61, 29, 53, 21],
  ];
  const b = new Float32Array(64);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) b[y * 8 + x] = (m[y][x] + 0.5) / 64;
  return b;
})();

/* 1-bit raster pen writing into a Uint8Array (W*H) */
class Pen {
  constructor(d) { this.d = d; }
  p(x, y, v) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return; this.d[y * W + x] = v === undefined ? 1 : v; }
  g(x, y) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return 0; return this.d[y * W + x]; }
  hline(x, y, len, v) { x = Math.round(x); y = Math.round(y); for (let i = 0; i < len; i++) this.p(x + i, y, v); }
  vline(x, y, len, v) { x = Math.round(x); y = Math.round(y); for (let i = 0; i < len; i++) this.p(x, y + i, v); }
  fill(x, y, w, h, v) { x = Math.round(x); y = Math.round(y); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.p(x + i, y + j, v); }
  box(x, y, w, h, v) { this.hline(x, y, w, v); this.hline(x, y + h - 1, w, v); this.vline(x, y, h, v); this.vline(x + w - 1, y, h, v); }
  line(x0, y0, x1, y1, v) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (let n = 0; n < 4000; n++) {
      this.p(x0, y0, v);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  /* scanline polygon fill; pred(x,y) optionally masks the fill */
  poly(pts, v, pred) {
    let minY = 1e9, maxY = -1e9;
    for (const q of pts) { if (q.y < minY) minY = q.y; if (q.y > maxY) maxY = q.y; }
    const ya = Math.max(0, Math.floor(minY)), yb = Math.min(H - 1, Math.ceil(maxY));
    const n = pts.length, xs = [];
    for (let y = ya; y <= yb; y++) {
      const yc = y + 0.5; xs.length = 0;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        if ((a.y <= yc && b.y > yc) || (b.y <= yc && a.y > yc)) xs.push(a.x + (yc - a.y) / (b.y - a.y) * (b.x - a.x));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const xa = Math.max(0, Math.ceil(xs[k] - 0.5)), xb = Math.min(W - 1, Math.floor(xs[k + 1] - 0.5));
        for (let x = xa; x <= xb; x++) if (!pred || pred(x, y)) this.d[y * W + x] = v === undefined ? 1 : v;
      }
    }
  }
  polyLine(pts, v, closed) {
    const n = pts.length;
    for (let i = 0; i < (closed === false ? n - 1 : n); i++) { const a = pts[i], b = pts[(i + 1) % n]; this.line(a.x, a.y, b.x, b.y, v); }
  }
  tri(a, b, c, v, pred) { this.poly([a, b, c], v, pred); }
  disc(cx, cy, r, v) {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++)
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx, dy = y - cy; if (dx * dx + dy * dy <= r * r) this.p(x, y, v);
      }
  }
  ring(cx, cy, r, v) {
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++)
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        const dx = x - cx, dy = y - cy, d = Math.sqrt(dx * dx + dy * dy);
        if (d <= r + 0.5 && d > r - 0.5) this.p(x, y, v);
      }
  }
}
