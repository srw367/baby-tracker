// #10 / #23 home totals (F-05, S-13, D-11, F-13.2, D-05.2). Pure module src/domain/summary.ts
// (design data-model-and-storage.md 5.2 and 5.3). Written before the code; every number is hand-calculated.
//
// Reference day: 15 Jan 2027 in New York = [2027-01-15T05:00Z, 2027-01-16T05:00Z) (EST, UTC-5), 24 h.
// Entries given to summarizeDay may include ones outside the day and deleted ones; the function filters.
import { describe, expect, test } from 'vitest';
import { summarizeDay, summarizeNight, timeSinceLast } from '../../../src/domain/summary';
import { dayBounds } from '../../../src/time/days';
import { buildBottle, buildBreast, buildDiaper, buildRunningBreast, buildRunningSleep, buildSleep, buildSolids, DAY, feedFromSegments, HOUR, MIN, NOW, NY, S0, seg } from '../../fixtures/builders';

// ISSUE #65 / ADR 0030 (Home stats rework). CONTRACT the engineer implements (pure, in src/domain/summary.ts):
//   summarizeNight(entries: Entry[], now: UtcMs, homeZone: IanaZone): NightSummary | null
//   NightSummary = { label: 'last' | 'tonight'; asleepMs: number; wakeCount: number; longestMs: number;
//                    segments: { start: UtcMs; end: UtcMs; running: boolean }[];   // sorted by start; end = (entry end ?? now)
//                    firstStart: UtcMs; lastEnd: UtcMs | null }                    // lastEnd null while the last sleep runs
//   null when the chosen window holds no live night sleep. Window W(D) = [16:00 D-1, 12:00 D) in homeZone, by START.
//   From 16:00 home time, if any night sleep started in W(tomorrow) it is 'tonight'; otherwise W(today) is 'last'.
//   Deleted entries and naps are ignored.
// summarizeDay (DaySummary) also gains: feedCount now INCLUDES solids; breastCount; bottleCount;
//   solids: { count; lastStart: UtcMs | null }; naps: { count; ms } (naps that START in the day, full length, running to now).

const at = (iso: string): number => Date.parse(iso);
const uid = (n: number): string => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const JAN15 = { start: at('2027-01-15T05:00:00Z'), end: at('2027-01-16T05:00:00Z') };
const sleep = (n: number, startIso: string, endIso: string | null, type: 'nap' | 'night' = 'nap') =>
  endIso === null
    ? buildRunningSleep({ id: uid(n), start: at(startIso), details: { type, rating: null, settleMinutes: null } })
    : buildSleep({ id: uid(n), start: at(startIso), end: at(endIso), details: { type, rating: null, settleMinutes: null } });
const diaper = (n: number, iso: string, type: 'wet' | 'dirty' | 'both') => buildDiaper({ id: uid(n), start: at(iso), details: { type } });
const bottle = (n: number, iso: string, value: number, unit: 'oz' | 'ml') =>
  buildBottle({ id: uid(n), start: at(iso), details: { method: 'bottle', milk: 'formula', amount: { value, unit } } });

test('S-13.0 the fixture day is 24 h from 05:00Z to 05:00Z', () => {
  expect(dayBounds('2027-01-15', NY)).toEqual(JAN15);
  expect(JAN15.end - JAN15.start).toBe(DAY);
});

describe('S-13.1 an empty day', () => {
  test('S-13.1 no entries: every field is zero, the volume is in the user unit', () => {
    expect(summarizeDay([], JAN15, NOW, 'us')).toEqual({
      sleepMs: 0,
      napSleepMs: 0,
      nightSleepMs: 0,
      feedCount: 0,
      breastCount: 0,
      bottleCount: 0,
      solids: { count: 0, lastStart: null },
      naps: { count: 0, ms: 0 },
      bottleVolume: { value: 0, unit: 'oz' },
      breastMs: { left: 0, right: 0 },
      diapers: { total: 0, wet: 0, dirty: 0 },
      outsideMs: 0,
    });
    expect(summarizeDay([], JAN15, NOW, 'metric').bottleVolume).toEqual({ value: 0, unit: 'ml' });
  });
});

