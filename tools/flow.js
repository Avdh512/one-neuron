// Interactive flow test: roll-call -> hover plot -> name -> person gathers/builds -> mind card -> pan -> reload.
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(process.env.TEMP || '.', 'opencode');

async function viewToClient(page, wx, wy) {
  return page.evaluate(([wx, wy]) => {
    const g = window.__glimmer, r = document.getElementById('view').getBoundingClientRect();
    const vx = (wx - g.cam.x) / 384, vy = (wy - g.cam.y) / 216;
    return { x: r.left + vx * r.width, y: r.top + vy * r.height };
  }, [wx, wy]);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
  const url = 'file:///' + path.join(__dirname, '..', 'index.html').replace(/\\/g, '/');
  await page.goto(url + '?reset=1&morning=0&layer=final');
  await page.waitForTimeout(900);
  await page.evaluate(() => window.__glimmer.morningOff());

  const lot = await page.evaluate(() => {
    const g = window.__glimmer;
    const c = g.lots.filter(l => !l.taken && l.lane < 0 && l.cx > g.cam.x + 30 && l.cx < g.cam.x + 350 && l.cy > g.cam.y + 40 && l.cy < g.cam.y + 180);
    return c.length ? { idx: c[0].idx, cx: c[0].cx, cy: c[0].cy } : null;
  });
  console.log('chosen lot', lot);
  let p = await viewToClient(page, lot.cx, lot.cy - 4);
  await page.mouse.move(p.x, p.y);
  await page.waitForTimeout(250);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(250);
  await page.keyboard.type('Mira', { delay: 50 });
  await page.waitForTimeout(150);
  await page.locator('#view').screenshot({ path: path.join(OUT, 'f3_input.png') });
  await page.keyboard.press('Enter');

  // follow Mira until her house is finished (she may chop / quarry first if stores are short)
  let last = null;
  for (let i = 0; i < 120; i++) {
    await page.waitForTimeout(500);
    last = await page.evaluate(() => {
      const g = window.__glimmer, I = g.isle(), n = I.neurons.find(n => n.name === 'Mira');
      if (!n) return null;
      const j = n.job;
      return { building: n.building, state: n.state, job: j && j.type, p: j && +(j.progress || 0).toFixed(2), res: I.res, clock: Math.round(I.clock) };
    });
    if (i === 5) {
      // frame the plot for the screenshot
      await page.evaluate(([cx, cy]) => window.__glimmer.setCam(cx - 192, cy - 120), [lot.cx, lot.cy]);
    }
    if (i === 8) await page.locator('#view').screenshot({ path: path.join(OUT, 'f4_building.png') });
    if (last && !last.building && i > 9) break;
  }
  console.log('after build', last);
  await page.waitForTimeout(600);
  await page.locator('#view').screenshot({ path: path.join(OUT, 'f5_built.png') });

  // open Mira's mind card (click her or her house)
  await page.evaluate(([cx, cy]) => window.__glimmer.setCam(cx - 192, cy - 120), [lot.cx, lot.cy]).catch(() => {});
  p = await viewToClient(page, lot.cx, lot.cy - 8);
  await page.mouse.click(p.x, p.y);
  await page.waitForTimeout(400);
  await page.locator('#view').screenshot({ path: path.join(OUT, 'f6_card.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  // drag the camera to see more of the growing town
  const r = await page.locator('#view').boundingBox();
  await page.mouse.move(r.x + r.width * 0.72, r.y + r.height * 0.7);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.34, r.y + r.height * 0.22, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(2500);
  console.log('cam after drag', await page.evaluate(() => ({ x: window.__glimmer.cam.x, y: window.__glimmer.cam.y, n: window.__glimmer.isle().neurons.length })));
  await page.locator('#view').screenshot({ path: path.join(OUT, 'f7_panned.png') });

  // reload: the world resumes, day increments
  await page.goto(url + '?morning=0');
  await page.waitForTimeout(900);
  console.log('after reload', await page.evaluate(() => ({ day: window.__glimmer.isle().day, n: window.__glimmer.isle().neurons.length, hasMira: window.__glimmer.isle().neurons.some(n => n.name === 'Mira') })));
  console.log('errors:', errs.length ? errs : 'none');
  await page.evaluate(() => localStorage.clear());
  await browser.close();
})();
