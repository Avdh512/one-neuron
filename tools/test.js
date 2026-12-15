// Quick smoke test: drives the controls, reports errors / state, no screenshots.
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const root = path.resolve(__dirname, '..');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  await page.goto('file:///' + path.join(root, 'index.html').replace(/\\/g, '/') + '?reset=1');
  await page.waitForTimeout(1000);

  const state = () => page.evaluate(() => {
    const g = window.__glimmer, s = g.state;
    return { layer: s.layer, paused: s.paused, palette: g.PALETTES[s.palIdx].name, sound: s.sound, minimap: s.minimap, reel: s.reel !== null, card: !!s.card, input: !!s.input, morning: +s.morning.toFixed(1), cam: [g.cam.x, g.cam.y], n: g.isle().neurons.length, day: g.isle().day };
  });
  console.log('initial', await state());
  console.log('bottom bar removed:', await page.evaluate(() => !document.getElementById('bar') && !document.querySelector('#bar, #hints, nav')));

  for (let i = 1; i <= 5; i++) {
    await page.keyboard.press(String(i)); await page.waitForTimeout(70);
    const want = ['final', 'world', 'darkness', 'lights', 'beam'][i - 1];
    if ((await state()).layer !== want) errors.push('layer key ' + i + ' failed');
  }
  await page.keyboard.press('1');
  await page.keyboard.press('Space'); const p1 = (await state()).paused;
  await page.keyboard.press('Space'); const p2 = (await state()).paused;
  console.log('pause toggle', p1, p2);
  await page.keyboard.press('c'); console.log('palette ->', (await state()).palette);
  await page.keyboard.press('c'); await page.keyboard.press('c'); await page.keyboard.press('c');
  await page.keyboard.press('s'); await page.waitForTimeout(250); console.log('sound on:', (await state()).sound);
  await page.keyboard.press('s');
  await page.keyboard.press('m'); console.log('minimap off:', (await state()).minimap === false); await page.keyboard.press('m');

  // pan with keys
  const c0 = (await state()).cam;
  await page.keyboard.down('ArrowDown'); await page.keyboard.down('ArrowRight'); await page.waitForTimeout(500);
  await page.keyboard.up('ArrowDown'); await page.keyboard.up('ArrowRight');
  console.log('pan', c0, '->', (await state()).cam);

  // new neuron via N: they walk onto their plot and build with a visible timer
  const n0 = (await state()).n;
  await page.keyboard.press('n'); await page.waitForTimeout(250);
  console.log('newcomer added:', n0, '->', (await state()).n, await page.evaluate(() => {
    const I = window.__glimmer.isle(), n = I.neurons[I.neurons.length - 1], j = n.job;
    return { name: n.name, job: j && j.type, dur: j && +j.dur.toFixed(1) };
  }));
  await page.waitForTimeout(15500);
  console.log('after one build time:', await page.evaluate(() => {
    const I = window.__glimmer.isle();
    return { neurons: I.neurons.length, houseJobsDone: I.jobs.filter(j => j.type === 'house' && j.state === 2).length, laneJobsDone: I.jobs.filter(j => j.type === 'road' && j.state === 2).length };
  }));

  // reel on / off
  await page.keyboard.press('b'); await page.waitForTimeout(300);
  console.log('reel started:', (await state()).reel, 'cam home:', (await state()).cam);
  // let the full reel play
  await page.waitForTimeout(25200);
  const after = await state();
  console.log('after full reel:', { reel: after.reel, layer: after.layer });
  console.log('errors:', errors.length ? errors : 'none');
  await browser.close();
})();
