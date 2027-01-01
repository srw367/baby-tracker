// Sleep by location: put-down, time to put down and length of sleep, at Home, away and per place (S-16; design
// stats-and-charts.md 4.7; ADR 0021, 0081). Pure. A figure says how many nights or naps and entries are behind it.
import { addDays } from '../../time/days';
import { isHome, placeKey } from '../places';
import type { IanaZone, PlaceRecord, SleepEntry } from '../types';
import { byDay, dayIndex, nightBounds, statsDays, takesPart } from './days';
import type { StatsData, StatsDay } from './days';
import { lengths } from './sleep';

export interface Figure {
  /** null with nothing behind it. Put-down 1 to 5, time to put down in minutes, length in ms. */
  mean: number | null;
  /** The nights or naps behind it. */
  count: number;
  entries: number;
}
export interface Figures {
  putDown: Figure;
  settle: Figure;
  length: Figure;
}
export type PlaceRow = Figures & { name: string };

interface Tally {
  sum: number;
  entries: number;
  /** The nights or naps. */
  of: Set<number>;
}
type Tallies = Record<keyof Figures, Tally>;
const tallies = (): Tallies => {
  const one = (): Tally => ({ sum: 0, entries: 0, of: new Set() });
  return { putDown: one(), settle: one(), length: one() };
};
const figure = ({ sum, entries, of }: Tally): Figure => ({ mean: entries ? sum / entries : null, count: of.size, entries });
/** A length is one value for each night or nap, whatever the number of its entries. */
const lengthFigure = ({ sum, entries, of }: Tally): Figure => ({ mean: of.size ? sum / of.size : null, count: of.size, entries });
const figures = (t: Tallies): Figures => ({ putDown: figure(t.putDown), settle: figure(t.settle), length: lengthFigure(t.length) });

/** The key of Home; no place name has an empty key. */
const HOME = '';

interface Where {
  key: string;
  name: string;
}

/** The place of an entry: the saved place's present name, else the name on the entry; one key, one place. */
function whereOf(places: readonly PlaceRecord[]) {
  const saved = new Map(places.filter((p) => p.deleted === 0).map((p) => [p.id as string, p.name]));
  /** The name a saved place gives a key. Of several with one key: the oldest, then the smallest id (ADR 0021). */
  const savedName = new Map<string, string>();
  for (const p of [...places].filter((x) => x.deleted === 0).sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1))) {
    const key = placeKey(p.name);
    if (!savedName.has(key)) savedName.set(key, p.name);
  }
  return {
    of(e: SleepEntry): Where {
      const name = (e.location.placeId !== null ? saved.get(e.location.placeId) : undefined) ?? e.location.name;
      return isHome(e, places) ? { key: HOME, name: saved.get('home') ?? 'Home' } : { key: placeKey(name), name };
    },
    name: ({ key, name }: Where): string => (key === HOME ? name : (savedName.get(key) ?? name)),
  };
}

/** The figures of the nights or of the naps: at Home, away and per place. */
function collection(place: ReturnType<typeof whereOf>) {
  const home = tallies();
  const away = tallies();
  const byPlace = new Map<string, { where: Where; sleeps: number; tallies: Tallies }>();
  const row = (where: Where) => {
    let found = byPlace.get(where.key);
    if (!found) byPlace.set(where.key, (found = { where, sleeps: 0, tallies: tallies() }));
    return found;
  };
  const add = (where: Where, field: keyof Figures, value: number, unit: number, entries = 1) => {
    for (const t of [row(where).tallies[field], (where.key === HOME ? home : away)[field]]) {
      t.sum += value;
      t.entries += entries;
      t.of.add(unit);
    }
  };
  return {
    add,
    /** One sleep of the range, oldest first, with what was logged for it. */
    sleep(e: SleepEntry, unit: number): void {
      const where = place.of(e);
      const found = row(where);
      found.sleeps += 1;
      found.where = where; // a place that is not saved is named as on its newest sleep
      if (e.details.rating !== null) add(where, 'putDown', e.details.rating, unit);
      if (e.details.settleMinutes !== null) add(where, 'settle', e.details.settleMinutes, unit);
    },
    result(): { home: Figures; away: Figures; places: PlaceRow[] } {
      const rows = [...byPlace.values()]
        .map((r) => ({ first: r.where.key === HOME, sleeps: r.sleeps, name: place.name(r.where), tallies: r.tallies }))
        .sort((a, b) => Number(b.first) - Number(a.first) || b.sleeps - a.sleeps || a.name.localeCompare(b.name));
      return { home: figures(home), away: figures(away), places: rows.map((r) => ({ name: r.name, ...figures(r.tallies) })) };
    },
  };
}

