// Time text of the medicine and temperature form (issue #116, design medicine-and-temperature.md 5.1). Pure.
// Factual only: when it happened and how long ago. It never says anything about what comes next.
import type { DayKey, Entry, IanaZone, UtcMs } from '../../domain/types';
import { dayKeyOf } from '../../time/days';
import { formatClock, formatInZone, needsLocalTime } from '../../time/format';
import { sinceText } from './home-vm';
import { clockLabel, dayTitle, homeZoneLabel, localTimeText } from './timeline-vm';

type Timed = Pick<Entry, 'start' | 'startZone' | 'end' | 'endZone' | 'running'>;

const DAY_MS = 86_400_000;
// Worded as on Home below 48 h; from there whole days of elapsed time, rounded down ("8760 h" is hard to read).
const ageText = (since: UtcMs, now: UtcMs): string =>
  now - since >= 2 * DAY_MS ? `${Math.floor((now - since) / DAY_MS)} days ago` : sinceText({ state: 'ago', since, ms: now - since });

/**
 * The home-zone clock, then the local time where it was logged when that differs, as on the Timeline (D-11). With the
 * phone in a zone at another offset, the home clock names its zone too, unless it does already (a fall-back time, #121).
 */
export function careRowTimeText(e: Timed, homeZone: IanaZone, phoneZone: IanaZone = homeZone): string {
  const local = localTimeText(e, { homeZone });
  let clock = clockLabel(e.start, homeZone);
  if (needsLocalTime(e.start, phoneZone, homeZone) && clock === formatClock(e.start, homeZone)) clock += ` ${homeZoneLabel(homeZone, e.start)}`;
  return local === null ? clock : `${clock} ${local}`;
}

/** The same with the home-zone date (the year when it is not the current one) and the age. */
export function careAgedTimeText(e: Timed, homeZone: IanaZone, now: UtcMs, phoneZone: IanaZone = homeZone): string {
  const thisYear = dayKeyOf(e.start, homeZone).slice(0, 4) === dayKeyOf(now, homeZone).slice(0, 4);
  const date = formatInZone(e.start, homeZone, { month: 'short', day: 'numeric', ...(!thisYear && { year: 'numeric' as const }) }, 'en-US');
  return `${date}, ${careRowTimeText(e, homeZone, phoneZone)} · ${ageText(e.start, now)}`;
}

type Sourced = Timed & Pick<Entry, 'id' | 'createdAt'>;

/** Whether `a` comes after `b` in the history lookup's order: event time, then creation time, then ID. */
export function isNewerCare(a: Sourced, b: Sourced): boolean {
  if (a.start !== b.start) return a.start > b.start;
  return a.createdAt !== b.createdAt ? a.createdAt > b.createdAt : a.id > b.id;
}

/**
 * The line about the entry the form copies from, and a second line when a newer one is recorded up to now.
 * With a newer one the copied entry is never called the last: it is the last before the form's time `at`,
 * or, when the newer one is not after `at` either, only an earlier one.
 */
export function careSourceLines(o: {
  what: string; noun: 'dose' | 'reading'; source: Sourced; newest: Sourced | undefined;
  at: UtcMs; homeZone: IanaZone; now: UtcMs; phoneZone?: IanaZone; detail?: string; name?: string;
}): { source: string; newest: string } {
  const newer = o.newest && isNewerCare(o.newest, o.source) ? o.newest : undefined;
  const lead = !newer ? `Last recorded ${o.what}`
    : newer.start > o.at ? `Last recorded ${o.what} before this time`
      : [`Earlier recorded ${o.what}`, o.name].filter(Boolean).join(' · ');
  return {
    source: [lead, careAgedTimeText(o.source, o.homeZone, o.now, o.phoneZone), o.detail].filter(Boolean).join(' · '),
    newest: newer ? careNewestText(o.noun, o.name, newer, o.homeZone, o.now, o.phoneZone) : '',
  };
}

/** The newest recorded entry as a fact; a dose names its medicine. */
export function careNewestText(noun: 'dose' | 'reading', name: string | undefined, e: Timed, homeZone: IanaZone, now: UtcMs, phoneZone?: IanaZone): string {
  return [`Newest recorded ${noun}`, name, careAgedTimeText(e, homeZone, now, phoneZone)].filter(Boolean).join(' · ');
}

/**
 * What a refused save says (ADR 0033). `newer`: a newer entry is why; `other`: it is of another medicine.
 * `cleared`: the copied fields taken off the form. `held`: what is left could be saved, so Save waits for the parent.
 * `fill`: tapping the medicine again copies a dose.
 */
export function careRefusedText(o: {
  kind: 'medicine' | 'temperature'; newer: boolean; other?: string; cleared: string[]; held: boolean; fill: boolean;
}): string {
  const noun = o.kind === 'medicine' ? 'dose' : 'reading';
  const why = o.newer ? `A newer ${noun}${o.other ? ` of ${o.other}` : ''} was recorded` : `The ${noun} history changed`;
  const what = o.cleared.length ? `${why}, so the ${o.cleared.join(' and ')} ${o.cleared.length > 1 ? 'were' : 'was'} cleared.` : `${why}.`;
  if (o.held) return `${what} Your ${noun} is kept. To save it, tap the ${noun}${o.kind === 'temperature' ? ' or a method' : ''}, then Save.`;
  if (o.kind === 'temperature') return `${what} Enter the reading.`;
  return `${what} Enter the dose and unit${o.fill ? ', or tap the medicine again to fill in its last recorded dose' : ''}.`;
}

/** The Timeline's day title, with the year on a date from another year. */
export function careDayTitle(day: DayKey, today: DayKey): string {
  const title = dayTitle(day, today);
  const year = day.slice(0, 4);
  return year === today.slice(0, 4) || title === 'Yesterday' ? title : `${title}, ${year}`;
}
