// TZ-04 (docs/vv-plan.md): daylight saving switch. Night sleep from 10 p.m. to
// 6 a.m. across the spring-forward and the fall-back nights. Expected: durations
// 7 h and 9 h of real elapsed time; charts show no gap or overlap. Design 3.4,
// requirements D-10 (durations from UTC) and D-11 (home-zone days), decision 12
// (split at home-zone midnight), F-11.
//
// Real US transition dates, home zone America/New_York (EST = UTC-5, EDT = UTC-4):
//   2026: spring forward Sun 8 Mar (02:00 EST = 07:00Z), fall back Sun 1 Nov (02:00 EDT = 06:00Z)
//   2027: spring forward Sun 14 Mar (07:00Z),            fall back Sun 7 Nov (06:00Z)
//
// Hand calculation of the four nights (10:00 PM local -> 6:00 AM local):
//   2027 spring: 22:00 EST on 13 Mar = 03:00Z on 14 Mar; 06:00 EDT on 14 Mar = 10:00Z. 10:00Z - 03:00Z = 7 h.
//                Midnight EST = 05:00Z: 2 h on 13 Mar (03:00Z-05:00Z) + 5 h on 14 Mar (05:00Z-10:00Z).
//   2027 fall:   22:00 EDT on 6 Nov = 02:00Z on 7 Nov; 06:00 EST on 7 Nov = 11:00Z. 11:00Z - 02:00Z = 9 h.
//                Midnight EDT = 04:00Z: 2 h on 6 Nov (02:00Z-04:00Z) + 7 h on 7 Nov (04:00Z-11:00Z).
//   2026 spring: 22:00 EST on 7 Mar = 2026-03-08T03:00Z; 06:00 EDT on 8 Mar = 10:00Z. 7 h; 2 h on 7 Mar + 5 h on 8 Mar.
//   2026 fall:   22:00 EDT on 31 Oct = 2026-11-01T02:00Z; 06:00 EST on 1 Nov = 11:00Z. 9 h; 2 h on 31 Oct + 7 h on 1 Nov.
import { describe, expect, test } from 'vitest';
import { durationMs } from '../../../src/domain/time-rules';
import { addDays, dayBounds, dayKeyOf, overlapMs, splitByDay } from '../../../src/time/days';
import { formatClock, needsLocalTime, zoneAbbrev } from '../../../src/time/format';
import { HOUR, NY } from '../../fixtures/builders';
import { listDay, openHarness } from '../../fixtures/harness';

const at = (iso: string): number => Date.parse(iso);
const norm = (s: string): string => s.replace(/[\u202f\u00a0]/g, ' ');
const night = { type: 'night' as const, rating: null, settleMinutes: null };

interface Night {
  label: string;
  start: string; // ISO UTC
  end: string; // ISO UTC
  hours: number; // real elapsed
  startAbbrev: string;
  endAbbrev: string;
  days: Array<[string, number]>; // [home day, hours on that day]
  shortDay: string; // the 23 h or 25 h day
  shortDayHours: number;
}

const NIGHTS: Night[] = [
  {
    label: '2027 spring forward (13-14 March)',
    start: '2027-03-14T03:00:00Z',
    end: '2027-03-14T10:00:00Z',
    hours: 7,
    startAbbrev: 'EST',
    endAbbrev: 'EDT',
    days: [
      ['2027-03-13', 2],
      ['2027-03-14', 5],
    ],
    shortDay: '2027-03-14',
    shortDayHours: 23,
  },
  {
    label: '2027 fall back (6-7 November)',
    start: '2027-11-07T02:00:00Z',
    end: '2027-11-07T11:00:00Z',
    hours: 9,
    startAbbrev: 'EDT',
    endAbbrev: 'EST',
    days: [
      ['2027-11-06', 2],
      ['2027-11-07', 7],
    ],
    shortDay: '2027-11-07',
    shortDayHours: 25,
  },
  {
    label: '2026 spring forward (7-8 March)',
    start: '2026-03-08T03:00:00Z',
    end: '2026-03-08T10:00:00Z',
    hours: 7,
    startAbbrev: 'EST',
    endAbbrev: 'EDT',
    days: [
      ['2026-03-07', 2],
      ['2026-03-08', 5],
    ],
    shortDay: '2026-03-08',
    shortDayHours: 23,
  },
  {
    label: '2026 fall back (31 October - 1 November)',
    start: '2026-11-01T02:00:00Z',
    end: '2026-11-01T11:00:00Z',
    hours: 9,
    startAbbrev: 'EDT',
    endAbbrev: 'EST',
    days: [
      ['2026-10-31', 2],
      ['2026-11-01', 7],
    ],
    shortDay: '2026-11-01',
    shortDayHours: 25,
  },
];

