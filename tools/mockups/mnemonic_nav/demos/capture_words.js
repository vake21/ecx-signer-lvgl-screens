// Three words in a row. node demos/capture_words.js [packed|v087|reflow]
//   packed  the default (packed rows, nearest placement): glare, crawl, lady
//   v087    the released v0.8.7 keyboard: glare, crawl, lady
//   reflow  reflow active letters (nearest placement): close, surge, pumpkin, picked for
//           how far each lock-in moves the next letter from its spot on the full keyboard
//           (close: l jumps from the right edge to the left, s from bottom left to top
//           right; surge: r to the left of s, g from the left edge to top right; pumpkin:
//           m from the left edge to top right)
// All follow compare_default.js's intuitive player (worst_words.js spells out its
// presses; reflow's come from the same player run on the page). Transitions are paused
// and stepped via the Web Animations API; every press is checked against the planned
// path.
// Needs the mockup served on :8020 (serve.sh) and playwright-core (PLAYWRIGHT_CORE path).
// Frames + frames.json go to review/mnemonic_nav/frames/<variant>/; compose with
// demos/compose_gif.py.
const { chromium } = require(process.env.PLAYWRIGHT_CORE || '/home/kdmukai/dev/btc-datagen/node_modules/playwright-core');
const path = require('path');
const fs = require('fs');
const VARIANT = process.argv[2] || 'packed';
const OUT = path.join(__dirname, '..', '..', '..', '..', 'review', 'mnemonic_nav', 'frames', VARIANT) + '/';
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://localhost:8020/?first=0&slide=jumps&slideMs=160&pending=gray&grow=1&animMs=450&goal=1&closeRows=0'
  + '&linesWrap=reading&collapseWrap=reading&packedWrap=row&reflowWrap=reading&todayVWrap=0&linesVWrap=1&collapseVWrap=1&packedVWrap=1&reflowVWrap=1&zoom=2&words=12';
