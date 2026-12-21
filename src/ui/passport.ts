// The passport: a stamp for each place walked to, and a count of the captions read. Kept on this
// device and sent nowhere. The ride does not stamp it. The last stamp brings the evening in.
import type { DistrictId, WorldApi } from '../types';
import { ENTRIES, ENTRY_BY_ID } from '../content/content';
import { SITES, SITE_BY_ID } from '../world/layout';
import type { Overlays } from './overlay';
import type { Rail } from './rail';
import { el, escKey, spoken, uid } from './dom';
import { WORDS } from './words';
import { EVENING } from './wordsEvening';

const ICON = 'M6 3h10.5A1.5 1.5 0 0 1 18 4.5v15a1.5 1.5 0 0 1-1.5 1.5H6zM8.8 10.5a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0-6.4 0M9.5 17.3h5';
const STORE = 'long-sunday.passport';

export interface PassportOptions {
  world: WorldApi;
  overlays: Overlays;
  rail: Rail;
  go: (id: DistrictId) => void;
  say: (text: string, ms?: number) => void;
  /** True while the walk is on and he is walking it himself. */
  walking: () => boolean;
  onStamp: () => void;
}

export interface Passport {
  /** A caption was opened. */
  read(id: string): void;
  /** Stamp wherever he stands. For the start of a walk, when no change of place is reported. */
  check(): void;
}

/** What storage holds, with anything that is not a known id dropped. */
export function parsePassport(raw: string | null): { places: Set<DistrictId>; read: Set<string> } {
  const out = { places: new Set<DistrictId>(), read: new Set<string>() };
  try {
    const got = JSON.parse(raw ?? 'null') as { places?: unknown; read?: unknown } | null;
    if (Array.isArray(got?.places)) for (const id of got.places) if (Object.hasOwn(SITE_BY_ID, String(id))) out.places.add(id as DistrictId);
    if (Array.isArray(got?.read)) for (const id of got.read) if (Object.hasOwn(ENTRY_BY_ID, String(id))) out.read.add(String(id));
  } catch {
    // Something else is in there. A new passport, then.
  }
  return out;
}

export function createPassport(opts: PassportOptions): Passport {
  const { world } = opts;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORE);
  } catch {
    // Storage is off. The stamps last until the tab closes.
  }
  const { places, read } = parsePassport(stored);

  function keep(): void {
    try {
      localStorage.setItem(STORE, JSON.stringify({ places: [...places], read: [...read] }));
    } catch {
      // As above.
    }
  }

  function check(): void {
    const at = world.player().district;
    if (!at || !opts.walking() || places.has(at)) return;
    places.add(at);
    keep();
    opts.onStamp();
    if (places.size < SITES.length) {
      opts.say(EVENING.newStamp(SITE_BY_ID[at].name));
      return;
    }
    // The end of the Sunday. Only the drawing has an evening, and only from the afternoon.
    const evening = world.look() === 'ink' && world.hour() === 'day';
    opts.say(evening ? EVENING.wholeToast : EVENING.wholeToastPlain, 7000);
    if (evening) {
      world.setHour('dusk');
      window.setTimeout(() => {
        if (world.hour() === 'dusk') world.setHour('night');
      }, 9000);
    }
  }
  world.on('district', check);

  const titleId = uid('passport');
  const panel = el('div', 'ui-pass ui-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', titleId);
  const head = el('div', 'ui-pass__head');
  const title = el('h2', 'ui-pass__title', EVENING.passport);
  title.id = titleId;
  const close = el('button', 'ui-btn ui-btn--small');
  close.type = 'button';
  close.append(WORDS.close, escKey());
  close.addEventListener('click', () => opts.overlays.close());
  head.append(title, close);
  const body = el('div', 'ui-pass__body');
  panel.append(head, body);

  function draw(): void {
    const all = places.size === SITES.length;
    const list = el('ul', 'ui-pass__stamps');
    SITES.forEach((site, i) => {
      const has = places.has(site.id);
      const item = el('li');
      const b = el('button', `ui-pass__stamp${has ? ' is-in' : ''}`);
      b.type = 'button';
      b.style.setProperty('--tilt', `${((i * 47) % 17) - 8}deg`);
      b.append(el('span', 'ui-pass__name', site.name), el('span', 'ui-pass__years', site.years), spoken(`. ${has ? EVENING.stamped : EVENING.notYet}. ${EVENING.goTo(site.name)}`));
      b.addEventListener('click', () => opts.go(site.id));
      item.appendChild(b);
      list.appendChild(item);
    });
    const count = el('p', 'ui-pass__count', `${EVENING.places(places.size, SITES.length)}, ${EVENING.captions(read.size, ENTRIES.length)}`);
    body.replaceChildren(el('p', undefined, all ? EVENING.whole : EVENING.passportLede), count, list);
    if (places.size + read.size > 0) {
      const clear = el('button', 'ui-btn ui-btn--small ui-pass__clear', EVENING.clear);
      clear.type = 'button';
      clear.addEventListener('click', () => {
        places.clear();
        read.clear();
        keep();
        draw();
        panel.focus({ preventScroll: true });
      });
      body.appendChild(clear);
    }
  }

  opts.rail.add({
    label: EVENING.passport,
    icon: ICON,
    key: 'B',
    onPress: () => {
      draw();
      body.scrollTop = 0;
      opts.overlays.open({ el: panel });
    },
  });

  return {
    read(id) {
      if (read.has(id)) return;
      read.add(id);
      keep();
    },
    check,
  };
}
