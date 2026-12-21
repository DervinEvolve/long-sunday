// A postcard of what is on screen: the view, a paper border, the name of the place in the same hand
// as the signs, and a postmark with today's date. Made in the page and never sent anywhere.
import type { WorldApi } from '../types';
import { FONT_FAMILY } from '../engine/lettering';
import { SITE } from '../content/content';
import { SITE_BY_ID } from '../world/layout';
import type { Overlays } from './overlay';
import type { Rail } from './rail';
import { el, escKey, uid } from './dom';
import { WORDS } from './words';
import { EVENING } from './wordsEvening';

const ICON = 'M3 7.5h4.2L9 4.8h6l1.8 2.7H21v11.7H3zM8.4 13a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0';
const W = 1800;
const H = 1260;
const EDGE = 54;
const FOOT = 170;
const INK = '#1c1a33';
const PAPER = '#f6ecd9';
const RED = '#b04907';

/** An outline with corners that do not match, like the panels. */
function panelPath(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  c.beginPath();
  c.roundRect(x, y, w, h, [10, 18, 12, 20]);
}

function postmark(c: CanvasRenderingContext2D, x: number, y: number, when: Date): void {
  c.save();
  c.translate(x, y);
  c.rotate(-0.16);
  c.strokeStyle = c.fillStyle = RED;
  c.lineWidth = 5;
  for (const r of [86, 58]) {
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
  }
  // The name of the world round the ring, a letter at a time.
  const ring = SITE.title.toUpperCase();
  c.font = `24px "${FONT_FAMILY}", cursive`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  [...ring].forEach((ch, i) => {
    c.save();
    c.rotate((i - (ring.length - 1) / 2) * 0.27);
    c.fillText(ch, 0, -72);
    c.restore();
  });
  const part = (o: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat('en', o).format(when).toUpperCase();
  c.font = `27px "${FONT_FAMILY}", cursive`;
  c.fillText(part({ weekday: 'short' }), 0, -27);
  c.fillText(part({ month: 'short', day: 'numeric' }), 0, 2);
  c.fillText(part({ year: 'numeric' }), 0, 31);
  // Cancelled: four waves running off to the left.
  c.lineWidth = 4;
  for (let i = 0; i < 4; i++) {
    c.beginPath();
    for (let s = 0; s <= 120; s += 6) {
      const px = -96 - s;
      const py = -30 + i * 20 + Math.sin(s * 0.105) * 6;
      if (s === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.stroke();
  }
  c.restore();
}

function compose(world: WorldApi, name: string, years: string): HTMLCanvasElement {
  const card = el('canvas');
  card.width = W;
  card.height = H;
  const c = card.getContext('2d');
  if (!c) throw new Error('no 2d canvas');
  const w = W - EDGE * 2;
  const h = H - EDGE - FOOT;
  const view = world.capture(w, h);
  c.fillStyle = PAPER;
  c.fillRect(0, 0, W, H);
  c.save();
  panelPath(c, EDGE, EDGE, w, h);
  c.clip();
  c.drawImage(view, EDGE, EDGE);
  c.restore();
  c.strokeStyle = INK;
  c.lineWidth = 7;
  panelPath(c, EDGE, EDGE, w, h);
  c.stroke();
  c.fillStyle = INK;
  c.textBaseline = 'alphabetic';
  c.font = `76px "${FONT_FAMILY}", cursive`;
  c.fillText(name, EDGE + 4, H - 72, 1250);
  c.font = `32px "${FONT_FAMILY}", cursive`;
  c.globalAlpha = 0.78;
  c.fillText(years ? `${years}  /  ${SITE.title}, ${WORDS.owner}` : `${SITE.title}, ${WORDS.owner}`, EDGE + 6, H - 28, 1250);
  c.globalAlpha = 1;
  postmark(c, W - EDGE - 104, H - 90, new Date());
  return card;
}

const toBlob = (card: HTMLCanvasElement): Promise<Blob> =>
  new Promise((resolve, reject) => card.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png'));

export function createPostcard(world: WorldApi, overlays: Overlays, rail: Rail, onTake: () => void): void {
  const titleId = uid('postcard');
  const panel = el('div', 'ui-post ui-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', titleId);
  const head = el('div', 'ui-pass__head');
  const title = el('h2', 'ui-pass__title', EVENING.postcardTitle);
  title.id = titleId;
  const close = el('button', 'ui-btn ui-btn--small');
  close.type = 'button';
  close.append(WORDS.close, escKey());
  close.addEventListener('click', () => overlays.close());
  head.append(title, close);
  const img = el('img', 'ui-post__img');
  img.width = W;
  img.height = H;
  const save = el('a', 'ui-btn ui-btn--small ui-btn--primary', EVENING.save);
  const share = el('button', 'ui-btn ui-btn--small', EVENING.share);
  share.type = 'button';
  const row = el('div', 'ui-post__row');
  row.append(save, share);
  const note = el('p', 'ui-settings__note');
  note.setAttribute('role', 'status');
  const again = el('p', 'ui-settings__note');
  again.append(el('span', 'ui-only-keys', EVENING.retake), el('span', 'ui-only-touch', EVENING.retakeTouch));
  const body = el('div', 'ui-post__body');
  body.append(img, row, note, again);
  panel.append(head, body);

  let url = '';
  let file: File | null = null;
  let busy = false;

  save.addEventListener('click', () => {
    // Some frames refuse downloads without a word, so say what else works.
    note.textContent = EVENING.saveBlocked;
  });
  share.addEventListener('click', () => {
    if (!file) return;
    navigator.share({ files: [file], title: SITE.title }).catch((err: Error) => {
      if (err.name !== 'AbortError') note.textContent = EVENING.shareFailed;
    });
  });

  async function take(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      const at = world.player().district;
      const site = at ? SITE_BY_ID[at] : null;
      const name = site ? site.name : SITE.title;
      const card = compose(world, name, site ? site.years : '');
      onTake();
      const blob = await toBlob(card);
      if (overlays.current()) return;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      const fileName = `long-sunday-${at ?? 'street'}.png`;
      file = new File([blob], fileName, { type: 'image/png' });
      img.src = url;
      img.alt = EVENING.postcardAlt(site ? site.name : EVENING.street);
      save.href = url;
      save.download = fileName;
      let can = false;
      try {
        can = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });
      } catch {
        can = false;
      }
      share.hidden = !can;
      note.textContent = '';
      overlays.open({ el: panel });
    } catch (err) {
      console.error('[postcard] could not be made', err);
    } finally {
      busy = false;
    }
  }

  rail.add({ label: EVENING.postcard, icon: ICON, key: 'P', onPress: () => void take() });
}
