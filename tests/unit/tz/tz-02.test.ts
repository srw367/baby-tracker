// TZ-02 (docs/vv-plan.md): travel during a timer. Start a sleep timer on Eastern,
// switch the phone to Central mid-sleep, stop after 2 h. Expected: duration 2 h;
// start and end shown correctly in their own zones. Design 3.3 (worked example),
// requirement D-10 (UTC + zone per endpoint, durations from UTC), D-11 (home zone
// display, own local time when offsets differ), F-11 (listByDay data side).
//
// Through the repository with a fake clock and a fake phone zone. The storage-level
// facts (stored zones) are also in tests/unit/repo/timers.test.ts; this file adds
// duration, display and day placement.
//
// Hand-calculated instants (home zone America/New_York, EST = UTC-5; Chicago CST = UTC-6):
//   2027-01-15T02:00Z = 9:00 PM EST on 14 Jan = 8:00 PM CST on 14 Jan
//   2027-01-15T03:00Z = 10:00 PM EST          = 9:00 PM CST
//   2027-01-15T04:00Z = 11:00 PM EST          = 10:00 PM CST
import { describe, expect, test } from 'vitest';
import { durationMs, sideMs } from '../../../src/domain/time-rules';
import type { FeedEntry } from '../../../src/domain/types';
import { dayKeyOf, splitByDay } from '../../../src/time/days';
import { formatClock, needsLocalTime, zoneAbbrev } from '../../../src/time/format';
import { CHI, HOUR, MIN, NY } from '../../fixtures/builders';
import { listDay, openHarness } from '../../fixtures/harness';

const at = (iso: string): number => Date.parse(iso);
const norm = (s: string): string => s.replace(/[\u202f\u00a0]/g, ' ');
const night = { type: 'night' as const, rating: null, settleMinutes: null };

const T_START = at('2027-01-15T02:00:00Z');
const T_MID = at('2027-01-15T03:00:00Z');
const T_STOP = at('2027-01-15T04:00:00Z');