describe('S-13.2 sleep minutes clipped to the day', () => {
  test('S-13.2 a nap inside the day counts in full: 10:00-11:30 EST = 90 min, all nap', () => {
    const r = summarizeDay([sleep(1, '2027-01-15T15:00:00Z', '2027-01-15T16:30:00Z')], JAN15, NOW, 'us');
    expect(r.sleepMs).toBe(90 * MIN);
    expect(r.napSleepMs).toBe(90 * MIN);
    expect(r.nightSleepMs).toBe(0);
  });
  test('S-13.2 a night that began the evening before is clipped at midnight: 21:00 (14th) to 06:00 EST counts 00:00-06:00 = 360 min', () => {
    const r = summarizeDay([sleep(1, '2027-01-15T02:00:00Z', '2027-01-15T11:00:00Z', 'night')], JAN15, NOW, 'us');
    expect(r.sleepMs).toBe(360 * MIN);
    expect(r.nightSleepMs).toBe(360 * MIN);
    expect(r.napSleepMs).toBe(0);
  });
  test('S-13.2 a night that ends after the day is clipped at the next midnight: 21:00 EST to 05:00 EST counts 21:00-24:00 = 180 min', () => {
    const r = summarizeDay([sleep(1, '2027-01-16T02:00:00Z', '2027-01-16T10:00:00Z', 'night')], JAN15, at('2027-01-16T12:00:00Z'), 'us');
    expect(r.sleepMs).toBe(180 * MIN);
  });
  test('S-13.2 the same night counts its other part on the next day: 02:00Z-10:00Z is 05:00Z-10:00Z = 300 min on the 16th', () => {
    const next = dayBounds('2027-01-16', NY);
    expect(summarizeDay([sleep(1, '2027-01-16T02:00:00Z', '2027-01-16T10:00:00Z', 'night')], next, at('2027-01-16T12:00:00Z'), 'us').sleepMs).toBe(300 * MIN);
  });
  test('S-13.2 a running sleep counts up to now: started 01:00Z, now 03:00Z = 120 min (night)', () => {
    const r = summarizeDay([buildRunningSleep()], JAN15, NOW, 'us');
    expect(r.sleepMs).toBe(2 * HOUR);
    expect(r.nightSleepMs).toBe(2 * HOUR);
  });
  test('S-13.2 a running sleep grows with now: the same entry at now + 30 min counts 150 min', () => {
    expect(summarizeDay([buildRunningSleep()], JAN15, NOW + 30 * MIN, 'us').sleepMs).toBe(150 * MIN);
  });
  test('S-13.2 a running sleep that began on the previous day, viewed at 03:00Z on the 16th, counts from 05:00Z on the 15th', () => {
    const s = sleep(1, '2027-01-15T00:00:00Z', null, 'night'); // 19:00 EST on the 14th
    expect(summarizeDay([s], JAN15, NOW, 'us').sleepMs).toBe(at('2027-01-16T03:00:00Z') - JAN15.start); // 22 h
  });
  test('S-13.2 a sleep wholly outside the day adds nothing', () => {
    const r = summarizeDay([sleep(1, '2027-01-14T15:00:00Z', '2027-01-14T16:00:00Z'), sleep(2, '2027-01-16T15:00:00Z', '2027-01-16T16:00:00Z')], JAN15, at('2027-01-17T00:00:00Z'), 'us');
    expect(r.sleepMs).toBe(0);
  });
  test('S-13.2 a sleep that ends exactly at the day start adds nothing (half-open day)', () => {
    expect(summarizeDay([sleep(1, '2027-01-15T03:00:00Z', '2027-01-15T05:00:00Z')], JAN15, NOW, 'us').sleepMs).toBe(0);
  });
  test('S-13.2 nap and night add up: 90 nap + 360 night (clipped) + 180 night (clipped) = 630 min, split 90 / 540', () => {
    const r = summarizeDay(
      [
        sleep(1, '2027-01-15T15:00:00Z', '2027-01-15T16:30:00Z', 'nap'),
        sleep(2, '2027-01-15T02:00:00Z', '2027-01-15T11:00:00Z', 'night'),
        sleep(3, '2027-01-16T02:00:00Z', '2027-01-16T10:00:00Z', 'night'),
      ],
      JAN15,
      at('2027-01-16T12:00:00Z'),
      'us',
    );
    expect(r.sleepMs).toBe(630 * MIN);
    expect(r.napSleepMs).toBe(90 * MIN);
    expect(r.nightSleepMs).toBe(540 * MIN);
  });
});

describe('S-13.3 feeds', () => {
  test('S-13.3 feedCount counts bottles and breast feeds that START in the day: 3 feeds', () => {
    const r = summarizeDay([bottle(1, '2027-01-15T14:00:00Z', 4, 'oz'), bottle(2, '2027-01-15T18:00:00Z', 5, 'oz'), buildBreast({ id: uid(3) })], JAN15, NOW, 'us');
    expect(r.feedCount).toBe(3);
  });
  test('S-13.3 a breast feed with two side segments is ONE feed', () => {
    expect(buildBreast().details).toMatchObject({ segments: [{ side: 'left' }, { side: 'right' }] });
    expect(summarizeDay([buildBreast()], JAN15, NOW, 'us').feedCount).toBe(1);
  });
  test('S-13.3 a bottle at 05:00Z exactly is in the day; one at 05:00Z the next day is not (half-open)', () => {
    expect(summarizeDay([bottle(1, '2027-01-15T05:00:00Z', 4, 'oz')], JAN15, NOW, 'us').feedCount).toBe(1);
    expect(summarizeDay([bottle(1, '2027-01-16T05:00:00Z', 4, 'oz')], JAN15, at('2027-01-17T00:00:00Z'), 'us').feedCount).toBe(0);
  });
  test('S-13.3 a feed that started the evening before is not counted on this day (start 04:59:59.999Z)', () => {
    expect(summarizeDay([bottle(1, '2027-01-15T04:59:59.999Z', 4, 'oz')], JAN15, NOW, 'us').feedCount).toBe(0);
  });
  test('S-13.3 breastMs: left 12 min, right 10 min for the design 2.4.1 feed (9:00-9:12 left, 9:15-9:25 right)', () => {
    expect(summarizeDay([buildBreast()], JAN15, NOW, 'us').breastMs).toEqual({ left: 12 * MIN, right: 10 * MIN });
  });
  test('S-13.3 breastMs: an open right segment counts up to now: left 12 min, right from 02:15Z to 03:00Z = 45 min', () => {
    expect(summarizeDay([buildRunningBreast()], JAN15, NOW, 'us').breastMs).toEqual({ left: 12 * MIN, right: 45 * MIN });
  });
  test('S-13.3 breastMs clips each segment to the day: left 04:50Z-05:10Z on the 15th gives 10 min; the feed itself is not counted (it started on the 14th)', () => {
    const f = feedFromSegments([seg('left', at('2027-01-15T04:50:00Z'), at('2027-01-15T05:10:00Z'))], { id: uid(1) });
    const r = summarizeDay([f], JAN15, NOW, 'us');
    expect(r.breastMs).toEqual({ left: 10 * MIN, right: 0 });
    expect(r.feedCount).toBe(0);
  });
  test('S-13.3 a bottle does not add to breastMs', () => {
    expect(summarizeDay([bottle(1, '2027-01-15T14:00:00Z', 4, 'oz')], JAN15, NOW, 'us').breastMs).toEqual({ left: 0, right: 0 });
  });
});

