// The four small buttons down the right edge: sound, hour, postcard, passport. Each belongs to a
// file of its own. This one only makes the buttons, and listens for their keys.
import { el, icon } from './dom';
import type { Overlays } from './overlay';

export interface RailSpec {
  label: string;
  icon: string;
  /** One letter. It works while nothing is open and nobody is typing. */
  key: string;
  onPress: () => void;
}

export interface RailButton {
  readonly el: HTMLButtonElement;
  set(label: string, icon?: string): void;
}

export interface Rail {
  readonly el: HTMLElement;
  add(spec: RailSpec): RailButton;
}

export function createRail(overlays: Overlays, live: () => boolean): Rail {
  const root = el('div', 'ui-rail');
  const keys = new Map<string, () => void>();

  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
    const run = keys.get(e.code || `Key${e.key.toUpperCase()}`);
    if (!run || !live() || overlays.current()) return;
    if (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable]')) return;
    e.preventDefault();
    run();
  });

  return {
    el: root,
    add(spec) {
      const b = el('button', 'ui-icon-btn');
      b.type = 'button';
      b.setAttribute('aria-keyshortcuts', spec.key);
      const set = (label: string, d?: string): void => {
        b.setAttribute('aria-label', label);
        b.title = `${label} (${spec.key})`;
        if (d) b.replaceChildren(icon(d));
      };
      set(spec.label, spec.icon);
      b.addEventListener('click', () => {
        // After a mouse click or a tap the keys go back to walking.
        if (!b.matches(':focus-visible')) b.blur();
        spec.onPress();
      });
      keys.set(`Key${spec.key}`, spec.onPress);
      root.appendChild(b);
      return { el: b, set };
    },
  };
}

/** One line of news at the top of the screen, read out as well. The next one replaces it. */
export function createToast(): { el: HTMLElement; show(text: string, ms?: number): void } {
  const root = el('p', 'ui-toast ui-panel');
  root.setAttribute('role', 'status');
  let timer = 0;
  return {
    el: root,
    show(text, ms = 3600) {
      clearTimeout(timer);
      root.textContent = text;
      root.classList.add('is-on');
      timer = window.setTimeout(() => root.classList.remove('is-on'), ms);
    },
  };
}
