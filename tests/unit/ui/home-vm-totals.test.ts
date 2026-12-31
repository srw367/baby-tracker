// #10 / #23 Home view model: time since last, today's totals and the home-zone day (F-05, S-13, D-11).
//
// DESIGN CALL (the design gives summarizeDay and timeSinceLast, not buildHomeVm's input): buildHomeVm takes
//   { now, homeZone, unit, running, dayEntries, latest: { feed?, solids?, sleep?, diaper? } }
// and returns { dayKey, quick, timers, since: { feed, sleep, diaper }, totals }.
//   homeZone replaces the old `zone` key (the Home screen reads it from settings.getHomeZone, not the phone: #23).
//   dayEntries = listByDay(dayKey) for that home day; latest = latestByKind per kind.
//   since.<kind> = timeSinceLast(latest.<kind>, now), except since.feed, which uses the newer of latest.feed and latest.solids
//   (a running feed wins: ADR 0085); totals = summarizeDay(dayEntries, dayBounds(dayKey, homeZone), now, unit).
// Run under another host zone with: npm run test:tz -- Asia/Kolkata tests/unit/ui/home-vm-totals.test.ts
import { describe, expect, test } from 'vitest';
import { buildHomeVm, breastText, sinceText, sleepText } from '../../../src/ui/view/home-vm';
import { openHarness } from '../../fixtures/harness';
import { buildBottle, buildDiaper, buildRunningBreast, buildSleep, buildSolids, HOUR, MIN, NOW, NY, S0 } from '../../fixtures/builders';

const at = (iso: string): number => Date.parse(iso);
const input = (over: Record<string, unknown> = {}) => ({ now: NOW, homeZone: NY, unit: 'us' as const, running: [], dayEntries: [], latest: {}, ...over });

describe('F-05.6 time since last on the home view model', () => {
  test('F-05.6 nothing logged yet: each of feed, sleep and diaper is null', () => {
    expect(buildHomeVm(input() as never).since).toEqual({ feed: null, sleep: null, diaper: null });
  });
  test('F-05.6 fixture: bottle 9:00 PM, diaper 9:50 PM, sleep ended 9:00 PM, now 10:00 PM gives 60, 10 and 60 min', () => {
    const vm = buildHomeVm(input({ latest: { feed: buildBottle({ start: S0 }), diaper: buildDiaper({ start: NOW - 10 * MIN }), sleep: buildSleep() } }) as never);
    expect(vm.since.feed).toEqual({ state: 'ago', since: S0, ms: HOUR });
    expect(vm.since.diaper).toEqual({ state: 'ago', since: NOW - 10 * MIN, ms: 10 * MIN });
    expect(vm.since.sleep).toEqual({ state: 'ago', since: S0, ms: HOUR });
  });
  test('F-05.6 a running sleep is state running', () => {
    const running = { ...buildSleep(), end: null, endZone: null, running: 1 as const };
    expect(buildHomeVm(input({ running: [running], latest: { sleep: running } }) as never).since.sleep).toMatchObject({ state: 'running', since: running.start });
  });
});

describe('F-05.20 Last feed on the home view model counts solids (ADR 0085)', () => {
  const solids = buildSolids({ id: '22222222-2222-4222-8222-222222222222', start: NOW - 20 * MIN });
  test('F-05.20 view model: solids 20 min ago after a bottle 1 h ago give 20 min', () => {
    const vm = buildHomeVm(input({ latest: { feed: buildBottle({ start: S0 }), solids } }) as never);
    expect(vm.since.feed).toEqual({ state: 'ago', since: NOW - 20 * MIN, ms: 20 * MIN });
  });
  test('F-05.20 view model: only solids logged: their time, not None yet', () => {
    expect(buildHomeVm(input({ latest: { solids } }) as never).since.feed).toEqual({ state: 'ago', since: NOW - 20 * MIN, ms: 20 * MIN });
  });
  test('F-05.20 view model: a running nursing timer still shows as running after later solids', () => {
    const vm = buildHomeVm(input({ latest: { feed: buildRunningBreast(), solids } }) as never);
    expect(vm.since.feed).toEqual({ state: 'running', since: S0 });
  });
  test('F-05.20 view model: solids older than the bottle change nothing', () => {
    const vm = buildHomeVm(input({ latest: { feed: buildBottle({ start: NOW - 5 * MIN }), solids } }) as never);
    expect(vm.since.feed).toEqual({ state: 'ago', since: NOW - 5 * MIN, ms: 5 * MIN });
  });
});

