/* Six Embers — villager sprites. Rounded silhouettes, drawn as row spans so
   the shapes can be tapered the way hand-drawn pixel folk are. */
(function (root) {
  'use strict';
  var SIX = (root.SIX = root.SIX || {});
  var A = SIX.ART, P = A.PAL;
  var CX = 15, G = 37;
  var BOOT = '#2a1d16', BOOT2 = '#3f2c20', RIM = '#171220';

  function shape(g, cx, y0, widths, col, edge, light) {
    for (var i = 0; i < widths.length; i++) {
      var w = widths[i];
      if (!w) continue;
      var x = cx - Math.floor(w / 2);
      g.fillStyle = col;
      g.fillRect(x, y0 + i, w, 1);
      if (w > 2 && edge) {
        g.fillStyle = edge;
        g.fillRect(x, y0 + i, 1, 1);
        g.fillStyle = light || edge;
        g.fillRect(x + w - 1, y0 + i, 1, 1);
      }
    }
  }
  function rect(g, x, y, w, h, c) { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  function px(g, x, y, c) { rect(g, x, y, 1, 1, c); }
  function disc(g, cx, cy, r, c) {
    g.fillStyle = c;
    for (var y = -r; y <= r; y++) {
      var half = Math.floor(Math.sqrt(Math.max(0, r * r - y * y)));
      g.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1);
    }
  }
  function shade(hex, f) { return A.shade(hex, f); }

  /* ---------- the shared body ---------- */
  var BODY = [7, 8, 8, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12, 11];
  var SEATED = [8, 9, 9, 10, 10, 11, 11, 12, 12, 11];
  var HEAD = [6, 8, 8, 8, 8, 8, 7, 5];
  var HOOD = [4, 7, 10, 11, 11, 11, 11, 10, 9, 6];

  function drawChar(g, sp, pose, frame, t) {
    var sit = pose === 'sit' || pose === 'shun';
    var walk = pose === 'walk';
    var bob = walk ? (frame % 2 ? -1 : 0) : 0;
    if (pose === 'idle') bob = Math.sin(t * 1.7 + (sp.name.charCodeAt(0) % 7)) > 0.55 ? -1 : 0;
    if (pose === 'pray') bob = Math.sin(t * 2.3) > 0 ? -1 : 0;

    var y = G + bob;
    var hemY = sit ? y - 2 : y - 4;
    var bodyH = sit ? SEATED.length : BODY.length;
    var shoulderY = hemY - bodyH + 1;
    var headY = shoulderY - 8;
    var cloak = sp.cloak, dark = sp.cloakDark, lite = shade(sp.cloak, 1.16);
    var skin = sp.skin, skinD = shade(sp.skin, 0.78), hair = sp.hair;
    var eye = '#241a18';
    var back = pose === 'shun';

    /* ---- legs / boots ---- */
    if (!sit) {
      var la = 0, lb = 0;
      if (walk) { la = (frame % 4 === 1) ? 2 : (frame % 4 === 3) ? -2 : 0; lb = -la; }
      /* thighs peeking below the hem */
      rect(g, CX - 3 + (la >> 1), y - 4, 2, 3, dark);
      rect(g, CX + 2 + (lb >> 1), y - 4, 2, 3, dark);
      /* boots with a rounded toe */
      rect(g, CX - 4 + la, y - 2, 3, 2, BOOT);
      rect(g, CX - 4 + la, y - 2, 3, 1, BOOT2);
      rect(g, CX + 2 + lb, y - 2, 3, 2, BOOT);
      rect(g, CX + 2 + lb, y - 2, 3, 1, BOOT2);
    } else {
      /* folded legs, knees up */
      shape(g, CX, y - 6, [11, 13, 13, 12], dark, null);
      shape(g, CX, y - 5, [9, 11, 11, 10], cloak, null);
      rect(g, CX - 5, y - 2, 4, 2, BOOT);
      rect(g, CX + 2, y - 2, 4, 2, BOOT);
      rect(g, CX - 5, y - 2, 4, 1, BOOT2);
      rect(g, CX + 2, y - 2, 4, 1, BOOT2);
    }

    /* ---- body ---- */
    var widths = sit ? SEATED : BODY;
    for (var i = 0; i < widths.length; i++) {
      var w = widths[i];
      var x = CX - Math.floor(w / 2);
      rect(g, x, shoulderY + i, w, 1, cloak);
      rect(g, x, shoulderY + i, 1, 1, dark);
      rect(g, x + w - 1, shoulderY + i, 1, 1, lite);
    }
    /* shoulder round */
    rect(g, CX - 3, shoulderY - 1, 6, 1, dark);
    rect(g, CX - 2, shoulderY - 1, 4, 1, cloak);

    /* hem shadow + ragged edge */
    for (var hx = -5; hx <= 5; hx++) {
      if ((hx + frame + 8) % 3 !== 0) px(g, CX + hx, hemY + 1, dark);
    }
    /* front seam */
    if (!sit && sp.build !== 'robe') {
      for (var sy = shoulderY + 4; sy < hemY - 1; sy += 2) px(g, CX, sy, dark);
    }
    if (sp.build === 'robe') {
      for (var ry = shoulderY + 5; ry < hemY - 1; ry += 3) {
        px(g, CX - 3, ry, dark);
        px(g, CX + 2, ry, dark);
      }
    }

    /* ---- belt ---- */
    var beltY = sit ? shoulderY + 4 : shoulderY + 7;
    shape(g, CX, beltY, [9, 9], sp.trim, shade(sp.trim, 0.72), shade(sp.trim, 1.12));
    rect(g, CX - 1, beltY, 2, 4, sp.trim);
    px(g, CX - 2, beltY + 3, shade(sp.trim, 0.85));
    px(g, CX + 1, beltY + 3, shade(sp.trim, 0.85));

    /* ---- arms ---- */
    var armY = shoulderY + 1;
    var armH = sit ? 5 : 8;
    if (pose === 'pray') {
      var lift = Math.sin(t * 2.4) > 0 ? -1 : 0;
      rect(g, CX - 7, shoulderY - 3 + lift, 2, 7, cloak);
      rect(g, CX - 7, shoulderY - 3 + lift, 1, 7, dark);
      rect(g, CX + 6, shoulderY - 3 + lift, 2, 7, cloak);
      rect(g, CX + 7, shoulderY - 3 + lift, 1, 7, lite);
      rect(g, CX - 8, shoulderY - 6 + lift, 2, 3, skin);
      rect(g, CX + 7, shoulderY - 6 + lift, 2, 3, skin);
      rect(g, CX - 8, shoulderY - 7 + lift, 2, 1, skinD);
      rect(g, CX + 7, shoulderY - 7 + lift, 2, 1, skinD);
      /* small halo of attention */
      px(g, CX - 9, shoulderY - 5 + lift, '#f0c070');
      px(g, CX + 9, shoulderY - 5 + lift, '#f0c070');
    } else if (pose === 'chop') {
      var sw = frame ? 3 : -2;
      rect(g, CX + 5, armY, 2, 8, cloak);
      rect(g, CX + 5, armY + 5, 5, 2, P.wood2);
      rect(g, CX + 8 + sw, armY + 2, 3, 4, '#9aa0ab');
      rect(g, CX + 10 + sw, armY + 2, 1, 5, '#c9cdd6');
      rect(g, CX - 7, armY + 1, 2, 6, cloak);
      rect(g, CX - 7, armY + 6, 2, 2, skin);
    } else if (pose === 'throw') {
      rect(g, CX + 5, armY - 4, 2, 8, cloak);
      rect(g, CX + 6, armY - 6, 2, 2, skin);
      rect(g, CX - 7, armY + 2, 2, 6, cloak);
      rect(g, CX - 7, armY + 7, 2, 2, skin);
      rect(g, CX + 6, armY - 10, 7, 3, P.wood1);
      rect(g, CX + 6, armY - 10, 7, 1, P.wood2);
      px(g, CX + 12, armY - 9, P.wood0);
    } else {
      var swing = walk ? (frame % 2 ? 1 : -1) : 0;
      rect(g, CX - 7, armY + swing, 2, armH, cloak);
      rect(g, CX - 7, armY + swing, 1, armH, dark);
      rect(g, CX + 6, armY - swing, 2, armH, cloak);
      rect(g, CX + 7, armY - swing, 1, armH, lite);
      rect(g, CX - 7, armY + armH + swing - 1, 2, 2, skin);
      rect(g, CX + 6, armY + armH - swing - 1, 2, 2, skin);
      px(g, CX - 7, armY + armH + swing, skinD);
      px(g, CX + 7, armY + armH - swing, skinD);
    }

    /* ---- head ---- */
    var hooded = sp.build === 'cloak' || sp.build === 'point';
    if (hooded) {
      shape(g, CX, headY - 2, HOOD, dark, null);
      shape(g, CX, headY - 2, [2, 5, 8, 9, 9, 9, 8, 7, 6, 4], cloak, shade(cloak, 0.8), lite);
      /* face opening */
      shape(g, CX, headY, HEAD, skin, skinD, skinD);
      /* hood rim */
      rect(g, CX - 4, headY - 1, 8, 1, dark);
      px(g, CX - 5, headY + 1, dark);
      px(g, CX + 4, headY + 1, dark);
      /* hair at the brow */
      rect(g, CX - 3, headY, 3, 1, hair);
      rect(g, CX + 1, headY, 2, 1, hair);
      /* mantle */
      shape(g, CX, shoulderY, [9, 12], dark, null);
      shape(g, CX, shoulderY, [7, 10], cloak, null);
      if (sp.build === 'point') {
        for (var p = 0; p < 13; p++) {
          var pw = Math.max(1, Math.round(6 - p * 0.42));
          var lean = p > 8 ? 1 : 0;
          rect(g, CX - pw / 2 + lean + 1, headY - 4 - p, pw, 1, p % 3 === 0 ? dark : cloak);
        }
        px(g, CX + 2, headY - 6, lite);
      }
    } else {
      /* hair mass */
      if (sp.build === 'robe') {
        shape(g, CX, headY - 1, [8, 11, 11, 11, 11], hair, shade(hair, 0.7));
        rect(g, CX - 6, headY + 2, 2, 10, hair);
        rect(g, CX + 5, headY + 2, 2, 10, hair);
        px(g, CX - 6, headY + 4, shade(hair, 1.25));
      } else if (sp.build === 'elder') {
        rect(g, CX - 4, headY + 1, 1, 5, '#c9c2b0');
        rect(g, CX + 4, headY + 1, 1, 5, '#c9c2b0');
      } else {
        shape(g, CX, headY - 1, [7, 8, 8], hair, shade(hair, 0.7));
      }
      shape(g, CX, headY, HEAD, skin, skinD, skinD);
      if (sp.build === 'robe') {
        /* headband */
        rect(g, CX - 3, headY + 1, 7, 2, sp.trim);
        rect(g, CX - 3, headY + 1, 7, 1, shade(sp.trim, 1.1));
        rect(g, CX + 4, headY + 2, 2, 3, sp.trim);
      }
      if (sp.build === 'elder') {
        /* beard */
        shape(g, CX, headY + 5, [7, 7, 6, 5, 4], '#dcd5c3', '#bdb6a4');
        shape(g, CX, headY + 6, [5, 4, 3], '#c9c2b0', null);
        rect(g, CX - 3, headY + 5, 7, 1, '#efe9dc');
        /* staff */
        rect(g, CX + 8, headY - 2, 2, 28, P.wood2);
        rect(g, CX + 8, headY - 2, 1, 28, P.wood3);
        disc(g, CX + 9, headY - 4, 2, '#6b5a7a');
        px(g, CX + 9, headY - 5, P.cyanDim);
      }
    }

    /* ---- face ---- */
    if (!back) {
      var e = 0;
      if (pose === 'idle') e = Math.sin(t * 0.7 + sp.name.length) > 0.92 ? 1 : 0;
      if (e === 0) {
        px(g, CX - 2, headY + 3, eye);
        px(g, CX + 2, headY + 3, eye);
      } else {
        rect(g, CX - 3, headY + 3, 2, 1, eye);
        rect(g, CX + 2, headY + 3, 2, 1, eye);
      }
      px(g, CX, headY + 4, skinD);
      px(g, CX, headY + 6, shade(sp.skin, 0.55));
      if (sp.build === 'elder') {
        px(g, CX - 2, headY + 2, '#efe9dc');
        px(g, CX + 2, headY + 2, '#efe9dc');
      }
    } else {
      /* back of the head */
      shape(g, CX, headY, HEAD, hair, shade(hair, 0.7));
      rect(g, CX - 2, headY + 1, 5, 1, shade(hair, 1.2));
    }

    /* ---- hats ---- */
    if (sp.hat === 'straw') {
      shape(g, CX, headY - 2, [8, 13, 14, 12], '#c99a4e', '#8a6432', '#e2b464');
      shape(g, CX, headY - 6, [7, 9, 9, 8, 6], '#d8a856', '#a87c3c', '#e6bc70');
      rect(g, CX - 6, headY - 1, 13, 1, '#8a6432');
    }
    if (sp.hat === 'feather') {
      shape(g, CX, headY - 2, [10, 13, 12], '#5b5568', '#3d3948', '#726b7e');
      shape(g, CX, headY - 5, [7, 9, 9, 7], '#6c657c', '#474252', '#837b90');
      /* feather */
      rect(g, CX + 3, headY - 10, 1, 5, '#e9e3d4');
      rect(g, CX + 4, headY - 11, 1, 4, '#cfc8b8');
      rect(g, CX + 2, headY - 9, 1, 3, '#b8b2a4');
      px(g, CX + 5, headY - 12, '#f4eee0');
    }
  }

  SIX.FOLK_DRAW = drawChar;
})(typeof window !== 'undefined' ? window : globalThis);
