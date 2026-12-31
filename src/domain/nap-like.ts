// When a sleep logged as a night looks like a nap (F-23; design whole-nights-and-nap-warning.md 4.1). Pure.
import { toLocalParts } from '../time/zones';
import { NIGHT_START_HOUR } from './summary';
import type { IanaZone, SleepEntry, UtcMs } from './types';

/**
 * True for a night that starts from noon up to, not including, 4 PM on the clock of `startZone`: the entry's own zone,
 * the clock the parents saw. Which bar a sleep is in goes by the home zone (D-11), not by this.
 */
export function isNapLike(type: SleepEntry['details']['type'], start: UtcMs, startZone: IanaZone): boolean {
  if (type !== 'night') return false;
  const { hour } = toLocalParts(start, startZone);
  return hour >= 12 && hour < NIGHT_START_HOUR;
}
