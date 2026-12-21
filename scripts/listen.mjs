#!/usr/bin/env node
// Renders the score of every place to numbers, without speakers: how loud, how near to clipping,
// and whether it ever falls silent. The dev server has to be up.
//
//   node scripts/listen.mjs --port 5173
//   node scripts/listen.mjs --port 5173 --wav .shots/sound      and write a file for each place
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const value = (name, or) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : or);
const port = value('port', '5173');
const wav = value('wav', null);
const SECONDS = 24;

function loadPlaywright() {
  const require = createRequire(import.meta.url);
  try {
    return require('playwright');
  } catch {
    const root = execSync('npm root -g', { encoding: 'utf8' }).trim();
    return createRequire(path.join(root, 'x.js'))('playwright');
  }
}

const browser = await loadPlaywright().chromium.launch();
const page = await browser.newPage();
await page.goto(`http://localhost:${port}/docs/DEV.md`);
let bad = 0;
console.log('place         hour    loudness  peak    quietest second');
const ids = await page.evaluate(async () => Object.keys((await import('/src/audio/score.ts')).MOODS));
for (const id of ids) {
  for (const hour of ['day', 'night']) {
    const r = await page.evaluate(
      async ([id, hour, seconds, keep]) => {
        const { createScore } = await import('/src/audio/score.ts');
        const rate = 32000;
        const ctx = new OfflineAudioContext(2, rate * seconds, rate);
        const score = createScore(ctx, 11);
        score.setHour(hour);
        score.setPlace(id);
        score.setLevel(0.85, 0.5);
        score.plan(seconds);
        const buf = await ctx.startRendering();
        const L = buf.getChannelData(0);
        const R = buf.getChannelData(1);
        let sum = 0;
        let peak = 0;
        let low = Infinity;
        for (let s = 0; s < seconds; s++) {
          let e = 0;
          for (let i = s * rate; i < (s + 1) * rate; i++) {
            e += (L[i] * L[i] + R[i] * R[i]) / 2;
            peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
          }
          sum += e;
          if (s >= 4) low = Math.min(low, Math.sqrt(e / rate));
        }
        const pcm = keep ? Array.from({ length: L.length * 2 }, (_, i) => Math.round(Math.max(-1, Math.min(1, (i & 1 ? R : L)[i >> 1])) * 32767)) : null;
        return { rms: Math.sqrt(sum / L.length), peak, low, pcm };
      },
      [id, hour, SECONDS, !!wav],
    );
    const db = (v) => (20 * Math.log10(v || 1e-9)).toFixed(1).padStart(6);
    const ok = r.peak < 1 && r.rms > 0.005 && r.low > 0.001 && Number.isFinite(r.rms);
    if (!ok) bad++;
    console.log(`${id.padEnd(13)} ${hour.padEnd(6)} ${db(r.rms)} dB ${db(r.peak)} dB ${db(r.low)} dB ${ok ? '' : '  FAIL'}`);
    if (wav) {
      mkdirSync(wav, { recursive: true });
      const data = Buffer.from(Int16Array.from(r.pcm).buffer);
      const h = Buffer.alloc(44);
      h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8);
      h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(32000, 24);
      h.writeUInt32LE(128000, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
      writeFileSync(path.join(wav, `${id}-${hour}.wav`), Buffer.concat([h, data]));
    }
  }
}
await browser.close();
process.exit(bad ? 1 : 0);
