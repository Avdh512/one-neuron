/* Six Embers — pixel art. Everything is drawn in code at 480x270. */
(function (root) {
  'use strict';
  var SIX = (root.SIX = root.SIX || {});
  var U = SIX.util;
  var clamp = U.clamp;

  var PAL = {
    ink: '#0a0912', night: '#121020', dusk: '#1a1630', haze: '#262041', stone: '#3a3550',
    fog: '#585274', ash: '#8b85a2', bone: '#cfc7b4', linen: '#f0e9d8',
    moss0: '#18251b', moss1: '#253a22', moss2: '#304827', moss3: '#3d5a30', moss4: '#557441',
    dirt0: '#2b2117', dirt1: '#3b2f20', dirt2: '#4d3d29', dirt3: '#63503a',
    wood0: '#241810', wood1: '#3a2719', wood2: '#543b26', wood3: '#715334',
    skin: '#e9b78e', skin2: '#c78f68', hair1: '#5a2f1e', hair2: '#c9a06a',
    fire0: '#93291c', fire1: '#cf4522', fire2: '#f97c26', fire3: '#ffb648', fire4: '#ffe9a8',
    cyan: '#6fe3d4', cyanDim: '#2e756f'
  };

  function rect(g, x, y, w, h, c) {
    g.fillStyle = c;
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function px(g, x, y, c) { rect(g, x, y, 1, 1, c); }

  function disc(g, cx, cy, r, c) {
    g.fillStyle = c;
    for (var y = -r; y <= r; y++) {
      var half = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
      g.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1);
    }
  }
  function discDither(g, cx, cy, r, c, thresh, seed) {
    g.fillStyle = c;
    for (var y = -r; y <= r; y++) {
      var half = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
      for (var x = -half; x <= half; x++) {
        if (U.bayer(cx + x + seed, cy + y + seed) < thresh) {
          g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
        }
      }
    }
  }
  function shadow(g, x, y, rx, ry, alpha) {
    g.save();
    g.globalAlpha = alpha === undefined ? 0.35 : alpha;
    g.fillStyle = PAL.ink;
    for (var j = -ry; j <= ry; j++) {
      var w = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (j * j) / (ry * ry + 0.001))));
      g.fillRect(Math.round(x - w), Math.round(y + j), w * 2, 1);
    }
    g.restore();
  }
  function shade(hex, f) {
    var n = parseInt(hex.slice(1), 16);
    var r = clamp(((n >> 16) & 255) * f, 0, 255) | 0;
    var g2 = clamp(((n >> 8) & 255) * f, 0, 255) | 0;
    var b = clamp((n & 255) * f, 0, 255) | 0;
    return 'rgb(' + r + ',' + g2 + ',' + b + ')';
  }

  /* ---------------- trees ---------------- */
  function tree(g, x, y, s, rng) {
    var th = Math.round(12 * s);
    var cr = Math.round(20 * s);
    var cx = x, cy = y - th - cr * 0.45;
    shadow(g, x, y + 1, cr * 0.85, 4, 0.32);

    /* trunk */
    rect(g, x - Math.max(2, 3 * s), y - th, Math.max(3, 6 * s), th + 2, PAL.wood0);
    rect(g, x - 1, y - th, Math.max(1, 3 * s), th, PAL.wood1);
    rect(g, x + Math.max(1, 2 * s), y - th, 1, th, PAL.wood2);

    /* canopy built from many small clusters so the edge stays irregular */
    var blobs = [];
    for (var i = 0; i < 18; i++) {
      var a = (i / 18) * Math.PI * 2 + rng.range(-0.18, 0.18);
      var rad = cr * (0.42 + rng() * 0.52);
      blobs.push({
        x: cx + Math.cos(a) * rad,
        y: cy + Math.sin(a) * rad * 0.68,
        r: cr * (0.26 + rng() * 0.18)
      });
    }
    /* deep shadow under the mass */
    disc(g, cx, cy + 3, cr * 0.92, PAL.moss0);
    for (var b = 0; b < blobs.length; b++) disc(g, blobs[b].x, blobs[b].y + 1, blobs[b].r, PAL.moss1);
    for (var b2 = 0; b2 < blobs.length; b2++) disc(g, blobs[b2].x - 1, blobs[b2].y - 1, blobs[b2].r * 0.86, PAL.moss2);
    /* moonlit clusters, upper left */
    for (var h = 0; h < 11; h++) {
      var hx = cx - cr * 0.28 + rng.range(-0.45, 0.42) * cr;
      var hy = cy - cr * 0.3 + rng.range(-0.4, 0.28) * cr;
      disc(g, hx, hy, cr * rng.range(0.12, 0.22), PAL.moss3);
    }
    discDither(g, cx - cr * 0.32, cy - cr * 0.4, cr * 0.46, PAL.moss4, 0.38, Math.round(rng() * 16));
    /* bottom rim stays dark */
    for (var r = 0; r < 22; r++) {
      var ang = Math.PI * (0.1 + 0.8 * rng());
      px(g, cx + Math.cos(ang) * cr * 0.86, cy + Math.sin(ang) * cr * 0.6, PAL.moss0);
    }
    /* leaf specks */
    for (var k = 0; k < 16 * s; k++) {
      var lx = cx + rng.range(-cr * 0.85, cr * 0.85);
      var ly = cy + rng.range(-cr * 0.62, cr * 0.62);
      if (Math.hypot(lx - cx, (ly - cy) * 1.5) < cr * 0.8) {
        px(g, lx, ly, rng() < 0.45 ? PAL.moss4 : (rng() < 0.5 ? PAL.moss1 : PAL.moss0));
      }
    }
  }

  function bush(g, x, y, r, rng) {
    shadow(g, x, y + 1, r, 3, 0.25);
    disc(g, x, y - r * 0.4, r, PAL.moss0);
    disc(g, x - 1, y - r * 0.55, r * 0.82, PAL.moss1);
    disc(g, x - r * 0.2, y - r * 0.7, r * 0.5, PAL.moss2);
    for (var i = 0; i < r * 2; i++) px(g, x + rng.range(-r, r), y - r * 0.8 + rng.range(-r, r * 0.4), PAL.moss3);
  }

  /* ---------------- cabin ---------------- */
  function cabin(g, x, y, s, flip, rng) {
    var w = Math.round(64 * s), h = Math.round(24 * s);
    var left = x - w / 2;
    shadow(g, x, y + 2, w * 0.56, 6, 0.45);

    /* stone footing */
    rect(g, left - 1, y - 4, w + 2, 5, '#2a2434');
    for (var st = 0; st < w; st += 7) {
      rect(g, left + st, y - 4, 5, 3, '#38324a');
      px(g, left + st + 1, y - 3, '#494260');
    }
    /* log wall */
    rect(g, left, y - h, w, h, PAL.wood1);
    for (var r = 0; r < h; r += 4) {
      rect(g, left, y - h + r, w, 1, PAL.wood0);
      rect(g, left, y - h + r + 1, w, 1, PAL.wood2);
      rect(g, left, y - h + r + 2, w, 1, '#46301f');
      /* log ends */
      rect(g, left + 1, y - h + r, 2, 4, PAL.wood0);
      rect(g, left + w - 3, y - h + r, 2, 4, PAL.wood0);
    }
    /* corner beams */
    rect(g, left, y - h, 2, h, PAL.wood0);
    rect(g, left + w - 2, y - h, 2, h, PAL.wood0);

    /* roof */
    var rh = Math.round(17 * s);
    for (var i = 0; i < rh; i++) {
      var frac = i / rh;
      var ww = Math.round((w + 14) - frac * (w * 0.52));
      var yy = y - h - i;
      rect(g, x - ww / 2, yy, ww, 1, i < 2 ? '#1a1424' : '#2a2238');
      /* shingle courses */
      if (i % 3 === 0) {
        for (var sh = -ww / 2 + 2; sh < ww / 2 - 2; sh += 5) {
          px(g, x + sh + (i % 2) * 2, yy, '#3a3049');
          px(g, x + sh + (i % 2) * 2, yy + 1, '#211a2e');
        }
      }
    }
    rect(g, x - w / 2 - 7, y - h - 1, w + 14, 2, '#181222');
    rect(g, x - 4, y - h - rh - 1, 8, 1, '#443a58');

    /* door */
    var dx = flip ? left + w - 20 : left + 8;
    rect(g, dx - 1, y - 18, 14, 18, PAL.wood0);
    rect(g, dx, y - 17, 12, 17, '#1a1210');
    for (var dp = 0; dp < 12; dp += 4) rect(g, dx + dp + 1, y - 17, 1, 17, '#241a14');
    rect(g, dx + 8, y - 9, 2, 2, PAL.hair2);
    rect(g, dx, y - 19, 12, 2, PAL.wood2);

    /* window */
    var wx = flip ? left + 8 : left + w - 26;
    rect(g, wx - 2, y - 21, 18, 14, PAL.wood0);
    rect(g, wx, y - 19, 14, 10, '#ffb45a');
    rect(g, wx, y - 19, 14, 2, '#ffe0a0');
    rect(g, wx + 6, y - 19, 2, 10, PAL.wood0);
    rect(g, wx, y - 15, 14, 1, PAL.wood0);
    rect(g, wx - 2, y - 21, 18, 1, PAL.wood2);

    /* chimney + smoke */
    var chx = flip ? left + w - 14 : left + 6;
    rect(g, chx, y - h - 16, 7, 14, '#332c44');
    rect(g, chx, y - h - 16, 7, 2, '#4a4160');
    rect(g, chx + 2, y - h - 15, 2, 12, '#2a2438');
    var rng2 = rng;
    for (var p = 0; p < 7; p++) {
      var sy = y - h - 19 - p * 5;
      var sx = chx + 4 + Math.sin(p * 0.8 + rng2() * 2) * (2 + p * 0.5);
      g.globalAlpha = Math.max(0, 0.2 - p * 0.025);
      disc(g, sx, sy, 2 + p * 0.42, PAL.ash);
      g.globalAlpha = 1;
    }
    /* woodpile against the wall */
    if (!flip) {
      for (var lw = 0; lw < 3; lw++) {
        rect(g, left + w - 12, y - 6 - lw * 3, 11, 3, PAL.wood1);
        rect(g, left + w - 12, y - 6 - lw * 3, 11, 1, PAL.wood2);
      }
    }
  }

  /* ---------------- totem ---------------- */
  function obelisk(g, x, y) {
    shadow(g, x, y + 1, 22, 5, 0.5);
    /* plinth */
    rect(g, x - 15, y - 6, 30, 6, '#332e46');
    rect(g, x - 14, y - 8, 28, 3, '#413b57');
    rect(g, x - 11, y - 9, 22, 2, '#4d4665');
    /* post */
    var top = y - 50;
    rect(g, x - 7, top, 14, 42, PAL.wood1);
    rect(g, x - 7, top, 2, 42, PAL.wood2);
    rect(g, x + 4, top, 3, 42, PAL.wood0);
    for (var i = 0; i < 42; i += 6) {
      rect(g, x - 7, top + i, 14, 1, PAL.wood0);
    }
    /* wings */
    for (var w = 0; w < 4; w++) {
      rect(g, x - 17 - w * 3, top + 12 + w * 2, 10, 2, w % 2 ? PAL.wood2 : PAL.wood1);
      rect(g, x + 7 + w * 3, top + 12 + w * 2, 10, 2, w % 2 ? PAL.wood2 : PAL.wood1);
      px(g, x - 8 - w * 3, top + 12 + w * 2, PAL.wood0);
      px(g, x + 16 + w * 3, top + 12 + w * 2, PAL.wood0);
    }
    /* upper face */
    rect(g, x - 6, top + 3, 12, 12, '#5c412a');
    rect(g, x - 5, top + 4, 10, 2, '#6d4e33');
    rect(g, x - 4, top + 8, 3, 2, '#241a12');
    rect(g, x + 2, top + 8, 3, 2, '#241a12');
    px(g, x - 3, top + 8, PAL.cyan);
    px(g, x + 3, top + 8, PAL.cyan);
    rect(g, x - 3, top + 12, 7, 1, '#241a12');
    px(g, x, top + 11, '#6d4e33');
    /* lower face */
    rect(g, x - 5, top + 20, 10, 10, '#5c412a');
    rect(g, x - 3, top + 23, 2, 2, '#241a12');
    rect(g, x + 2, top + 23, 2, 2, '#241a12');
    rect(g, x - 2, top + 27, 5, 1, '#241a12');
    /* carved runes */
    px(g, x, top + 34, PAL.cyanDim);
    rect(g, x - 2, top + 37, 5, 1, PAL.cyanDim);
    px(g, x + 1, top + 40, PAL.cyanDim);
    /* cap and moss */
    rect(g, x - 9, top - 2, 18, 3, PAL.wood0);
    rect(g, x - 7, top - 3, 14, 1, PAL.wood2);
    rect(g, x - 7, top + 16, 4, 2, PAL.moss2);
    rect(g, x + 3, top + 30, 4, 2, PAL.moss1);
    rect(g, x - 9, y - 9, 5, 3, PAL.moss2);
    disc(g, x - 19, y - 1, 3, '#2c2840');
    disc(g, x + 20, y, 4, '#302b44');
    disc(g, x + 15, y - 2, 2, '#3a3450');
  }

  /* ---------------- fence ---------------- */
  function fence(g, x, y, len, horiz) {
    for (var i = 0; i < len; i += 9) {
      if (horiz) {
        rect(g, x + i, y - 9, 2, 10, PAL.wood1);
        rect(g, x + i, y - 9, 1, 10, PAL.wood2);
        rect(g, x + i, y - 7, 9, 1, PAL.wood1);
        rect(g, x + i, y - 4, 9, 1, PAL.wood0);
        px(g, x + i + 1, y - 10, PAL.wood2);
      } else {
        rect(g, x, y + i, 10, 2, PAL.wood1);
      }
    }
  }

  function lanternPost(g, x, y, h) {
    rect(g, x, y - h, 2, h, PAL.wood1);
    rect(g, x, y - h, 1, h, PAL.wood2);
    rect(g, x - 4, y - h, 10, 2, PAL.wood0);
    rect(g, x - 2, y - h + 4, 6, 7, '#3a2c1e');
    rect(g, x - 1, y - h + 5, 4, 5, '#ffb45a');
    px(g, x, y - h + 6, '#ffe0a0');
    var grd = g.createRadialGradient(x + 1, y - h + 7, 0, x + 1, y - h + 7, 26);
    grd.addColorStop(0, 'rgba(255,170,70,0.22)');
    grd.addColorStop(1, 'rgba(255,170,70,0)');
    g.fillStyle = grd;
    g.fillRect(x - 26, y - h - 18, 54, 54);
  }

  /* ---------------- ground ---------------- */
  function hash2(x, y, s) {
    var n = (x * 374761393 + y * 668265263 + s * 1274126177) | 0;
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  function vnoise(x, y, s) {
    var xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    var a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s);
    var c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
    return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
  }
  function fbm(x, y, s) {
    return vnoise(x, y, s) * 0.55 + vnoise(x * 2.1, y * 2.1, s + 7) * 0.3 + vnoise(x * 4.3, y * 4.3, s + 13) * 0.15;
  }

  function ground(g, rng) {
    rect(g, 0, 0, 480, 270, PAL.moss1);

    /* one chunky noise field instead of stacked circles */
    var nc = document.createElement('canvas');
    nc.width = 240; nc.height = 135;
    var ng = nc.getContext('2d');
    var img = ng.createImageData(240, 135);
    var tones = [PAL.moss1, PAL.moss2, PAL.moss3, PAL.moss3];
    for (var yy = 0; yy < 135; yy++) {
      for (var xx = 0; xx < 240; xx++) {
        var v = fbm(xx * 0.055, yy * 0.055, 3);
        var idx = v < 0.40 ? 0 : v < 0.54 ? 1 : v < 0.68 ? 2 : 3;
        var col = tones[idx];
        /* warm the grass toward the fire a little */
        var d = Math.hypot(xx - 120, yy - 76);
        var warm = d < 40 ? (40 - d) / 40 : 0;
        var i4 = (yy * 240 + xx) * 4;
        var r = parseInt(col.slice(1, 3), 16), gg = parseInt(col.slice(3, 5), 16), b = parseInt(col.slice(5, 7), 16);
        img.data[i4] = Math.min(255, r + warm * 14);
        img.data[i4 + 1] = Math.min(255, gg + warm * 9);
        img.data[i4 + 2] = Math.min(255, b + warm * 2);
        img.data[i4 + 3] = 255;
      }
    }
    ng.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(nc, 0, 0, 480, 270);

    /* paths, narrow and pebbled */
    var paths = [
      [[240, 158], [214, 138], [182, 128], [150, 118], [116, 106], [94, 98]],
      [[240, 158], [268, 138], [302, 128], [340, 117], [374, 104], [392, 96]],
      [[240, 158], [240, 186], [234, 214], [228, 244], [222, 270]]
    ];
    for (var p = 0; p < paths.length; p++) {
      var pts = paths[p];
      for (var s = 0; s < pts.length - 1; s++) {
        var a = pts[s], b = pts[s + 1];
        var len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (var d2 = 0; d2 <= len; d2++) {
          var t = d2 / len;
          var x2 = a[0] + (b[0] - a[0]) * t, y2 = a[1] + (b[1] - a[1]) * t;
          var halfW = 6.2 + Math.sin((s + t) * 5.3) * 1.5 + Math.sin(t * 11) * 1.1;
          /* dither the edges so the path does not look poured */
          for (var row = -3; row <= 3; row++) {
            var edge = Math.abs(row) / 3;
            var ww = halfW * (1 - edge * 0.55);
            if (U.bayer(x2 + row * 3, y2 + row) > edge * 0.8 + 0.2) {
              rect(g, x2 - ww, y2 + row, ww * 2, 1, row === 0 ? PAL.dirt2 : PAL.dirt1);
            }
          }
          if (Math.floor(d2) % 8 === 0) px(g, x2 + rng.range(-3, 3), y2 + rng.range(-2, 2), PAL.dirt3);
        }
      }
    }
    /* worn ground at the fire */
    for (var fy = -18; fy <= 18; fy++) {
      for (var fx = -32; fx <= 32; fx++) {
        var e = (fx * fx) / (32 * 32) + (fy * fy) / (18 * 18);
        if (e > 1) continue;
        if (U.bayer(fx + 240, fy + 158) > e * 0.6 + 0.25) {
          px(g, 240 + fx, 158 + fy, e < 0.6 ? PAL.dirt2 : PAL.dirt1);
        }
      }
    }

    /* grass blades in clumps */
    for (var c2 = 0; c2 < 130; c2++) {
      var gx = rng.range(4, 476), gy = rng.range(40, 268);
      if (Math.hypot(gx - 240, gy - 154) < 34) continue;
      var blades = rng.int(2, 6);
      for (var bl = 0; bl < blades; bl++) {
        var bx = gx + rng.range(-6, 6), by = gy + rng.range(-3, 3);
        var col2 = rng() < 0.3 ? PAL.moss4 : rng() < 0.55 ? PAL.moss3 : PAL.moss0;
        px(g, bx, by, col2);
        px(g, bx, by - 1, col2);
        if (rng() < 0.5) px(g, bx + 1, by - 2, col2);
        if (rng() < 0.3) px(g, bx - 1, by - 1, col2);
      }
    }

    /* flowers and mushrooms */
    for (var f = 0; f < 40; f++) {
      var fx2 = rng.range(10, 470), fy2 = rng.range(48, 262);
      if (Math.hypot(fx2 - 240, fy2 - 154) < 34) continue;
      if (rng() < 0.7) {
        var fc = rng() < 0.5 ? '#cfc6ad' : (rng() < 0.5 ? '#93a2c8' : '#c98f6a');
        px(g, fx2, fy2, fc); px(g, fx2 + 1, fy2 - 1, fc); px(g, fx2 - 1, fy2 - 1, fc);
        if (rng() < 0.4) px(g, fx2 + 1, fy2, fc);
      } else {
        rect(g, fx2, fy2 - 2, 3, 2, '#b0705a');
        px(g, fx2 + 1, fy2 - 3, '#d0907a');
        px(g, fx2, fy2, '#8f8272');
        px(g, fx2 + 2, fy2, '#8f8272');
      }
    }
    /* pebbles */
    for (var pb = 0; pb < 30; pb++) {
      var pxp = rng.range(20, 460), pyp = rng.range(50, 260);
      disc(g, pxp, pyp, rng.int(1, 2), rng() < 0.5 ? '#3a3450' : '#2e2a40');
    }
  }

  function buildScenery(seed) {
    var cv = document.createElement('canvas');
    cv.width = 480; cv.height = 270;
    var g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    var rng = U.rng(seed ^ 0x9e3779b9);

    ground(g, rng);

    /* back tree band */
    var back = [
      [6, 50, 1.2], [44, 34, 1.35], [94, 22, 1.05], [148, 16, 0.95], [196, 10, 0.85],
      [284, 8, 0.9], [332, 16, 1.0], [378, 22, 1.1], [432, 34, 1.3], [472, 50, 1.15]
    ];
    for (var b = 0; b < back.length; b++) tree(g, back[b][0], back[b][1], back[b][2], rng);

    cabin(g, 84, 108, 1.0, false, rng);
    cabin(g, 396, 100, 1.0, true, rng);
    cabin(g, 228, 58, 0.62, false, rng);

    obelisk(g, 240, 118);

    /* side and corner trees */
    var side = [
      [22, 96, 1.2], [46, 146, 0.95], [8, 180, 0.9], [60, 200, 1.0], [18, 130, 0.8],
      [458, 120, 1.15], [436, 164, 0.95], [474, 194, 0.95], [412, 204, 1.0], [462, 152, 0.8],
      [14, 238, 1.15], [52, 248, 0.95], [96, 256, 0.85],
      [452, 250, 1.2], [410, 254, 0.95], [368, 262, 0.8],
      [128, 50, 0.78], [352, 46, 0.82],
      [74, 30, 0.95], [406, 28, 1.0], [168, 34, 0.7], [306, 30, 0.72]
    ];
    for (var s = 0; s < side.length; s++) tree(g, side[s][0], side[s][1], side[s][2], rng);

    /* shrubs framing the clearing */
    bush(g, 128, 128, 8, rng);
    bush(g, 156, 214, 7, rng);
    bush(g, 320, 226, 8, rng);
    bush(g, 356, 210, 6, rng);
    bush(g, 196, 92, 7, rng);
    bush(g, 292, 96, 6, rng);

    fence(g, 24, 216, 54, true);
    fence(g, 398, 220, 46, true);
    lanternPost(g, 98, 122, 28);
    lanternPost(g, 382, 112, 28);

    /* canopy shadow at the edges */
    var vg = g.createRadialGradient(240, 152, 78, 240, 152, 260);
    vg.addColorStop(0, 'rgba(6,5,12,0)');
    vg.addColorStop(1, 'rgba(6,5,12,0.62)');
    g.fillStyle = vg;
    g.fillRect(0, 0, 480, 270);

    return cv;
  }

  /* ---------------- characters ---------------- */
  var SW = 30, SH = 42, GROUND = 37;
  var BOOT = '#2a1d16', BOOT2 = '#3d2b1f';

  function drawChar(g, sp, pose, frame, t) {
    var cx = 15;
    var sit = pose === 'sit' || pose === 'shun';
    var walk = pose === 'walk';
    var bob = 0;
    if (walk) bob = (frame % 2 === 0) ? 0 : -1;
    else if (pose === 'idle') bob = Math.sin(t * 1.7 + (sp.name.charCodeAt(0) % 7)) > 0.6 ? -1 : 0;
    if (pose === 'pray') bob = Math.sin(t * 2.2) > 0 ? -1 : 0;

    var y = GROUND + bob;
    var hemY = sit ? y - 2 : y - 4;
    var shoulderY = hemY - (sit ? 7 : 12);
    var headTop = shoulderY - 9;
    var wTop = 8;
    var wBot = sit ? 10 : 11;
    var cloak = sp.cloak, cloakD = sp.cloakDark;
    var skin = sp.skin, skinD = shade(sp.skin, 0.76);
    var back = pose === 'shun';

    /* 1px dark rim keeps the silhouette readable at night */
    for (var oy = shoulderY - 1; oy <= hemY + 1; oy++) {
      var ot = clamp((oy - shoulderY) / Math.max(1, hemY - shoulderY), 0, 1);
      var ow = Math.round(wTop + (wBot - wTop) * ot) + 2;
      rect(g, cx - Math.floor(ow / 2), oy, ow, 1, '#171220');
    }
    rect(g, cx - 5, headTop - 2, 11, 11, '#171220');

    /* legs and boots under the hem */
    if (!sit) {
      if (walk) {
        var ph = frame % 4;
        var la = [0, 2, 0, -2][ph], lb = [0, -2, 0, 2][ph];
        rect(g, cx - 3 + la, y - 4, 2, 2, cloakD);
        rect(g, cx + 1 + lb, y - 4, 2, 2, cloakD);
        rect(g, cx - 4 + la, y - 2, 3, 2, BOOT);
        rect(g, cx + 1 + lb, y - 2, 3, 2, BOOT);
        px(g, cx - 4 + la, y - 2, BOOT2); px(g, cx + 1 + lb, y - 2, BOOT2);
      } else {
        rect(g, cx - 3, y - 4, 2, 2, cloakD);
        rect(g, cx + 1, y - 4, 2, 2, cloakD);
        rect(g, cx - 4, y - 2, 3, 2, BOOT);
        rect(g, cx + 1, y - 2, 3, 2, BOOT);
      }
    } else {
      /* knees tucked in front */
      rect(g, cx - 7, y - 4, 14, 2, cloakD);
      rect(g, cx - 6, y - 4, 12, 1, cloak);
      rect(g, cx - 7, y - 2, 3, 2, BOOT);
      rect(g, cx + 4, y - 2, 3, 2, BOOT);
    }

    /* torso */
    for (var yy = shoulderY; yy <= hemY; yy++) {
      var tt = (yy - shoulderY) / Math.max(1, hemY - shoulderY);
      var w = Math.round(wTop + (wBot - wTop) * tt);
      if (tt > 0.8) w += 0;
      var left = cx - Math.floor(w / 2);
      rect(g, left, yy, w, 1, cloak);
      rect(g, left, yy, 1, 1, cloakD);
      rect(g, left + w - 1, yy, 1, 1, shade(cloak, 1.14));
      if (sp.build === 'robe' && tt > 0.4 && tt < 0.9) {
        if ((yy + 1) % 3 === 0) { px(g, left + 3, yy, cloakD); px(g, left + w - 4, yy, cloakD); }
      }
    }
    /* hem */
    for (var hx = -5; hx <= 5; hx += 2) {
      px(g, cx + hx + (frame % 2), hemY + 1, cloakD);
    }
    /* center seam / opening */
    if (sp.build !== 'robe') {
      for (var sy = shoulderY + 4; sy < hemY - 1; sy += 2) {
        px(g, cx - 1, sy, cloakD);
      }
    }

    /* belt */
    var beltY = shoulderY + (sit ? 5 : 8);
    rect(g, cx - 4, beltY, 9, 2, sp.trim);
    rect(g, cx - 4, beltY + 1, 9, 1, shade(sp.trim, 0.78));
    rect(g, cx - 1, beltY, 2, 3, sp.trim);
    px(g, cx - 2, beltY + 2, shade(sp.trim, 0.85));
    px(g, cx + 1, beltY + 2, shade(sp.trim, 0.85));

    /* arms */
    var armY = shoulderY + 1;
    var armH = sit ? 5 : 9;
    if (pose === 'pray') {
      var lift = Math.sin(t * 2.4) > 0 ? -1 : 0;
      rect(g, cx - 7, armY - 3 + lift, 2, 7, cloak);
      rect(g, cx + 5, armY - 3 + lift, 2, 7, cloak);
      rect(g, cx - 8, armY - 7 + lift, 2, 4, skin);
      rect(g, cx + 6, armY - 7 + lift, 2, 4, skin);
      rect(g, cx - 8, armY - 8 + lift, 2, 1, skinD);
      rect(g, cx + 6, armY - 8 + lift, 2, 1, skinD);
    } else if (pose === 'chop') {
      var sw = frame ? 3 : -2;
      rect(g, cx + 5, armY, 2, 7, cloak);
      rect(g, cx + 5, armY + 5, 5, 2, PAL.wood2);
      rect(g, cx + 8 + sw, armY + 3, 3, 3, '#9aa0ab');
      rect(g, cx + 10 + sw, armY + 3, 1, 4, '#c9cdd6');
    } else if (pose === 'throw') {
      rect(g, cx + 5, armY - 4, 2, 7, cloak);
      rect(g, cx + 6, armY - 6, 2, 2, skin);
      rect(g, cx - 7, armY + 2, 2, 6, cloak);
      rect(g, cx - 7, armY + 7, 2, 2, skin);
      rect(g, cx + 6, armY - 10, 7, 3, PAL.wood1);
      rect(g, cx + 6, armY - 10, 7, 1, PAL.wood2);
    } else {
      var swing = walk ? (frame % 2 ? 1 : -1) : 0;
      rect(g, cx - 7, armY + swing, 2, armH, cloak);
      rect(g, cx + 5, armY - swing, 2, armH, cloak);
      rect(g, cx - 7, armY + armH + swing - 1, 2, 2, skin);
      rect(g, cx + 5, armY + armH - swing - 1, 2, 2, skin);
      px(g, cx - 7, armY + swing, cloakD);
      px(g, cx + 6, armY - swing, shade(cloak, 1.12));
    }

    /* head */
    var eye = '#241a18', mouth = shade(sp.skin, 0.6);
    var hair = sp.hair;

    function face() {
      rect(g, cx - 3, headTop, 7, 8, skin);
      rect(g, cx - 3, headTop, 1, 8, skinD);
      rect(g, cx - 3, headTop + 7, 7, 1, skinD);
      if (!back) {
        px(g, cx - 2, headTop + 3, eye);
        px(g, cx + 2, headTop + 3, eye);
        px(g, cx, headTop + 4, skinD);
        px(g, cx, headTop + 6, mouth);
        if (sp.build === 'elder') {
          px(g, cx - 2, headTop + 2, '#efe9dc');
          px(g, cx + 2, headTop + 2, '#efe9dc');
        }
      } else {
        rect(g, cx - 3, headTop + 1, 7, 7, hair);
        rect(g, cx - 3, headTop + 1, 7, 1, shade(hair, 1.25));
      }
    }

    if (sp.build === 'cloak' || sp.build === 'point') {
      /* hood shell */
      disc(g, cx, headTop + 3, 6, cloakD);
      disc(g, cx, headTop + 3, 5, cloak);
      rect(g, cx - 6, headTop + 3, 12, 4, cloak);
      rect(g, cx - 5, headTop + 7, 10, 2, cloak);
      face();
      /* hood rim */
      rect(g, cx - 4, headTop - 1, 9, 1, cloakD);
      rect(g, cx - 5, headTop, 1, 6, cloakD);
      rect(g, cx + 4, headTop, 1, 6, cloakD);
      rect(g, cx - 4, headTop, 8, 1, cloak);
      /* hair at the brow */
      rect(g, cx - 3, headTop, 3, 1, hair);
      rect(g, cx + 1, headTop, 2, 1, hair);
      /* shoulder mantle */
      rect(g, cx - 5, shoulderY + 1, 11, 2, cloak);
      rect(g, cx - 5, shoulderY + 2, 11, 1, cloakD);
      if (sp.build === 'point') {
        for (var p = 0; p < 12; p++) {
          var pw = Math.max(1, Math.round(7 - p * 0.55));
          var lean = p > 7 ? 1 : 0;
          rect(g, cx - pw / 2 + lean, headTop - 2 - p, pw, 1, p % 3 === 0 ? cloakD : cloak);
        }
      }
    } else if (sp.build === 'robe') {
      /* long hair behind */
      rect(g, cx - 5, headTop, 2, 14, hair);
      rect(g, cx + 4, headTop, 2, 14, hair);
      rect(g, cx - 5, headTop, 11, 2, hair);
      rect(g, cx - 4, headTop + 1, 9, 1, shade(hair, 1.2));
      face();
      /* headband */
      rect(g, cx - 3, headTop + 1, 7, 2, sp.trim);
      rect(g, cx - 3, headTop + 1, 7, 1, shade(sp.trim, 1.1));
      rect(g, cx + 4, headTop + 2, 2, 3, sp.trim);
    } else if (sp.build === 'elder') {
      /* bald crown + side fringe */
      rect(g, cx - 3, headTop - 1, 7, 2, skin);
      px(g, cx - 3, headTop + 1, hair); px(g, cx + 3, headTop + 1, hair);
      rect(g, cx - 4, headTop + 2, 1, 5, hair);
      rect(g, cx + 4, headTop + 2, 1, 5, hair);
      face();
      /* beard */
      rect(g, cx - 3, headTop + 6, 7, 3, '#dcd5c3');
      rect(g, cx - 2, headTop + 9, 5, 4, '#dcd5c3');
      rect(g, cx - 1, headTop + 13, 3, 2, '#cfc7b4');
      px(g, cx - 2, headTop + 9, '#b9b29f');
      rect(g, cx - 3, headTop + 6, 7, 1, '#efe9dc');
      /* staff */
      rect(g, cx + 8, headTop, 2, 26, PAL.wood2);
      rect(g, cx + 8, headTop, 1, 26, PAL.wood3);
      disc(g, cx + 9, headTop - 2, 2, '#6b5a7a');
      px(g, cx + 9, headTop - 3, PAL.cyanDim);
    }

    if (sp.hat === 'straw') {
      rect(g, cx - 6, headTop - 1, 13, 2, '#c99a4e');
      rect(g, cx - 6, headTop + 1, 13, 1, '#8a6432');
      rect(g, cx - 4, headTop - 5, 9, 4, '#d8a856');
      rect(g, cx - 3, headTop - 6, 7, 1, '#e6bc70');
      for (var hx2 = -6; hx2 <= 6; hx2 += 3) px(g, cx + hx2, headTop, '#a87c3c');
    }
    if (sp.hat === 'feather') {
      rect(g, cx - 5, headTop - 2, 11, 2, '#5b5568');
      rect(g, cx - 4, headTop - 4, 9, 2, '#6c657c');
      rect(g, cx - 3, headTop - 5, 7, 1, '#7d758e');
      rect(g, cx - 5, headTop, 11, 1, '#454050');
      rect(g, cx + 2, headTop - 10, 1, 5, '#e9e3d4');
      rect(g, cx + 3, headTop - 11, 1, 4, '#cfc8b8');
      rect(g, cx + 1, headTop - 9, 1, 3, '#b8b2a4');
    }
  }

  var spriteCache = {};
  function sprite(sp, pose, frame, tintIdx, t) {
    var key = sp.name + '|' + pose + '|' + frame + '|' + tintIdx;
    if (pose === 'idle') key = sp.name + '|' + pose + '|' + (Math.sin((t || 0) * 1.7 + (sp.name.charCodeAt(0) % 7)) > 0.6 ? 1 : 0) + '|' + tintIdx;
    if (spriteCache[key]) return spriteCache[key];

    var tmp = document.createElement('canvas');
    tmp.width = SW; tmp.height = SH;
    var tg = tmp.getContext('2d');
    tg.imageSmoothingEnabled = false;
    if (SIX.FOLK_DRAW) SIX.FOLK_DRAW(tg, sp, pose, frame, t || 0); else drawChar(tg, sp, pose, frame, t || 0);

    var cv = document.createElement('canvas');
    cv.width = SW; cv.height = SH;
    var g = cv.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(tmp, 0, 0);
    var tint = tintIdx === undefined ? null : TINTS[tintIdx];
    if (tint) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = tint;
      g.fillRect(0, 0, SW, SH);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(tmp, 0, 0);
      g.globalCompositeOperation = 'source-over';
    }
    spriteCache[key] = cv;
    return cv;
  }

  var TINTS = ['#6d78b0', '#9a9ab8', '#c4b2ae', '#eed0b2', '#fff0d6', '#fffaf0'];

  function tintFor(fuelLight, dist) {
    var v = clamp(fuelLight * (1 - dist / 200), 0, 1);
    return Math.round(v * (TINTS.length - 1));
  }

  /* ---------------- fire ---------------- */
  function drawFireBase(g, fuel) {
    var x = 240, y = 151;
    /* stone ring */
    for (var i = 0; i < 10; i++) {
      var a = (i / 10) * Math.PI * 2;
      var sx = x + Math.cos(a) * 22, sy = y + Math.sin(a) * 8;
      disc(g, sx, sy, 3, '#332b28');
      disc(g, sx, sy - 1, 2, i % 2 ? '#4a3d34' : '#544539');
      px(g, sx - 1, sy - 2, '#6b5744');
    }
    /* three logs, ends visible */
    function log(lx, ly, len, dir) {
      for (var i = 0; i < len; i++) {
        rect(g, lx + i * dir, ly + Math.round(Math.sin(i * 0.4) * 1), 1, 4, PAL.wood1);
        px(g, lx + i * dir, ly + Math.round(Math.sin(i * 0.4) * 1), PAL.wood2);
      }
      rect(g, lx + (dir > 0 ? len - 1 : 0), ly, 1, 4, '#171008');
      px(g, lx + (dir > 0 ? len - 2 : 1), ly + 1, '#6b4a2e');
    }
    log(x - 15, y + 3, 15, 1);
    log(x + 1, y + 1, 14, -1);
    log(x - 10, y - 1, 12, 1);
    /* coals */
    var heat = clamp(fuel / 60, 0.2, 1);
    for (var c = 0; c < 14; c++) {
      var cx = x - 13 + ((c * 7) % 26);
      var cy = y + 2 + (c % 4);
      px(g, cx, cy, c % 3 ? PAL.fire0 : PAL.fire1);
      if (heat > 0.5 && c % 2) px(g, cx, cy - 1, PAL.fire2);
    }
  }

  function flamePass(g, x, baseY, h, w, phase, time, colAt) {
    for (var i = 0; i < h; i++) {
      var k = i / h;
      var ww = Math.max(1, Math.round(w * Math.pow(1 - k, 0.78) * (0.82 + 0.18 * Math.sin(i * 0.55 + phase))));
      var off = Math.sin(i * 0.26 + phase + time * 2.3) * (1 + k * 3.4) * k;
      var left = x + off - ww / 2;
      var col = colAt(k);
      rect(g, left, baseY - i, ww, 1, col);
      /* flickering edge pixels keep the silhouette ragged */
      if (k > 0.45 && (i + Math.floor(time * 9)) % 3 === 0) {
        px(g, left + ((i % 2) ? -1 : ww), baseY - i, col);
      }
    }
  }

  function drawFire(g, time, fuel, flash, ash) {
    var x = 240, y = 150;
    var strength = clamp(0.25 + (fuel / 100) * 1.0 + flash * 0.4, 0.2, 1.5);
    if (ash > 0.1) strength *= 1 - ash * 0.4;
    drawFireBase(g, fuel);
    var h = 10 + 20 * strength;
    var w = 14 + 10 * strength;

    /* five licks, drawn as layered passes so the fire keeps its orange edges */
    var licks = [
      [x - 7, h * 0.52, w * 0.46, 1.6],
      [x + 7, h * 0.62, w * 0.48, 3.4],
      [x + 1, h * 0.95, w * 0.72, 0.5],
      [x - 2, h * 1.12, w, 2.2],
      [x - 10, h * 0.34, w * 0.3, 4.4]
    ];
    for (var l = 0; l < licks.length; l++) {
      var lx = licks[l][0], lh = licks[l][1], lw = licks[l][2], ph = licks[l][3];
      flamePass(g, lx, y - 1, lh, lw, ph, time, function (k) {
        return k > 0.86 ? PAL.fire1 : k > 0.45 ? PAL.fire2 : PAL.fire3;
      });
      flamePass(g, lx, y - 1, lh * 0.9, lw * 0.6, ph + 0.6, time * 1.2, function (k) {
        return k > 0.7 ? PAL.fire2 : PAL.fire3;
      });
      flamePass(g, lx, y - 1, lh * 0.55, lw * 0.32, ph + 1.1, time * 1.5, function (k) {
        return k > 0.55 ? PAL.fire3 : PAL.fire4;
      });
    }

    /* detached sparks near the tips */
    for (var s = 0; s < 6; s++) {
      var a = time * 1.9 + s * 2.3;
      var sy = y - (h * (0.7 + 0.5 * ((s * 0.37) % 1))) - (Math.sin(a) * 3);
      var sx = x + Math.sin(a * 1.3 + s) * (w * 0.5);
      px(g, sx, sy, s % 2 ? PAL.fire3 : PAL.fire2);
    }
  }

  function drawGlow(g, fuel, flash, time, ash, mult) {
    mult = mult === undefined ? 1 : mult;
    var x = 240, y = 146;
    var strength = clamp(fuel / 70 + flash * 0.7, 0.05, 1.6) * (1 - ash * 0.6) * mult;
    var r = 48 + 70 * strength + Math.sin(time * 6.3) * 2;
    var grd = g.createRadialGradient(x, y, 4, x, y, r);
    grd.addColorStop(0, 'rgba(255,176,88,' + (0.26 * strength).toFixed(3) + ')');
    grd.addColorStop(0.4, 'rgba(255,124,46,' + (0.13 * strength).toFixed(3) + ')');
    grd.addColorStop(1, 'rgba(255,90,30,0)');
    g.save();
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
  }

  SIX.ART = {
    PAL: PAL, rect: rect, px: px, disc: disc, discDither: discDither, shadow: shadow,
    buildScenery: buildScenery, drawFire: drawFire, drawGlow: drawGlow,
    sprite: sprite, TINTS: TINTS, tintFor: tintFor, tree: tree, bush: bush,
    cabin: cabin, obelisk: obelisk, shade: shade
  };
})(typeof window !== 'undefined' ? window : globalThis);



