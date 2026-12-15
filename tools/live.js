// Live watch test: lets the crew work for a while, logs progress + resources, takes close-ups.
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(process.env.TEMP || '.', 'opencode');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  const url = 'file:///' + path.join(__dirname, '..', 'index.html').replace(/\\/g, '/');
  await page.goto(url + '?fresh=1&morning=0&layer=final');
  await page.waitForTimeout(600);

  const stats = () => page.evaluate(() => {
    const g = window.__glimmer, I = g.isle(), J = I.jobs;
    const by = (t) => J.filter(j => j.type === t);
    const st = (arr) => ({ todo: arr.filter(j => j.state === 0).length, doing: arr.filter(j => j.state === 1).length, done: arr.filter(j => j.state === 2).length });
    return {
      clock: Math.round(I.clock), sun: +I.sun.toFixed(2), day: I.day, res: I.res, neurons: I.neurons.length,
      grown: I.neurons.filter(n => n.stage === 'adult').length, little: I.neurons.filter(n => n.stage !== 'adult').length,
      lanes: g.lanes.filter(l => l.built).length, house: st(by('house')), road: st(by('road')), chop: st(by('chop')), quarry: st(by('quarry')),
      treesLeft: TREES.filter(t => t.state === 0).length,
      doing: J.filter(j => j.state === 1).slice(0, 5).map(j => `${j.type}:${(j.progress || 0).toFixed(2)}:${j.worker != null ? I.neurons[j.worker].state : '?'}`).join(' '),
    };
  });
  console.log('start', JSON.stringify(await stats()));

  const follow = (type) => page.evaluate((type) => {
    const g = window.__glimmer, I = g.isle();
    const j = I.jobs.find(j => j.state === 1 && j.type === type) || I.jobs.find(j => j.state === 1);
    if (j) { const s = g.jobSite(j); g.setCam(s.x - 192, s.y - 128); return { type: j.type, x: s.x, y: s.y }; }
    return null;
  }, type);

  await page.waitForTimeout(3200);
  console.log('follow', await follow('chop'));
  await page.waitForTimeout(2500);
  await page.locator('#view').screenshot({ path: path.join(OUT, 'z1_chop.png') });
  console.log('t~6s', JSON.stringify(await stats()));

  await follow('house');
  await page.waitForTimeout(4500);
  await page.locator('#view').screenshot({ path: path.join(OUT, 'z2_house.png') });
  console.log('t~11s', JSON.stringify(await stats()));

  await follow('quarry');
  await page.waitForTimeout(3500);
  await page.locator('#view').screenshot({ path: path.join(OUT, 'z3_quarry.png') });
  console.log('t~15s', JSON.stringify(await stats()));

  await page.evaluate(() => window.__glimmer.setCam(192, 6));
  await page.waitForTimeout(7000);
  await page.locator('#view').screenshot({ path: path.join(OUT, 'z4_town.png') });
  console.log('t~22s', JSON.stringify(await stats()));

  await page.evaluate(() => window.__glimmer.setCam(260, 130));
  await page.waitForTimeout(8000);
  await page.locator('#view').screenshot({ path: path.join(OUT, 'z5_town2.png') });
  console.log('t~30s', JSON.stringify(await stats()));
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
})();