describe('F-05.22 a running feed wins over any newer finished feed or solids (ADR 0085)', () => {
  const running = buildRunningBreast(); // since S0, 1 h before NOW
  const bottle = buildBottle({ id: '22222222-2222-4222-8222-222222222222', start: NOW - 30 * MIN });
  const solids = buildSolids({ id: '33333333-3333-4333-8333-333333333333', start: NOW - 5 * MIN });
  test('F-05.22 view model: a nursing timer running 1 h, then a bottle and solids: still running since its start', () => {
    const vm = buildHomeVm(input({ running: [running], latest: { feed: bottle, solids } }) as never);
    expect(vm.since.feed).toEqual({ state: 'running', since: S0 });
  });
  test('F-05.22 view model: two running feeds: the later start, in either order', () => {
    const later = { ...buildRunningBreast(), id: '44444444-4444-4444-8444-444444444444', start: S0 + 10 * MIN };
    for (const both of [[running, later], [later, running]]) {
      expect(buildHomeVm(input({ running: both, latest: { feed: bottle, solids } }) as never).since.feed).toEqual({ state: 'running', since: S0 + 10 * MIN });
    }
  });
  test('F-05.22 view model: a running sleep does not count as a running feed', () => {
    const nap = { ...buildSleep(), end: null, endZone: null, running: 1 as const };
    const vm = buildHomeVm(input({ running: [nap], latest: { feed: bottle, solids } }) as never);
    expect(vm.since.feed).toEqual({ state: 'ago', since: NOW - 5 * MIN, ms: 5 * MIN });
  });
});

describe('S-13.6 today totals on the home view model', () => {
  test('S-13.6 totals are summarizeDay of the home day: one 4 oz bottle, one wet diaper, a 2 h nap', () => {
    const entries = [buildBottle({ start: at('2027-01-15T14:00:00Z') }), buildDiaper({ id: '22222222-2222-4222-8222-222222222222', start: at('2027-01-15T15:00:00Z') }), buildSleep({ id: '33333333-3333-4333-8333-333333333333', start: at('2027-01-15T16:00:00Z'), end: at('2027-01-15T18:00:00Z') })];
    const t = buildHomeVm(input({ dayEntries: entries }) as never).totals;
    expect(t.feedCount).toBe(1);
    expect(t.bottleVolume).toEqual({ value: 4, unit: 'oz' });
    expect(t.diapers).toEqual({ total: 1, wet: 1, dirty: 0 });
    expect(t.sleepMs).toBe(2 * HOUR);
  });
  test('S-13.6 the unit follows the setting: 4 oz shows as 118.29 ml in metric', () => {
    expect(buildHomeVm(input({ unit: 'metric', dayEntries: [buildBottle({ start: at('2027-01-15T14:00:00Z') })] }) as never).totals.bottleVolume).toEqual({ value: 118.29, unit: 'ml' });
  });
  test('S-13.6 empty day: zero totals', () => {
    const t = buildHomeVm(input() as never).totals;
    expect(t.feedCount).toBe(0);
    expect(t.diapers.total).toBe(0);
    expect(t.sleepMs).toBe(0);
  });
  test('S-13.6 a running sleep in the totals counts up to now: started 01:00Z, now 03:00Z = 2 h', () => {
    const running = { ...buildSleep(), start: NOW - 2 * HOUR, end: null, endZone: null, running: 1 as const };
    expect(buildHomeVm(input({ running: [running], dayEntries: [running] }) as never).totals.sleepMs).toBe(2 * HOUR);
  });
});

describe('D-11.5 / #23 today is the home-zone day, not the phone day', () => {
  // 2027-01-16T04:30Z = 23:30 EST on 15 Jan in New York; = 10:00 on 16 Jan in Kolkata (host in test:tz) and 13:30 in Tokyo.
  const LATE = at('2027-01-16T04:30:00Z');
  test('D-11.5 at 23:30 Eastern, today is 2027-01-15 whatever the host zone (run under npm run test:tz Asia/Kolkata)', () => {
    expect(buildHomeVm(input({ now: LATE }) as never).dayKey).toBe('2027-01-15');
  });
  test('D-11.5 the totals use the Eastern day at 23:30: a diaper at 01:00Z on the 16th (20:00 EST on the 15th) counts; one at 04:00Z on the 15th (23:00 EST on the 14th) does not', () => {
    const entries = [buildDiaper({ start: at('2027-01-16T01:00:00Z') }), buildDiaper({ id: '22222222-2222-4222-8222-222222222222', start: at('2027-01-15T04:00:00Z') })];
    expect(buildHomeVm(input({ now: LATE, dayEntries: entries }) as never).totals.diapers.total).toBe(1);
  });
  test('D-11.5 the vm follows the home zone it is given: the same instant is 2027-01-16 in Kolkata', () => {
    expect(buildHomeVm(input({ now: LATE, homeZone: 'Asia/Kolkata' }) as never).dayKey).toBe('2027-01-16');
  });
  test('D-11.5 at 00:30 Eastern (05:30Z on the 16th) a new day has begun: 2027-01-16', () => {
    expect(buildHomeVm(input({ now: at('2027-01-16T05:30:00Z') }) as never).dayKey).toBe('2027-01-16');
  });
});

