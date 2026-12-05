// Browser checks for Phase 6: add track / extra synths, sample swap + upload, presets, MP3, share link,
// onboarding, live region. Same runner conventions as browser-check.cjs.
const { chromium } = require('playwright');
const path = require('path');
const OUT = process.env.OUT_DIR || require('os').tmpdir();

const URL = 'http://localhost:5173/';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// A tiny valid WAV (0.1 s of a 440 Hz sine) for upload tests.
function makeWav() {
  const sr = 8000, n = 800;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / sr) * 12000), 44 + i * 2);
  return buf;
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:5173' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(URL);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('beatmix:panel', 'closed'); localStorage.setItem('beatmix:locale', 'ko'); indexedDB.deleteDatabase('beatmix-samples'); });
  await page.reload();
  await page.waitForSelector('.track-row');
  const state = () => page.evaluate(() => window.beatmix.store.get());

  // ---- Onboarding (first visit)
  await page.mouse.click(720, 450);
  await page.waitForSelector('.coach', { timeout: 3000 });
  check('onboarding card appears on first visit', await page.locator('.coach').isVisible() && (await page.locator('.coach-target').count()) === 1);
  await page.click('.coach [data-act=next]');
  await sleep(100);
  check('onboarding step 2 anchors Play', await page.locator('[data-tool=play].coach-target').count() === 1);
  await page.click('.coach [data-act=next]');
  await page.click('.coach [data-act=next]');
  await sleep(100);
  check('onboarding completes and remembers', (await page.locator('.coach').count()) === 0 && (await page.evaluate(() => localStorage.getItem('beatmix:onboarded'))) === '1');

  // ---- Presets count via library dialog
  await page.click('#libraryBtn');
  await page.waitForSelector('dialog[open]');
  const presetNames = await page.locator('dialog[open] .lib-item__name').allTextContents();
  check('11 built-in genre presets', presetNames.length === 11, presetNames.join(', '));
  await page.locator('dialog[open] .lib-item__main', { hasText: 'Bossa Nova' }).click();
  await sleep(150);
  check('bossa preset loads stick pattern', (await state()).tracks.find((t) => t.id === 'stick').steps.filter((s) => s.on).length === 5);

  // ---- Add track menu (kit + extra synths)
  await page.click('.grid__add-btn');
  await page.waitForSelector('.menu');
  const items = await page.locator('.menu .menu__item span:first-of-type').allTextContents();
  check('add-track menu lists kit + extras + file', items.includes('Shaker') && items.includes('Kick') && items.includes('Riser (FX)') && items.some((s) => s.includes('오디오 파일')), `${items.length} items`);
  await page.locator('.menu .menu__item', { hasText: 'Cowbell' }).click();
  await sleep(150);
  let s = await state();
  const cow = s.tracks.find((t) => t.synth === 'cowbell');
  check('cowbell track added + selected', !!cow && s.selectedTrackId === cow.id && s.tracks.length === 11);
  check('new track gets an unused colour', s.tracks.filter((t) => t.colorIndex === cow.colorIndex).length === 1);
  await page.keyboard.press('1');
  const peak = await page.evaluate(async () => {
    const { renderPreviewPeaks } = await import('/js/audio/sampler.js');
    const st = window.beatmix.store.get();
    const t = st.tracks.find((x) => x.synth === 'cowbell');
    const p = await renderPreviewPeaks(t, undefined, 16);
    return Math.max(...p);
  });
  check('cowbell synth produces audio', peak > 0.05, `peak=${peak.toFixed(3)}`);
  for (const synth of ['shaker', 'tambourine', 'clave', 'subkick', 'riser', 'zap']) {
    const pk = await page.evaluate(async (synth) => {
      const { renderPreviewPeaks } = await import('/js/audio/sampler.js');
      const p = await renderPreviewPeaks({ synth, pitch: 0, sample: null }, undefined, 16);
      return Math.max(...p);
    }, synth);
    check(`${synth} synth produces audio`, pk > 0.03, `peak=${pk.toFixed(3)}`);
  }

  // ---- Sample swap (bundled) via ⋮ menu
  await page.click('.track-row[data-track-id="snare"] .btn--more');
  await page.locator('.menu .menu__item', { hasText: '샘플 교체' }).click();
  await page.waitForSelector('.menu .menu__header');
  const sampleHeaders = await page.locator('.menu .menu__header').allTextContents();
  check('sample menu groups fitting samples first', sampleHeaders[0] === '이 악기용 샘플');
  await page.locator('.menu .menu__item', { hasText: 'Snare 2' }).click();
  await sleep(400);
  s = await state();
  check('snare sample swapped + decoded', s.tracks.find((t) => t.id === 'snare').sample.endsWith('snare2.wav') && (await page.evaluate(() => window.beatmix.engine.buffers.has('drum-assets/pearlkit-snare2.wav'))));

  // ---- Upload a user sample onto the kick track via the file chooser
  const wav = makeWav();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    (async () => {
      await page.click('.track-row[data-track-id="kick"] .btn--more');
      await page.locator('.menu .menu__item', { hasText: '샘플 교체' }).click();
      await page.locator('.menu .menu__item', { hasText: '오디오 파일 불러오기' }).click();
    })(),
  ]);
  await chooser.setFiles({ name: 'my-kick.wav', mimeType: 'audio/wav', buffer: wav });
  await sleep(500);
  s = await state();
  const kick = s.tracks.find((t) => t.id === 'kick');
  check('user sample applied to kick', kick.sample.startsWith('user:') && kick.file === 'my-kick');
  const stored = await page.evaluate(async () => { const { listSamples } = await import('/js/state/samples.js'); return (await listSamples()).length; });
  check('user sample persisted in IndexedDB', stored === 1);
  await sleep(600);
  await page.reload();
  await page.waitForSelector('.track-row');
  await page.mouse.click(720, 450);
  await sleep(800);
  check('user sample reloads from IndexedDB after refresh', await page.evaluate(() => { const k = window.beatmix.store.get().tracks.find((t) => t.id === 'kick'); return window.beatmix.engine.buffers.has(k.sample); }));

  // ---- Drag & drop a file onto a row (DataTransfer via evaluate)
  await page.evaluate(async (bytes) => {
    const row = document.querySelector('.track-row[data-track-id="clap"]');
    const file = new File([new Uint8Array(bytes)], 'drop-clap.wav', { type: 'audio/wav' });
    const dt = new DataTransfer();
    dt.items.add(file);
    row.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    row.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, [...wav]);
  await sleep(500);
  s = await state();
  check('drop onto row replaces sample', s.tracks.find((t) => t.id === 'clap').sample?.startsWith('user:') === true);

  // ---- MP3 export
  const dl = page.waitForEvent('download', { timeout: 60000 });
  await page.click('[data-tool=export]');
  await page.locator('.menu .menu__item', { hasText: 'MP3' }).click();
  const download = await dl;
  const mp3Path = await download.path();
  const size = require('fs').statSync(mp3Path).size;
  check('MP3 download', /\.mp3$/.test(download.suggestedFilename()) && size > 20000, `${download.suggestedFilename()} ${size} bytes`);
  check('MP3 has frame sync', require('fs').readFileSync(mp3Path).subarray(0, 4000).includes(Buffer.from([0xff, 0xfb])));
  await sleep(300);

  // ---- Share link round trip
  await page.click('[data-tool=export]');
  await page.locator('.menu .menu__item', { hasText: '공유 링크' }).click();
  await sleep(300);
  const link = await page.evaluate(() => navigator.clipboard.readText());
  check('share link copied', link.startsWith('http://localhost:5173/#p=z'), link.slice(0, 40));
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('beatmix:panel', 'closed'); localStorage.setItem('beatmix:locale', 'ko'); });
  await page.goto('about:blank');
  await page.goto(link);
  await page.waitForSelector('.track-row');
  await sleep(300);
  s = await state();
  check('share link opens the pattern', s.patternName === 'Bossa Nova' && s.tracks.length === 11 && (await page.evaluate(() => location.hash)) === '');
  check('share link marks dirty (unsaved)', s.dirty === true && s.savedId === null);

  // ---- Live region announces bars
  await page.mouse.click(720, 450);
  await page.keyboard.press('Space');
  await sleep(500);
  check('live region announces bar', (await page.locator('#liveBar').textContent()) === '마디 1');
  await page.keyboard.press('Space');

  await page.screenshot({ path: path.join(OUT, 'shot-p6.png') });
  check('no console errors', errors.length === 0, errors.join(' | ').slice(0, 600));
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