describe('F-13.2 bottle volume in the user unit', () => {
  test('F-13.2 US: 4 oz + 5 oz = 9 oz', () => {
    expect(summarizeDay([bottle(1, '2027-01-15T14:00:00Z', 4, 'oz'), bottle(2, '2027-01-15T18:00:00Z', 5, 'oz')], JAN15, NOW, 'us').bottleVolume).toEqual({ value: 9, unit: 'oz' });
  });
  test('F-13.2 metric: 120 ml + 150 ml = 270 ml', () => {
    expect(summarizeDay([bottle(1, '2027-01-15T14:00:00Z', 120, 'ml'), bottle(2, '2027-01-15T18:00:00Z', 150, 'ml')], JAN15, NOW, 'metric').bottleVolume).toEqual({ value: 270, unit: 'ml' });
  });
  test('F-13.2 US with mixed units: 4 oz + 120 ml (= 4.06 oz; 120 / 29.5735 = 4.0576) = 8.06 oz', () => {
    expect(summarizeDay([bottle(1, '2027-01-15T14:00:00Z', 4, 'oz'), bottle(2, '2027-01-15T18:00:00Z', 120, 'ml')], JAN15, NOW, 'us').bottleVolume).toEqual({ value: 8.06, unit: 'oz' });
  });
  test('F-13.2 metric with mixed units: 4 oz (= 118.29 ml; 4 x 29.5735 = 118.2941) + 120 ml = 238.29 ml', () => {
    expect(summarizeDay([bottle(1, '2027-01-15T14:00:00Z', 4, 'oz'), bottle(2, '2027-01-15T18:00:00Z', 120, 'ml')], JAN15, NOW, 'metric').bottleVolume).toEqual({ value: 238.29, unit: 'ml' });
  });
  test('F-13.2 the sum is a clean 2-decimal number (0.1 oz + 0.2 oz is 0.3, not 0.30000000000000004)', () => {
    expect(summarizeDay([bottle(1, '2027-01-15T14:00:00Z', 0.1, 'oz'), bottle(2, '2027-01-15T18:00:00Z', 0.2, 'oz')], JAN15, NOW, 'us').bottleVolume.value).toBe(0.3);
  });
  test('F-13.2 only bottles that start in the day count: a bottle at 04:00Z on the 15th (the 14th, 23:00 EST) is left out', () => {
    expect(summarizeDay([bottle(1, '2027-01-15T04:00:00Z', 7, 'oz'), bottle(2, '2027-01-15T18:00:00Z', 3, 'oz')], JAN15, NOW, 'us').bottleVolume.value).toBe(3);
  });
  test('F-13.2 breast feeds add no volume', () => {
    expect(summarizeDay([buildBreast()], JAN15, NOW, 'us').bottleVolume).toEqual({ value: 0, unit: 'oz' });
  });
});

describe('S-13.4 diapers', () => {
  test('S-13.4 wet, wet, dirty, both: total 4, wet 3, dirty 2 (both counts in wet and dirty)', () => {
    const r = summarizeDay([diaper(1, '2027-01-15T13:00:00Z', 'wet'), diaper(2, '2027-01-15T14:00:00Z', 'wet'), diaper(3, '2027-01-15T15:00:00Z', 'dirty'), diaper(4, '2027-01-15T16:00:00Z', 'both')], JAN15, NOW, 'us');
    expect(r.diapers).toEqual({ total: 4, wet: 3, dirty: 2 });
  });
  test('S-13.4 one both diaper: total 1, wet 1, dirty 1', () => {
    expect(summarizeDay([diaper(1, '2027-01-15T13:00:00Z', 'both')], JAN15, NOW, 'us').diapers).toEqual({ total: 1, wet: 1, dirty: 1 });
  });
  test('S-13.4 midnight edges: 05:00Z on the 15th is in, 04:59:59.999Z is out, 05:00Z on the 16th is out', () => {
    const r = summarizeDay(
      [diaper(1, '2027-01-15T05:00:00.000Z', 'wet'), diaper(2, '2027-01-15T04:59:59.999Z', 'wet'), diaper(3, '2027-01-16T05:00:00.000Z', 'wet')],
      JAN15,
      at('2027-01-17T00:00:00Z'),
      'us',
    );
    expect(r.diapers).toEqual({ total: 1, wet: 1, dirty: 0 });
  });
});

describe('D-05.2 deleted entries', () => {
  test('D-05.2 a deleted diaper, bottle, nap and breast feed add nothing to any field', () => {
    const gone = [
      { ...diaper(1, '2027-01-15T13:00:00Z', 'both'), deleted: 1 as const },
      { ...bottle(2, '2027-01-15T14:00:00Z', 4, 'oz'), deleted: 1 as const },
      { ...sleep(3, '2027-01-15T15:00:00Z', '2027-01-15T16:30:00Z'), deleted: 1 as const },
      { ...buildBreast({ id: uid(4) }), deleted: 1 as const },
    ];
    expect(summarizeDay(gone, JAN15, NOW, 'us')).toEqual(summarizeDay([], JAN15, NOW, 'us'));
  });
  test('D-05.2 a deleted running sleep does not count', () => {
    expect(summarizeDay([{ ...buildRunningSleep(), deleted: 1 as const }], JAN15, NOW, 'us').sleepMs).toBe(0);
  });
  test('D-05.2 a deleted entry beside a live one: only the live one counts', () => {
    const r = summarizeDay([diaper(1, '2027-01-15T13:00:00Z', 'wet'), { ...diaper(2, '2027-01-15T14:00:00Z', 'dirty'), deleted: 1 as const }], JAN15, NOW, 'us');
    expect(r.diapers).toEqual({ total: 1, wet: 1, dirty: 0 });
  });
});

