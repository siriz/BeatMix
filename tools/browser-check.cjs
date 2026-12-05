// Browser checks for BeatMix (Playwright, headless Chromium). Not a unit-test suite: it drives the real
// app at http://localhost:5173 and asserts DOM state + zero console errors.
//
//   npx --yes serve -l 5173 --no-clipboard .              # in one terminal
//   NODE_PATH=<dir containing node_modules/playwright> node tools/browser-check.cjs
//
// Optional env: CHROME_EXE (explicit Chromium/headless-shell executable), OUT_DIR (screenshots; default os.tmpdir()).
const { chromium } = require('playwright');
const path = require('path');
const OUT = process.env.OUT_DIR || require('os').tmpdir();

const URL = 'http://localhost:5173/';
const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok, extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:5173' });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.evaluate(() => {}).catch(() => {});
  await page.goto(URL);
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('beatmix:panel', 'closed'); localStorage.setItem('beatmix:onboarded', '1'); localStorage.setItem('beatmix:locale', 'ko'); });
  await page.reload();
  await page.waitForSelector('.track-row');

  // Unlock audio
  await page.mouse.click(720, 450);
  await sleep(300);
  check('audio gate hidden', await page.locator('#audioGate').isHidden());

  const tools = await page.locator('#toolbarActions .tool').evaluateAll((els) => els.map((e) => e.dataset.tool));
  check('toolbar tools', JSON.stringify(tools) === JSON.stringify(['toStart', 'play', 'random', 'clear', 'export', 'lock', 'undo', 'redo']), tools.join(','));
  check('undo disabled initially', await page.locator('[data-tool=undo]').isDisabled());
  const sigOpts = await page.locator('#sigSelect option').count();
  const resOpts = await page.locator('#resSelect option').count();
  check('meter selects populated', sigOpts === 6 && resOpts === 3, `${sigOpts}/${resOpts}`);

  const padCenter = async (track, step) => {
    const box = await page.locator(`.track-row[data-track-id="${track}"] .step[data-step="${step}"]`).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const padOn = (track, step) => page.locator(`.track-row[data-track-id="${track}"] .step[data-step="${step}"]`).evaluate((el) => el.classList.contains('step--on'));
  const padVel = (track, step) => page.locator(`.track-row[data-track-id="${track}"] .step[data-step="${step}"]`).evaluate((el) => +el.style.getPropertyValue('--vel'));

  // ---- Click toggles + undo/redo
  let p = await padCenter('snare', 2);
  await page.mouse.click(p.x, p.y);
  check('click turns pad on', await padOn('snare', 2));
  check('undo enabled after edit', await page.locator('[data-tool=undo]').isEnabled());
  check('title dirty', await page.locator('#patternTitle').evaluate((el) => el.classList.contains('pattern-title--dirty')));
  await page.keyboard.press('Control+z');
  check('Ctrl+Z turns pad off', !(await padOn('snare', 2)));
  await page.keyboard.press('Control+Shift+z');
  check('Ctrl+Shift+Z turns pad on again', await padOn('snare', 2));
  await page.mouse.click(p.x, p.y);
  check('click on lit pad turns it off', !(await padOn('snare', 2)));

  // ---- Horizontal paint = single undo step
  const p0 = await padCenter('clap', 0), p3 = await padCenter('clap', 3);
  await page.mouse.move(p0.x, p0.y); await page.mouse.down();
  for (let i = 1; i <= 6; i++) await page.mouse.move(p0.x + ((p3.x - p0.x) * i) / 6, p0.y);
  await page.mouse.up();
  const painted = await Promise.all([0, 1, 2, 3].map((i) => padOn('clap', i)));
  check('paint lights 4 pads', painted.every(Boolean), painted.join(','));
  await page.keyboard.press('Control+z');
  const afterUndo = await Promise.all([0, 1, 2, 3].map((i) => padOn('clap', i)));
  check('one undo clears the whole stroke', afterUndo.every((v) => !v), afterUndo.join(','));

  // ---- Vertical drag sets velocity (kick step 0 is on in Rock Basic at 1.0)
  p = await padCenter('kick', 0);
  const v0 = await padVel('kick', 0);
  await page.mouse.move(p.x, p.y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(p.x, p.y + i * 6);
  const tipVisible = await page.locator('.step-tip').isVisible();
  await page.mouse.up();
  const v1 = await padVel('kick', 0);
  check('vertical drag lowers velocity', v1 < v0 && (await padOn('kick', 0)), `${v0} → ${v1}, tip=${tipVisible}`);
  check('tooltip shown during drag', tipVisible);

  // ---- Right-click velocity menu
  await page.mouse.click(p.x, p.y, { button: 'right' });
  await page.screenshot({ path: path.join(OUT, 'shot-menu.png'), clip: { x: p.x - 160, y: p.y - 60, width: 480, height: 320 } });
  const menuLabels = await page.locator('.menu .menu__item span:first-of-type').allTextContents();
  check('pad context menu', menuLabels.slice(0, 3).join(',') === 'Accent,Normal,Ghost', menuLabels.join(','));
  await page.locator('.menu .menu__item', { hasText: 'Ghost' }).click();
  check('Ghost sets 40%', Math.abs((await padVel('kick', 0)) - 0.4) < 0.01, String(await padVel('kick', 0)));

  // ---- Keyboard: cursor, Enter, M, S, arrows
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  const cursorStep = await page.locator('.track-row--selected .step--cursor').getAttribute('data-step');
  check('ArrowRight moves cursor', cursorStep === '2', String(cursorStep));
  const selId = await page.locator('.track-row--selected').getAttribute('data-track-id');
  await page.keyboard.press('Enter');
  check('Enter toggles cursor step', await padOn(selId, 2));
  await page.keyboard.press('m');
  check('M mutes selected track', await page.locator(`.track-row[data-track-id="${selId}"] .ms-btn--mute`).evaluate((el) => el.classList.contains('ms-btn--on')));
  await page.keyboard.press('m');
  await page.keyboard.press('ArrowUp');
  const selId2 = await page.locator('.track-row--selected').getAttribute('data-track-id');
  check('ArrowUp changes selected track', selId2 !== selId, `${selId} → ${selId2}`);
  await page.keyboard.press('1');
  await sleep(50);

  // ---- Copy / paste / duplicate
  await page.keyboard.press('Control+c');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Control+v');
  await sleep(100);
  const rowsBefore = await page.locator('.track-row').count();
  await page.keyboard.press('Control+d');
  const rowsAfter = await page.locator('.track-row').count();
  check('Ctrl+D duplicates track', rowsAfter === rowsBefore + 1, `${rowsBefore} → ${rowsAfter}`);
  const dupId = await page.locator('.track-row--selected').getAttribute('data-track-id');
  check('duplicate gets unique id', /-2$/.test(dupId), dupId);
  await page.keyboard.press('Control+z');
  check('undo removes duplicate', (await page.locator('.track-row').count()) === rowsBefore);

  // ---- Time signature / resolution
  await page.selectOption('#sigSelect', '3/4');
  let pads = await page.locator('.track-row[data-track-id="kick"] .step').count();
  check('3/4 → 12 steps per bar', pads === 12, String(pads));
  check('kick step 4 kept after resample', await padOn('kick', 4));
  await page.selectOption('#resSelect', '32');
  pads = await page.locator('.track-row[data-track-id="kick"] .step').count();
  check('1/32 → 24 steps', pads === 24, String(pads));
  const beatPads = await page.locator('.track-row[data-track-id="kick"] .step--beat').count();
  check('beat grouping every 8 steps', beatPads === 3, String(beatPads));
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  pads = await page.locator('.track-row[data-track-id="kick"] .step').count();
  check('undo restores 4/4 @ 1/16', pads === 16 && (await page.inputValue('#sigSelect')) === '4/4', String(pads));

  // ---- Save (Ctrl+S → prompt)
  await page.keyboard.press('Control+s');
  await page.waitForSelector('dialog[open]');
  check('save prompt opens', (await page.locator('dialog[open] .dialog__title').textContent()) === '패턴 저장');
  await page.locator('dialog[open] input').fill('Test Beat');
  await page.keyboard.press('Enter');
  await sleep(200);
  const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('beatmix:library') || '[]'));
  check('library has 1 entry', lib.length === 1 && lib[0].name === 'Test Beat', JSON.stringify(lib.map((e) => e.name)));
  check('title not dirty after save', !(await page.locator('#patternTitle').evaluate((el) => el.classList.contains('pattern-title--dirty'))));
  check('title updated', (await page.locator('#patternTitle').textContent()) === 'Test Beat');
  // second save overwrites silently
  p = await padCenter('snare', 5);
  await page.mouse.click(p.x, p.y);
  await page.keyboard.press('Control+s');
  await sleep(200);
  const lib2 = await page.evaluate(() => JSON.parse(localStorage.getItem('beatmix:library') || '[]'));
  check('Ctrl+S overwrites same entry', lib2.length === 1 && !(await page.locator('dialog[open]').count()));

  // ---- Export JSON to clipboard, import with a different name
  await page.click('[data-tool=export]');
  await page.locator('.menu .menu__item', { hasText: '클립보드' }).click();
  await sleep(200);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  let parsed = null;
  try { parsed = JSON.parse(clip); } catch {}
  check('export JSON to clipboard', parsed && parsed.format === 'beatmix' && parsed.version === 2 && parsed.tracks.length === 10, clip.slice(0, 60));
  parsed.name = 'Imported Beat';
  parsed.bpm = 99;
  await page.click('#libraryBtn');
  await page.waitForSelector('dialog[open]');
  await page.screenshot({ path: path.join(OUT, 'shot-library.png') });
  const libItems = await page.locator('dialog[open] .lib-item__name').allTextContents();
  check('library dialog lists saved + presets', libItems[0] === 'Test Beat' && libItems.length === 12, libItems.join(','));
  await page.locator('dialog[open] .dialog__footer .btn', { hasText: 'JSON 가져오기' }).click();
  await page.waitForSelector('dialog[open] textarea');
  await page.locator('dialog[open] textarea').fill('```json\n' + JSON.stringify(parsed) + '\n```');
  await page.locator('dialog[open] .dialog__footer .btn', { hasText: '가져오기' }).click();
  await sleep(200);
  check('import applies name + bpm', (await page.locator('#patternTitle').textContent()) === 'Imported Beat' && (await page.inputValue('#bpmInput')) === '99');
  // invalid import shows error inline
  await page.click('#libraryBtn');
  await page.locator('dialog[open] .dialog__footer .btn', { hasText: 'JSON 가져오기' }).click();
  await page.locator('dialog[open] textarea').fill('{"nope": true}');
  await page.locator('dialog[open] .dialog__footer .btn', { hasText: '가져오기' }).click();
  await sleep(100);
  const status = await page.locator('dialog[open] .dialog__status').textContent();
  check('invalid import shows error', status.includes('tracks'), status);
  await page.keyboard.press('Escape');
  await sleep(100);

  // ---- Autosave + reload
  await sleep(700);
  await page.reload();
  await page.waitForSelector('.track-row');
  check('autosave restored after reload', (await page.locator('#patternTitle').textContent()) === 'Imported Beat' && (await page.inputValue('#bpmInput')) === '99');
  check('undo empty after restore', await page.locator('[data-tool=undo]').isDisabled());

  // ---- Play / stop, randomize, WAV export
  await page.mouse.click(720, 450);
  await sleep(200);
  await page.keyboard.press('Space');
  await sleep(600);
  check('playing', await page.locator('[data-tool=play]').evaluate((el) => el.classList.contains('tool--active')));
  check('playhead visible', await page.locator('#playhead').isVisible());
  await page.keyboard.press('Space');
  await sleep(100);
  check('stopped', !(await page.locator('[data-tool=play]').evaluate((el) => el.classList.contains('tool--active'))));
  await page.click('[data-tool=random]');
  const litAfterRandom = await page.locator('.step--on').count();
  check('randomize lights pads', litAfterRandom > 8, String(litAfterRandom));
  const dl = page.waitForEvent('download', { timeout: 20000 });
  await page.click('[data-tool=export]');
  await page.locator('.menu .menu__item', { hasText: 'WAV' }).click();
  const download = await dl;
  check('WAV download', /\.wav$/.test(download.suggestedFilename()), download.suggestedFilename());
  await sleep(300);

  // ---- Timeline length survives preset changes; Generate / reroll
  await page.fill('#songDuration', '0:16');
  await page.press('#songDuration', 'Enter');
  await page.locator('#songDuration').evaluate((el) => el.blur());
  await sleep(100);
  const barsBefore = await page.locator('#songBars').textContent();
  await page.click('#nextPattern');
  await sleep(150);
  const barsAfter = await page.locator('#songBars').textContent();
  const lengthAfter = await page.inputValue('#songDuration');
  check('preset change keeps timeline length', barsAfter !== '1 bar' && /^0:1[4-8]$/.test(lengthAfter), `${barsBefore} → ${barsAfter}, ${lengthAfter}`);
  await page.click('#songMode .seg__btn[data-mode="both"]');
  const litBefore = await page.locator('.step--on').count();
  await page.click('#songGenerate');
  await sleep(150);
  const gen1 = await page.locator('.step--on').evaluateAll((els) => els.map((e) => e.closest('.track-row').dataset.trackId + e.dataset.step).join(','));
  await page.click('#songReroll');
  await sleep(150);
  const gen2 = await page.locator('.step--on').evaluateAll((els) => els.map((e) => e.closest('.track-row').dataset.trackId + e.dataset.step).join(','));
  check('Generate fills the timeline', gen1.length > 0 && (await page.locator('.step--on').count()) !== litBefore);
  check('reroll gives a different arrangement', gen1 !== gen2);
  await page.keyboard.press('Control+z');
  const gen3 = await page.locator('.step--on').evaluateAll((els) => els.map((e) => e.closest('.track-row').dataset.trackId + e.dataset.step).join(','));
  check('undo restores previous arrangement', gen3 === gen1);

  // ---- Help dialog
  await page.keyboard.press('?');
  await page.waitForSelector('dialog[open] .kbd-table');
  check('help dialog rows', (await page.locator('dialog[open] .kbd-table tr').count()) === 20);
  await page.keyboard.press('Escape');

  // ---- Lock blocks edits
  await page.click('[data-tool=lock]');
  p = await padCenter('tomhi', 7);
  const before = await padOn('tomhi', 7);
  await page.mouse.click(p.x, p.y);
  check('lock blocks pad edits', (await padOn('tomhi', 7)) === before);
  await page.click('[data-tool=lock]');

  await page.screenshot({ path: path.join(OUT, 'shot.png') });
  check('no console errors', errors.length === 0, errors.join(' | ').slice(0, 500));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2); });
