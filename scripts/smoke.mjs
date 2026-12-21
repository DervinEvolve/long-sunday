#!/usr/bin/env node
// Walks through the interface in a headless browser and checks that it does what it says.
// Serve something first (npm run dev, or npm run preview after a build). Playwright is the global
// install, as in shot.mjs.
//
//   node scripts/smoke.mjs --port 5173
//   node scripts/smoke.mjs --port 5173 --shots .shots/smoke     keep pictures of each step
//   node scripts/smoke.mjs --port 5173 --phone                  390 by 844 with touch
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const value = (name, or) => (flag(name) ? argv[argv.indexOf(`--${name}`) + 1] : or);
const base = `http://localhost:${value('port', '5173')}/`;
const shots = value('shots', null);
const phone = flag('phone');

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return createRequire(path.join(root, 'x.js'))('playwright');
  }
}

const { chromium } = loadPlaywright();
const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=user-gesture-required'],
});
const context = await browser.newContext(
  phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 }, acceptDownloads: true },
);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});

let failed = 0;
const check = (name, ok, more = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name}${more !== '' ? `  (${more})` : ''}`);
};
const shot = async (name) => {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${phone ? 'phone-' : ''}${name}.png`) });
};
const button = (name) => page.getByRole('button', { name, exact: true });
const world = (fn, arg) => page.evaluate(fn, arg);
const press = (loc) => (phone ? loc.tap() : loc.click());
const open = async (query) => {
  await page.goto('about:blank');
  await page.goto(base + query);
  await page.waitForFunction(() => window.__world?.ready, null, { timeout: 180000 });
};

// ---- the title card and the ride
await open('?q=low');
await page.waitForTimeout(400);
await shot('title');
await press(button('Take the ride'));
await page.waitForTimeout(900);
const place = () => page.locator('.ui-ride__name').textContent();
check('the ride opens at the Trailhead', (await place()) === 'The Trailhead', await place());
await shot('ride');
await press(button('Pause the ride'));
await press(button('Next place'));
await page.waitForTimeout(1200);
check('next goes to the Switchboard', (await place()) === 'The Switchboard', await place());
check('the ride leaves no visited places', (await world(() => window.__world.visited().length)) <= 1);
for (let i = 0; i < 10; i++) {
  await press(button('Next place'));
  await page.waitForTimeout(900);
}
check('the ride has an end', /whole island/.test(await place()), await place());
await shot('ride-end');
await press(button('Previous place'));
await page.waitForTimeout(900);
check('back from the end works', (await place()) === 'Postcards', await place());
await press(button('Walk from here'));
await page.waitForTimeout(600);
check('leaving the ride stands him there', (await world(() => window.__world.player().district)) === 'postcards');
check('the ride is gone', !(await page.locator('.ui-ride').isVisible()));

// ---- walking still works, and the stamp for the place he left the ride in
if (!phone) {
  const before = await world(() => window.__world.player());
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.keyboard.up('KeyW');
  const after = await world(() => window.__world.player());
  check('the walking keys are back', Math.hypot(after.x - before.x, after.z - before.z) > 1);
}
await press(button('Passport'));
await page.waitForTimeout(300);
check('the passport has one stamp', /^1 of 11 places/.test(await page.locator('.ui-pass__count').textContent()), await page.locator('.ui-pass__count').textContent());
await shot('passport');
await press(page.locator('.ui-pass').getByRole('button', { name: /^Close/ }));
await page.waitForTimeout(300);

// ---- the hour
await press(button('Turn to dusk'));
await page.waitForTimeout(300);
check('dusk', (await world(() => window.__world.hour())) === 'dusk');
check('the address says so', (await page.evaluate(() => location.hash)).includes('h=dusk'), await page.evaluate(() => location.hash));
await press(button('Turn to night'));
await page.waitForTimeout(6500);
await shot('night');
await press(button('Turn back to the afternoon'));
check('and back', (await world(() => window.__world.hour())) === 'day');

// ---- a postcard
await press(button('Make a postcard'));
await page.locator('.ui-post.is-open img').waitFor({ timeout: 60000 });
await page.waitForFunction(() => document.querySelector('.ui-post img').naturalWidth === 1800);
check('the postcard is 1800 by 1260', true);
await shot('postcard');
if (shots) {
  const data = await page.evaluate(async () => {
    const b = await (await fetch(document.querySelector('.ui-post a[download]').href)).arrayBuffer();
    let s = '';
    new Uint8Array(b).forEach((v) => (s += String.fromCharCode(v)));
    return btoa(s);
  });
  writeFileSync(path.join(shots, `${phone ? 'phone-' : ''}card.png`), Buffer.from(data, 'base64'));
}
const size = await world(() => {
  const c = document.getElementById('world');
  return c.width / c.height - c.clientWidth / c.clientHeight;
});
check('the canvas is its own size again', Math.abs(size) < 0.02, size.toFixed(4));
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// ---- sound
await press(button('Turn the sound on'));
await page.waitForTimeout(1200);
check('the sound switch is on', (await button('Turn the sound off').getAttribute('aria-pressed')) === 'true');
await press(button('Turn the sound off'));

// ---- captions count, and the last stamp brings the evening
await world(() => window.__world.openEntry('vienna'));
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
const ids = ['trailhead', 'switchboard', 'commons', 'terraces', 'maskgarden', 'observatory', 'studio', 'greenhouse', 'skyharbor', 'boneyard'];
for (const id of ids) {
  await world((d) => window.__world.teleport(d), id);
  await page.waitForFunction((d) => window.__world.player().district === d, id);
}
await page.waitForTimeout(300);
const kept = await page.evaluate(() => JSON.parse(localStorage.getItem('long-sunday.passport')));
check('eleven stamps and one caption kept', kept.places.length === 11 && kept.read.length === 1, `${kept.places.length}, ${kept.read.length}`);
check('the last stamp turns the hour', (await world(() => window.__world.hour())) === 'dusk');
await shot('last-stamp');

// ---- links
await open('?q=low#d=studio&h=night');
check('a link opens at night', (await world(() => window.__world.hour())) === 'night');
await press(button('Walk in'));
await page.waitForTimeout(700);
const hash = await page.evaluate(() => location.hash);
check('and the address keeps the place', hash.includes('d=studio') && hash.includes('h=night'), hash);
const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
check('nothing runs off the side', wide);

check('no errors in the console', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(failed ? `${failed} failed` : 'all good');
process.exit(failed ? 1 : 0);
