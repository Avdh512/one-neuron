// Screenshot helper for development / visual checks.
// usage: node tools/shot.js <out.png> [query] [w] [h] [view|page]
const { chromium } = require('playwright');
(async () => {
  const args = process.argv.slice(2);
  const out = args[0] || 'shot.png';
  const query = args[1] || '';
  const w = +(args[2] || 1400), h = +(args[3] || 900);
  const mode = args[4] || 'view';
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  page.on('console', m => { if (m.type() === 'warning' || m.type() === 'error') console.log('[console]', m.type(), m.text()); });
  page.on('pageerror', e => console.log('[pageerror]', e.message, e.stack));
  await page.goto('file:///C:/Users/avdh/glimmer-isle/index.html' + (query ? '?' + query : ''));
  await page.waitForTimeout(900);
  if (mode === 'view') await page.locator('#view').screenshot({ path: out });
  else await page.screenshot({ path: out });
  await browser.close();
})();
