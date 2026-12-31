// #274 overlapping sleep counts once, and as night (S-13, S-01, D-05, D-10, ADR 0079; design stats-and-charts.md 4.1).
// Only src/domain/summary.ts is used, so the shape of the interval module is free. Made-up data only.
//
//   nightSleepMs = merged night sleeps, cut to the day
//   sleepMs      = all sleeps merged, cut to the day
//   napSleepMs   = sleepMs - nightSleepMs
//   naps.ms      = naps that START in the day, merged, full length (running to now), without the minutes that are night
//   naps.count   = those merged naps, without any that lies wholly inside night sleep
// Sleeps that overlap OR TOUCH are merged.
//
// Reference day: 15 Jan 2027 in New York = [05:00Z, 05:00Z next day) (EST, UTC-5).
import { describe, expect, test } from 'vitest';
import { summarizeDay, summarizeNight } from '../../../src/domain/summary';
import type { Entry } from '../../../src/domain/types';
import { dayBounds } from '../../../src/time/days';
import { buildRunningSleep, buildSleep, CHI, HOUR, MIN, NY } from '../../fixtures/builders';

const at = (iso: string): number => Date.parse(iso);
const uid = (n: number): string => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const JAN15 = dayBounds('2027-01-15', NY);
const LATER = at('2027-01-17T00:00:00Z'); // the day is over
type Type = 'nap' | 'night';
const sleep = (n: number, startIso: string, endIso: string | null, type: Type = 'nap') =>
  endIso === null
    ? buildRunningSleep({ id: uid(n), start: at(startIso), details: { type, rating: null, settleMinutes: null } })
    : buildSleep({ id: uid(n), start: at(startIso), end: at(endIso), details: { type, rating: null, settleMinutes: null } });
const night = (n: number, a: string, b: string | null) => sleep(n, a, b, 'night');
const gone = (e: Entry): Entry => ({ ...e, deleted: 1 });
const figures = (entries: Entry[], now = LATER, day = JAN15) => {
  const r = summarizeDay(entries, day, now, 'us');
  return { sleepMs: r.sleepMs, nightSleepMs: r.nightSleepMs, napSleepMs: r.napSleepMs, naps: r.naps };
};
const expected = (totalMin: number, nightMin: number, count: number, napsMin: number) => ({
  sleepMs: totalMin * MIN,
  nightSleepMs: nightMin * MIN,
  napSleepMs: (totalMin - nightMin) * MIN,
  naps: { count, ms: napsMin * MIN },
});

describe('S-13.40 a nap that overlaps a night: the shared minutes are night', () => {
  // Night 8 PM (14th) to 6 AM = 01:00Z-11:00Z; nap 5 to 7 AM = 10:00Z-12:00Z.
  // Day: night 00:00-06:00 = 360, total 00:00-07:00 = 420, nap 60. naps.ms: 120 min nap less 60 night = 60.
  const pair = () => [night(1, '2027-01-15T01:00:00Z', '2027-01-15T11:00:00Z'), sleep(2, '2027-01-15T10:00:00Z', '2027-01-15T12:00:00Z')];
  test('S-13.40 night 8 PM to 6 AM and nap 5 to 7 AM: night 6 h, nap 1 h, total 7 h on the day', () => {
    expect(figures(pair())).toEqual(expected(420, 360, 1, 60));
    expect(figures(pair().reverse())).toEqual(expected(420, 360, 1, 60));
  });
  test('S-13.40 a deleted night takes nothing from the nap; a deleted nap adds nothing to the night (D-05)', () => {
    const [n, p] = pair();
    expect(figures([gone(n!), p!])).toEqual(expected(120, 0, 1, 120));
    expect(figures([n!, gone(p!)])).toEqual(expected(360, 360, 0, 0));
  });
  test('S-13.40 a nap that only touches the night end (night to 6 AM, nap 6 to 7 AM) stays a whole nap', () => {
    expect(figures([night(1, '2027-01-15T01:00:00Z', '2027-01-15T11:00:00Z'), sleep(2, '2027-01-15T11:00:00Z', '2027-01-15T12:00:00Z')])).toEqual(expected(420, 360, 1, 60));
  });
  test('S-13.40 a night inside a long nap splits its minutes, not its count: nap 1 to 5 PM, night 2 to 3 PM = total 4 h, night 1 h, one nap of 3 h', () => {
    expect(figures([sleep(1, '2027-01-15T18:00:00Z', '2027-01-15T22:00:00Z'), night(2, '2027-01-15T19:00:00Z', '2027-01-15T20:00:00Z')])).toEqual(expected(240, 60, 1, 180));
  });
  test('S-13.40 overlapping night sleeps count once in the day too: 1 to 3 AM and 2 to 4 AM = 180 min of night', () => {
    expect(figures([night(1, '2027-01-15T06:00:00Z', '2027-01-15T08:00:00Z'), night(2, '2027-01-15T07:00:00Z', '2027-01-15T09:00:00Z')])).toEqual(expected(180, 180, 0, 0));
  });
});