describe('S-13.5 solids count as feeds but add no volume, breast time, diapers or sleep', () => {
  const base = [bottle(1, '2027-01-15T14:00:00Z', 4, 'oz'), diaper(2, '2027-01-15T15:00:00Z', 'wet'), sleep(3, '2027-01-15T16:00:00Z', '2027-01-15T17:00:00Z')];
  const solids = [
    buildSolids({ id: uid(10), start: at('2027-01-15T18:00:00Z'), details: { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 2, unit: 'oz' }, mixedWith: 'formula' } }),
    buildSolids({ id: uid(11), start: at('2027-01-15T19:00:00Z'), details: { food: 'Pear', liking: null, reaction: 'none', amount: { value: 60, unit: 'ml' }, mixedWith: null } }),
  ];
  test('S-13.5 two solids add 2 to feedCount (1 bottle + 2 solids = 3), solids.count 2, last at 19:00Z; volume, breast, diapers, sleep unchanged', () => {
    const before = summarizeDay(base, JAN15, NOW, 'us');
    const r = summarizeDay([...base, ...solids], JAN15, NOW, 'us');
    expect(r.feedCount).toBe(3);
    expect(r.solids).toEqual({ count: 2, lastStart: at('2027-01-15T19:00:00Z') });
    expect({ ...r, feedCount: 1, solids: before.solids }).toEqual(before);
    expect(summarizeDay([...base, ...solids], JAN15, NOW, 'metric').bottleVolume).toEqual({ value: 118.29, unit: 'ml' });
  });
  test('S-13.5 a solids entry with a scale amount: feedCount 2, bottleVolume stays 4 oz', () => {
    const r = summarizeDay([...base, buildSolids({ id: uid(12), start: at('2027-01-15T18:00:00Z') })], JAN15, NOW, 'us');
    expect(r.feedCount).toBe(2);
    expect(r.bottleVolume).toEqual({ value: 4, unit: 'oz' });
  });
  test('S-13.5 a day with only solids: feedCount 1, solids.count 1, everything else as an empty day', () => {
    const r = summarizeDay([buildSolids({ start: at('2027-01-15T18:00:00Z') })], JAN15, NOW, 'us');
    expect(r).toEqual({ ...summarizeDay([], JAN15, NOW, 'us'), feedCount: 1, solids: { count: 1, lastStart: at('2027-01-15T18:00:00Z') } });
  });
  test('S-13.5 solids outside the day (04:59:59.999Z) and deleted solids are not counted', () => {
    const r = summarizeDay([buildSolids({ id: uid(1), start: at('2027-01-15T04:59:59.999Z') }), { ...buildSolids({ id: uid(2), start: at('2027-01-15T18:00:00Z') }), deleted: 1 as const }], JAN15, NOW, 'us');
    expect(r.feedCount).toBe(0);
    expect(r.solids).toEqual({ count: 0, lastStart: null });
  });
  test('S-13.5 breast and bottle counts: 1 bottle, 1 breast (two segments), 2 solids give bottleCount 1, breastCount 1, feedCount 4', () => {
    const r = summarizeDay([bottle(1, '2027-01-15T14:00:00Z', 4, 'oz'), buildBreast({ id: uid(3) }), ...solids], JAN15, NOW, 'us');
    expect(r).toMatchObject({ bottleCount: 1, breastCount: 1, feedCount: 4 });
  });
});

describe('S-13.10 naps today: those that START in the day, full length', () => {
  test('S-13.10 a 90 min nap and a 150 min nap that crosses midnight (22:00-00:30 EST)  count in full: 2 naps, 240 min; a night, a nap from the day before and a deleted nap are left out', () => {
    const r = summarizeDay(
      [
        sleep(1, '2027-01-15T15:00:00Z', '2027-01-15T16:30:00Z'),
        sleep(2, '2027-01-16T03:00:00Z', '2027-01-16T05:30:00Z'),
        sleep(3, '2027-01-15T03:00:00Z', '2027-01-15T06:00:00Z'), // starts the evening before
        sleep(4, '2027-01-15T18:00:00Z', '2027-01-15T19:00:00Z', 'night'),
        { ...sleep(5, '2027-01-15T20:00:00Z', '2027-01-15T21:00:00Z'), deleted: 1 as const },
      ],
      JAN15,
      at('2027-01-16T06:00:00Z'),
      'us',
    );
    expect(r.naps).toEqual({ count: 2, ms: 240 * MIN });
  });
  test('S-13.10 a running nap counts to now: started 20:00Z, now 22:00Z = 1 nap, 120 min', () => {
    expect(summarizeDay([sleep(1, '2027-01-15T20:00:00Z', null)], JAN15, at('2027-01-15T22:00:00Z'), 'us').naps).toEqual({ count: 1, ms: 120 * MIN });
  });
});

