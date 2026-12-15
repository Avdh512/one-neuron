// Renders the breakdown reel in headless Chromium, records the canvas with
// MediaRecorder, and converts the clip to MP4 using ffmpeg-static.
//   node tools/export.js
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

let ffmpegPath = 'ffmpeg';
try { ffmpegPath = require('ffmpeg-static'); } catch (e) { /* fall back to ffmpeg on PATH */ }

(async () => {
  const root = path.resolve(__dirname, '..');
  const outDir = path.join(root, 'out');
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text()); });
  // a fresh island with the crew already hard at work for a bit
  await page.goto('file:///' + path.join(root, 'index.html').replace(/\\/g, '/') + '?fresh=1&morning=0&layer=final');
  await page.waitForTimeout(32000);                     // let the crew gather, build and grow for half a minute
  await page.evaluate(() => {
    // late afternoon: the reel will roll through dusk into the lit night
    window.__glimmer.isle().clock = 150 * 0.69;
    const t = document.getElementById('toast'); if (t) t.classList.remove('show');
  });
  await page.waitForTimeout(300);

  const result = await page.evaluate(async () => {
    const g = window.__glimmer;
    if (g.state.reel !== null) g.stopReel(true);
    await new Promise(r => setTimeout(r, 120));
    g.state.time = 0; g.state.paused = false;
    g.startReel();
    g.state.reel = 0.0001;

    const stream = document.getElementById('view').captureStream(60);
    const types = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    const mimeType = types.find(t => MediaRecorder.isTypeSupported(t));
    const rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12000000 });
    const chunks = [];
    rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(res => { rec.onstop = res; });
    rec.start(200);
    await new Promise(res => {
      const iv = setInterval(() => { if (g.state.reel === null) { clearInterval(iv); res(); } }, 100);
    });
    await new Promise(r => setTimeout(r, 350));
    rec.stop(); await stopped;
    const blob = new Blob(chunks, { type: 'video/webm' });
    const buf = await blob.arrayBuffer();
    const u8 = new Uint8Array(buf);
    let bin = ''; const CH = 0x8000;
    for (let i = 0; i < u8.length; i += CH) bin += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
    return { b64: btoa(bin), mimeType };
  });
  await browser.close();

  const webm = Buffer.from(result.b64, 'base64');
  const webmPath = path.join(outDir, 'glimmer-isle-breakdown.webm');
  const mp4Path = path.join(outDir, 'glimmer-isle-breakdown.mp4');
  fs.writeFileSync(webmPath, webm);
  console.log('captured', result.mimeType, (webm.length / 1048576).toFixed(2), 'MB');
  try {
    execFileSync(ffmpegPath, ['-y', '-loglevel', 'error', '-i', webmPath, '-vf', 'fps=60', '-r', '60',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', mp4Path], { stdio: 'inherit' });
    console.log('wrote', mp4Path);
  } catch (e) {
    console.log('ffmpeg failed:', e.message);
    console.log('webm is still available at', webmPath);
  }
})();