describe('S-13.41 overlapping and touching naps merge', () => {
  // 1:00-2:00 and 1:30-2:30 PM EST = 18:00-19:00Z and 18:30-19:30Z.
  test('S-13.41 naps 1:00 to 2:00 and 1:30 to 2:30: 90 min, count 1, naps.ms 90 min', () => {
    expect(figures([sleep(1, '2027-01-15T18:00:00Z', '2027-01-15T19:00:00Z'), sleep(2, '2027-01-15T18:30:00Z', '2027-01-15T19:30:00Z')])).toEqual(expected(90, 0, 1, 90));
  });
  test('S-13.41 the same nap from two phones, one in Chicago time, counts once (D-10)', () => {
    const a = sleep(1, '2027-01-15T18:00:00Z', '2027-01-15T19:00:00Z');
    const b = { ...sleep(2, '2027-01-15T18:00:00Z', '2027-01-15T19:00:00Z'), startZone: CHI, endZone: CHI };
    expect(figures([a, b])).toEqual(expected(60, 0, 1, 60));
  });
  test('S-13.41 touching naps (1 to 2 and 2 to 3) are one nap of 2 h; a gap of 1 minute keeps two', () => {
    const first = sleep(1, '2027-01-15T18:00:00Z', '2027-01-15T19:00:00Z');
    expect(figures([first, sleep(2, '2027-01-15T19:00:00Z', '2027-01-15T20:00:00Z')])).toEqual(expected(120, 0, 1, 120));
    expect(figures([first, sleep(2, '2027-01-15T19:01:00Z', '2027-01-15T20:00:00Z')])).toEqual(expected(119, 0, 2, 119));
  });
  test('S-13.41 midnight: naps 11:30 PM to 12:30 AM and 11:45 PM to 1 AM merge to 90 min of naps.ms, 30 min on the day', () => {
    expect(figures([sleep(1, '2027-01-16T04:30:00Z', '2027-01-16T05:30:00Z'), sleep(2, '2027-01-16T04:45:00Z', '2027-01-16T06:00:00Z')])).toEqual(expected(30, 0, 1, 90));
  });
});

describe('S-13.42 a nap wholly inside night sleep', () => {
  // Night 00:00-06:00 EST = 05:00Z-11:00Z.
  const n = night(1, '2027-01-15T05:00:00Z', '2027-01-15T11:00:00Z');
  test('S-13.42 adds 0 min and no nap; the total is the night', () => {
    expect(figures([n, sleep(2, '2027-01-15T07:00:00Z', '2027-01-15T08:00:00Z')])).toEqual(expected(360, 360, 0, 0));
  });
  test('S-13.42 a nap with the same start and end as the night is not counted either', () => {
    expect(figures([n, sleep(2, '2027-01-15T05:00:00Z', '2027-01-15T11:00:00Z')])).toEqual(expected(360, 360, 0, 0));
  });
  test('S-13.42 inside two touching nights (00:00-03:00 and 03:00-06:00) a 2 to 4 AM nap is wholly inside night sleep', () => {
    expect(figures([night(1, '2027-01-15T05:00:00Z', '2027-01-15T08:00:00Z'), night(3, '2027-01-15T08:00:00Z', '2027-01-15T11:00:00Z'), sleep(2, '2027-01-15T07:00:00Z', '2027-01-15T09:00:00Z')])).toEqual(expected(360, 360, 0, 0));
  });
  test('S-13.42 a nap inside a night that began the evening before is not counted', () => {
    expect(figures([night(1, '2027-01-15T01:00:00Z', '2027-01-15T11:00:00Z'), sleep(2, '2027-01-15T06:00:00Z', '2027-01-15T07:00:00Z')])).toEqual(expected(360, 360, 0, 0));
  });
});