describe('S-13.11 last night window (ADR 0030): night sleeps that START in [16:00 D-1, 12:00 D) home time', () => {
  // Day D = 15 Jan 2027 (EST, UTC-5): window [2027-01-14T21:00Z, 2027-01-15T17:00Z). Now = 15:00 EST.
  const NOW15 = at('2027-01-15T20:00:00Z');
  const night = (n: number, startIso: string, endIso: string | null) => sleep(n, startIso, endIso, 'night');
  const half = (n: number, startIso: string) => night(n, startIso, new Date(at(startIso) + 30 * MIN).toISOString());

  test('S-13.11 no night sleep in the window: null (also with only naps, only deleted ones, or no entries)', () => {
    expect(summarizeNight([], NOW15, NY)).toBeNull();
    expect(summarizeNight([sleep(1, '2027-01-15T05:00:00Z', '2027-01-15T06:00:00Z', 'nap'), { ...night(2, '2027-01-15T01:00:00Z', '2027-01-15T02:00:00Z'), deleted: 1 as const }], NOW15, NY)).toBeNull();
  });
  test('S-13.11 window edges by START: 15:59 EST (20:59Z) out, 16:00 EST (21:00Z) in, 11:59 EST (16:59Z) in, 12:00 EST (17:00Z) out', () => {
    const r = summarizeNight([half(1, '2027-01-14T20:59:00Z'), half(2, '2027-01-14T21:00:00Z'), half(3, '2027-01-15T16:59:00Z'), half(4, '2027-01-15T17:00:00Z')], NOW15, NY)!;
    expect(r.label).toBe('last');
    expect(r.segments.map((x) => x.start)).toEqual([at('2027-01-14T21:00:00Z'), at('2027-01-15T16:59:00Z')]);
    expect(r.asleepMs).toBe(60 * MIN);
    expect(r.wakeCount).toBe(1);
  });
  test('S-13.11 three sleeps 01:00-04:00Z (180), 06:00-09:30Z (210), 10:30-12:20Z (110): asleep 500 min, woke 2, longest 210, first 01:00Z, last end 12:20Z', () => {
    const r = summarizeNight([night(3, '2027-01-15T10:30:00Z', '2027-01-15T12:20:00Z'), night(1, '2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z'), night(2, '2027-01-15T06:00:00Z', '2027-01-15T09:30:00Z'), sleep(4, '2027-01-15T14:00:00Z', '2027-01-15T15:00:00Z', 'nap')], NOW15, NY);
    expect(r).toEqual({
      label: 'last',
      asleepMs: 500 * MIN,
      wakeCount: 2,
      longestMs: 210 * MIN,
      segments: [
        { start: at('2027-01-15T01:00:00Z'), end: at('2027-01-15T04:00:00Z'), running: false },
        { start: at('2027-01-15T06:00:00Z'), end: at('2027-01-15T09:30:00Z'), running: false },
        { start: at('2027-01-15T10:30:00Z'), end: at('2027-01-15T12:20:00Z'), running: false },
      ],
      firstStart: at('2027-01-15T01:00:00Z'),
      lastEnd: at('2027-01-15T12:20:00Z'),
    });
  });
  test('S-13.11 a single sleep: woke 0, longest = asleep', () => {
    const r = summarizeNight([night(1, '2027-01-15T01:00:00Z', '2027-01-15T09:00:00Z')], NOW15, NY)!;
    expect(r).toMatchObject({ wakeCount: 0, asleepMs: 480 * MIN, longestMs: 480 * MIN });
  });
  test('S-13.11 a running night sleep counts to now with lastEnd null: started 13:00Z, now 15:00Z = 120 min', () => {
    const now = at('2027-01-15T15:00:00Z');
    const r = summarizeNight([night(1, '2027-01-15T13:00:00Z', null)], now, NY)!;
    expect(r).toMatchObject({ asleepMs: 120 * MIN, longestMs: 120 * MIN, wakeCount: 0, lastEnd: null, firstStart: at('2027-01-15T13:00:00Z') });
    expect(r.segments).toEqual([{ start: at('2027-01-15T13:00:00Z'), end: now, running: true }]);
  });
  test('S-13.11 tonight: at 19:00 EST (00:00Z on the 16th) a night sleep started 18:30 EST (23:30Z) is "tonight", 30 min, not last night', () => {
    const r = summarizeNight([night(1, '2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z'), night(2, '2027-01-15T23:30:00Z', null)], at('2027-01-16T00:00:00Z'), NY)!;
    expect(r).toMatchObject({ label: 'tonight', asleepMs: 30 * MIN, wakeCount: 0, lastEnd: null });
  });
  test('S-13.11 at 19:00 EST with no sleep yet tonight, Home still shows last night: label last, 180 min', () => {
    const r = summarizeNight([night(1, '2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z')], at('2027-01-16T00:00:00Z'), NY)!;
    expect(r).toMatchObject({ label: 'last', asleepMs: 180 * MIN });
  });
  test('S-13.11 at 15:59 EST (20:59Z), before 16:00 home time, Home shows the current window as last night', () => {
    const r = summarizeNight([night(1, '2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z')], at('2027-01-15T20:59:00Z'), NY)!;
    expect(r.label).toBe('last');
  });
  test.each([
    ['fall back', '2026-11-01', '2026-10-31T20:00:00Z', '2026-11-01T17:00:00Z'],
    ['spring forward', '2026-03-08', '2026-03-07T21:00:00Z', '2026-03-08T16:00:00Z'],
  ])('TZ-04 %s %s: window edges use wall-clock 16:00 and 12:00, so %s is in, one minute earlier out, %s is out, one minute earlier in', (_n, _d, startZ, endZ) => {
    const before = (iso: string) => new Date(at(iso) - MIN).toISOString();
    const now = at(endZ) + 3 * HOUR;
    const r = summarizeNight([half(1, before(startZ)), half(2, startZ), half(3, before(endZ)), half(4, endZ)], now, NY)!;
    expect(r.segments.map((x) => x.start)).toEqual([at(startZ), at(before(endZ))]);
  });
  test('TZ-04 fall back night (Nov 1 2026, 02:00 EDT to 01:00 EST): 20:00 EDT-01:00 EST (00:00Z-06:00Z, 360) + 06:30Z-13:00Z (390) = 750 min of real sleep, not the 690 wall clock', () => {
    const r = summarizeNight([night(1, '2026-11-01T00:00:00Z', '2026-11-01T06:00:00Z'), night(2, '2026-11-01T06:30:00Z', '2026-11-01T13:00:00Z')], at('2026-11-01T18:00:00Z'), NY)!;
    expect(r).toMatchObject({ label: 'last', asleepMs: 750 * MIN, wakeCount: 1, longestMs: 390 * MIN });
  });
  test('TZ-04 spring forward night (Mar 8 2026, 02:00 EST to 03:00 EDT): 20:00 EST (01:00Z) to 06:00Z (300) + 06:30Z-12:00Z (330) = 630 min, not the 690 wall clock', () => {
    const r = summarizeNight([night(1, '2026-03-08T01:00:00Z', '2026-03-08T06:00:00Z'), night(2, '2026-03-08T06:30:00Z', '2026-03-08T12:00:00Z')], at('2026-03-08T18:00:00Z'), NY)!;
    expect(r).toMatchObject({ asleepMs: 630 * MIN, wakeCount: 1, longestMs: 330 * MIN });
  });
  test('TZ-02 / D-11.7 membership uses the UTC start in the HOME zone whatever zone logged it: London 01:00Z in; Tokyo 10:00Z (19:00 JST, 05:00 EST) in; Tokyo 18:00Z (13:00 EST) out', () => {
    const logged = (n: number, startIso: string, zone: string) => ({ ...night(n, startIso, new Date(at(startIso) + HOUR).toISOString()), startZone: zone, endZone: zone });
    const r = summarizeNight([logged(1, '2027-01-15T01:00:00Z', 'Europe/London'), logged(2, '2027-01-15T10:00:00Z', 'Asia/Tokyo'), logged(3, '2027-01-15T18:00:00Z', 'Asia/Tokyo')], NOW15, NY)!;
    expect(r.segments.map((x) => x.start)).toEqual([at('2027-01-15T01:00:00Z'), at('2027-01-15T10:00:00Z')]);
    expect(r.asleepMs).toBe(2 * HOUR);
  });
});

