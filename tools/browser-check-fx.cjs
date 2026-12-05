// Browser checks for the FX system (Phase 3/4): drawer, chain editing, presets, A/B, worklets,
// offline render with FX, persistence. Same runner conventions as browser-check.cjs.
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

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined });
  const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto(URL);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('beatmix:panel', 'closed'); localStorage.setItem('beatmix:onboarded', '1'); localStorage.setItem('beatmix:locale', 'ko'); });
  await page.reload();
  await page.waitForSelector('.track-row');
  await page.mouse.click(720, 450);
  await sleep(600);
  const state = () => page.evaluate(() => window.beatmix.store.get());

  check('worklets registered', await page.evaluate(() => window.beatmix.engine.workletsReady === true));

  // ---- Master FX drawer
  await page.click('#edgeTab');
  await page.waitForSelector('#drawer:not([hidden])');
  check('drawer opens on Master tab', await page.locator('.drawer__tab--active').textContent().then((t) => t.includes('Master')));
  await sleep(400);
  check('app shrinks for drawer at 1600px', await page.evaluate(() => document.body.classList.contains('drawer-open') && parseFloat(getComputedStyle(document.querySelector('.app')).paddingRight) > 350));
  await page.click('.drawer__pane:not([hidden]) [data-act=add]');
  await page.waitForSelector('.menu');
  const headers = await page.locator('.menu .menu__header').allTextContents();
  check('add menu grouped by category', headers.length === 7, headers.join(','));
  await page.locator('.menu .menu__item', { hasText: 'Delay' }).click();
  await sleep(100);
  let s = await state();
  check('delay added to master chain', s.masterFxChain.length === 1 && s.masterFxChain[0].type === 'delay');
  check('badge shows count', (await page.locator('#edgeTab .badge').textContent()) === '1');
  check('flow strip shows chain', (await page.locator('.drawer__pane:not([hidden]) .fx-flow').textContent()).includes('Delay'));

  // knob via keyboard
  const knob = page.locator('.drawer__pane:not([hidden]) .fx-card .knob__dial').first();
  const before = (await state()).masterFxChain[0].params.time;
  await knob.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await sleep(50);
  const after = (await state()).masterFxChain[0].params.time;
  check('knob keyboard changes param (log scale)', after > before, `${before} → ${after}`);
  check('shortcut keys ignored inside drawer', (await state()).playing === false);
  // toggle off
  await page.locator('.drawer__pane:not([hidden]) .fx-card__switch').first().click();
  await sleep(50);
  check('switch bypasses fx', (await state()).masterFxChain[0].enabled === false && (await page.locator('.fx-card--off').count()) === 1);
  // help toggle
  await page.click('.drawer__pane:not([hidden]) .fx-card [data-act=help]');
  check('help text toggles', await page.locator('.drawer__pane:not([hidden]) .fx-card__help').isVisible());
  // add reverb, reorder with keyboard
  await page.click('.drawer__pane:not([hidden]) [data-act=add]');
  await page.locator('.menu .menu__item', { hasText: 'Reverb' }).click();
  await sleep(100);
  await page.locator('.drawer__pane:not([hidden]) .fx-card__handle').nth(1).focus();
  await page.keyboard.press('ArrowUp');
  await sleep(80);
  s = await state();
  check('keyboard reorder moves reverb first', s.masterFxChain.map((f) => f.type).join(',') === 'reverb,delay');
  check('cards keep param values after reorder', s.masterFxChain[1].params.time === after);
  // reset + undo
  await page.click('.drawer__pane:not([hidden]) .fx-card:nth-child(2) [data-act=reset]');
  await sleep(50);
  check('reset restores defaults', (await state()).masterFxChain[1].params.time === 250);
  await page.keyboard.press('Escape');
  await sleep(350); // slide-out
  check('Escape closes drawer', await page.locator('#drawer').isHidden());
  await page.keyboard.press('Control+z');
  check('undo reverts reset', (await state()).masterFxChain[1].params.time === after);

  // ---- Presets
  await page.click('#edgeTab');
  await page.click('.drawer__pane:not([hidden]) [data-act=presets]');
  await page.waitForSelector('.fx-presets__list .lib-item');
  const presetCount = await page.locator('.fx-presets__list .lib-item').count();
  check('presets listed', presetCount >= 14, String(presetCount));
  await page.fill('.fx-presets__search', 'glue');
  check('preset search filters', (await page.locator('.fx-presets__list .lib-item').count()) === 1);
  await page.locator('.fx-presets__list .lib-item__main').first().click();
  await sleep(100);
  s = await state();
  check('preset applied to master', s.masterFxChain.map((f) => f.type).join(',') === 'compressor,tone,limiter');
  await page.fill('.fx-presets__search', '');
  await page.locator('.chip', { hasText: 'Dub' }).click();
  check('category chip filters', (await page.locator('.fx-presets__list .lib-item').count()) === 2);

  // save user preset, then delete it
  await page.locator('.fx-presets__row [data-act=save]').click();
  await page.waitForSelector('dialog[open] input');
  await page.fill('dialog[open] input', 'My Master');
  await page.keyboard.press('Enter');
  await sleep(150);
  await page.locator('.chip', { hasText: 'User' }).click();
  check('user preset saved + listed', (await page.locator('.fx-presets__list .lib-item__name').first().textContent()) === 'My Master');

  // ---- Track FX + A/B
  await page.click('.track-row[data-track-id="kick"] .track-row__label');
  await page.click('#trackFxBtn');
  await sleep(100);
  check('track tab shows selected track', (await page.locator('.drawer__pane:not([hidden]) .fx-head__name').textContent()) === 'Kick FX');
  await page.click('.drawer__pane:not([hidden]) [data-act=presets]');
  await page.locator('.chip').first().click();
  await page.fill('.fx-presets__search', 'big kick');
  await page.locator('.fx-presets__list .lib-item__main').first().click();
  await sleep(100);
  s = await state();
  const kick = s.tracks.find((t) => t.id === 'kick');
  check('track preset applied', kick.fxChain.length === 3 && (await page.locator('#trackFxBadge').textContent()) === '3');
  await page.click('.drawer__tab[data-tab=track]');
  await page.click('.drawer__pane:not([hidden]) [data-ab=B]');
  await sleep(80);
  await page.click('.drawer__pane:not([hidden]) [data-act=clear]');
  await sleep(80);
  check('B slot cleared', (await state()).tracks.find((t) => t.id === 'kick').fxChain.length === 0);
  await page.click('.drawer__pane:not([hidden]) [data-ab=A]');
  await sleep(80);
  check('A slot restores chain', (await state()).tracks.find((t) => t.id === 'kick').fxChain.length === 3);
  // copy → paste to master
  await page.click('.drawer__pane:not([hidden]) [data-act=copy]');
  await page.click('.drawer__tab[data-tab=master]');
  await page.click('.drawer__pane:not([hidden]) [data-act=paste]');
  await sleep(80);
  check('chain copy/paste across targets', (await state()).masterFxChain.map((f) => f.type).join(',') === 'compressor,distortion,lowpass');

  // ---- Worklet FX live + play
  await page.click('.drawer__pane:not([hidden]) [data-act=add]');
  await page.locator('.menu .menu__item', { hasText: 'Bitcrusher' }).click();
  await page.click('.drawer__pane:not([hidden]) [data-act=add]');
  await page.locator('.menu .menu__item', { hasText: 'Pitch Shift' }).click();
  await sleep(100);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Space');
  await sleep(900);
  const level = await page.evaluate(() => window.beatmix.engine.readLevel().level);
  await page.keyboard.press('Space');
  check('audio passes through FX chains while playing', level > 0.001, `level=${level.toFixed(4)}`);
  check('live chain has 5 fx instances', await page.evaluate(() => window.beatmix.engine.masterChain.items().length === 5 && window.beatmix.engine.masterChain.items().every((it) => !it.fx.unavailable)));

  // ---- Offline render through FX
  const peak = await page.evaluate(async () => {
    const { renderSong } = await import('/js/audio/render.js');
    const st = window.beatmix.store.get();
    const buf = await renderSong({ ...st, bars: 1 }, window.beatmix.engine.buffers);
    let p = 0;
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i += 4) p = Math.max(p, Math.abs(d[i]));
    return { p, len: buf.length / buf.sampleRate };
  });
  check('offline render with worklet FX produces audio', peak.p > 0.05, `peak=${peak.p.toFixed(3)} len=${peak.len.toFixed(1)}s`);

  // ---- Persistence
  await sleep(600);
  await page.reload();
  await page.waitForSelector('.track-row');
  s = await state();
  check('fx chains survive reload', s.masterFxChain.length === 5 && s.tracks.find((t) => t.id === 'kick').fxChain.length === 3);
  const exported = await page.evaluate(async () => { const { serialize } = await import('/js/state/storage.js'); return serialize(window.beatmix.store.get()); });
  check('export format v2 carries fx', exported.version === 2 && exported.masterFxChain.length === 5 && exported.tracks[0].fxChain !== undefined);

  // screenshot of the drawer
  await page.mouse.click(720, 450);
  if (!(await page.locator('#drawer').isVisible())) await page.click('#edgeTab');
  await sleep(300);
  await page.screenshot({ path: path.join(OUT, 'shot-fx.png') });

  // ---- Docked panel / edge tab (no stored preference: wide screens start with Master FX docked)
  {
    const ctx2 = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    const p2 = await ctx2.newPage();
    p2.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    p2.on('pageerror', (e) => errors.push(String(e)));
    await p2.goto(URL);
    await p2.evaluate(() => { localStorage.clear(); localStorage.setItem('beatmix:onboarded', '1'); localStorage.setItem('beatmix:locale', 'ko'); });
    await p2.reload();
    await p2.waitForSelector('.track-row');
    await sleep(400);
    const dock = () => p2.evaluate(() => ({
      drawer: !document.getElementById('drawer').hidden,
      edge: !document.getElementById('edgeTab').hidden && getComputedStyle(document.getElementById('edgeTab')).display !== 'none',
      tab: document.querySelector('.drawer__tab--active')?.dataset.tab,
      pad: parseFloat(getComputedStyle(document.querySelector('.app')).paddingRight),
      focusIn: !!document.activeElement.closest('.drawer'),
      focusEdge: document.activeElement.id === 'edgeTab',
      pref: localStorage.getItem('beatmix:panel'),
    }));
    let d = await dock();
    check('wide: Master FX docked by default', d.drawer && d.tab === 'master' && !d.edge && d.pad > 350 && !d.focusIn, JSON.stringify(d));
    check('docked Master FX pane is rendered', await p2.locator('.drawer__pane:not([hidden]) [data-act=add]').isVisible());
    await p2.keyboard.press('Escape');
    await sleep(100);
    check('Esc outside the docked panel keeps it open', (await dock()).drawer);
    await p2.click('.drawer__close');
    await sleep(350);
    d = await dock();
    check('close button collapses to the edge tab', !d.drawer && d.edge && d.pad < 100 && d.pref === 'closed', JSON.stringify(d));
    await p2.reload();
    await p2.waitForSelector('.track-row');
    await p2.mouse.click(720, 30); // dismiss the audio gate
    await sleep(300);
    d = await dock();
    check('closed choice survives reload', !d.drawer && d.edge, JSON.stringify(d));
    await p2.click('#edgeTab');
    await sleep(350);
    d = await dock();
    check('edge tab opens Master FX', d.drawer && d.tab === 'master' && !d.edge && d.focusIn && d.pref === 'open', JSON.stringify(d));
    await p2.setViewportSize({ width: 1280, height: 900 });
    await sleep(350);
    d = await dock();
    check('narrow: panel collapses to the edge tab', !d.drawer && d.edge && d.pad < 100 && d.pref === 'open', JSON.stringify(d));
    const gap = await p2.evaluate(() => document.getElementById('edgeTab').getBoundingClientRect().left - document.querySelector('.grid-wrap').getBoundingClientRect().right);
    check('edge tab stays in the gutter (does not cover the grid)', gap >= -0.5, `gap ${gap}`);
    await p2.click('#edgeTab');
    await sleep(350);
    d = await dock();
    check('narrow: edge tab opens the panel as an overlay', d.drawer && d.tab === 'master' && d.pad < 100, JSON.stringify(d));
    await p2.screenshot({ path: path.join(OUT, 'shot-panel-overlay.png') });
    await p2.keyboard.press('Escape');
    await sleep(350);
    d = await dock();
    check('Esc closes the overlay, focus back on the edge tab', !d.drawer && d.edge && d.focusEdge, JSON.stringify(d));
    await p2.screenshot({ path: path.join(OUT, 'shot-panel-edge.png') });
    await p2.setViewportSize({ width: 1600, height: 900 });
    await sleep(350);
    d = await dock();
    check('wide again: panel docks itself', d.drawer && !d.edge && d.pad > 350, JSON.stringify(d));
    await p2.setViewportSize({ width: 1440, height: 900 });
    await sleep(350);
    await p2.screenshot({ path: path.join(OUT, 'shot-panel-docked-1440.png') });
    // panel slide and app resize run together, both ways (no sudden jump of the content)
    const mid = () => p2.evaluate(() => ({
      pad: parseFloat(getComputedStyle(document.querySelector('.app')).paddingRight),
      closing: document.getElementById('drawer').classList.contains('drawer--closing'),
      shown: !document.getElementById('drawer').hidden,
    }));
    await p2.click('.drawer__close');
    await sleep(90);
    let m = await mid();
    check('closing: panel slides out while the app grows back', m.shown && m.closing && m.pad > 24 && m.pad < 384, JSON.stringify(m));
    await sleep(400);
    m = await mid();
    check('closing ends hidden', !m.shown && !m.closing && m.pad === 24, JSON.stringify(m));
    await p2.click('#edgeTab');
    await sleep(90);
    m = await mid();
    check('opening: app shrinks gradually with the slide-in', m.shown && m.pad > 24 && m.pad < 384, JSON.stringify(m));
    await sleep(400);
    await ctx2.close();
  }

  check('no console errors', errors.length === 0, errors.join(' | ').slice(0, 600));
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
