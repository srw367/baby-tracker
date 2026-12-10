// #10 / #23 home totals (F-05, S-13, D-11, F-13.2, D-05.2). Pure module src/domain/summary.ts
// (design data-model-and-storage.md 5.2 and 5.3). Written before the code; every number is hand-calculated.
//
// Reference day: 15 Jan 2027 in New York = [2027-01-15T05:00Z, 2027-01-16T05:00Z) (EST, UTC-5), 24 h.
// Entries given to summarizeDay may include ones outside the day and deleted ones; the function filters.
import { describe, expect, test } from 'vitest';
import { summarizeDay, timeSinceLast } from '../../../src/domain/summary';
import { dayBounds } from '../../../src/time/days';
import { buildBottle, buildBreast, buildDiaper, buildRunningBreast, buildRunningSleep, buildSleep, buildSolids, DAY, feedFromSegments, HOUR, MIN, NOW, NY, S0, seg } from '../../fixtures/builders';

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
      bottleVolume: { value: 0, unit: 'oz' },
      breastMs: { left: 0, right: 0 },
      diapers: { total: 0, wet: 0, dirty: 0 },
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

describe('S-13.5 solids are ignored by every field', () => {
  const base = [bottle(1, '2027-01-15T14:00:00Z', 4, 'oz'), diaper(2, '2027-01-15T15:00:00Z', 'wet'), sleep(3, '2027-01-15T16:00:00Z', '2027-01-15T17:00:00Z')];
  test('S-13.5 adding solids with a volume amount in oz and one in ml changes no field', () => {
    const solids = [
      buildSolids({ id: uid(10), start: at('2027-01-15T18:00:00Z'), details: { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 2, unit: 'oz' }, mixedWith: 'formula' } }),
      buildSolids({ id: uid(11), start: at('2027-01-15T19:00:00Z'), details: { food: 'Pear', liking: null, reaction: 'none', amount: { value: 60, unit: 'ml' }, mixedWith: null } }),
    ];
    expect(summarizeDay([...base, ...solids], JAN15, NOW, 'us')).toEqual(summarizeDay(base, JAN15, NOW, 'us'));
    expect(summarizeDay([...base, ...solids], JAN15, NOW, 'metric')).toEqual(summarizeDay(base, JAN15, NOW, 'metric'));
  });
  test('S-13.5 a solids entry with a scale amount: feedCount stays 1 and bottleVolume stays 4 oz', () => {
    const r = summarizeDay([...base, buildSolids({ id: uid(12), start: at('2027-01-15T18:00:00Z') })], JAN15, NOW, 'us');
    expect(r.feedCount).toBe(1);
    expect(r.bottleVolume).toEqual({ value: 4, unit: 'oz' });
  });
  test('S-13.5 a day with only solids is an empty day', () => {
    expect(summarizeDay([buildSolids({ start: at('2027-01-15T18:00:00Z') })], JAN15, NOW, 'us')).toEqual(summarizeDay([], JAN15, NOW, 'us'));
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
