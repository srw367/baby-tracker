// Time text of the medicine and temperature form (issue #116, design medicine-and-temperature.md 5.1). Pure.
// Factual only: when it happened and how long ago. It never says anything about what comes next.
import type { DayKey, Entry, IanaZone, UtcMs } from '../../domain/types';
import { dayKeyOf } from '../../time/days';
import { formatInZone } from '../../time/format';
import { sinceText } from './home-vm';
import { clockLabel, dayTitle, localTimeText } from './timeline-vm';

type Timed = Pick<Entry, 'start' | 'startZone' | 'end' | 'endZone' | 'running'>;

/** The home-zone clock, then the local time where it was logged when that differs, as on the Timeline (D-11). */
export function careRowTimeText(e: Timed, homeZone: IanaZone): string {
  const local = localTimeText(e, { homeZone });
  return local === null ? clockLabel(e.start, homeZone) : `${clockLabel(e.start, homeZone)} ${local}`;
}

/** The same with the home-zone date (the year when it is not the current one) and the age, worded as on Home. */
export function careAgedTimeText(e: Timed, homeZone: IanaZone, now: UtcMs): string {
  const thisYear = dayKeyOf(e.start, homeZone).slice(0, 4) === dayKeyOf(now, homeZone).slice(0, 4);
  const date = formatInZone(e.start, homeZone, { month: 'short', day: 'numeric', ...(!thisYear && { year: 'numeric' as const }) }, 'en-US');
  return `${date}, ${careRowTimeText(e, homeZone)} · ${sinceText({ state: 'ago', since: e.start, ms: now - e.start })}`;
}

/** The Timeline's day title, with the year on a date from another year. */
export function careDayTitle(day: DayKey, today: DayKey): string {
  const title = dayTitle(day, today);
  const year = day.slice(0, 4);
  return year === today.slice(0, 4) || title === 'Yesterday' ? title : `${title}, ${year}`;
}
