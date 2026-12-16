// Live watch test: wakes N people on raw wilderness, logs what they build, takes close-ups.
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
  await page.goto(url + '?fresh=1&start=' + (process.argv[2] || '8') + '&morning=0&layer=final');
  await page.waitForTimeout(700);

  const stats = () => page.evaluate(() => {
    const g = window.__glimmer, I = g.isle();
    let roads = 0; for (let i = 0; i < 64 * 64; i++) if (kind[i] === 2) roads++;
    const ns = I.neurons;
    return {
      clock: Math.round(I.clock), sun: +I.sun.toFixed(2), day: I.day, food: I.food,
      people: ns.length, grown: ns.filter(n => n.stage === 'adult').length, little: ns.filter(n => n.stage !== 'adult').length,
      homes: ns.filter(n => n.lotRef && n.lotRef.owner === n && !n.proj).length, projects: ns.filter(n => n.proj).length,
      plots: g.lots.length, roads, farms: g.FARMS.length,
      treesUp: g.TREES.filter(t => t.state === 0).length, treesDown: g.TREES.filter(t => t.state === 1).length,
      acts: ns.filter(n => n.action).slice(0, 8).map(n => `${n.name}:${n.action}${n.carry ? '(' + n.carry.type[0] + n.carry.n + ')' : ''}`).join(' '),
    };
  });
  console.log('start', JSON.stringify(await stats()));

  const follow = (action) => page.evaluate((action) => {
    const g = window.__glimmer, I = g.isle();
    const n = I.neurons.find(n => n.action === action && n.state === 'work') || I.neurons.find(n => n.action === action) || I.neurons.find(n => n.proj);
    if (n) { g.setCam(n.pos.x - 192, n.pos.y - 126); return { who: n.name, action: n.action, x: Math.round(n.pos.x), y: Math.round(n.pos.y) }; }
    return null;
  }, action);

  for (const [wait, act, file] of [[5000, 'chop', 'r2_chop.png'], [4000, 'haul', 'r3_haul.png'], [5000, 'pave', 'r4_pave.png'], [6000, 'build', 'r5_build.png']]) {
    await page.waitForTimeout(wait);
    console.log('follow', act, JSON.stringify(await follow(act)));
    await page.waitForTimeout(1400);
    await page.locator('#view').screenshot({ path: path.join(OUT, file) });
    console.log(JSON.stringify(await stats()));
  }
  await page.evaluate(() => window.__glimmer.setCam(200, 150));
  await page.waitForTimeout(9000);
  await page.locator('#view').screenshot({ path: path.join(OUT, 'r6_town.png') });
  console.log('later', JSON.stringify(await stats()));
  console.log('errors:', errs.length ? errs : 'none');
  await browser.close();
})();