describe('S-13.50 the night starts at 4 PM (PO 2026-12-30, #285, ADR 0030 amendment 2)', () => {
  // Day D = 15 Jan 2027 (EST, UTC-5): W(D) = [14 Jan 21:00Z, 15 Jan 17:00Z). W(D+1) starts 15 Jan 21:00Z.
  const night = (n: number, startIso: string, endIso: string | null) => sleep(n, startIso, endIso, 'night');
  const ten = (n: number, startIso: string) => night(n, startIso, new Date(at(startIso) + 10 * MIN).toISOString());
  const seg = (a: string, b: string, running = false) => ({ start: at(a), end: at(b), running });
  const NOW15 = at('2027-01-15T20:00:00Z'); // 15:00 EST

  test('S-13.50 starts at 15:59 and at noon are out; 16:00, 17:30 and 18:00 are in', () => {
    // EST: 15:59, 16:00, 17:30, 18:00 on the 14th; 12:00 on the 15th.
    const r = summarizeNight(
      [ten(1, '2027-01-14T20:59:00Z'), ten(2, '2027-01-14T21:00:00Z'), ten(3, '2027-01-14T22:30:00Z'), ten(4, '2027-01-14T23:00:00Z'), ten(5, '2027-01-15T17:00:00Z')],
      NOW15,
      NY,
    )!;
    expect(r.segments.map((x) => x.start)).toEqual([at('2027-01-14T21:00:00Z'), at('2027-01-14T22:30:00Z'), at('2027-01-14T23:00:00Z')]);
    expect(r).toMatchObject({ label: 'last', asleepMs: 30 * MIN, wakeCount: 2 });
  });

  test('S-13.50 a night of three sleeps, the first at 16:30: asleep, wake-ups and longest include it; a 17:00 nap does not', () => {
    // 16:30-20:00 EST (210), 21:00-23:00 EST (120), 00:00-03:00 EST (180). Nap 17:00-18:00 EST on the 14th.
    const r = summarizeNight(
      [
        night(1, '2027-01-14T21:30:00Z', '2027-01-15T01:00:00Z'),
        night(2, '2027-01-15T02:00:00Z', '2027-01-15T04:00:00Z'),
        night(3, '2027-01-15T05:00:00Z', '2027-01-15T08:00:00Z'),
        sleep(4, '2027-01-14T22:00:00Z', '2027-01-14T23:00:00Z', 'nap'),
      ],
      NOW15,
      NY,
    )!;
    expect(r).toEqual({
      label: 'last',
      asleepMs: 510 * MIN,
      wakeCount: 2,
      longestMs: 210 * MIN,
      segments: [seg('2027-01-14T21:30:00Z', '2027-01-15T01:00:00Z'), seg('2027-01-15T02:00:00Z', '2027-01-15T04:00:00Z'), seg('2027-01-15T05:00:00Z', '2027-01-15T08:00:00Z')],
      firstStart: at('2027-01-14T21:30:00Z'),
      lastEnd: at('2027-01-15T08:00:00Z'),
    });
  });

  test('S-13.50 a nap at 17:00 today stays in the day naps and never turns the card into "tonight"', () => {
    const entries = [night(1, '2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z'), sleep(2, '2027-01-15T22:00:00Z', '2027-01-15T22:45:00Z', 'nap')];
    const now = at('2027-01-15T23:00:00Z'); // 18:00 EST
    expect(summarizeNight(entries, now, NY)).toMatchObject({ label: 'last', asleepMs: 180 * MIN, wakeCount: 0 });
    expect(summarizeDay(entries, JAN15, now, 'us').naps).toEqual({ count: 1, ms: 45 * MIN });
    // With a night sleep from 16:15 EST the card is tonight's, and the 17:00 nap is still not part of it.
    const tonight = [...entries, night(3, '2027-01-15T21:15:00Z', '2027-01-15T21:45:00Z')];
    expect(summarizeNight(tonight, now, NY)).toMatchObject({ label: 'tonight', asleepMs: 30 * MIN, wakeCount: 0, lastEnd: at('2027-01-15T21:45:00Z') });
    expect(summarizeDay(tonight, JAN15, now, 'us').naps).toEqual({ count: 1, ms: 45 * MIN });
  });

  const lastNight = () => night(1, '2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z');

  test('S-13.51 "tonight" from 16:00: a night sleep started at 16:00 EST, now 16:00 and 16:10', () => {
    const entries = [lastNight(), night(2, '2027-01-15T21:00:00Z', null)];
    expect(summarizeNight(entries, at('2027-01-15T21:00:00Z'), NY)).toMatchObject({ label: 'tonight', asleepMs: 0, lastEnd: null });
    expect(summarizeNight(entries, at('2027-01-15T21:10:00Z'), NY)).toMatchObject({ label: 'tonight', asleepMs: 10 * MIN, wakeCount: 0, firstStart: at('2027-01-15T21:00:00Z') });
  });

  test('S-13.51 after 16:00 with no night sleep since 16:00 it stays last night: one started at 15:59 does not count', () => {
    const entries = [lastNight(), night(2, '2027-01-15T20:59:00Z', '2027-01-15T21:30:00Z')];
    expect(summarizeNight(entries, at('2027-01-15T22:00:00Z'), NY)).toMatchObject({ label: 'last', asleepMs: 180 * MIN, wakeCount: 0 });
  });

  test.each([
    // Home zone NY. 16:00 on the change day itself: EST (21:00Z) in November, EDT (20:00Z) in March.
    ['fall back', '2026-11-01', '2026-11-01T06:00:00Z', '2026-11-01T21:00:00Z'],
    ['spring forward', '2026-03-08', '2026-03-08T06:00:00Z', '2026-03-08T20:00:00Z'],
  ])('TZ-04 S-13.52 %s %s: "tonight" starts at wall-clock 16:00 on the change day', (_n, _d, lastStart, fourPm) => {
    const iso = (t: number) => new Date(t).toISOString();
    const last = night(1, lastStart, iso(at(lastStart) + HOUR));
    const early = night(2, iso(at(fourPm) - MIN), iso(at(fourPm)));
    const now = at(fourPm) + 30 * MIN;
    expect(summarizeNight([last, early], now, NY)).toMatchObject({ label: 'last', asleepMs: HOUR });
    expect(summarizeNight([last, early, night(3, iso(at(fourPm)), null)], now, NY)).toMatchObject({ label: 'tonight', asleepMs: 30 * MIN, firstStart: at(fourPm) });
  });

  test('D-11 S-13.53 home zone Asia/Kolkata (UTC+5:30): the window and "tonight" use 16:00 there (10:30Z)', () => {
    const IST = 'Asia/Kolkata';
    const past = [ten(1, '2027-01-14T10:29:00Z'), ten(2, '2027-01-14T10:30:00Z')];
    const now = at('2027-01-15T09:30:00Z'); // 15:00 IST on the 15th
    expect(summarizeNight(past, now, IST)!.segments.map((x) => x.start)).toEqual([at('2027-01-14T10:30:00Z')]);
    const running = night(3, '2027-01-15T10:30:00Z', null);
    expect(summarizeNight([...past, running], at('2027-01-15T11:00:00Z'), IST)).toMatchObject({ label: 'tonight', asleepMs: 30 * MIN, firstStart: at('2027-01-15T10:30:00Z') });
  });
});

