// Turns the score (src/audio/score.ts) on and off and keeps it in step with the walk. Silent until
// the visitor asks: someone may be opening this at their desk. The score's code is not even fetched
// before that. The choice is kept, but a browser only lets sound start on a press, so on a later
// visit it waits for the first one.
import type { WorldApi } from '../types';
import type { Score } from '../audio/score';
import type { Rail } from './rail';
import { EVENING } from './wordsEvening';

const ON = 'M4 9.5v5h3.6L12.5 19V5L7.6 9.5zM15.8 9a4.4 4.4 0 0 1 0 6M18.4 6.4a8 8 0 0 1 0 11.2';
const OFF = 'M4 9.5v5h3.6L12.5 19V5L7.6 9.5zM16 9.6l5 4.8M21 9.6l-5 4.8';
const STORE = 'long-sunday.sound';
const LEVEL = 0.85;
/** How far ahead the score is planned, and how often. */
const AHEAD = 0.5;
const EVERY = 120;

export interface Sound {
  page(): void;
  stamp(): void;
}

export function createSound(world: WorldApi, rail: Rail): Sound {
  let ctx: AudioContext | null = null;
  let score: Score | null = null;
  let coming = false;
  let on = false;
  let timer = 0;
  let frame = 0;
  let gone = 0; // seconds since the last footfall
  let last = 0;

  const kept = (): boolean => {
    try {
      return localStorage.getItem(STORE) === 'on';
    } catch {
      return false;
    }
  };

  function walk(now: number): void {
    frame = requestAnimationFrame(walk);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const p = world.pulse();
    if (!score || !p.grounded || p.speed < 0.6) {
      // The next step he takes should land soon after he sets off.
      gone = 0.2;
      return;
    }
    gone += dt;
    // Two footfalls to a stride, on the periods the figure walks by (engine/character.ts): 0.95 s at
    // a stroll, 0.6 at the walk, 0.43 at the run.
    const v = p.speed;
    const stride = v < 6 ? 0.95 - 0.35 * Math.max(0, Math.min(1, (v - 1.5) / 4.5)) : 0.6 - 0.17 * Math.min(1, (v - 6) / 5.5);
    if (gone < stride / 2) return;
    gone = 0;
    score.footstep(p.speed > 8);
  }

  function run(): void {
    if (!ctx || !score) return;
    clearInterval(timer);
    cancelAnimationFrame(frame);
    if (!on || document.hidden) {
      score.setLevel(0, 0.4);
      const c = ctx;
      window.setTimeout(() => {
        if (!on || document.hidden) void c.suspend().catch(() => {});
      }, 450);
      return;
    }
    void ctx.resume().catch(() => {});
    score.setLevel(LEVEL, 1.6);
    const s = score;
    const c = ctx;
    timer = window.setInterval(() => {
      if (c.state === 'running') s.plan(c.currentTime + AHEAD);
    }, EVERY);
    last = performance.now();
    frame = requestAnimationFrame(walk);
  }

  // Called from inside a press, so the context is allowed to start.
  function start(): void {
    if (typeof AudioContext === 'undefined') return;
    ctx ??= new AudioContext();
    if (score) {
      run();
      return;
    }
    if (coming) return;
    coming = true;
    const c = ctx;
    void c.resume().catch(() => {});
    import('../audio/score').then(
      (m) => {
        score = m.createScore(c, Math.floor(Math.random() * 1e6) + 1);
        score.setPlace(world.player().district);
        score.setHour(world.hour());
        run();
      },
      (err) => {
        coming = false;
        console.warn('[sound] could not load', err);
        set(false, false);
      },
    );
  }

  const button = rail.add({ label: EVENING.soundOn, icon: OFF, key: 'N', onPress: () => set(!on, true) });
  button.el.setAttribute('aria-pressed', 'false');

  function set(next: boolean, store: boolean): void {
    on = next;
    button.set(on ? EVENING.soundOff : EVENING.soundOn, on ? ON : OFF);
    button.el.setAttribute('aria-pressed', String(on));
    if (store) {
      try {
        localStorage.setItem(STORE, on ? 'on' : 'off');
      } catch {
        // Not kept, then.
      }
    }
    if (on) start();
    else run();
  }

  world.on('district', (site) => score?.setPlace(site ? site.id : null));
  world.on('hour', (h) => score?.setHour(h));
  document.addEventListener('visibilitychange', run);

  if (kept()) {
    const first = (e: Event): void => {
      window.removeEventListener('pointerup', first, true);
      window.removeEventListener('keydown', first, true);
      // A first press on the sound button itself, or on its key, already says what is wanted.
      const own = (e.target instanceof Node && button.el.contains(e.target)) || (e as KeyboardEvent).code === 'KeyN';
      if (!own && !on) set(true, false);
    };
    window.addEventListener('pointerup', first, true);
    window.addEventListener('keydown', first, true);
  }

  return {
    page: () => on && score?.page(),
    stamp: () => on && score?.stamp(),
  };
}