const K = { '↓': 'ArrowDown', '↑': 'ArrowUp', '←': 'ArrowLeft', '→': 'ArrowRight', OK: 'Enter' };
// Each step: [key, cursor key afterwards].
const VARIANTS = {
  packed: {
    url: BASE + '&mode=packed&placement=nearest',
    words: {
      glare: [['↓', 'g'], ['OK', 'h'], ['→', 'i'], ['→', 'l'], ['OK', 'i'], ['↑', 'a'], ['OK', 'd'], ['↓', 'n'], ['→', 'r']],
      crawl: [['→', 'b'], ['→', 'c'], ['OK', 'e'], ['↓', 'i'], ['↓', 'r'], ['OK', 'o'], ['↑', 'i'], ['↑', 'a'], ['OK', 'c'], ['→', 'd'], ['↓', 'n'], ['↓', 't'], ['→', 'w']],
      lady: [['→', 'b'], ['→', 'c'], ['→', 'd'], ['→', 'e'], ['→', 'f'], ['↓', 'l'], ['OK', 'e'], ['←', 'a'], ['OK', 'b'], ['→', 'd'], ['OK', 'd'], ['↓', 'y']],
    },
  },
  v087: {
    url: BASE + '&mode=v087&placement=stay',
    words: {
      glare: [['↓', 'g'], ['OK', 'g'], ['→', 'h'], ['→', 'i'], ['→', 'j'], ['→', 'k'], ['→', 'l'], ['OK', 'l'], ['←', 'k'], ['←', 'j'], ['←', 'i'], ['←', 'h'],
        ['←', 'g'], ['↑', 'a'], ['OK', 'a'], ['→', 'b'], ['→', 'c'], ['→', 'd'], ['→', 'e'], ['↓', 'k'], ['→', 'l'], ['↓', 'r']],
      crawl: [['→', 'b'], ['→', 'c'], ['OK', 'c'], ['→', 'd'], ['→', 'e'], ['↓', 'k'], ['→', 'l'], ['↓', 'r'], ['OK', 'r'], ['←', 'q'], ['←', 'p'], ['←', 'o'],
        ['←', 'n'], ['↑', 'h'], ['←', 'g'], ['↑', 'a'], ['OK', 'a'], ['→', 'b'], ['→', 'c'], ['↓', 'i'], ['→', 'j'], ['↓', 'p'], ['→', 'q'], ['↓', 'w']],
      lady: [['→', 'b'], ['→', 'c'], ['→', 'd'], ['→', 'e'], ['→', 'f'], ['↓', 'l'], ['OK', 'l'], ['←', 'k'], ['←', 'j'], ['←', 'i'], ['←', 'h'], ['←', 'g'],
        ['↑', 'a'], ['OK', 'a'], ['→', 'b'], ['→', 'c'], ['→', 'd'], ['OK', 'd'], ['↓', 'j'], ['←', 'i'], ['↓', 'o'], ['←', 'n'], ['↓', 't'], ['←', 's'], ['↓', 'y']],
    },
  },
  reflow: {
    url: BASE + '&mode=reflow&placement=nearest',
    words: {
      close: [['→', 'b'], ['→', 'c'], ['OK', 'e'], ['←', 'a'], ['↓', 'l'], ['OK', 'o'], ['OK', 't'], ['→', 'u'], ['→', 'w'], ['↑', 's']],
      surge: [['↓', 'g'], ['↓', 'm'], ['↓', 's'], ['OK', 'p'], ['→', 'q'], ['→', 't'], ['→', 'u'], ['OK', 's'], ['←', 'r'], ['OK', 'r'], ['→', 'v'], ['↑', 'g']],
      pumpkin: [['→', 'b'], ['→', 'c'], ['↓', 'i'], ['→', 'j'], ['↓', 'p'], ['OK', 'r'], ['→', 'u'], ['OK', 's'], ['↑', 'm']],
    },
  },
};
if (!VARIANTS[VARIANT]) throw new Error('variant must be one of ' + Object.keys(VARIANTS).join(', '));
const URL = VARIANTS[VARIANT].url, WORDS = VARIANTS[VARIANT].words;
for (const f of fs.readdirSync(OUT)) if (/^\d{3}\.png$/.test(f)) fs.unlinkSync(OUT + f);
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell' });
  const page = await (await browser.newContext({ viewport: { width: 1300, height: 1000 } })).newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  const screen = page.locator('.screen-wrap');
  const frames = []; let n = 0;
  const shot = async (ms) => { const file = OUT + String(n++).padStart(3, '0') + '.png'; await screen.screenshot({ path: file }); frames.push({ file, ms }); };
  let presses = 0;
  const list = Object.keys(WORDS), first = list[0], last = list[list.length - 1];
  for (const [word, steps] of Object.entries(WORDS)) {
    await shot(word === first ? 700 : 500);                           // fresh screen for this word
    for (const [arrow, expect] of steps) {
      await page.keyboard.press(K[arrow]); presses++;
      // The longest running transition, paused at its start (0 when nothing animates).
      const end = await page.evaluate(() => {
        const a = document.getAnimations();
        a.forEach((x) => { x.pause(); x.currentTime = 0; });
        return a.reduce((m, x) => Math.max(m, x.effect.getComputedTiming().endTime), 0);
      });
      if (end) {
        for (let t = 0; t < end + 40; t += 40) {
          await page.evaluate((t) => document.getAnimations().forEach((x) => { x.currentTime = t; }), t);
          await shot(35);
        }
        await page.evaluate(() => document.getAnimations().forEach((x) => x.finish()));
      }
      await shot(arrow === 'OK' ? 500 : 350);
      const at = await page.evaluate(() => panel.nav.key);
      if (at !== expect) throw new Error(word + ': cursor expected on ' + expect + ', got ' + at);
    }
    const top = await page.evaluate(() => panel.matches[panel.selected]);
    if (top !== word) throw new Error(word + ': top of list is ' + top);
    // KEY2: as on the device, the text box shows the accepted word for a beat.
    presses++;
    await page.evaluate((word) => { panel.entryEl.textContent = word; }, word);
    await shot(word === last ? 1600 : 600);
    await page.keyboard.press('2');
    console.log(word.padEnd(6), 'accepted; title now:', await page.evaluate(() => panel.titleEl.textContent));
  }
  fs.writeFileSync(OUT + 'frames.json', JSON.stringify(frames));
  console.log('presses:', presses, '| frames:', frames.length, '| errors:', errors.length ? errors : 'none');
  await browser.close();
})();