// S-13.43: seeded random sets, checked against a minute-by-minute count that shares no code with the app.
// All times are whole minutes and every entry is at least 1 minute long.
function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function byMinute(entries: Entry[], day: { start: number; end: number }, now: number) {
  const live = entries.filter((e) => e.deleted === 0).map((e) => ({ start: e.start, end: e.end ?? now, type: (e.details as { type: Type }).type }));
  const starting = live.filter((e) => e.type === 'nap' && e.start >= day.start && e.start < day.end);
  const from = Math.min(day.start, ...live.map((e) => e.start));
  const to = Math.max(day.end, ...live.map((e) => e.end));
  const covered = (list: typeof live, t: number) => list.some((e) => t >= e.start && t < e.end);
  const nights = live.filter((e) => e.type === 'night');
  let total = 0;
  let nightMin = 0;
  let napsMin = 0;
  for (let t = from; t < to; t += MIN) {
    const isNight = covered(nights, t);
    if (t >= day.start && t < day.end) {
      if (covered(live, t)) total += 1;
      if (isNight) nightMin += 1;
    }
    if (!isNight && covered(starting, t)) napsMin += 1;
  }
  // Merged naps: sort by start and join those that overlap or touch; count the runs with a minute outside night.
  const runs: { start: number; end: number }[] = [];
  for (const e of [...starting].sort((a, b) => a.start - b.start)) {
    const top = runs[runs.length - 1];
    if (top && e.start <= top.end) top.end = Math.max(top.end, e.end);
    else runs.push({ start: e.start, end: e.end });
  }
  const count = runs.filter((r) => {
    for (let t = r.start; t < r.end; t += MIN) if (!covered(nights, t)) return true;
    return false;
  }).length;
  return expected(total, nightMin, count, napsMin);
}

describe('S-13.43 nap plus night equals the total, and no day exceeds its own length', () => {
  const DAYS = [
    { key: '2027-03-14', hours: 23 },
    { key: '2027-01-15', hours: 24 },
    { key: '2027-11-07', hours: 25 },
  ];
  test('S-13.43 300 random sets of sleeps (seed 274), on days of 23, 24 and 25 h', () => {
    const rnd = mulberry32(274);
    const int = (n: number) => Math.floor(rnd() * n);
    for (let set = 0; set < 300; set++) {
      const { key, hours } = DAYS[set % 3]!;
      const day = dayBounds(key, NY);
      expect(day.end - day.start).toBe(hours * HOUR);
      const now = set % 2 === 0 ? day.end + 12 * HOUR : day.start + (1 + int(hours * 60 - 1)) * MIN;
      const entries: Entry[] = [];
      const size = 1 + int(8);
      for (let i = 0; i < size; i++) {
        const type: Type = rnd() < 0.5 ? 'nap' : 'night';
        const startMs = day.start - 6 * HOUR + int((hours + 8) * 60) * MIN;
        const start = Math.min(startMs, now - MIN);
        const running = rnd() < 0.1;
        const end = Math.min(start + (1 + int(rnd() < 0.2 ? 900 : 180)) * MIN, now);
        const e = sleep(i + 1, new Date(start).toISOString(), running ? null : new Date(end).toISOString(), type);
        entries.push(rnd() < 0.1 ? gone(e) : e);
      }
      const got = figures(entries, now, day);
      const label = `set ${set} (${key})`;
      expect(got.napSleepMs + got.nightSleepMs, label).toBe(got.sleepMs);
      expect(got.sleepMs, label).toBeLessThanOrEqual(day.end - day.start);
      expect(got, label).toEqual(byMinute(entries, day, now));
    }
  });
  test.each(DAYS)('S-13.43 a $hours h day covered twice over (two nights and a nap) is exactly $hours h', ({ key, hours }) => {
    const day = dayBounds(key, NY);
    const from = new Date(day.start - 2 * HOUR).toISOString();
    const to = new Date(day.end + 2 * HOUR).toISOString();
    const r = figures([night(1, from, to), night(2, from, to), sleep(3, from, to)], day.end + 12 * HOUR, day);
    expect(r).toMatchObject({ sleepMs: hours * HOUR, nightSleepMs: hours * HOUR, napSleepMs: 0 });
  });
});

describe('S-13.44 running sleeps count once, up to now', () => {
  const NOW_ = at('2027-01-15T12:00:00Z'); // 7 AM EST
  test('S-13.44 a running night since 1 AM and a running nap since 3 AM: 6 h of night, no nap', () => {
    expect(figures([night(1, '2027-01-15T06:00:00Z', null), sleep(2, '2027-01-15T08:00:00Z', null)], NOW_)).toEqual(expected(360, 360, 0, 0));
  });
  test('S-13.44 a running nap since 5 AM and a running night since 6 AM: total 2 h, night 1 h, one nap of 1 h', () => {
    expect(figures([sleep(1, '2027-01-15T10:00:00Z', null), night(2, '2027-01-15T11:00:00Z', null)], NOW_)).toEqual(expected(120, 60, 1, 60));
  });
  test('S-13.44 a nap started this moment still counts as 1, with 0 min', () => {
    expect(figures([sleep(1, '2027-01-15T12:00:00Z', null)], NOW_)).toEqual(expected(0, 0, 1, 0));
  });
});

