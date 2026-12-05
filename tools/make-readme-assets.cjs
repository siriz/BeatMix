// Regenerates the README media in docs/media/: screenshots of the running app and short demo
// tracks rendered by the app's own offline renderer + MP3 encoder (synth voices only, so the
// audio contains no third-party samples). Needs the dev server on :5173.
//   NODE_PATH=<node_modules with playwright> CHROME_EXE=<chromium> node tools/make-readme-assets.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const URL = 'http://localhost:5173/';
const OUT = path.join(__dirname, '..', 'docs', 'media');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// pattern (built-in preset name) + master FX preset + length → one demo track
const DEMOS = [
  { file: 'demo-house', pattern: 'House Four on the Floor', fx: 'club-glue', length: '0:16', mode: 'both' },
  { file: 'demo-boom-bap', pattern: 'Hip-hop Boom Bap', fx: 'lofi-tape', length: '0:22', mode: 'both' },
  { file: 'demo-drum-and-bass', pattern: 'Drum & Bass', fx: 'vintage-console', length: '0:17', mode: 'buildup' },
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined });
  const context = await browser.newContext({ viewport: { width: 1720, height: 960 }, locale: 'en-US' });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('PAGE ERROR', String(e)));
  await page.goto(URL);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('beatmix:onboarded', '1'); });
  await page.reload();
  await page.waitForSelector('.track-row');
  await page.mouse.click(700, 30); // audio gate
  await sleep(1200);

  // Builds one demo in the app: preset pattern → length → Generate → master FX preset, synth voices.
  async function build(demo) {
    await page.evaluate(async ({ pattern, fx }) => {
      const { store } = window.beatmix;
      const { PATTERNS } = await import('/js/data/presets.js');
      const { loadPattern } = await import('/js/ui/transport.js');
      const { FX_PRESETS } = await import('/js/data/fxPresets.js');
      const { normalizeChain } = await import('/js/audio/fx/index.js');
      loadPattern(store, PATTERNS.find((p) => p.name === pattern));
      store.update((s) => ({
        ...s,
        tracks: s.tracks.map((tr) => ({ ...tr, useSynth: true })),
        masterFxChain: normalizeChain(FX_PRESETS.find((p) => p.id === fx).chain),
      }));
    }, demo);
    await page.fill('#songDuration', demo.length);
    await page.press('#songDuration', 'Enter');
    await page.locator('#songDuration').evaluate((el) => el.blur());
    await page.click(`#songMode [data-mode=${demo.mode}]`);
    await page.click('#songGenerate');
    await sleep(200);
  }

  for (const demo of DEMOS) {
    await build(demo);
    const b64 = await page.evaluate(async () => {
      const { store, engine } = window.beatmix;
      const { renderSong } = await import('/js/audio/render.js');
      const { encodeMp3 } = await import('/js/audio/mp3.js');
      const state = { ...store.get(), song: { ...store.get().song, loop: false } };
      const blob = await encodeMp3(await renderSong(state, engine.buffers), { kbps: 128 });
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(bin);
    });
    const file = path.join(OUT, `${demo.file}.mp3`);
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    const doc = await page.evaluate(async () => { const { serialize } = await import('/js/state/storage.js'); return serialize(window.beatmix.store.get()); });
    console.log(`${demo.file}.mp3  ${(fs.statSync(file).size / 1024).toFixed(0)} KB  ${doc.bpm} BPM, ${doc.bars} bars`);
  }

  // ---- screenshots (the first demo, a few bars in)
  await build(DEMOS[0]);
  await page.evaluate(() => window.beatmix.store.set({ selectedTrackId: 'kick', playFrom: 20 }));
  await sleep(4500); // let toasts fade
  await page.screenshot({ path: path.join(OUT, 'screenshot-main.png') });
  console.log('screenshot-main.png');

  await page.click('.drawer__tab[data-tab=ai]');
  await sleep(400);
  const prompt = await page.evaluate(() => document.querySelector('.ai-prompt')?.value ?? '');
  if (process.env.PROMPT_OUT) fs.writeFileSync(process.env.PROMPT_OUT, prompt);
  await page.screenshot({ path: path.join(OUT, 'screenshot-ai.png') });
  console.log('screenshot-ai.png');

  await page.click('.drawer__tab[data-tab=presets]');
  await sleep(400);
  await page.screenshot({ path: path.join(OUT, 'screenshot-presets.png') });
  console.log('screenshot-presets.png');

  await browser.close();
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