describe.each(NIGHTS)('TZ-04 pure time rules: $label', (n) => {
  const interval = { start: at(n.start), end: at(n.end) };

  test(`TZ-04 / D-10 duration is ${n.hours} h of real elapsed time (UTC subtraction)`, () => {
    expect(interval.end - interval.start).toBe(n.hours * HOUR);
  });

  test('TZ-04 / D-10 the night shows 10:00 PM to 6:00 AM on the home clock, with the abbreviations switching', () => {
    expect(norm(formatClock(interval.start, NY))).toBe('10:00 PM');
    expect(norm(formatClock(interval.end, NY))).toBe('6:00 AM');
    expect(zoneAbbrev(interval.start, NY)).toBe(n.startAbbrev);
    expect(zoneAbbrev(interval.end, NY)).toBe(n.endAbbrev);
    expect(needsLocalTime(interval.start, NY, NY)).toBe(false);
    expect(needsLocalTime(interval.end, NY, NY)).toBe(false);
  });

  test('TZ-04 / D-10 splitByDay cuts at home midnight into the hand-calculated parts, which sum to the whole night', () => {
    const parts = splitByDay(interval, NY);
    expect(parts.map((p) => [p.day, (p.end - p.start) / HOUR])).toEqual(n.days);
    expect(parts.reduce((s, p) => s + (p.end - p.start), 0)).toBe(n.hours * HOUR);
  });

  test('TZ-04 / D-10 no gap, no overlap: the parts touch exactly and the first/last parts match the night', () => {
    const parts = splitByDay(interval, NY);
    expect(parts[0]!.start).toBe(interval.start);
    expect(parts[parts.length - 1]!.end).toBe(interval.end);
    for (let i = 1; i < parts.length; i++) expect(parts[i]!.start).toBe(parts[i - 1]!.end);
  });

  test('TZ-04 / D-10 overlapMs with each home day gives the same per-day hours', () => {
    for (const [day, hours] of n.days) expect(overlapMs(interval, dayBounds(day, NY))).toBe(hours * HOUR);
  });

  test(`TZ-04 / D-10 the switch day is ${n.shortDayHours} h long`, () => {
    const b = dayBounds(n.shortDay, NY);
    expect(b.end - b.start).toBe(n.shortDayHours * HOUR);
  });

  test('TZ-04 / D-10 the night is not 8 h: the naive wall-clock difference (22:00 to 06:00) is wrong across the switch', () => {
    expect(interval.end - interval.start).not.toBe(8 * HOUR);
  });
});

describe('TZ-04 / D-10.4 charts show no gap or overlap: day boundaries are contiguous through the whole of 2026 and 2027', () => {
  test.each([
    ['2026', '2026-01-01', 365],
    ['2027', '2027-01-01', 365],
  ])('TZ-04 / D-10 every home day of %s starts exactly where the previous one ended', (_year, first, count) => {
    let day = first;
    let prevEnd: number | null = null;
    for (let i = 0; i < count; i++) {
      const b = dayBounds(day, NY);
      if (prevEnd !== null) expect(b.start, day).toBe(prevEnd);
      prevEnd = b.end;
      day = addDays(day, 1);
    }
  });

  test('TZ-04 / D-10 the sum of the day lengths of a DST year is exactly 365 x 24 h (the 23 h and 25 h days cancel)', () => {
    const first = dayBounds('2027-01-01', NY);
    const last = dayBounds('2027-12-31', NY);
    expect(last.end - first.start).toBe(365 * 24 * HOUR);
  });

  test('TZ-04 / D-10 for each night, the per-day parts of the night partition it: no instant is counted on two days or on none', () => {
    for (const n of NIGHTS) {
      const parts = splitByDay({ start: at(n.start), end: at(n.end) }, NY);
      const midnight = dayBounds(n.days[1]![0], NY).start; // the cut between the two parts
      for (const t of [at(n.start), at(n.start) + 1, midnight - 1, midnight, at(n.end) - 1]) {
        const owners = parts.filter((p) => t >= p.start && t < p.end);
        expect(owners.length, `${n.label} @ ${new Date(t).toISOString()}`).toBe(1);
        expect(owners[0]!.day).toBe(dayKeyOf(t, NY));
      }
    }
  });
});