describe('S-13.13 Home night bar gets merged segments (#84)', () => {
  test('S-13.13 buildHomeVm night.segments are the merged intervals: overlapping 00:26-04:16Z and 03:00-06:00Z give one segment 00:26-06:00Z', () => {
    const now = at('2027-01-15T20:00:00Z');
    const nightEntries = [
      buildSleep({ id: 'a', start: at('2027-01-15T00:26:00Z'), end: at('2027-01-15T04:16:00Z'), details: { type: 'night' } as never }),
      buildSleep({ id: 'b', start: at('2027-01-15T03:00:00Z'), end: at('2027-01-15T06:00:00Z'), details: { type: 'night' } as never }),
    ];
    const vm = buildHomeVm(input({ now, nightEntries }) as never);
    expect(vm.night!.segments).toEqual([{ start: at('2027-01-15T00:26:00Z'), end: at('2027-01-15T06:00:00Z'), running: false }]);
    expect(vm.night).toMatchObject({ asleepMs: 334 * MIN, wakeCount: 0 });
  });
});

describe('S-13.54 the night card gets sleeps from 16:00 yesterday (#285)', () => {
  test('S-13.54 stored sleeps read as Home reads them (yesterday and today) keep the 16:00 and 17:30 starts', async () => {
    const now = at('2027-01-15T20:00:00Z'); // 15:00 EST
    const h = await openHarness({ now });
    const details = { type: 'night' as const, rating: null, settleMinutes: null };
    // 14 Jan EST: 16:00-16:30, 17:30-18:00, 20:00-23:00.
    for (const [a, b] of [['2027-01-14T21:00:00Z', '2027-01-14T21:30:00Z'], ['2027-01-14T22:30:00Z', '2027-01-14T23:00:00Z'], ['2027-01-15T01:00:00Z', '2027-01-15T04:00:00Z']]) {
      await h.entries.create({ kind: 'sleep', details, start: at(a!), end: at(b!) });
    }
    const dayEntries = await h.entries.listByDay('2027-01-15', NY);
    const prev = await h.entries.listByDay('2027-01-14', NY);
    const seen = new Set(dayEntries.map((e) => e.id));
    const nightEntries = [...prev.filter((e) => !seen.has(e.id)), ...dayEntries];
    const vm = buildHomeVm(input({ now, dayEntries, nightEntries }) as never);
    expect(vm.night).toMatchObject({ label: 'last', asleepMs: 240 * MIN, wakeCount: 2, firstStart: at('2027-01-14T21:00:00Z') });
  });
});

describe("S-13 Home's breast minutes round as the Timeline does (#320)", () => {
  test.each<[string, number, string]>([
    ['no feed, or feeds with no length logged', 0, '0 min'],
    ['1 ms', 1, '1 min'],
    ['3 s', 3_000, '1 min'],
    ['just under 1 min 30 s', 89_999, '1 min'],
    ['1 min 30 s', 90_000, '2 min'],
    ['5 min 30 s', 330_000, '6 min'],
    ['59 min 30 s, over the hour by rounding', 3_570_000, '1 h 0 min'],
    ['2 h 5 min', 7_500_000, '2 h 5 min'],
  ])('S-13 breast time %s: %i ms shows "%s"', (_n, ms, expected) => {
    expect(breastText(ms)).toBe(expected);
  });
  // Holds before the feature.
  test('S-13 sleep and "ago" texts keep rounding down', () => {
    expect(sleepText(119_999)).toBe('1 min');
    expect(sinceText({ state: 'ago', ms: 119_999, since: 0 } as never)).toBe('1 min ago');
  });
});