interface Nap {
  start: number;
  end: number;
  where: Where;
  /** Its naps overlap and are at two places or more. */
  mixed: boolean;
  entries: number;
  running: boolean;
}

/**
 * Naps that overlap are one nap. Naps that only touch are one too when each is at the same single place; touching is not
 * overlapping, so a nap of two places takes in no nap that it touches (design 4.7).
 */
function mergedNaps(naps: readonly SleepEntry[], place: ReturnType<typeof whereOf>, now: number): Nap[] {
  const overlapping: Nap[] = [];
  for (const e of naps) {
    const end = e.end ?? now;
    if (end <= e.start) continue; // no length: no sleep
    const where = place.of(e);
    const top = overlapping[overlapping.length - 1];
    if (top && e.start < top.end) {
      top.end = Math.max(top.end, end);
      top.mixed ||= where.key !== top.where.key;
      top.entries += 1;
      top.running ||= e.end === null;
    } else {
      overlapping.push({ start: e.start, end, where, mixed: false, entries: 1, running: e.end === null });
    }
  }
  // Only now is it known which are of two places.
  const out: Nap[] = [];
  for (const n of overlapping) {
    const top = out[out.length - 1];
    if (top && n.start === top.end && !top.mixed && !n.mixed && n.where.key === top.where.key) {
      top.end = n.end;
      top.entries += n.entries;
      top.running ||= n.running;
    } else {
      out.push(n);
    }
  }
  return out;
}

/**
 * `days` follow each other without a gap, and `homeZone` is theirs. `places` are the saved places. The night of a day is
 * that of settlingFigures, from noon to noon (ADR 0081). `data.entries` are by start.
 */
export function placeFigures(data: StatsData, days: readonly StatsDay[], homeZone: IanaZone, places: readonly PlaceRecord[]) {
  const sleeps = data.entries.filter((e): e is SleepEntry => e.kind === 'sleep' && takesPart(e, data.now));
  const nightSleeps = sleeps.filter((e) => e.details.type === 'night');
  const napSleeps = sleeps.filter((e) => e.details.type === 'nap');
  const place = whereOf(places);

  const night = collection(place);
  let twoPlaces = 0;
  const bounds = nightBounds(days, homeZone);
  const spans = nightSleeps.map((e) => ({ start: e.start, end: e.end ?? data.now }));
  const ms = lengths(bounds, spans, []); // as "night before" of sleep per day
  const eve = addDays(days[0]!.day, -1);
  const withEve = [...statsDays(eve, eve, homeZone), ...days];
  (byDay(bounds, nightSleeps) as SleepEntry[][]).forEach((list, i) => {
    for (const e of list) night.sleep(e, i);

    // The whole night's sleep: finished, and logged on both sides of midnight.
    const d = days[i]!;
    if (data.now < d.at12 || list.some((e) => e.end === null)) return;
    const slept = list.filter((e) => e.end! > e.start);
    const during = (from: number, to: number) => slept.some((e) => e.start < to && e.end! > from);
    if (!during(withEve[i]!.atNight, d.start) || !during(d.start, d.at6) || ms[i] === 0) return;
    const at = slept.map((e) => place.of(e));
    if (new Set(at.map((w) => w.key)).size > 1) twoPlaces += 1;
    else night.add(at[0]!, 'length', ms[i]!, i, slept.length);
  });

  const nap = collection(place);
  let unit = 0;
  for (const list of byDay(days, napSleeps) as SleepEntry[][]) for (const e of list) nap.sleep(e, unit++);
  // All naps read are merged, so that one from before the range keeps its length and its day.
  for (const n of mergedNaps(napSleeps, place, data.now)) {
    if (n.running || n.mixed || dayIndex(days, n.start) < 0) continue;
    nap.add(n.where, 'length', n.end - n.start, unit++, n.entries);
  }

  return { night: { ...night.result(), twoPlaces }, nap: nap.result() };
}