describe.each(NIGHTS)('TZ-04 through the repository: $label', (n) => {
  async function logNight() {
    const h = await openHarness({ now: at(n.end), zone: NY });
    const { entry } = await h.entries.create({ kind: 'sleep', details: night, start: at(n.start), end: at(n.end) });
    return { h, entry };
  }

  test(`TZ-04 / D-10 a night created 10:00 PM to 6:00 AM stores the UTC instants and has a duration of ${n.hours} h`, async () => {
    const { h, entry } = await logNight();
    expect(entry).toMatchObject({ start: at(n.start), end: at(n.end), startZone: NY, endZone: NY });
    expect(durationMs(entry, h.clock.t)).toBe(n.hours * HOUR);
  });

  test('TZ-04 / F-11 the night is listed on both home days and on no other', async () => {
    const { h, entry } = await logNight();
    for (const [day] of n.days) expect((await listDay(h, day)).map((e) => e.id), day).toEqual([entry.id]);
    expect(await listDay(h, addDays(n.days[0]![0], -1))).toEqual([]);
    expect(await listDay(h, addDays(n.days[n.days.length - 1]![0], 1))).toEqual([]);
  });

  test('TZ-04 / D-10 a timer started at 10:00 PM and stopped at 6:00 AM has the same duration', async () => {
    const h = await openHarness({ now: at(n.start), zone: NY });
    const { entry } = await h.entries.startSleep(night);
    h.clock.set(at(n.end));
    const { entry: stopped } = await h.entries.stopTimer(entry.id);
    expect(stopped).toMatchObject({ start: at(n.start), end: at(n.end) });
    expect(durationMs(stopped, h.clock.t)).toBe(n.hours * HOUR);
  });
});

describe('TZ-04 running timer across the 2027 spring-forward gap', () => {
  test('TZ-04 / D-10 a night timer started 10:00 PM EST has elapsed 5 h at 08:00Z (4:00 AM EDT), not 6 h', async () => {
    // start 2027-03-14T03:00Z; at 08:00Z the wall clock reads 4:00 AM EDT, but only 5 h have passed.
    const h = await openHarness({ now: at('2027-03-14T03:00:00Z'), zone: NY });
    const { entry } = await h.entries.startSleep(night);
    h.clock.set(at('2027-03-14T08:00:00Z'));
    const running = (await h.entries.get(entry.id))!;
    expect(durationMs(running, h.clock.t)).toBe(5 * HOUR);
  });

  test('TZ-04 / F-11 the running timer is listed on 13 and 14 March while it runs, and not on 15 March', async () => {
    const h = await openHarness({ now: at('2027-03-14T03:00:00Z'), zone: NY });
    const { entry } = await h.entries.startSleep(night);
    h.clock.set(at('2027-03-14T08:00:00Z'));
    expect((await listDay(h, '2027-03-13')).map((e) => e.id)).toEqual([entry.id]);
    expect((await listDay(h, '2027-03-14')).map((e) => e.id)).toEqual([entry.id]);
    expect(await listDay(h, '2027-03-15')).toEqual([]);
  });
});

describe('TZ-04 / F-11.4 the repeated hour on 2027-11-07', () => {
  // 1:30 AM EDT = 05:30Z, 1:30 AM EST = 06:30Z, both on home day 2027-11-07.
  const EDT_130 = at('2027-11-07T05:30:00Z');
  const EST_130 = at('2027-11-07T06:30:00Z');

  test('TZ-04 / F-11.4 two diapers at 1:30 AM EDT and 1:30 AM EST are both on 2027-11-07 and sort by UTC (EDT first)', async () => {
    const h = await openHarness({ now: at('2027-11-07T12:00:00Z'), zone: NY });
    // created in the "wrong" order on purpose
    const later = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: EST_130 });
    h.clock.advance(1000);
    const earlier = await h.entries.create({ kind: 'diaper', details: { type: 'dirty' }, start: EDT_130 });
    const listed = await listDay(h, '2027-11-07');
    expect(listed.map((e) => e.id)).toEqual([earlier.entry.id, later.entry.id]);
    expect(listed.map((e) => e.start)).toEqual([EDT_130, EST_130]);
  });

  test('TZ-04 / F-11.4 both show the same clock face 1:30 AM, told apart by EDT / EST', () => {
    expect(norm(formatClock(EDT_130, NY))).toBe('1:30 AM');
    expect(norm(formatClock(EST_130, NY))).toBe('1:30 AM');
    expect(zoneAbbrev(EDT_130, NY)).toBe('EDT');
    expect(zoneAbbrev(EST_130, NY)).toBe('EST');
  });
});
