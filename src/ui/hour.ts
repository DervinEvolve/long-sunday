// The hour of the drawing: afternoon, dusk, night. The T key and one button turn it on. A visit
// always opens in the afternoon unless the link names another hour (#h=night).
import type { Hour, WorldApi } from '../types';
import type { LookSwitch } from './look';
import type { Rail } from './rail';
import { EVENING } from './wordsEvening';

const ICONS: Record<Hour, string> = {
  day: 'M7.6 12a4.4 4.4 0 1 0 8.8 0a4.4 4.4 0 1 0-8.8 0M12 2.4v2.2M12 19.4v2.2M2.4 12h2.2M19.4 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6',
  dusk: 'M2.5 17h19M6 20.8h12M7.2 17a4.8 4.8 0 0 1 9.6 0M12 5.4v3M4.6 9.4l2 1.8M19.4 9.4l-2 1.8',
  night: 'M19.6 14.4A8.2 8.2 0 1 1 10 4.2a6.6 6.6 0 0 0 9.6 10.2zM17.6 3.4v4M15.6 5.4h4',
};
const NEXT: Record<Hour, Hour> = { day: 'dusk', dusk: 'night', night: 'day' };

export function createHour(world: WorldApi, rail: Rail, look: LookSwitch, say: (text: string) => void): void {
  const press = (): void => {
    if (look.view().wanted === 'real') {
      say(EVENING.hourNote);
      return;
    }
    world.setHour(NEXT[world.hour()]);
    say(EVENING.hours[world.hour()]);
  };
  const button = rail.add({ label: EVENING.hourNext.day, icon: ICONS.day, key: 'T', onPress: press });
  const draw = (): void => {
    const built = look.view().wanted === 'real';
    button.set(built ? EVENING.hourNote : EVENING.hourNext[world.hour()], ICONS[built ? 'day' : world.hour()]);
    button.el.setAttribute('aria-disabled', String(built));
  };
  world.on('hour', draw);
  look.onChange(draw);
}
