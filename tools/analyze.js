/* Extra analysis over docs/study.json. node tools/analyze.js */
'use strict';
const fs = require('fs');
const path = require('path');
const study = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs/study.json'), 'utf8'));
const { summary, runs } = study;
const P = Object.keys(runs);

function mean(a) { return a.reduce((s, x) => s + x, 0) / (a.length || 1); }
function pct(x) { return (x * 100).toFixed(1) + '%'; }

console.log('\nWIN RATE');
for (const p of P) {
  const s = summary[p];
  console.log(p.padEnd(9), pct(s.winRate), 'CI', pct(s.ci[0]) + '-' + pct(s.ci[1]), '| nights', s.meanNights.toFixed(1));
}

console.log('\nACTS USED (per run)');
for (const p of P) {
  const counts = {};
  for (const r of runs[p]) for (const k in r.acts) counts[k] = (counts[k] || 0) + r.acts[k];
  const n = runs[p].length;
  const s = Object.entries(counts).map(([k, v]) => k + ' ' + (v / n).toFixed(2)).join(' · ') || '—';
  console.log(p.padEnd(9), s);
}

console.log('\nOMENS');
for (const p of P) {
  const s = summary[p];
  const total = s.omens.kept + s.omens.broken;
  console.log(p.padEnd(9), 'kept', s.omens.kept, 'broken', s.omens.broken,
    total ? 'keep-rate ' + pct(s.omens.kept / total) : '');
}

console.log('\nEMBERS');
for (const p of P) {
  const s = summary[p];
  console.log(p.padEnd(9), 'spent/run', s.embersSpent.toFixed(1),
    '| wins per 100 embers', s.embersSpent ? ((s.wins / (s.embersSpent * s.n)) * 100).toFixed(1) : '—');
}

console.log('\nDEATH NIGHT HISTOGRAM (adaptive, 100 runs)');
const hist = {};
for (const r of runs.adaptive) if (!r.win) hist[r.nights] = (hist[r.nights] || 0) + 1;
console.log(Array.from({ length: 12 }, (_, i) => (i + 1) + ':' + (hist[i + 1] || 0)).join('  '));

console.log('\nEARLY WARNING (adaptive)');
function atNight(r, n, field) {
  const d = r.nightsData.find(x => x.night === n);
  return d ? d[field] : null;
}
for (const n of [1, 3, 5]) {
  for (const field of ['mean', 'fuel']) {
    const win = runs.adaptive.filter(r => r.win).map(r => atNight(r, n, field)).filter(v => v !== null);
    const lose = runs.adaptive.filter(r => !r.win).map(r => atNight(r, n, field)).filter(v => v !== null);
    if (win.length && lose.length) {
      console.log('night ' + n + ' ' + field.padEnd(5), 'winners', mean(win).toFixed(2), 'losers', mean(lose).toFixed(2));
    }
  }
}

console.log('\nDEPARTURES');
for (const p of P) {
  const n = runs[p].reduce((s, r) => s + r.deaths.length, 0);
  console.log(p.padEnd(9), (n / runs[p].length).toFixed(2), 'villagers left per run');
}

console.log('\nFUEL LOWS (seconds below 20/run)');
for (const p of P) console.log(p.padEnd(9), summary[p].fuelLow.toFixed(1));

console.log('\nWEATHER (adaptive)');
for (const k in study.weather) {
  const w = study.weather[k];
  console.log(k.padEnd(6), w.nights, 'nights · dawn fuel', w.fuel.toFixed(0), '· logs', w.feeds.toFixed(1), '· mean trust', w.mean.toFixed(2));
}

console.log('\nZEAL BUCKETS', JSON.stringify(study.zealBuckets));
console.log('');
