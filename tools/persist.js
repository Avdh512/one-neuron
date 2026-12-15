// Persistence test: let the crew work, reload, check the world resumes where it stopped.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  const url = 'file:///' + path.join(__dirname, '..', 'index.html').replace(/\\/g, '/');
  const snap = () => page.evaluate(() => {
    const g = window.__glimmer, I = g.isle(); if (!I) return null;
    return {
      day: I.day, neurons: I.neurons.length, names: I.neurons.slice(0, 10).map(n => n.name).join(','),
      done: I.jobs.filter(j => j.state === 2).length, doing: I.jobs.filter(j => j.state === 1).length,
      lanes: g.lanes.filter(l => l.built).length, t: +g.state.time.toFixed(1),
      firstDoing: (() => { const j = I.jobs.find(j => j.state === 1); return j ? { type: j.type, p: +j.progress.toFixed(2), w: j.worker } : null; })(),
    };
  });

  await page.goto(url + '?reset=1&morning=0');
  await page.waitForTimeout(1000);
  console.log('fresh   ', JSON.stringify(await snap()));
  await page.waitForTimeout(14000);
  const before = await snap();
  console.log('after 15s', JSON.stringify(before));

  // close the page (the world freezes), reopen it
  await page.goto('about:blank');
  await page.waitForTimeout(4000);           // time passes with the world closed: nothing should happen
  await page.goto(url + '?morning=0');
  await page.waitForTimeout(900);
  const after = await snap();
  console.log('reopened ', JSON.stringify(after));
  await page.waitForTimeout(3000);
  const later = await snap();
  console.log('+3s      ', JSON.stringify(later));
  console.log('day incremented:', after.day === 2, '| kept neurons:', after.neurons >= before.neurons, '| kept done/lanes:', after.lanes >= before.lanes, after.done >= before.done);
  console.log('errors:', errs.length ? errs : 'none');
  await page.evaluate(() => localStorage.clear());
  await browser.close();
})();
