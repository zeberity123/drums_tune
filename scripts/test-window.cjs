// Window test: starts the desktop build of Drums Tune with an empty profile and a microphone that
// plays a file of drum taps, drives the WebView2 window through Playwright over the Chrome
// DevTools Protocol, and goes through what a user does: choose a drum, listen, read the taps, tune
// a lug, change the shell. The page, the microphone path and the tuner are the same ones the phone
// runs; only the webview differs. Screenshots go to diagnostics/window-*.png.
//
//   cargo build            in src-tauri, first
//   node scripts/test-window.cjs
//   set DRUMS_TUNE_TEST_APP=<path to the exe>     (another build instead of target/debug)
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');
const diagnostics = path.join(root, 'diagnostics');
const profile = path.join(diagnostics, 'window profile 테스트');   // a space and Korean in the path, as in many user folders
const PORT = 9351;
const RATE = 48000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const step = text => console.log(`· ${text}`);

async function waitFor(check, {timeout = 20000, every = 150, what = 'condition'} = {}) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    try { const value = await check(); if (value) return value; } catch {}
    await sleep(every);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** A drum tap: a click of noise, then partials [hz, level, seconds to fall to 1/e] ringing out. */
function tap(samples, at, partials) {
  let seed = 7;
  const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2147483648 - 1; };
  for (let i = 0; i < RATE * 0.8 && at + i < samples.length; i++) {
    const time = i / RATE;
    let value = time < 0.004 ? noise() * 0.3 * (1 - time / 0.004) : 0;
    for (const [hz, level, decay] of partials) value += level * Math.exp(-time / decay) * Math.sin(2 * Math.PI * hz * time);
    samples[at + i] += value;
  }
}

/** Writes `seconds` of room noise with the given taps [second, partials] as a 16-bit WAV file. */
function recording(file, seconds, taps) {
  const samples = new Float64Array(RATE * seconds);
  let seed = 3;
  for (let i = 0; i < samples.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; samples[i] = (seed / 2147483648 - 1) * 0.002; }
  for (const [second, partials] of taps) tap(samples, Math.round(second * RATE), partials);
  const data = Buffer.alloc(44 + samples.length * 2);
  data.write('RIFF', 0); data.writeUInt32LE(36 + samples.length * 2, 4); data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(file, data);
}

