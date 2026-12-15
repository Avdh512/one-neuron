/* Six Embers — rendering. 480x270 internal, everything pixel-snapped. */
(function (root) {
  'use strict';
  var SIX = (root.SIX = root.SIX || {});
  var U = SIX.util, A = SIX.ART, PAL = A.PAL;
  var clamp = U.clamp;
  var W = 480, H = 270;

  function Renderer(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext('2d');
    this.g.imageSmoothingEnabled = false;
    this.scenery = null;
    this.seed = -1;
    this.parts = [];
    this.firefly = [];
    this.time = 0;
    this.shake = 0;
    this.flash = 0;
    this.rings = [];
    this.cam = { x: 0, y: 0, z: 1.04 };
    this.reduceMotion = false;
    this.rng = U.rng(7);
    for (var i = 0; i < 16; i++) {
      this.firefly.push({
        x: this.rng.range(80, 400), y: this.rng.range(90, 230),
        a: this.rng.range(0, 6.28), sp: this.rng.range(0.2, 0.6), ph: this.rng.range(0, 6.28)
      });
    }
    this.frostDots = [];
    for (var fd = 0; fd < 110; fd++) {
      this.frostDots.push({ x: this.rng.range(0, 480), y: this.rng.range(36, 268), a: this.rng() });
    }
  }

  Renderer.prototype.ensure = function (seed) {
    if (this.seed !== seed) {
      this.seed = seed;
      this.scenery = A.buildScenery(seed);
    }
  };

  Renderer.prototype.spawn = function (p) {
    if (this.parts.length > 240) return;
    this.parts.push(p);
  };

  Renderer.prototype.updateFx = function (w, dt) {
    this.time += dt;
    this.shake = Math.max(0, this.shake - dt * 3);
    this.flash = Math.max(0, this.flash - dt * 2.2);

    var g = this.g;
    /* fire embers */
    var rate = 6 + (w.fuel / 100) * 26;
    this.emberAcc = (this.emberAcc || 0) + dt * rate;
    while (this.emberAcc > 1) {
      this.emberAcc -= 1;
      this.spawn({
        x: 240 + this.rng.range(-10, 10), y: 146 + this.rng.range(-4, 6),
        vx: this.rng.range(-9, 9) + w.wind * w.windDir * 16,
        vy: this.rng.range(-30, -14), life: this.rng.range(0.9, 2.2), t: 0,
        c: this.rng() < 0.4 ? PAL.fire3 : PAL.fire2, size: 1, kind: 'ember'
      });
    }
    if (this.rng() < dt * (4 + w.fuel * 0.04)) {
      this.spawn({
        x: 240 + this.rng.range(-8, 8), y: 142,
        vx: this.rng.range(-4, 4) + w.wind * 10, vy: this.rng.range(-12, -6),
        life: this.rng.range(2.2, 4), t: 0, c: PAL.fog, size: 2, kind: 'smoke'
      });
    }
    if (w.wind > 0.65 && this.rng() < dt * 8) {
      this.spawn({
        x: w.windDir > 0 ? -8 : 488, y: this.rng.range(60, 240),
        vx: w.windDir * this.rng.range(40, 80), vy: this.rng.range(-6, 6),
        life: 2.4, t: 0, c: PAL.moss3, size: 1, kind: 'leaf'
      });
    }

    /* weather */
    var wx = (w.weather && w.weather.type) || 'clear';
    if (wx === 'rain') {
      var drops = Math.floor(dt * 130);
      for (var d = 0; d < drops; d++) {
        this.spawn({
          x: this.rng.range(-20, 500), y: this.rng.range(-30, 20),
          vx: (w.windDir || 1) * this.rng.range(18, 40), vy: this.rng.range(240, 340),
          life: 1.6, t: 0, c: '#9fc0d8', size: 1, kind: 'rain'
        });
      }
    } else if (wx === 'frost') {
      if (this.rng() < dt * 30) {
        this.spawn({
          x: this.rng.range(-20, 500), y: -10,
          vx: this.rng.range(-14, 14), vy: this.rng.range(12, 30),
          life: 9, t: 0, c: '#e6f0f6', size: 1, kind: 'snow'
        });
      }
    }
    if (w.fireAsh > 0.35 && this.rng() < dt * 30) {
      this.spawn({
        x: 240 + this.rng.range(-20, 20), y: 140,
        vx: this.rng.range(-6, 6), vy: this.rng.range(-8, 2),
        life: this.rng.range(1, 2), t: 0, c: '#5a5470', size: 1, kind: 'ash'
      });
    }
    for (var i = this.parts.length - 1; i >= 0; i--) {
      var p = this.parts[i];
      p.t += dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.kind === 'ember') { p.vy += dt * 6; p.vx += w.wind * w.windDir * dt * 14; }
      if (p.kind === 'smoke') { p.vy -= dt * 3; p.size += dt * 3; p.vx += w.wind * w.windDir * dt * 8; }
      if (p.kind === 'ash') { p.vy += dt * 8; }
      if (p.kind === 'snow') { p.vx = Math.sin(p.t * 2 + p.y * 0.05) * 9; }
      if (p.t > p.life) this.parts.splice(i, 1);
    }
    for (var r = this.rings.length - 1; r >= 0; r--) {
      this.rings[r].t += dt;
      if (this.rings[r].t > this.rings[r].life) this.rings.splice(r, 1);
    }
  };

  Renderer.prototype.drawParticles = function () {
    var g = this.g;
    for (var i = 0; i < this.parts.length; i++) {
      var p = this.parts[i];
      var k = 1 - p.t / p.life;
      if (p.kind === 'ember') {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = Math.min(1, k * 1.5);
        A.rect(g, p.x, p.y, 1, 1, p.c);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
      } else if (p.kind === 'smoke') {
        g.globalAlpha = k * 0.16;
        A.disc(g, p.x, p.y, Math.max(1, p.size), PAL.ash);
        g.globalAlpha = 1;
      } else if (p.kind === 'leaf') {
        g.globalAlpha = k * 0.6;
        A.px(g, p.x, p.y, p.c);
        A.px(g, p.x + 1, p.y + 1, PAL.moss2);
        g.globalAlpha = 1;
      } else if (p.kind === 'rain') {
        g.globalAlpha = 0.4;
        A.rect(g, p.x, p.y, 1, 4, p.c);
        g.globalAlpha = 1;
      } else if (p.kind === 'snow') {
        g.globalAlpha = 0.7 * Math.min(1, k * 3);
        A.px(g, p.x, p.y, p.c);
        if (p.x % 2 < 1) A.px(g, p.x + 1, p.y, '#c4d4e0');
        g.globalAlpha = 1;
      } else {
        g.globalAlpha = k * 0.7;
        A.px(g, p.x, p.y, p.c);
        g.globalAlpha = 1;
      }
    }
  };

  function fireflies(r, w) {
    var g = r.g;
    for (var i = 0; i < r.firefly.length; i++) {
      var f = r.firefly[i];
      var t = r.time * f.sp + f.ph;
      var x = f.x + Math.sin(t) * 26;
      var y = f.y + Math.cos(t * 1.3) * 16;
      var a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3));
      if (w.fuel < 12) a *= 0.4;
      g.globalAlpha = a;
      g.globalCompositeOperation = 'lighter';
      A.px(g, x, y, '#c8e8a0');
      g.globalAlpha = a * 0.4;
      A.px(g, x - 1, y, '#7fae6a');
      A.px(g, x + 1, y, '#7fae6a');
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
    }
  }

  function woodpile(g, count, fuelLight) {
    var x = 336, y = 172;
    A.shadow(g, x, y + 1, 22, 5, 0.35);
    /* chopping stump */
    A.disc(g, x + 20, y + 2, 6, '#2b2118');
    A.rect(g, x + 15, y - 6, 11, 8, PAL.wood1);
    A.rect(g, x + 15, y - 6, 11, 1, PAL.wood2);
    A.rect(g, x + 15, y - 2, 11, 1, PAL.wood0);
    A.px(g, x + 20, y - 7, '#d8d2c4');
    A.rect(g, x + 21, y - 12, 1, 6, PAL.wood2);
    A.rect(g, x + 21, y - 13, 3, 2, '#9aa0ab');

    var n = clamp(count, 0, 9);
    /* stack: rows of three, log ends facing the camera */
    for (var i = 0; i < n; i++) {
      var row = Math.floor(i / 3), col = i % 3;
      var lx = x - 15 + col * 9 + (row % 2) * 2;
      var ly = y - 4 - row * 6;
      A.rect(g, lx, ly, 10, 5, PAL.wood1);
      A.rect(g, lx, ly, 10, 1, PAL.wood2);
      A.rect(g, lx + 1, ly + 1, 4, 2, '#6b4a2e');
      A.rect(g, lx + 2, ly + 2, 2, 1, '#8a6440');
      A.rect(g, lx + 8, ly + 1, 2, 3, '#2a1d14');
    }
    if (n === 0) {
      A.rect(g, x - 14, y - 3, 9, 4, '#2a1d14');
      A.px(g, x - 10, y - 1, PAL.wood1);
    }
    /* ground litter */
    A.rect(g, x - 22, y + 2, 40, 2, '#2b2016');
  }

  function drawVillager(r, w, v, hover, selected) {
    var g = r.g;
    var t = r.time;
    /* shadow */
    var depth = 0.94 + clamp((v.y - 108) / 165, 0, 1) * 0.16;
    g.save();
    g.translate(v.x, v.y);
    g.scale(depth, depth);
    g.translate(-v.x, -v.y);
    A.shadow(g, v.x, v.y + 1, 8, 3, 0.32);

    var pose = 'idle', frame = 0, flip = false;
    if (v.leaving > 0) { pose = 'walk'; frame = Math.floor(t * 6) % 4; }
    else if (v.state === 'pray') pose = 'pray';
    else if (v.state === 'shun') pose = 'shun';
    else if (v.state === 'chop') { pose = 'chop'; frame = Math.floor(t * 5) % 2; }
    else if (v.throwT > 0) pose = 'throw';
    else if (v.path && v.path.length) { pose = 'walk'; frame = Math.floor(v.walkPhase) % 4; }
    else if (v.task && v.task.type === 'feed' && v.task.phase === 'toFire') { pose = 'walk'; frame = Math.floor(v.walkPhase) % 4; }

    if (v.faceX < -0.25) flip = true;
    var dist = Math.hypot(v.x - 240, v.y - 150);
    var lightLevel = A.tintFor(w.fuel / 62, dist);
    if (w.fireFlash > 0.1) lightLevel = Math.min(5, lightLevel + Math.round(w.fireFlash * 2));
    if (w.fireAsh > 0.2) lightLevel = Math.max(0, lightLevel - Math.round(w.fireAsh * 2));
    if (w.weather && w.weather.type === 'frost') lightLevel = Math.max(0, lightLevel - 2);
    else if (w.weather && w.weather.type === 'rain') lightLevel = Math.max(0, lightLevel - 1);

    var idleFrame = Math.sin(t * 1.6 + v.id * 1.3) > 0.6 ? 1 : 0;
    var sp = A.sprite(v.spec, pose, pose === 'idle' ? idleFrame : frame, lightLevel, t);

    var sw = 30, sh = 42, groundAt = 38;
    var dx = Math.round(v.x - sw / 2);
    var dy = Math.round(v.y - groundAt);
    if (v.leaving > 0) g.globalAlpha = clamp(v.leaving / 2.5, 0, 1);

    if (flip) {
      g.save();
      g.translate(Math.round(v.x) + (sw / 2), dy);
      g.scale(-1, 1);
      g.drawImage(sp, 0, 0);
      g.restore();
    } else {
      g.drawImage(sp, dx, dy);
    }
    g.globalAlpha = 1;

    /* carried log */
    if (v.carry && pose !== 'throw') {
      A.rect(g, v.x + 6, v.y - 20, 3, 14, PAL.wood1);
      A.rect(g, v.x + 6, v.y - 20, 1, 14, PAL.wood2);
      A.px(g, v.x + 7, v.y - 8, PAL.wood0);
    }
    g.restore();

    /* trust pip: only when watched, so the clearing stays a clearing */
    if (selected || hover) {
      var px0 = Math.round(v.x) - 8, py0 = Math.round(v.y) - 32;
      g.globalAlpha = selected ? 0.95 : 0.6;
      A.rect(g, px0 - 1, py0 - 1, 18, 4, 'rgba(10,9,18,0.8)');
      var tcol = v.trust > SIX.CONFIG.prayAbove ? '#e8dfc8' : v.trust < SIX.CONFIG.shunBelow ? '#6f86b8' : '#ffab4a';
      A.rect(g, px0, py0, Math.round(16 * clamp(v.trust, 0, 1)), 2, tcol);
      A.px(g, px0 + Math.round(16 * SIX.CONFIG.shunBelow), py0 - 1, '#4a4560');
      A.px(g, px0 + Math.round(16 * SIX.CONFIG.prayAbove), py0 - 1, '#4a4560');
      g.globalAlpha = 1;
    }

    /* learn flash */
    if (v.flashT > 0) {
      var a = clamp(v.flashT / 1.1, 0, 1);
      g.globalAlpha = a * 0.8;
      g.strokeStyle = v.lastDelta >= 0 ? '#8ae6c8' : '#e07a6a';
      g.lineWidth = 1;
      g.strokeRect(Math.round(v.x) - 10 + 0.5, Math.round(v.y) - 32 + 0.5, 20, 34);
      g.globalAlpha = a;
      A.rect(g, v.x - 8, v.y - 38, 16, 1, v.lastDelta >= 0 ? '#8ae6c8' : '#e07a6a');
      g.globalAlpha = 1;
    }

    if (hover || selected) {
      var col = selected ? PAL.linen : '#9a94b0';
      var x0 = Math.round(v.x) - 11, y0 = Math.round(v.y) - 33;
      g.globalAlpha = selected ? 0.9 : 0.55;
      /* corner brackets */
      A.rect(g, x0, y0, 4, 1, col); A.rect(g, x0, y0, 1, 4, col);
      A.rect(g, x0 + 22 - 4, y0, 4, 1, col); A.rect(g, x0 + 21, y0, 1, 4, col);
      A.rect(g, x0, y0 + 34, 4, 1, col); A.rect(g, x0, y0 + 31, 1, 4, col);
      A.rect(g, x0 + 18, y0 + 34, 4, 1, col); A.rect(g, x0 + 21, y0 + 31, 1, 4, col);
      g.globalAlpha = 1;
      /* name tag */
      g.font = '7px Silkscreen, monospace';
      g.textAlign = 'center';
      var tw = Math.round(g.measureText(v.name).width) + 6;
      A.rect(g, Math.round(v.x) - tw / 2, y0 - 10, tw, 9, 'rgba(8,6,14,0.82)');
      g.fillStyle = selected ? '#f0e6cc' : '#b8b0c8';
      g.fillText(v.name, Math.round(v.x), y0 - 3);
      g.textAlign = 'left';
    }
  }

  Renderer.prototype.frame = function (w, view) {
    var g = this.g;
    var dt = view.dt;
    this.ensure(w.seed);
    this.updateFx(w, dt);

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);

    /* a slow camera: drift, lean toward the villager you are reading, punch on miracles */
    var calm = this.reduceMotion;
    var cz = calm ? 1.04 : 1.04 + this.flash * 0.045;
    this.cam.z += (cz - this.cam.z) * Math.min(1, dt * 3);
    var maxX = 240 * (this.cam.z - 1), maxY = 135 * (this.cam.z - 1);
    var fx = 0, fy = 0;
    if (view.selected !== null && view.selected !== undefined && w.villagers[view.selected]) {
      var sv = w.villagers[view.selected];
      fx = (sv.x - 240) * 0.055;
      fy = (sv.y - 150) * 0.055;
    }
    var tx = calm ? 0 : Math.max(-maxX, Math.min(maxX, fx + Math.sin(this.time * 0.09) * 2.0));
    var ty = calm ? 0 : Math.max(-maxY, Math.min(maxY, fy + Math.cos(this.time * 0.07) * 1.1));
    this.cam.x += (tx - this.cam.x) * Math.min(1, dt * 1.7);
    this.cam.y += (ty - this.cam.y) * Math.min(1, dt * 1.7);
    var shx = (!calm && this.shake > 0) ? this.rng.range(-1, 1) * this.shake * 3 : 0;
    var shy = (!calm && this.shake > 0) ? this.rng.range(-1, 1) * this.shake * 3 : 0;

    g.translate(240, 135);
    g.scale(this.cam.z, this.cam.z);
    g.translate(-240 + this.cam.x + shx, -135 + this.cam.y + shy);

    g.drawImage(this.scenery, 0, 0);

    /* light on the ground before anyone stands in it */
    A.drawGlow(g, w.fuel, w.fireFlash, this.time, w.fireAsh, 0.55);

    var back = [], front = [];
    for (var i = 0; i < w.villagers.length; i++) {
      var v = w.villagers[i];
      if (v.gone && v.leaving <= 0) continue;
      (v.y < 150 ? back : front).push(v);
    }
    back.sort(function (a, b) { return a.y - b.y; });
    front.sort(function (a, b) { return a.y - b.y; });

    for (var b = 0; b < back.length; b++) {
      drawVillager(this, w, back[b], view.hover === back[b].id, view.selected === back[b].id);
    }

    A.drawFire(g, this.time, w.fuel, w.fireFlash, w.fireAsh);

    /* omen sigil above the fire */
    if (w.omen && w.omen.active) {
      var o = w.omen;
      var cx = 240, cy = 128 + Math.sin(this.time * 2) * 2;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.9;
      A.disc(g, cx, cy, 7, 'rgba(255,140,50,0.18)');
      g.globalAlpha = 1;
      /* ring */
      for (var a = 0; a < 44; a++) {
        var ang = (a / 44) * Math.PI * 2 + this.time * 0.7;
        A.px(g, cx + Math.cos(ang) * 13, cy + Math.sin(ang) * 7, a % 3 ? PAL.fire2 : PAL.fire3);
      }
      /* triangle */
      for (var s = 0; s < 3; s++) {
        for (var q = 0; q <= 9; q++) {
          var a1 = (s / 3) * Math.PI * 2 + this.time * 0.5;
          var a2 = ((s + 1) / 3) * Math.PI * 2 + this.time * 0.5;
          var xs = cx + Math.cos(a1) * 9 + (Math.cos(a2) - Math.cos(a1)) * (q / 9) * 9;
          var ys = cy + Math.sin(a1) * 5 + (Math.sin(a2) - Math.sin(a1)) * (q / 9) * 5;
          A.px(g, xs, ys, PAL.fire3);
        }
      }
      /* progress pips */
      for (var k = 0; k < o.need; k++) {
        var col = k < o.got ? PAL.fire3 : '#5a3a30';
        A.rect(g, cx - o.need * 4 + k * 9, cy + 15, 5, 2, col);
      }
      g.restore();
    }

    for (var f = 0; f < front.length; f++) {
      drawVillager(this, w, front[f], view.hover === front[f].id, view.selected === front[f].id);
    }

    woodpile(g, w.wood, w.fuel);

    /* ring effects */
    for (var r = 0; r < this.rings.length; r++) {
      var rg = this.rings[r];
      var k = rg.t / rg.life;
      g.globalAlpha = (1 - k) * 0.7;
      g.strokeStyle = rg.col;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(rg.x, rg.y, rg.r0 + k * rg.r1, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
    }

    A.drawGlow(g, w.fuel, w.fireFlash, this.time, w.fireAsh, 1.0);
    fireflies(this, w);
    this.drawParticles();

    /* frost gathers on the open ground */
    if (w.weather && w.weather.type === 'frost') {
      for (var fdz = 0; fdz < this.frostDots.length; fdz++) {
        var fd = this.frostDots[fdz];
        g.globalAlpha = 0.16 + fd.a * 0.14;
        A.px(g, fd.x, fd.y, '#cfe0ea');
        g.globalAlpha = 1;
      }
    }

    /* foreground foliage, framing the clearing (parallaxed) */
    g.setTransform(1, 0, 0, 1, 0, 0);
    var pox = -this.cam.x * 0.45, poy = -this.cam.y * 0.45;
    g.save();
    g.translate(pox, poy);
    g.globalAlpha = 0.96;
    A.disc(g, 4, 270, 32, PAL.moss0);
    A.disc(g, 34, 278, 24, PAL.moss0);
    A.disc(g, 478, 268, 34, PAL.moss0);
    A.disc(g, 448, 278, 24, PAL.moss0);
    /* heavy canopy corners: the clearing is watched from the dark */
    A.disc(g, -10, 4, 46, PAL.moss0);
    A.disc(g, 24, 22, 28, PAL.moss0);
    A.disc(g, 490, 2, 48, PAL.moss0);
    A.disc(g, 456, 24, 26, PAL.moss0);
    A.disc(g, 12, 44, 16, PAL.moss1);
    A.disc(g, 470, 46, 16, PAL.moss1);
    g.globalAlpha = 1;
    for (var fl = 0; fl < 30; fl++) {
      var lx2 = fl < 15 ? this.rng.range(-16, 46) : this.rng.range(432, 496);
      var ly2 = this.rng.range(4, 58);
      A.px(g, lx2, ly2, fl % 4 ? PAL.moss1 : PAL.moss2);
    }
    g.restore();

    /* weather veil */
    var wxt = (w.weather && w.weather.type) || 'clear';
    if (wxt === 'rain') {
      g.fillStyle = 'rgba(24,34,54,0.14)';
      g.fillRect(0, 0, W, H);
    } else if (wxt === 'frost') {
      g.fillStyle = 'rgba(150,186,214,0.10)';
      g.fillRect(0, 0, W, H);
    }

    /* vignette */
    var vg = g.createRadialGradient(240, 150, 110, 240, 150, 290);
    vg.addColorStop(0, 'rgba(5,4,10,0)');
    vg.addColorStop(1, 'rgba(5,4,10,0.5)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);

    /* low-fuel red pulse */
    if (w.fuel < 22) {
      var pulse = this.reduceMotion ? 0.12 : 0.10 + 0.08 * Math.sin(this.time * 5);
      g.fillStyle = 'rgba(140,20,20,' + (pulse * (1 - w.fuel / 22)).toFixed(3) + ')';
      g.fillRect(0, 0, W, H);
    }
    if (this.flash > 0 && !this.reduceMotion) {
      g.fillStyle = 'rgba(255,190,110,' + (this.flash * 0.25).toFixed(3) + ')';
      g.fillRect(0, 0, W, H);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  };

  Renderer.prototype.hitTest = function (w, mx, my) {
    var best = null, bestY = -1;
    for (var i = 0; i < w.villagers.length; i++) {
      var v = w.villagers[i];
      if (v.gone && v.leaving <= 0) continue;
      if (mx > v.x - 12 && mx < v.x + 12 && my > v.y - 34 && my < v.y + 4) {
        if (v.y > bestY) { bestY = v.y; best = v.id; }
      }
    }
    return best;
  };

  Renderer.prototype.ring = function (x, y, col) {
    this.rings.push({ x: x, y: y, r0: 6, r1: 46, t: 0, life: 0.55, col: col || '#ffc75c' });
  };
  Renderer.prototype.burst = function (n, col) {
    for (var i = 0; i < n; i++) {
      var a = this.rng.range(0, Math.PI * 2);
      var sp = this.rng.range(20, 70);
      this.spawn({
        x: 240, y: 146, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 - 30,
        life: this.rng.range(0.6, 1.4), t: 0, c: col || PAL.fire3, kind: 'ember'
      });
    }
    this.flash = Math.max(this.flash, 0.7);
  };

  SIX.Renderer = Renderer;
})(typeof window !== 'undefined' ? window : globalThis);
