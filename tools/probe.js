const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') console.log('[console]', m.text()); });
  await page.goto('file:///C:/Users/avdh/glimmer-isle/index.html?fresh=1&morning=0&paused=1&t=1');
  await page.waitForTimeout(900);
  const info = await page.evaluate(() => {
    const g = window.__glimmer, lots = g.lots, isle = g.isle();
    const ys = lots.map(l => l.cy);
    const north = lots.filter(l => l.cy < 230).length;
    return {
      world: window.__world,
      lotCount: lots.length, ymin: Math.min(...ys), ymax: Math.max(...ys), ymid: ys.sort((a,b)=>a-b)[Math.floor(ys.length/2)], north,
      lots: lots.slice(0, 12).map(l => [l.idx, l.cx, l.cy, l.w, l.d, l.water | 0, l.distPlaza | 0]),
      neurons: isle.neurons.map(n => ({ name: n.name, lot: n.lot, x: n.lotRef.cx, y: n.lotRef.cy, act: +n.act.toFixed(2), w: n.w.map(v => +v.toFixed(2)) })),
    };
  });
  console.log(JSON.stringify(info, null, 1));
  await browser.close();
})();