describe('S-13.13 last night merges overlapping night sleeps (ADR 0030 amendment 1, #84)', () => {
  // 15 Jan 2027 EST (UTC-5), now 15:00 EST. Window [2027-01-14T21:00Z, 2027-01-15T17:00Z).
  const NOW15 = at('2027-01-15T20:00:00Z');
  const night = (n: number, startIso: string, endIso: string | null) => sleep(n, startIso, endIso, 'night');
  const seg = (a: string, b: string, running = false) => ({ start: at(a), end: at(b), running });
  // PO shape in America/New_York: 19:26-23:16 (00:26Z-04:16Z), 22:00-01:00 (03:00Z-06:00Z), 01:30-04:52 (06:30Z-09:52Z).
  const po = () => [
    night(1, '2027-01-15T00:26:00Z', '2027-01-15T04:16:00Z'),
    night(2, '2027-01-15T03:00:00Z', '2027-01-15T06:00:00Z'),
    night(3, '2027-01-15T06:30:00Z', '2027-01-15T09:52:00Z'),
  ];
  const poExpected = {
    label: 'last',
    asleepMs: 536 * MIN, // 00:26-06:00 = 334 + 06:30-09:52 = 202; the old sum was 230 + 180 + 202 = 612
    wakeCount: 1,
    longestMs: 334 * MIN,
    segments: [seg('2027-01-15T00:26:00Z', '2027-01-15T06:00:00Z'), seg('2027-01-15T06:30:00Z', '2027-01-15T09:52:00Z')],
    firstStart: at('2027-01-15T00:26:00Z'),
    lastEnd: at('2027-01-15T09:52:00Z'),
  };

  test('S-13.13 PO case: two overlapping night sleeps plus one later = 536 min asleep (<= 566 min span), woke 1, longest 334, two merged segments', () => {
    const r = summarizeNight(po(), NOW15, NY)!;
    expect(r).toEqual(poExpected);
    expect(r.asleepMs).toBeLessThanOrEqual(r.lastEnd! - r.firstStart);
  });
  test('S-13.13 input order does not matter: the PO case reversed gives the same summary', () => {
    expect(summarizeNight(po().reverse(), NOW15, NY)).toEqual(poExpected);
    const [a, b, c] = po();
    expect(summarizeNight([b!, c!, a!], NOW15, NY)).toEqual(poExpected);
  });
  test('S-13.13 an exact duplicate and a sleep fully inside another count once: 01:00-05:00Z twice plus 02:00-03:00Z = 240 min, woke 0, one segment', () => {
    const r = summarizeNight([night(1, '2027-01-15T01:00:00Z', '2027-01-15T05:00:00Z'), night(2, '2027-01-15T01:00:00Z', '2027-01-15T05:00:00Z'), night(3, '2027-01-15T02:00:00Z', '2027-01-15T03:00:00Z')], NOW15, NY)!;
    expect(r).toMatchObject({ asleepMs: 240 * MIN, wakeCount: 0, longestMs: 240 * MIN, firstStart: at('2027-01-15T01:00:00Z'), lastEnd: at('2027-01-15T05:00:00Z') });
    expect(r.segments).toEqual([seg('2027-01-15T01:00:00Z', '2027-01-15T05:00:00Z')]);
  });
  test('S-13.13 touching sleeps merge: 01:00-04:00Z then 04:00-07:00Z = 360 min, woke 0, longest 360, one segment', () => {
    const r = summarizeNight([night(1, '2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z'), night(2, '2027-01-15T04:00:00Z', '2027-01-15T07:00:00Z')], NOW15, NY)!;
    expect(r).toMatchObject({ asleepMs: 360 * MIN, wakeCount: 0, longestMs: 360 * MIN });
    expect(r.segments).toEqual([seg('2027-01-15T01:00:00Z', '2027-01-15T07:00:00Z')]);
  });
  test('S-13.13 a running sleep overlapping a stopped one merges up to now: 12:00-14:00Z and running from 13:00Z, now 15:00Z = 180 min, woke 0, lastEnd null', () => {
    const now = at('2027-01-15T15:00:00Z');
    const r = summarizeNight([night(1, '2027-01-15T12:00:00Z', '2027-01-15T14:00:00Z'), night(2, '2027-01-15T13:00:00Z', null)], now, NY)!;
    expect(r).toMatchObject({ asleepMs: 180 * MIN, wakeCount: 0, longestMs: 180 * MIN, lastEnd: null, firstStart: at('2027-01-15T12:00:00Z') });
    expect(r.segments).toEqual([{ start: at('2027-01-15T12:00:00Z'), end: now, running: true }]);
  });
  test('S-13.13 sleeps with real gaps are unchanged: 01:00-04:00Z (180) and 05:00-06:30Z (90) = 270 min, woke 1, longest 180, two segments', () => {
    const r = summarizeNight([night(1, '2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z'), night(2, '2027-01-15T05:00:00Z', '2027-01-15T06:30:00Z')], NOW15, NY)!;
    expect(r).toMatchObject({ asleepMs: 270 * MIN, wakeCount: 1, longestMs: 180 * MIN });
    expect(r.segments).toEqual([seg('2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z'), seg('2027-01-15T05:00:00Z', '2027-01-15T06:30:00Z')]);
  });
});

