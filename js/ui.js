/* Six Embers — DOM interface. */
(function (root) {
  'use strict';
  var SIX = (root.SIX = root.SIX || {});
  var C = SIX.CONFIG;
  var UI = {};
  var el = {};
  var H = {};
  var why = false;
  var lastSync = 0;
  var last = { fuel: -1, wood: -1, embers: -1, night: -1, clock: '', sel: -2 };

  function $(id) { return document.getElementById(id); }

  function pick(el2, key, val) {
    if (last[key] !== val) { last[key] = val; el2.textContent = val; }
  }

  function stateLabel(v) {
    if (v.leaving > 0) return 'leaving';
    if (v.state === 'pray') return 'praying';
    if (v.state === 'shun') return 'turned away';
    if (v.state === 'chop') return 'cutting wood';
    if (v.task && v.task.type === 'feed') return 'carrying wood';
    if (v.task && v.task.type === 'gather') return 'fetching wood';
    if (v.path && v.path.length) return 'walking';
    return 'by the fire';
  }

  function bandOf(t) {
    if (t > C.prayAbove) return { cls: 'pray', label: 'zeal' };
    if (t < C.shunBelow) return { cls: 'shun', label: 'doubt' };
    return { cls: '', label: 'tending' };
  }

  UI.init = function (handlers) {
    H = handlers;
    el.night = $('night'); el.fuelbar = $('fuelbar'); el.fuel = $('fuel');
    el.wood = $('wood'); el.embers = $('embers'); el.clock = $('clock'); el.weather = $('weather');
    el.acts = $('acts'); el.toasts = $('toasts'); el.panel = $('panel');
    el.pname = $('p-name'); el.prole = $('p-role'); el.ptrust = $('p-trust');
    el.pband = $('p-band'); el.pybar = $('p-ybar'); el.pstate = $('p-state');
    el.prows = $('p-rows'); el.pz = $('p-z'); el.pspark = $('p-spark');
    el.pevents = $('p-events'); el.pwhy = $('p-why'); el.pwhyhint = $('p-why-hint');
    el.overlay = $('overlay'); el.card = $('card'); el.hint = $('hint');
    el.speed = $('btn-speed'); el.mute = $('btn-mute'); el.pause = $('btn-pause');
    el.help = $('btn-help'); el.fx = $('btn-fx');

    buildActs();

    $('p-close').addEventListener('click', function () { H.select(null); });
    el.pwhy.addEventListener('click', function () {
      why = !why;
      el.pwhy.classList.toggle('on', why);
      el.pwhyhint.textContent = why ? 'by influence' : 'sorted by feature';
      H.render();
      lastSync = 0;
    });
    el.speed.addEventListener('click', function () { H.speed(); });
    el.mute.addEventListener('click', function () { H.mute(); });
    el.pause.addEventListener('click', function () { H.pause(); });
    el.help.addEventListener('click', function () { H.help(); });
    if (el.fx) el.fx.addEventListener('click', function () { H.fx(); });

    el.overlay.addEventListener('click', function (e) {
      if (e.target === el.overlay && H.onOverlayClick) H.onOverlayClick();
    });
  };

  function buildActs() {
    var order = ['flare', 'omen', 'warmth', 'ash', 'kindling', 'testimony', 'silence'];
    el.acts.innerHTML = '';
    order.forEach(function (key) {
      var a = C.acts[key];
      var b = document.createElement('button');
      b.className = 'act';
      b.dataset.act = key;
      b.innerHTML = '<span class="k">' + a.key + '</span>' +
        '<span class="n">' + a.name + '</span>' +
        '<span class="c">' + (a.cost ? '<b>' + a.cost + '</b> embers' : 'free') + '</span>';
      b.title = a.blurb;
      b.addEventListener('click', function () { H.act(key); });
      el.acts.appendChild(b);
    });
  }

  function syncActs(w) {
    var kids = el.acts.children;
    for (var i = 0; i < kids.length; i++) {
      var key = kids[i].dataset.act;
      var a = C.acts[key];
      var off = w.embers < a.cost;
      if (key === 'omen' && w.omen && w.omen.active) off = true;
      kids[i].classList.toggle('off', off);
      kids[i].classList.toggle('omen-on', key === 'omen' && w.omen && w.omen.active);
      kids[i].disabled = off;
    }
  }

  UI.sync = function (w, view, force) {
    var now = performance.now();
    if (!force && now - lastSync < 110) {
      if (view.hover !== undefined && el.panel.classList.contains('hidden') && view.hover !== null) view.hover = null;
      return;
    }
    lastSync = now;

    pick(el.night, 'night', String(w.night));
    var fuel = Math.round(w.fuel);
    pick(el.fuel, 'fuel', String(fuel));
    el.fuelbar.style.width = Math.max(0, Math.min(100, w.fuel)) + '%';
    el.fuelbar.classList.toggle('low', w.fuel < 24);
    pick(el.wood, 'wood', String(w.wood));
    pick(el.embers, 'embers', String(w.embers));
    if (el.weather) {
      pick(el.weather, 'sky', (w.weather && w.weather.label) || 'CLEAR');
      el.weather.className = 'val small sky-' + ((w.weather && w.weather.type) || 'clear');
    }
    var secs = Math.max(0, Math.floor(w.time));
    var clock = String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
    pick(el.clock, 'clock', clock);
    syncActs(w);

    var sel = view.selected === undefined ? null : view.selected;
    if (sel !== null && sel !== undefined) {
      var v = w.villagers[sel];
      if (v) {
        drawPanel(w, v, view);
        el.panel.classList.remove('hidden');
      }
    } else {
      el.panel.classList.add('hidden');
    }
    if (sel !== null) last.sel = sel;

    var hint;
    if (w.phase !== 'night') hint = 'the night is over';
    else if (view.selected !== null && view.selected !== undefined) hint = 'act on ' + w.villagers[view.selected].name + ' · space to pause';
    else hint = 'click a villager to read their mind · 1–7 to act';
    pick(el.hint, 'hint', hint);
  };

  function drawPanel(w, v, view) {
    el.pname.textContent = v.name;
    el.prole.textContent = v.role;
    el.ptrust.textContent = v.trust.toFixed(2);
    var band = bandOf(v.trust);
    el.pband.textContent = band.label;
    el.pband.className = 'chip ' + band.cls;
    el.pybar.style.width = Math.round(v.trust * 100) + '%';
    el.pybar.classList.toggle('low', v.trust < C.shunBelow);
    el.pstate.textContent = stateLabel(v);
    el.pz.textContent = 'z ' + v.neuron.z().toFixed(2);

    var n = v.neuron;
    var rows = [];
    for (var i = 0; i < 8; i++) {
      rows.push({ i: i, x: n.x[i], w: n.w[i], c: n.w[i] * n.x[i], key: SIX.FEATURES[i].key });
    }
    if (why) rows.sort(function (a, b) { return Math.abs(b.c) - Math.abs(a.c); });
    var html = '';
    for (var r = 0; r < rows.length; r++) {
      var d = rows[r];
      var cls = 'row' + (d.c > 0.02 ? ' pos' : d.c < -0.02 ? ' neg' : '') + (why ? ' why' : '');
      var wv = Math.max(0, Math.min(1, Math.abs(d.w) / C.clampAbs));
      var ww = (wv * 100).toFixed(0);
      var xw = (d.x * 100).toFixed(0);
      html += '<div class="' + cls + '">' +
        '<span class="rn">' + SIX.FEATURES[d.i].label + '</span>' +
        '<span class="rbars">' +
        '<i class="wbar' + (d.w < 0 ? ' neg' : '') + '" style="left:' + (d.w < 0 ? (100 - ww) : 0) + '%;width:' + ww + '%"></i>' +
        '<i class="xbar" style="width:' + xw + '%"></i>' +
        '</span>' +
        '<span class="cval">' + (d.c >= 0 ? '+' : '') + d.c.toFixed(2) + '</span>' +
        '</div>';
    }
    el.prows.innerHTML = html;

    /* sparkline */
    var cv = el.pspark, g = cv.getContext('2d');
    var wd = cv.width, ht = cv.height;
    g.clearRect(0, 0, wd, ht);
    g.fillStyle = '#120e1c'; g.fillRect(0, 0, wd, ht);
    g.fillStyle = 'rgba(255,171,74,0.10)';
    g.fillRect(0, ht - ht * C.prayAbove, wd, ht * (C.prayAbove - C.shunBelow));
    g.fillStyle = '#4a4266';
    g.fillRect(0, Math.round(ht - ht * C.prayAbove), wd, 1);
    g.fillRect(0, Math.round(ht - ht * C.shunBelow), wd, 1);
    var hist = v.history.concat([Math.round(v.trust * 100)]);
    g.fillStyle = '#ffab4a';
    for (var p = 0; p < hist.length; p++) {
      var hx = hist.length > 1 ? Math.round((p / (hist.length - 1)) * (wd - 2)) : 0;
      var hy = Math.round(ht - 2 - (hist[p] / 100) * (ht - 4));
      g.fillRect(hx, hy, 2, 2);
      if (p > 0) {
        var prev = hist[p - 1];
        var py = Math.round(ht - 2 - (prev / 100) * (ht - 4));
        var steps = Math.max(1, Math.abs(hy - py));
        for (var s = 0; s <= steps; s++) {
          g.fillRect(hx - 1, py + (hy - py) * (s / steps), 1, 1);
        }
      }
    }

    var evs = v.events.slice(-3).reverse();
    el.pevents.innerHTML = evs.length ? evs.map(function (e) {
      var d = e.to - e.from;
      return '<div>' + (d >= 0 ? '▲' : '▼') + ' ' + e.reason + '</div>';
    }).join('') : '<div>no lesson yet</div>';
  }

  UI.toast = function (text, kind) {
    var d = document.createElement('div');
    d.className = 'toast ' + (kind || '');
    d.textContent = text;
    el.toasts.appendChild(d);
    while (el.toasts.children.length > 4) el.toasts.removeChild(el.toasts.firstChild);
    setTimeout(function () {
      d.style.transition = 'opacity .5s';
      d.style.opacity = '0';
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 550);
    }, 4200);
  };

  UI.clearToasts = function () { el.toasts.innerHTML = ''; };

  UI.chrome = function (on) { document.getElementById('hud').classList.toggle('off', !on); };

  function showCard(html) {
    el.card.innerHTML = html;
    el.overlay.classList.add('show');
  }
  UI.hideOverlay = function () { el.overlay.classList.remove('show'); };
  UI.overlayOpen = function () { return el.overlay.classList.contains('show'); };

  UI.showTitle = function (best) {
    showCard(
      '<h1 class="title-h">SIX EMBERS</h1>' +
      '<p class="title-sub">A FAKE GOD WITH A FIRE TO KEEP</p>' +
      '<p class="title-copy">Six villagers stand in a cold clearing. Each one is a single artificial neuron: ' +
      'eight inputs, eight weights, one sigmoid. Their belief is not a number anyone wrote down. ' +
      'It is what comes out of the neuron when the night happens to them.<br><br>' +
      'You cannot lift a log. They can. Keep the fire alive for twelve nights.</p>' +
      '<div class="title-rule"></div>' +
      '<div class="howto">' +
      '<div><b class="n">1 · READ</b>Click a villager. The panel shows every input and weight. WHY? sorts them by what is actually moving them.</div>' +
      '<div><b class="n">2 · ACT</b>Flare, Omen, Warmth, Ash. Miracles push belief up. Too much belief and nobody tends the fire.</div>' +
      '<div><b class="n">3 · KEEP</b>Believers carry wood. Your embers come from their belief. Twelve nights, one fire.</div>' +
      '</div>' +
      '<div class="title-actions">' +
      (best.save ? '<button class="btn" id="btn-continue">CONTINUE · NIGHT ' + best.save.night + (best.save.phase === 'dawn' ? ' DAWN' : '') + '</button>' : '') +
      '<button class="btn' + (best.save ? ' ghost' : '') + '" id="btn-begin">' + (best.save ? 'NEW RUN' : 'BEGIN') + '</button>' +
      '<a class="btn ghost" href="trailer/" target="_blank" rel="noopener">▶ WATCH THE TRAILER</a>' +
      '<span class="seed">seed <b>' + (best.seed || '—') + '</b> · ' + (best.record ? 'best ' + best.record + ' nights' : 'no run survived yet') + '</span>' +
      '</div>' +
      '<div class="best">Mara · Ivo · Sela · Bran · Tobin · Wren &nbsp;—&nbsp; six minds, eight inputs each</div>'
    );
    $('btn-begin').addEventListener('click', function () { H.start(); });
    var cont = $('btn-continue');
    if (cont) cont.addEventListener('click', function () { H.cont(); });
  };

  UI.showDawn = function (d, w) {
    var rows = d.report.map(function (r) {
      var v = w.villagers[r.id];
      var delta = v ? (v.trust - (v.startTrust === undefined ? v.trust : v.startTrust)) : 0;
      var band = bandOf(r.trust);
      var dc = delta > 0.004 ? 'up' : delta < -0.004 ? 'down' : '';
      var dtxt = (delta >= 0 ? '+' : '') + delta.toFixed(2);
      var col = band.cls === 'pray' ? 'pray' : band.cls === 'shun' ? '' : 'tend';
      return '<div class="folk">' +
        '<span class="' + (r.gone ? 'gone' : '') + '">' + r.name + '</span>' +
        '<span class="fbar"><i class="' + col + '" style="width:' + Math.round(r.trust * 100) + '%"></i></span>' +
        '<span>' + r.fed + ' logs</span>' +
        '<span class="fd ' + dc + '">' + (r.gone ? 'left' : dtxt) + '</span>' +
        '</div>';
    }).join('');

    var counts = { tend: 0, zeal: 0, doubt: 0 };
    d.report.forEach(function (r) {
      if (r.gone) return;
      if (r.trust > C.prayAbove) counts.zeal++;
      else if (r.trust < C.shunBelow) counts.doubt++;
      else counts.tend++;
    });

    var notes = [];
    notes.push('Fire at dawn: <b>' + d.fuel + '</b> of 100. The embers you carry: <b>+' + d.emberGain + '</b>.');
    notes.push(counts.tend + ' tending · ' + counts.zeal + ' praying · ' + counts.doubt + ' in doubt.');
    if (w.stats.omensKept || w.stats.omensBroken) {
      notes.push('Omens kept <b>' + w.stats.omensKept + '</b> · broken <b>' + w.stats.omensBroken + '</b>.');
    }
    if (d.inBand === 0) notes.push('<span class="warn">Nobody is in the tending band.</span> Belief has to land between doubt and zeal.');
    if (d.mean > 0.74) notes.push('<span class="warn">They believe too hard.</span> A circle that only prays will let the fire die.');
    if (d.mean < 0.38) notes.push('<span class="warn">They barely believe at all.</span> Somebody has to carry the wood.');
    if (d.departed.length) notes.push('<span class="warn">' + d.departed.join(' and ') + ' left the clearing.</span>');
    if (counts.tend >= 3 && counts.zeal === 0) notes.push('The circle is workable. Keep the ones in the middle there.');

    showCard(
      '<div class="dawn-head"><h2 class="dawn-h">DAWN <em>' + d.night + '</em></h2>' +
      '<span class="dawn-sub">' + d.alive + ' here · mean trust ' + d.mean.toFixed(2) + '</span></div>' +
      '<div class="dawn-grid">' +
      '<div class="folk-list">' + rows + '</div>' +
      '<div><div class="dawn-notes">' + notes.join('<br>') + '</div>' +
      '<div class="title-actions"><button class="btn" id="btn-next">NEXT NIGHT</button></div></div>' +
      '</div>'
    );
    $('btn-next').addEventListener('click', function () { H.next(); });
  };

  UI.showEnd = function (o, w) {
    var alive = w.villagers.filter(function (v) { return !v.gone; }).length;
    var nights = o.win ? C.nights : Math.max(1, w.night);
    showCard(
      '<h2 class="end-h ' + (o.win ? 'win' : 'lose') + '">' + (o.win ? 'TWELVE NIGHTS KEPT' : 'THE FIRE WENT OUT') + '</h2>' +
      '<p class="end-reason">' + (o.win
        ? 'The clearing is still standing. ' + alive + ' of them are still here, and the fire is still theirs.'
        : 'Night ' + w.night + ' · ' + o.reason + '. The circle is dark, and the cold is patient.') + '</p>' +
      '<div class="end-stats">' +
      '<div><span>NIGHTS</span><b>' + nights + '</b></div>' +
      '<div><span>EMBERS SPENT</span><b>' + (w.stats.miracles) + '</b></div>' +
      '<div><span>LOGS FED</span><b>' + w.stats.feeds + '</b></div>' +
      '<div><span>LESSONS</span><b>' + w.stats.lessons + '</b></div>' +
      '<div><span>MEAN TRUST</span><b>' + SIX.meanTrust(w).toFixed(2) + '</b></div>' +
      '</div>' +
      '<div class="title-actions"><button class="btn" id="btn-again">AGAIN</button>' +
      '<span class="seed">new seed · same fire</span></div>'
    );
    $('btn-again').addEventListener('click', function () { H.restart(); });
  };

  UI.showPause = function () {
    showCard(
      '<h2 class="dawn-h">PAUSED</h2>' +
      '<p class="title-copy">The fire keeps burning while you look away, but not while you are here.</p>' +
      '<div class="keylist">' +
      '<div><b>1–7</b><span>acts</span></div>' +
      '<div><b>click / tab</b><span>read a villager</span></div>' +
      '<div><b>W</b><span>why? sort by influence</span></div>' +
      '<div><b>space</b><span>pause</span></div>' +
      '<div><b>S</b><span>speed</span></div>' +
      '<div><b>M</b><span>sound</span></div>' +
      '<div><b>F</b><span>reduce motion</span></div>' +
      '<div><b>H</b><span>rules</span></div>' +
      '<div><b>R</b><span>restart</span></div>' +
      '</div>' +
      '<div class="title-actions"><button class="btn" id="btn-resume">RESUME</button>' +
      '<button class="btn ghost" id="btn-quit">NEW RUN</button></div>'
    );
    $('btn-resume').addEventListener('click', function () { H.pause(); });
    $('btn-quit').addEventListener('click', function () { H.restart(); });
  };

  UI.showHelp = function () {
    showCard(
      '<div class="dawn-head"><h2 class="dawn-h">THE FIRE</h2><span class="dawn-sub">twelve nights</span></div>' +
      '<div class="help-grid">' +
      '<div class="help-col">' +
      '<h3>What you are</h3>' +
      '<p>A god with a miracle budget. Six villagers, one artificial neuron each. You cannot lift a log. They can.</p>' +
      '<h3>What they are</h3>' +
      '<p>Each villager reads eight inputs and outputs one number: their trust in the fire.</p>' +
      '<ul><li><b>&lt; 0.38</b> doubt — they turn their back and feed nothing</li>' +
      '<li><b>0.38 – 0.72</b> tend — they cut wood and carry logs</li>' +
      '<li><b>&gt; 0.72</b> zeal — they kneel and pray; nobody carries anything</li></ul>' +
      '<h3>What you do</h3>' +
      '<p><b>Flare</b> teaches 1.0 (dangerous). <b>Omen</b> teaches 0.60 if the circle keeps its promise. Three logs in twenty seconds — read the circle before you promise. <b>Ash</b> teaches one person 0.05. <b>Kindling</b> buys one carried log and teaches nothing. <b>Speak</b> copies the speaker\'s own trust into everyone in earshot. <b>Warmth</b> feeds nobody a lesson. <b>Silence</b> costs nothing.</p>' +
      '</div>' +
      '<div class="help-col">' +
      '<h3>The mind panel</h3>' +
      '<p>Click a villager. Every row is a feature <i>x</i>, a weight <i>w</i>, and their product. WHY sorts by what is actually moving them. Nothing there is hidden from the simulation.</p>' +
      '<h3>The maths</h3>' +
      '<pre>z   = b + Σ w[i]·x[i]\ny   = 1 / (1 + e^-z)\nw  += LR · err · x[i]\nb  += LR · err</pre>' +
      '<p>LR is 0.40. Every lesson snapshots the inputs at the moment it is witnessed, so what they learn depends on when it happened.</p>' +
      '<h3>Losing</h3>' +
      '<p>The fire dies, or the clearing empties. Embers come back at dawn from how much they believe and how many of them are actually working.</p>' +
      '</div>' +
      '</div>' +
      '<div class="title-actions"><button class="btn" id="btn-help-close">BACK TO THE FIRE</button></div>'
    );
    $('btn-help-close').addEventListener('click', function () { H.helpClose(); });
  };


  UI.setSpeed = function (s) { el.speed.textContent = s + '×'; };
  UI.setFx = function (on) {
    if (!el.fx) return;
    el.fx.classList.toggle('off', !on);
    el.fx.setAttribute('aria-pressed', on ? 'false' : 'true');
    el.fx.title = on ? 'Reduce motion (F)' : 'Reduced motion is on (F)';
  };  UI.setPaused = function (p) { el.pause.textContent = p ? '▶' : '❚❚'; el.pause.classList.toggle('off', p); };
  UI.setMuted = function (m) { el.mute.classList.toggle('off', m); el.mute.textContent = m ? '✕' : '♪'; };

  SIX.UI = UI;
})(typeof window !== 'undefined' ? window : globalThis);

