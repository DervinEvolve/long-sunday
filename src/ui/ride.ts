// The ride: every place in order without touching a key, for someone with three minutes. At each stop
// the camera comes down from above and settles behind him, with the place's own line from the layout
// beside it. Between stops a sheet of paper wipes across, like turning a page. It can be paused,
// stepped, or left at any point, and leaving puts the visitor on his feet right there.
import type { DistrictId, DistrictSite, WorldApi } from '../types';
import { SITE } from '../content/content';
import { SITES, SITE_BY_ID, SPINE_ORDER } from '../world/layout';
import type { Overlays } from './overlay';
import { el, icon } from './dom';
import { WORDS } from './words';
import { EVENING } from './wordsEvening';

const BACK = 'M14.5 5.5L8 12l6.5 6.5';
const NEXT = 'M9.5 5.5L16 12l-6.5 6.5';
const PAUSE = 'M8.5 5.5v13M15.5 5.5v13';
const PLAY = 'M8 5l11 7-11 7z';

/** Seconds at a stop: the way down, then a hold to read and look. */
const DOWN = 5.6;
const STAY = 9.4;
/** The paper covers the picture for this long, in ms, while he is moved. Matches ui-wipe in evening.css. */
const COVER = 260;

/** Where the camera starts at each stop: metres back from him, up, and off to his right. */
const FROM: Record<DistrictId, [back: number, up: number, side: number]> = {
  trailhead: [13.5, 13, 2],
  switchboard: [16, 15, 10],
  commons: [17, 15, -10],
  terraces: [17, 15, -9],
  maskgarden: [16, 15, 10],
  observatory: [20, 18, -13],
  studio: [15, 14, 10],
  greenhouse: [16, 15, -10],
  skyharbor: [18, 14, 13],
  boneyard: [17, 15, -11],
  postcards: [16, 14, 11],
};

export const STOPS: DistrictId[] = [...SPINE_ORDER, ...SITES.map((s) => s.id).filter((id) => !SPINE_ORDER.includes(id))];
/** The whole island from outside, for the last page. The same view the screenshot tool uses. */
const OUTSIDE = { eye: [330, 120, 400], look: [0, -30, -10] } as const;

export interface RideOptions {
  world: WorldApi;
  overlays: Overlays;
  root: HTMLElement;
  /** Put the title card away and start the world. */
  begin: () => void;
  openIndex: () => void;
  /** The ride is over and he is on his feet. */
  onLeave: () => void;
}

export interface Ride {
  readonly el: HTMLElement;
  start(): void;
  /** Off the ride, on his feet where it stopped. Safe to call when there is none. */
  leave(): void;
  on(): boolean;
}