describe('TZ-04 daylight saving days (D-10, D-11)', () => {
  test('TZ-04 spring forward, NY 14 Mar 2027 is 23 h [05:00Z, 04:00Z next day): a night from 19:00 EST (00:00Z) to 08:00 EDT (12:00Z) counts 05:00Z-12:00Z = 420 min, not 8 h of wall clock', () => {
    const day = dayBounds('2027-03-14', NY);
    expect(day).toEqual({ start: at('2027-03-14T05:00:00Z'), end: at('2027-03-15T04:00:00Z') });
    const r = summarizeDay([sleep(1, '2027-03-14T00:00:00Z', '2027-03-14T12:00:00Z', 'night')], day, at('2027-03-15T00:00:00Z'), 'us');
    expect(r.sleepMs).toBe(420 * MIN);
  });
  test('TZ-04 fall back, NY 7 Nov 2027 is 25 h [04:00Z, 05:00Z next day): a night 04:00Z-12:00Z (00:00 EDT to 07:00 EST) counts 8 h of real time', () => {
    const day = dayBounds('2027-11-07', NY);
    expect(day).toEqual({ start: at('2027-11-07T04:00:00Z'), end: at('2027-11-08T05:00:00Z') });
    expect(summarizeDay([sleep(1, '2027-11-07T04:00:00Z', '2027-11-07T12:00:00Z', 'night')], day, at('2027-11-08T00:00:00Z'), 'us').sleepMs).toBe(480 * MIN);
  });
  test('TZ-04 fall back: a running sleep since 22:00Z on the 6th, now 04:00Z on the 8th, counts the whole 25 h day minus the last hour = 24 h', () => {
    const day = dayBounds('2027-11-07', NY);
    expect(summarizeDay([sleep(1, '2027-11-06T22:00:00Z', null, 'night')], day, at('2027-11-08T04:00:00Z'), 'us').sleepMs).toBe(24 * HOUR);
  });
  test('TZ-04 fall back: diapers at 05:30Z and 06:30Z are both 1:30 AM on the wall clock (EDT then EST) and both count, 2 diapers', () => {
    const day = dayBounds('2027-11-07', NY);
    const r = summarizeDay([diaper(1, '2027-11-07T05:30:00Z', 'wet'), diaper(2, '2027-11-07T06:30:00Z', 'wet')], day, at('2027-11-08T00:00:00Z'), 'us');
    expect(r.diapers.total).toBe(2);
  });
});

describe('F-05.5 timeSinceLast', () => {
  test('F-05.5 no entry of the kind: null', () => {
    expect(timeSinceLast(undefined, NOW)).toBeNull();
  });
  test('F-05.5 bottle: since its start, 9:00 PM to 10:00 PM = 60 min', () => {
    expect(timeSinceLast(buildBottle({ start: S0 }), NOW)).toEqual({ state: 'ago', since: S0, ms: HOUR });
  });
  test('F-05.5 a stopped breast feed measures from the START of its first segment (9:00 PM), not from its end (9:25 PM)', () => {
    expect(timeSinceLast(buildBreast(), NOW)).toEqual({ state: 'ago', since: S0, ms: HOUR });
  });
  test('F-05.5 a running breast feed is running since its start; a side switch does not move it', () => {
    expect(timeSinceLast(buildRunningBreast(), NOW)).toEqual({ state: 'running', since: S0 });
  });
  test('F-05.5 diaper: since its start, 9:50 PM to 10:00 PM = 10 min', () => {
    expect(timeSinceLast(buildDiaper({ start: NOW - 10 * MIN }), NOW)).toEqual({ state: 'ago', since: NOW - 10 * MIN, ms: 10 * MIN });
  });
  test('F-05.5 a stopped sleep measures from its END (time awake): 7-9 PM sleep, now 10 PM = 60 min', () => {
    expect(timeSinceLast(buildSleep(), NOW)).toEqual({ state: 'ago', since: S0, ms: HOUR });
  });
  test('F-05.5 a running sleep is running since its start', () => {
    expect(timeSinceLast(buildRunningSleep(), NOW)).toEqual({ state: 'running', since: NOW - 2 * HOUR });
  });
  test('F-05.5 the value grows with now: the same diaper 25 h later is 90,000,000 ms ago', () => {
    const d = buildDiaper({ start: NOW - 10 * MIN });
    expect(timeSinceLast(d, NOW + 25 * HOUR - 0)).toEqual({ state: 'ago', since: NOW - 10 * MIN, ms: 25 * HOUR + 10 * MIN });
  });
  test('F-05.5 DST: an 11:00 PM EST diaper (04:00Z on 14 Mar 2027) and now 08:00 EDT (12:00Z) are 8 h of real time apart, not 9 h', () => {
    const d = buildDiaper({ start: at('2027-03-14T04:00:00Z') });
    expect(timeSinceLast(d, at('2027-03-14T12:00:00Z'))).toMatchObject({ state: 'ago', ms: 8 * HOUR });
  });
});