describe('S-13.45 unusable times are skipped; the night card keeps the S-13.13 results', () => {
  const NOW15 = at('2027-01-15T20:00:00Z');
  const good = () => [night(1, '2027-01-15T06:00:00Z', '2027-01-15T08:00:00Z'), sleep(2, '2027-01-15T18:00:00Z', '2027-01-15T19:00:00Z')];
  const bad = (): Entry[] => [
    { ...night(3, '2027-01-15T09:00:00Z', '2027-01-15T10:00:00Z'), end: Number.NaN },
    { ...night(4, '2027-01-15T09:00:00Z', '2027-01-15T10:00:00Z'), start: Number.NaN },
    { ...sleep(5, '2027-01-15T15:00:00Z', '2027-01-15T16:00:00Z'), end: Number.NaN },
    { ...sleep(6, '2027-01-15T15:00:00Z', '2027-01-15T16:00:00Z'), start: Number.NaN },
  ];
  test('S-13.45 day totals skip sleeps with a start or end that is not a number', () => {
    expect(figures([...bad(), ...good()], NOW15)).toEqual(expected(180, 120, 1, 60));
  });
  test('S-13.45 the night card skips them too: one segment of 2 h, woke 0', () => {
    const r = summarizeNight([...bad(), ...good()], NOW15, NY)!;
    expect(r).toMatchObject({ asleepMs: 120 * MIN, wakeCount: 0, longestMs: 120 * MIN, firstStart: at('2027-01-15T06:00:00Z'), lastEnd: at('2027-01-15T08:00:00Z') });
    expect(r.segments).toHaveLength(1);
  });
  test('S-13.45 night card unchanged: overlapping 00:26-04:16Z and 03:00-06:00Z plus 06:30-09:52Z = 536 min, woke 1, longest 334; a nap over them changes nothing', () => {
    const r = summarizeNight(
      [night(1, '2027-01-15T00:26:00Z', '2027-01-15T04:16:00Z'), night(2, '2027-01-15T03:00:00Z', '2027-01-15T06:00:00Z'), night(3, '2027-01-15T06:30:00Z', '2027-01-15T09:52:00Z'), sleep(4, '2027-01-15T06:00:00Z', '2027-01-15T07:00:00Z')],
      NOW15,
      NY,
    )!;
    expect(r).toMatchObject({ asleepMs: 536 * MIN, wakeCount: 1, longestMs: 334 * MIN });
  });
  const backwards = (): Entry[] => [night(7, '2027-01-15T11:00:00Z', '2027-01-15T10:00:00Z'), sleep(8, '2027-01-15T16:00:00Z', '2027-01-15T15:00:00Z')];
  test('S-13.45 day totals skip a finished sleep that ends before it starts: no extra nap of 0 min', () => {
    expect(figures([...backwards(), ...good()], NOW15)).toEqual(expected(180, 120, 1, 60));
    expect(figures(backwards(), NOW15)).toEqual(expected(0, 0, 0, 0));
  });
  test('S-13.45 the night card skips a finished night that ends before it starts: no extra segment', () => {
    const r = summarizeNight([...backwards(), ...good()], NOW15, NY)!;
    expect(r).toMatchObject({ asleepMs: 120 * MIN, wakeCount: 0 });
    expect(r.segments).toHaveLength(1);
    expect(summarizeNight(backwards(), NOW15, NY)).toBeNull();
  });
  const runningNoStart = (): Entry[] => [
    { ...night(9, '2027-01-15T09:00:00Z', null), start: Number.NaN },
    { ...sleep(10, '2027-01-15T15:00:00Z', null), start: Number.NaN },
  ];
  test('S-13.45 day totals skip a running sleep whose start is not a number', () => {
    expect(figures([...runningNoStart(), ...good()], NOW15)).toEqual(expected(180, 120, 1, 60));
  });
  test('S-13.45 the night card skips a running night whose start is not a number', () => {
    const r = summarizeNight([...runningNoStart(), ...good()], NOW15, NY)!;
    expect(r).toMatchObject({ asleepMs: 120 * MIN, wakeCount: 0, lastEnd: at('2027-01-15T08:00:00Z') });
    expect(r.segments).toHaveLength(1);
  });
});

describe('S-13.47 a sleep that is neither nap nor night is in no sleep total, as on the night card', () => {
  const odd = (n: number, a: string, b: string | null): Entry => ({ ...sleep(n, a, b), details: { type: 'doze', rating: null, settleMinutes: null } as never });
  test('S-13.47 alone it adds nothing to the day or the night card', () => {
    const entries = [odd(1, '2027-01-15T06:00:00Z', '2027-01-15T08:00:00Z')];
    expect(figures(entries)).toEqual(expected(0, 0, 0, 0));
    expect(summarizeNight(entries, at('2027-01-15T20:00:00Z'), NY)).toBeNull();
  });
  test('S-13.47 it does not hide a real nap it overlaps', () => {
    const entries = [odd(1, '2027-01-15T14:00:00Z', '2027-01-15T20:00:00Z'), sleep(2, '2027-01-15T18:00:00Z', '2027-01-15T19:00:00Z')];
    expect(figures(entries)).toEqual(expected(60, 0, 1, 60));
  });
});