(async () => {
  fs.rmSync(profile, {recursive: true, force: true});
  fs.mkdirSync(profile, {recursive: true});
  const exe = process.env.DRUMS_TUNE_TEST_APP || path.join(root, 'src-tauri', 'target', 'debug', 'drums-tune.exe');
  assert.ok(fs.existsSync(exe), `${exe} exists (cargo build in src-tauri first)`);

  // The microphone hears this, over and over: every 3 s a tap on a 12" tom. The first is on the
  // target of the batter head (163 Hz with maple, medium, long sustain), the second 4.4 Hz under
  // it with a louder overtone above, the third a rim click without a pitch.
  const sound = path.join(diagnostics, 'taps.wav');
  recording(sound, 9, [
    [0.5, [[163.0, 0.4, 0.12], [262.0, 0.2, 0.1]]],
    [3.5, [[158.6, 0.35, 0.12], [262.0, 0.25, 0.08]]],
    [6.5, []],
  ]);

  const app = spawn(exe, [], {
    env: {
      ...process.env,
      WEBVIEW2_USER_DATA_FOLDER: profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --use-fake-device-for-media-stream --use-fake-ui-for-media-stream --use-file-for-fake-audio-capture="${sound}"`,
    },
    stdio: 'ignore',
  });
  let browser;
  try {
    browser = await waitFor(() => chromium.connectOverCDP(`http://127.0.0.1:${PORT}`), {what: 'the window'});
    const page = await waitFor(() => browser.contexts().flatMap(context => context.pages()).find(found => found.url().includes('tauri.localhost')), {what: 'the page'});
    const problems = [];
    page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
    page.on('pageerror', error => problems.push(String(error)));
    const text = selector => page.locator(selector).innerText();
    // GitHub's answer about the latest release is made up here, so the test does not depend on what is published.
    const repository = /REPOSITORY: &str = "([^"]+)"/.exec(fs.readFileSync(path.join(root, 'src-tauri', 'src', 'update.rs'), 'utf8'))[1];
    let latest = '0.0.1';
    let asked = 0;
    await page.route('https://api.github.com/**', route => {
      asked++;
      assert.equal(route.request().url(), `https://api.github.com/repos/${repository}/releases/latest`);
      route.fulfill({contentType: 'application/json', headers: {'access-control-allow-origin': '*'}, body: JSON.stringify({
        tag_name: `v${latest}`, html_url: `https://github.com/${repository}/releases/tag/v${latest}`, draft: false, prerelease: false,
        assets: [{name: `Drums-Tune-${latest}-android-arm64.apk`, browser_download_url: `https://github.com/${repository}/releases/download/v${latest}/Drums-Tune-${latest}-android-arm64.apk`}],
      })});
    });
    await page.evaluate(() => { localStorage.clear(); });
    await page.reload();
    await page.locator('.drum-chip').first().waitFor();

    step('a new installation starts with a five-piece kit, in the language of the system');
    assert.equal(await page.locator('.drum-chip').count(), 5);
    await waitFor(() => asked > 0, {what: 'the question about a newer release'});
    assert.equal(await page.locator('#update').isHidden(), true, 'an older release is no update');
    assert.match(await text('.drum-chip[aria-selected="true"]'), /22/);
    await page.evaluate(() => document.getElementById('language').click());   // whichever it was, go round to English
    await waitFor(async () => { if (await text('#language') === 'EN') return true; await page.locator('#language').click(); }, {what: 'English'});
    assert.equal(await text('#listen-text'), 'Listen');
    await page.screenshot({path: path.join(diagnostics, 'window-1-start.png')});

    step('the targets of a maple kit come from the tables');
    assert.match(await text('#targets'), /D♯1[\s\S]*38\.9 Hz[\s\S]*58[\s\S]*87/);
    await page.locator('.drum-chip', {hasText: '14'}).click();
    assert.match(await text('#targets'), /G3[\s\S]*196\.0 Hz[\s\S]*266[\s\S]*398/);
    assert.match(await text('#targets'), /Snare side/);
    await page.locator('.drum-chip', {hasText: '12'}).click();
    assert.match(await text('#targets'), /G2[\s\S]*98\.0 Hz[\s\S]*163[\s\S]*174/);
    assert.match(await text('#tuning-note'), /fourth apart/);
    assert.equal(await page.locator('.lug').count(), 6);

    step('listening: the tap on the target reads in tune and lands on the first lug');
    await page.locator('#listen').click();
    await waitFor(async () => await text('#listen-text') === 'Stop', {what: 'the microphone'});
    await waitFor(async () => /^163\.\d$/.test(await text('#hz')), {what: 'the first tap'});
    const first = Number(await text('#hz'));
    assert.ok(Math.abs(first - 163.0) < 0.5, `read ${first}`);
    assert.equal(await text('#advice'), 'In tune');
    assert.equal(await page.locator('#meter').getAttribute('data-state'), 'good');
    assert.match(await text('#note'), /E3/);
    assert.match(await text('.lug[aria-pressed="true"]'), /^163\.\d/);
    assert.match(await text('#partials'), /262\.\d/);
    await page.screenshot({path: path.join(diagnostics, 'window-2-in-tune.png')});

    step('the second lug reads low: tighten');
    await page.locator('.lug').nth(1).click();
    await waitFor(async () => /^158\.\d$/.test(await text('#hz')), {what: 'the second tap'});
    assert.match(await text('#advice'), /^Tighten · 4\.[345] Hz low$/);
    assert.equal(await page.locator('#meter').getAttribute('data-state'), 'far');
    assert.match(await text('.lug[aria-pressed="true"]'), /158\.\d[\s\S]*−4\.[345]/);
    assert.match(await text('#spread'), /Spread 4\.[345] Hz/);
    await page.screenshot({path: path.join(diagnostics, 'window-3-tighten.png')});

    step('a click without a pitch is said to be unclear, and changes no lug');
    await waitFor(async () => /No clear pitch/.test(await text('#advice')), {what: 'the rim click'});
    assert.match(await text('.lug[aria-pressed="true"]'), /158\.\d/);

    step('the filter keeps the tuner near the overtone that was pressed');
    await waitFor(async () => /^163\.\d$/.test(await text('#hz')), {what: 'the first tap again'});
    await page.locator('#partials button').first().click();
    assert.match(await text('#filter'), /Filter · 262/);
    await waitFor(async () => /^262\.\d$/.test(await text('#hz')), {what: 'the overtone'});
    await page.locator('#filter').click();
    assert.equal(await text('#filter'), 'Filter');

    step('the drum note is read from a hit in the centre: the lowest strong partial');
    await page.locator('#head button[data-value="note"]').click();
    assert.match(await text('.lug-centre'), /G2[\s\S]*98\.0 Hz/);
    await waitFor(async () => /^1(63|58)\.\d$/.test(await text('#hz')), {what: 'a tap in note mode'});
    assert.match(await text('#advice'), /^Loosen · \d+\.\d Hz high$/);
    await page.locator('#head button[data-value="batter"]').click();

    step('stopping closes the microphone');
    await page.locator('#listen').click();
    assert.equal(await text('#listen-text'), 'Listen');
    const before = await text('#hz');
    await sleep(3500);
    assert.equal(await text('#hz'), before);

    step('birch sets the kit a semitone higher, oak a semitone lower; a low tuning two more');
    await page.locator('#shell button[data-value="birch"]').click();
    await waitFor(async () => /G♯2/.test(await text('#targets')), {what: 'birch'});
    assert.match(await text('#targets'), /103\.8 Hz[\s\S]*173[\s\S]*184/);
    await page.locator('#shell button[data-value="oak"]').click();
    await waitFor(async () => /F♯2/.test(await text('#targets')), {what: 'oak'});
    await page.locator('#tuning button[data-value="low"]').click();
    await waitFor(async () => /E2/.test(await text('#targets')), {what: 'oak, low'});
    await page.locator('#sustain button[data-value="max"]').click();
    await waitFor(async () => /142[\s\S]*142/.test(await text('#targets')), {what: 'equal heads'});

    step('a target of one\'s own, and back');
    await page.locator('#target-up').click();
    await page.locator('#target-up').click();
    assert.equal(await text('#target-value'), '143 Hz');
    assert.match(await text('#targets'), /yours/);
    await page.locator('#target-reset').click();
    assert.equal(await text('#target-value'), '142 Hz');

    step('the kit: a drum more, a drum less');
    await page.locator('#edit-kit').click();
    await page.locator('#add-kind').selectOption('tom');
    await page.locator('#add-size').selectOption('14');
    await page.locator('#add-drum').click();
    await waitFor(async () => await page.locator('#kit-list li').count() === 6, {what: 'the new tom'});
    await page.screenshot({path: path.join(diagnostics, 'window-6-kit.png')});
    await page.locator('#kit-dialog button[value="close"]').click();
    assert.equal(await page.locator('.drum-chip').count(), 6);
    assert.match(await text('.drum-chip[aria-selected="true"]'), /14[\s\S]*Floor/);
    assert.equal(await page.locator('.lug').count(), 8);
    assert.match(await text('#tuning-note'), /major third apart/);
    await page.locator('#edit-kit').click();
    await page.locator('#kit-list li').nth(5).locator('button').click();
    await waitFor(async () => await page.locator('#kit-list li').count() === 5, {what: 'the tom gone'});
    await page.locator('#kit-dialog button[value="close"]').click();

    step('more and fewer lugs; a kit without drums asks for one');
    await page.locator('#more-lugs').click();
    assert.equal(await page.locator('.lug').count(), 9);
    await page.locator('#fewer-lugs').click();
    await page.locator('#edit-kit').click();
    for (let left = 5; left > 0; left--) {
      await page.locator('#kit-list li').first().locator('button').click();
      await waitFor(async () => await page.locator('#kit-list li').count() === left - 1, {what: 'a drum gone'});
    }
    await page.locator('#kit-dialog button[value="close"]').click();
    assert.equal(await page.locator('.drum-chip').count(), 0);
    assert.equal(await text('#advice'), 'Add a drum to the kit first.');
    await page.locator('#fewer-lugs').click();
    await page.locator('#listen').click();
    assert.equal(await text('.toast'), 'Add a drum to the kit first.');
    assert.equal(await text('#listen-text'), 'Listen');
    await page.locator('#edit-kit').click();
    await page.locator('#add-kind').selectOption('snare');
    await page.locator('#add-drum').click();
    await waitFor(async () => await page.locator('#kit-list li').count() === 1, {what: 'a snare'});
    await page.locator('#kit-dialog button[value="close"]').click();
    assert.match(await text('.drum-chip[aria-selected="true"]'), /14[\s\S]*Snare/);
    assert.equal(await page.locator('.lug').count(), 10);

    step('Korean and Japanese, the light theme, and all of it after a restart of the page');
    await page.locator('#language').click();
    assert.equal(await text('#listen-text'), '듣기');
    assert.match(await text('#shell'), /메이플[\s\S]*버치[\s\S]*오크/);
    assert.match(await text('#head'), /타면[\s\S]*스네어 사이드[\s\S]*기음/);
    await page.screenshot({path: path.join(diagnostics, 'window-4-korean.png'), fullPage: true});
    await page.locator('#theme').click();
    await page.reload();
    await page.locator('.drum-chip').first().waitFor();
    assert.equal(await text('#listen-text'), '듣기');
    assert.equal(await page.locator('#shell button[aria-checked="true"]').getAttribute('data-value'), 'oak');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), await page.evaluate(() => JSON.parse(localStorage.getItem('drums-tune')).theme));
    await page.screenshot({path: path.join(diagnostics, 'window-5-other-theme.png')});
    await page.locator('#language').click();
    assert.equal(await text('#listen-text'), '聴く');

    step('a newer release is offered when the app starts, and can wait');
    latest = '99.0.0';
    await page.reload();
    await page.locator('#update').waitFor();
    assert.equal(await text('#update-text'), '新しいバージョン 99.0.0 があります。');
    assert.equal(await text('#update-go'), '更新');
    await page.screenshot({path: path.join(diagnostics, 'window-7-update.png')});
    // Only a release of this repository is opened: anything else is refused by the shell.
    const refused = await page.evaluate(() => window.__TAURI__.core.invoke('open_update', {url: 'https://example.com/app.apk'}).then(() => 'opened', error => String(error)));
    assert.equal(refused, 'That is not a release of Drums Tune.');
    await page.locator('#update-later').click();
    assert.equal(await page.locator('#update').isHidden(), true);

    assert.deepEqual(problems, [], 'nothing went wrong in the page');
    console.log('All of it works.');
  } finally {
    await browser?.close().catch(() => {});
    app.kill();
  }
})().catch(error => { console.error(error); process.exit(1); });