export function createRide(opts: RideOptions): Ride {
  const { world, root } = opts;
  const box = el('section', 'ui-ride');
  box.setAttribute('aria-label', EVENING.rideName);
  box.hidden = true;
  const wipe = el('div', 'ui-ride__wipe');
  const card = el('div', 'ui-ride__card ui-panel');
  const words = el('div', 'ui-ride__words');
  words.setAttribute('aria-live', 'polite');
  const track = el('div', 'ui-ride__track');
  track.setAttribute('aria-hidden', 'true');
  const ticks = STOPS.map(() => {
    const t = el('span', 'ui-ride__tick');
    t.appendChild(el('span'));
    track.appendChild(t);
    return t.firstElementChild as HTMLElement;
  });
  const row = el('div', 'ui-ride__row');
  const small = (label: string, d: string, onClick: () => void): HTMLButtonElement => {
    const b = el('button', 'ui-icon-btn');
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.appendChild(icon(d));
    b.addEventListener('click', onClick);
    return b;
  };
  const back = small(EVENING.back, BACK, () => turn(at - 1));
  const hold = small(EVENING.pause, PAUSE, () => setPaused(!paused));
  const next = small(EVENING.next, NEXT, () => turn(at + 1));
  const walk = el('button', 'ui-btn ui-btn--small ui-btn--primary', EVENING.walkHere);
  walk.type = 'button';
  walk.addEventListener('click', leave);
  row.append(back, hold, next, walk);
  card.append(words, track, row);
  box.append(wipe, card);

  let live = false;
  let paused = false;
  let at = 0;
  let t = 0;
  let last = 0;
  let frame = 0;
  let turning = 0;

  function setPaused(p: boolean): void {
    paused = p;
    const label = p ? EVENING.play : EVENING.pause;
    hold.setAttribute('aria-label', label);
    hold.title = label;
    hold.replaceChildren(icon(p ? PLAY : PAUSE));
  }

  function write(site: DistrictSite, i: number): void {
    words.replaceChildren(
      el('p', 'ui-ride__of', `${EVENING.rideOf(i + 1, STOPS.length)}, ${site.years}`),
      el('h2', 'ui-ride__name', site.name),
      el('p', 'ui-ride__what', site.tagline),
    );
  }

  function pose(): void {
    if (at >= STOPS.length) {
      // Round the island, slowly.
      const a = world.reducedMotion() ? 0 : t * 0.012;
      const [x, y, z] = OUTSIDE.eye;
      world.setView({ eye: [x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a)], look: OUTSIDE.look, weight: 1, wide: true });
      return;
    }
    if (world.reducedMotion()) {
      world.setView(null);
      return;
    }
    const site = SITE_BY_ID[STOPS[at]];
    const [b, up, side] = FROM[site.id];
    const x = site.center.x + site.arrive.x;
    const z = site.center.z + site.arrive.z;
    const fx = -Math.sin(site.arrive.yaw);
    const fz = -Math.cos(site.arrive.yaw);
    const k = Math.min(1, t / DOWN);
    // Fast off the top and soft at the bottom.
    const weight = (1 - k) ** 3 * (1 + 3 * k);
    world.setView({
      eye: [x - fx * b - fz * side, site.height + up, z - fz * b + fx * side],
      look: [x + fx * 9, site.height + 5, z + fz * 9],
      weight,
    });
  }

  function step(now: number): void {
    if (!live) return;
    frame = requestAnimationFrame(step);
    const dt = document.hidden ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused || turning || opts.overlays.current()) return;
    t += dt;
    pose();
    if (at >= STOPS.length) return;
    ticks[at].style.transform = `scaleX(${Math.min(1, t / (DOWN + STAY))})`;
    if (t >= DOWN + STAY) turn(at + 1);
  }

  function arrive(i: number): void {
    at = i;
    t = 0;
    ticks.forEach((tick, k) => (tick.style.transform = `scaleX(${k < i ? 1 : 0})`));
    const end = i >= STOPS.length;
    back.disabled = i === 0;
    next.hidden = hold.hidden = end;
    walk.textContent = end ? WORDS.walk : EVENING.walkHere;
    card.querySelector('.ui-ride__more')?.remove();
    if (!end) {
      world.teleport(STOPS[i]);
      write(SITE_BY_ID[STOPS[i]], i);
    } else {
      words.replaceChildren(el('h2', 'ui-ride__name', EVENING.rideEnd), el('p', 'ui-ride__what', EVENING.rideEndWhat));
      const more = el('div', 'ui-ride__row ui-ride__more');
      const list = el('button', 'ui-btn ui-btn--small', WORDS.index);
      list.type = 'button';
      list.addEventListener('click', opts.openIndex);
      const mail = el('a', 'ui-btn ui-btn--small', EVENING.write);
      mail.href = `mailto:${SITE.email}`;
      const again = el('button', 'ui-btn ui-btn--small', EVENING.again);
      again.type = 'button';
      again.addEventListener('click', () => turn(0));
      more.append(list, mail, again);
      card.insertBefore(more, row);
    }
    pose();
  }

  // Cover the picture, move him behind the paper, uncover.
  function turn(i: number): void {
    if (!live || i < 0 || i > STOPS.length || turning) return;
    if (world.reducedMotion()) {
      arrive(i);
      return;
    }
    wipe.classList.remove('is-on');
    void wipe.offsetWidth;
    wipe.classList.add('is-on');
    turning = window.setTimeout(() => {
      turning = 0;
      arrive(i);
    }, COVER);
  }

  function start(): void {
    if (live) return;
    live = true;
    opts.begin();
    world.setGuided(true);
    root.classList.add('ui--ride');
    box.hidden = false;
    setPaused(false);
    arrive(0);
    last = performance.now();
    frame = requestAnimationFrame(step);
    walk.focus({ preventScroll: true });
  }

  function leave(): void {
    if (!live) return;
    live = false;
    cancelAnimationFrame(frame);
    clearTimeout(turning);
    turning = 0;
    // From the last page there is no spot under the camera, so he starts the walk at the beginning.
    if (at >= STOPS.length) world.teleport(STOPS[0]);
    world.setView(null);
    world.setGuided(false);
    root.classList.remove('ui--ride');
    if (document.activeElement instanceof HTMLElement && box.contains(document.activeElement)) document.activeElement.blur();
    box.hidden = true;
    opts.onLeave();
  }

  window.addEventListener('keydown', (e) => {
    if (!live || opts.overlays.current() || e.metaKey || e.ctrlKey || e.altKey) return;
    const onButton = e.target instanceof Element && e.target.closest('button,a');
    if (e.code === 'ArrowRight') turn(at + 1);
    else if (e.code === 'ArrowLeft') turn(at - 1);
    else if (e.code === 'Space' && !onButton) setPaused(!paused);
    else if (e.code === 'Escape' || /^Key[WASD]$/.test(e.code) || e.code === 'ArrowUp') leave();
    else return;
    e.preventDefault();
  });

  return { el: box, start, leave, on: () => live };
}