describe('TZ-02 / D-10.1 sleep timer started in New York, phone moves to Chicago, stopped after 2 h', () => {
  async function run() {
    const h = await openHarness({ now: T_START, zone: NY });
    // Step 1: 02:00Z, New York.
    const started = await h.entries.startSleep(night);
    // Step 2: 03:00Z, the phone switches to Chicago. Nothing is written.
    h.clock.set(T_MID);
    h.zone.current = CHI;
    // Step 3: 04:00Z, still Chicago.
    h.clock.set(T_STOP);
    const stopped = await h.entries.stopTimer(started.entry.id);
    return { h, id: started.entry.id, started, stopped };
  }

  test('TZ-02 / D-10 step 1: the started timer stores 02:00Z with startZone New York and is running', async () => {
    const h = await openHarness({ now: T_START, zone: NY });
    const { entry } = await h.entries.startSleep(night);
    expect(entry).toMatchObject({ start: T_START, startZone: NY, end: null, endZone: null, running: 1 });
  });

  test('TZ-02 / D-10 step 2: after the zone change (nothing written) the entry is unchanged and the elapsed time is exactly 1 h', async () => {
    const h = await openHarness({ now: T_START, zone: NY });
    const { entry } = await h.entries.startSleep(night);
    h.clock.set(T_MID);
    h.zone.current = CHI;
    const again = await h.entries.get(entry.id);
    expect(again).toEqual(entry);
    expect((await h.db.entries.get(entry.id))?.localSeq).toBe(1); // no write happened
    expect(durationMs(again!, h.clock.t)).toBe(HOUR); // 03:00Z - 02:00Z
  });

  test('TZ-02 / D-10 step 3: stopping in Chicago stores end 04:00Z with endZone Chicago and keeps startZone New York', async () => {
    const { stopped } = await run();
    expect(stopped.entry).toMatchObject({
      start: T_START,
      startZone: NY,
      end: T_STOP,
      endZone: CHI,
      running: 0,
    });
  });

  test('TZ-02 / D-10 the duration is exactly 2 h (7,200,000 ms), whatever the zones', async () => {
    const { h, id } = await run();
    const e = (await h.entries.get(id))!;
    expect(durationMs(e, h.clock.t)).toBe(7_200_000);
    // clock changes after the stop do not move a stopped entry's duration
    expect(durationMs(e, h.clock.t + 10 * HOUR)).toBe(7_200_000);
  });

  test.each([
    ['America/Chicago (-1 h)', 'America/Chicago'],
    ['America/Los_Angeles (-3 h)', 'America/Los_Angeles'],
    ['Asia/Kolkata (+10.5 h)', 'Asia/Kolkata'],
    ['Pacific/Kiritimati (+19 h, across the date line)', 'Pacific/Kiritimati'],
    ['UTC', 'UTC'],
    ['America/New_York (no change)', 'America/New_York'],
  ])('TZ-02 / D-10 the duration is exactly 2 h when the phone stops in %s', async (_label, zone) => {
    const h = await openHarness({ now: T_START, zone: NY });
    const { entry } = await h.entries.startSleep(night);
    h.clock.set(T_STOP);
    h.zone.current = zone;
    const { entry: stopped } = await h.entries.stopTimer(entry.id);
    expect(stopped.endZone).toBe(zone);
    expect(durationMs(stopped, h.clock.t)).toBe(2 * HOUR);
  });

  test('TZ-02 / D-10 start and end are shown in their own zones: 9:00 PM EST and 10:00 PM CST', async () => {
    const { stopped } = await run();
    const e = stopped.entry;
    expect(norm(formatClock(e.start, e.startZone))).toBe('9:00 PM'); // 02:00Z - 5 h
    expect(norm(formatClock(e.end!, e.endZone!))).toBe('10:00 PM'); // 04:00Z - 6 h
    expect(zoneAbbrev(e.start, e.startZone)).toBe('EST');
    expect(zoneAbbrev(e.end!, e.endZone!)).toBe('CST');
  });

  test('TZ-02 / D-10 / D-11 on the home (Eastern) timeline: 9:00 PM to 11:00 PM; only the end also shows its local time (10:00 PM CST)', async () => {
    const { h, stopped } = await run();
    const e = stopped.entry;
    const home = await h.settings.getHomeZone();
    expect(home).toBe(NY);
    expect(norm(formatClock(e.start, home))).toBe('9:00 PM');
    expect(norm(formatClock(e.end!, home))).toBe('11:00 PM'); // 04:00Z - 5 h
    expect(needsLocalTime(e.start, e.startZone, home)).toBe(false); // -300 vs -300
    expect(needsLocalTime(e.end!, e.endZone!, home)).toBe(true); // -360 vs -300
  });

  test('TZ-02 / D-10 / F-11 the entry is on home day 2027-01-14 and listByDay(2027-01-14) has it; listByDay(2027-01-15) does not', async () => {
    const { h, id } = await run();
    expect(dayKeyOf(T_START, NY)).toBe('2027-01-14');
    expect((await listDay(h, '2027-01-14')).map((e) => e.id)).toEqual([id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });

  test('TZ-02 / D-10 / D-07 the zone change and the elapsed time survive an app restart between start and stop', async () => {
    const h0 = await openHarness({ now: T_START, zone: NY });
    const { entry } = await h0.entries.startSleep(night);
    h0.clock.set(T_MID);
    h0.zone.current = CHI;
    const h = await h0.reopen();
    h.clock.set(T_STOP);
    const { entry: stopped } = await h.entries.stopTimer(entry.id);
    expect(stopped).toMatchObject({ start: T_START, startZone: NY, end: T_STOP, endZone: CHI });
    expect(durationMs(stopped, h.clock.t)).toBe(2 * HOUR);
  });
});

describe('TZ-02 / D-10 variant across home midnight (design 3.3)', () => {
  // 2027-01-15T04:30Z = 11:30 PM EST on 14 Jan. Stop 2027-01-15T06:30Z = 1:30 AM EST = 12:30 AM CST on 15 Jan.
  const START = at('2027-01-15T04:30:00Z');
  const STOP = at('2027-01-15T06:30:00Z');

  async function run() {
    const h = await openHarness({ now: START, zone: NY });
    const { entry } = await h.entries.startSleep(night);
    h.zone.current = CHI;
    h.clock.set(STOP);
    const { entry: stopped } = await h.entries.stopTimer(entry.id);
    return { h, stopped };
  }

  test('TZ-02 / D-10 midnight variant: duration is 2 h', async () => {
    const { h, stopped } = await run();
    expect(durationMs(stopped, h.clock.t)).toBe(2 * HOUR);
  });

  test('TZ-02 / D-10 midnight variant: splitByDay gives 30 min on 2027-01-14 and 90 min on 2027-01-15', async () => {
    const { stopped } = await run();
    const parts = splitByDay({ start: stopped.start, end: stopped.end! }, NY);
    expect(parts.map((p) => [p.day, p.end - p.start])).toEqual([
      ['2027-01-14', 30 * MIN], // 04:30Z -> 05:00Z
      ['2027-01-15', 90 * MIN], // 05:00Z -> 06:30Z
    ]);
  });

  test('TZ-02 / D-10 midnight variant: the entry is listed on both home days', async () => {
    const { h, stopped } = await run();
    expect((await listDay(h, '2027-01-14')).map((e) => e.id)).toEqual([stopped.id]);
    expect((await listDay(h, '2027-01-15')).map((e) => e.id)).toEqual([stopped.id]);
    expect(await listDay(h, '2027-01-13')).toEqual([]);
    expect(await listDay(h, '2027-01-16')).toEqual([]);
  });

  test('TZ-02 / D-10 midnight variant: start shows 11:30 PM EST, end shows 12:30 AM CST in its own zone and 1:30 AM on the Eastern timeline', async () => {
    const { stopped } = await run();
    expect(norm(formatClock(stopped.start, stopped.startZone))).toBe('11:30 PM');
    expect(norm(formatClock(stopped.end!, stopped.endZone!))).toBe('12:30 AM');
    expect(norm(formatClock(stopped.end!, NY))).toBe('1:30 AM');
  });
});

describe('TZ-02 / D-10 breast-feed variant: switch sides after the phone moves to Chicago (design 3.3, ADR 0011)', () => {
  // startBreastFeed('left') at 02:00Z in New York; phone moves to Chicago; switchSide at 02:10Z; stopTimer at 02:25Z.
  //   left  02:00Z-02:10Z  startZone New York, endZone Chicago
  //   right 02:10Z-02:25Z  startZone Chicago,  endZone Chicago
  const S = at('2027-01-15T02:00:00Z');
  const SWITCH = at('2027-01-15T02:10:00Z');
  const END = at('2027-01-15T02:25:00Z');

  async function run() {
    const h = await openHarness({ now: S, zone: NY });
    const { entry } = await h.entries.startBreastFeed('left');
    h.zone.current = CHI;
    h.clock.set(SWITCH);
    await h.entries.switchSide(entry.id);
    h.clock.set(END);
    const { entry: stopped } = await h.entries.stopTimer(entry.id);
    return { h, stopped: stopped as FeedEntry };
  }

  test('TZ-02 / D-10 breast variant: segment zones are New York -> Chicago for left and Chicago for right; entry zones New York and Chicago', async () => {
    const { stopped } = await run();
    expect(stopped.details).toMatchObject({
      method: 'breast',
      segments: [
        { side: 'left', start: S, startZone: NY, end: SWITCH, endZone: CHI },
        { side: 'right', start: SWITCH, startZone: CHI, end: END, endZone: CHI },
      ],
    });
    expect(stopped).toMatchObject({ start: S, startZone: NY, end: END, endZone: CHI, running: 0 });
  });

  test('TZ-02 / D-10 breast variant: left 10 min, right 15 min, whole feed 25 min', async () => {
    const { h, stopped } = await run();
    expect(sideMs(stopped, 'left', h.clock.t)).toBe(10 * MIN);
    expect(sideMs(stopped, 'right', h.clock.t)).toBe(15 * MIN);
    expect(durationMs(stopped, h.clock.t)).toBe(25 * MIN);
  });

  test('TZ-02 / D-10 breast variant: each segment endpoint is shown in its own zone', async () => {
    const { stopped } = await run();
    if (stopped.details.method !== 'breast') throw new Error('expected a breast feed');
    const [left, right] = stopped.details.segments;
    // 02:00Z = 9:00 PM EST; 02:10Z = 8:10 PM CST (and 9:10 PM EST); 02:25Z = 8:25 PM CST
    expect(norm(formatClock(left!.start, left!.startZone))).toBe('9:00 PM');
    expect(norm(formatClock(left!.end!, left!.endZone!))).toBe('8:10 PM');
    expect(norm(formatClock(right!.start, right!.startZone))).toBe('8:10 PM');
    expect(norm(formatClock(right!.end!, right!.endZone!))).toBe('8:25 PM');
    expect(norm(formatClock(right!.end!, NY))).toBe('9:25 PM');
  });

  test('TZ-02 / D-10 breast variant: the feed is one entry, on home day 2027-01-14 only', async () => {
    const { h, stopped } = await run();
    expect((await listDay(h, '2027-01-14')).map((e) => e.id)).toEqual([stopped.id]);
    expect(await listDay(h, '2027-01-15')).toEqual([]);
  });
});

describe('TZ-02 / D-10 point variant: a diaper logged in Chicago at 11:30 PM CST (design 3.3)', () => {
  // 2027-01-15T05:30Z = 11:30 PM CST on 14 Jan = 12:30 AM EST on 15 Jan.
  const T = at('2027-01-15T05:30:00Z');

  test('TZ-02 / D-10 point variant: it belongs to home day 2027-01-15, shows 12:30 AM on the Eastern timeline and 11:30 PM CST as its local time', async () => {
    const h = await openHarness({ now: T, zone: CHI });
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    expect(entry).toMatchObject({ start: T, startZone: CHI, end: null, endZone: null });
    expect(dayKeyOf(entry.start, NY)).toBe('2027-01-15');
    expect(norm(formatClock(entry.start, NY))).toBe('12:30 AM');
    expect(norm(formatClock(entry.start, entry.startZone))).toBe('11:30 PM');
    expect(zoneAbbrev(entry.start, entry.startZone)).toBe('CST');
    expect(needsLocalTime(entry.start, entry.startZone, NY)).toBe(true);
  });

  test('TZ-02 / D-10 point variant: listByDay(2027-01-15) has it and listByDay(2027-01-14) does not', async () => {
    const h = await openHarness({ now: T, zone: CHI });
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    expect((await listDay(h, '2027-01-15')).map((e) => e.id)).toEqual([entry.id]);
    expect(await listDay(h, '2027-01-14')).toEqual([]);
  });
});
