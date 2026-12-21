// Checks that need no browser: the captions, the map, the hours, the passport and the ride agree
// with each other. Vite loads the TypeScript, so there is nothing more to install.
//   npm test
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

let vite;
let content, layout, hours, passport, ride, score;
before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
  const load = (p) => vite.ssrLoadModule(p);
  content = await load('/src/content/content.ts');
  layout = await load('/src/world/layout.ts');
  hours = await load('/src/engine/hours.ts');
  passport = await load('/src/ui/passport.ts');
  ride = await load('/src/ui/ride.ts');
  score = await load('/src/audio/score.ts');
});
after(() => vite.close());

test('every caption has its own id, a known district and something to say', () => {
  const ids = content.ENTRIES.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const e of content.ENTRIES) {
    assert.ok(e.district in layout.SITE_BY_ID, `${e.id} is in ${e.district}`);
    assert.ok(e.title.trim() && e.blurb.trim(), e.id);
    assert.ok((e.bullets ?? []).length <= 5, `${e.id} has more than five facts`);
  }
});

test('every link is https or a mail address', () => {
  for (const e of content.ENTRIES)
    for (const l of e.links ?? []) {
      assert.ok(l.label.trim(), e.id);
      assert.match(l.url, /^(https:\/\/|mailto:)/, `${e.id}: ${l.url}`);
      new URL(l.url);
    }
});

test('every district has captions and stands on the island', () => {
  for (const s of layout.SITES) {
    assert.ok(content.entriesFor(s.id).length > 0, s.id);
    assert.ok(Math.hypot(s.center.x, s.center.z) < layout.WORLD_RADIUS, s.id);
  }
});

test('the ride stops once at every district, the avenue first', () => {
  assert.equal(ride.STOPS.length, layout.SITES.length);
  assert.equal(new Set(ride.STOPS).size, layout.SITES.length);
  assert.deepEqual(ride.STOPS.slice(0, layout.SPINE_ORDER.length), layout.SPINE_ORDER);
});

test('the afternoon is no grade at all', () => {
  const sun = [-0.5, 0.7, 0.5];
  const g = hours.gradeOf('day', sun);
  assert.equal(g.length, hours.G.size);
  assert.equal(g[hours.G.amount], 0);
  const c = (r, gr, b) => ({ r, g: gr, b });
  const day = { top: c(0.1, 0.2, 0.3), mid: c(0.4, 0.5, 0.6), horizon: c(0.7, 0.8, 0.9), haze: c(1, 0, 0.5) };
  const out = { top: c(0, 0, 0), mid: c(0, 0, 0), horizon: c(0, 0, 0), haze: c(0, 0, 0) };
  assert.deepEqual(hours.skyAtHour(day, g, out), day);
});

test('every hour has a full grade, and the light always comes from above', () => {
  const all = hours.HOURS.map((h) => hours.gradeOf(h, [-0.5, 0.7, 0.5]));
  for (const g of all) {
    assert.equal(g.length, hours.G.size);
    assert.ok(g.every(Number.isFinite));
  }
  const mid = new Float64Array(hours.G.size);
  for (const a of all)
    for (const b of all)
      for (let t = 0; t <= 1; t += 0.1) assert.ok(hours.blendGrade(a, b, t, mid)[hours.G.sun + 1] > 0.2);
});

test('a passport survives anything storage hands back', () => {
  const size = (raw) => {
    const p = passport.parsePassport(raw);
    return [p.places.size, p.read.size];
  };
  for (const raw of [null, '', 'null', '7', '[]', '{', '{"places":3}', '{"places":["nowhere","toString",null],"read":[{}]}']) assert.deepEqual(size(raw), [0, 0], String(raw));
  assert.deepEqual(size('{"places":["studio","studio","moon"],"read":["hon"]}'), [1, 1]);
});

test('every district has its own sound, inside a sensible range', () => {
  for (const s of layout.SITES) {
    const m = score.MOODS[s.id];
    assert.ok(m, s.id);
    for (const chord of m.chords) for (const n of chord) assert.ok(score.step(m, n) >= 40 && score.step(m, n) <= 84, `${s.id} ${n}`);
  }
});
