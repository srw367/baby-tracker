// #11 (docs/design/timeline.md 5, 6, 9): src/ui/view/timeline-vm.ts, the pure view model of the timeline.
// Cases F-11.7 to F-11.14, F-11.19 to F-11.23, D-11.7 to D-11.13, F-09.3 to F-09.5. No DOM, no Dexie, no host zone.
// Run also under another host zone: npm run test:tz -- Asia/Kolkata tests/unit/ui/timeline-vm.test.ts (D-11.13).
//
// DESIGN CALLS where the design leaves the exact text open (the sw-engineer may change a text here if the design is amended):
//  - duration text is "1h 35m" (design 5.3 examples), not Home's "1 h 35 min"; the middle dot is U+00B7, the interval dash U+2013.
//  - clockLabel takes (instant, homeZone), as in design 6 (design 5.4 also mentions a day-bounds argument: not needed).
//  - an empty filter says "No <chip label in lower case> on this day."
//  - a running row's `time` contains the start clock; a point row's time is exactly its clock.
//  - a handler-free reading of "(10:00 PM CST)": the text appears in `time` or in `details` as a plain string.
// Hand-calculated references (NY = EST, UTC-5, in January 2027): NOW = 2027-01-16T03:00Z = 10:00 PM on 15 Jan.
//   day 2027-01-15 = [2027-01-15T05:00Z, 2027-01-16T05:00Z); 15:00Z = 10:00 AM; 02:50Z (16th) = 9:50 PM on the 15th.
import { describe, expect, test } from 'vitest';
import {
  buildTimelineVm,
  canStopDamaged,
  clockLabel,
  damagedRowVm,
  dayTitle,
  homeZoneLabel,
  parentLabel,
  rowVm,
} from '../../../src/ui/view/timeline-vm';
import { solidsSummary } from '../../../src/ui/view/solids-vm';
import {
  buildBottle,
  buildBreast,
  buildDiaper,
  buildRunningSleep,
  buildSleep,
  buildSolids,
  CHI,
  DEVICE_ID,
  HOUR,
  MIN,
  manySegments,
  NOW,
  NY,
  OTHER_DEVICE_ID,
  PLACE_ID,
  feedFromSegments,
  seg,
} from '../../fixtures/builders';
import { eid } from '../../fixtures/export-builders';

const at = (iso: string): number => Date.parse(iso);
const DOT = ' · ';
const DAY15 = '2027-01-15';
const noNames = new Map<string, string>();
const ctx = (over: Record<string, unknown> = {}) => ({ day: DAY15, homeZone: NY, now: NOW, deviceId: DEVICE_ID, names: noNames, ...over });
const vmOf = (entries: unknown[], over: Record<string, unknown> = {}) =>
  buildTimelineVm({
    day: DAY15,
    homeZone: NY,
    now: NOW,
    deviceId: DEVICE_ID,
    data: { entries, damaged: [], moreDamaged: false },
    names: noNames,
    filter: 'all',
    ...over,
  } as never);
const flat = (r: { time: string; details: Array<string | { user: string }> }): string =>
  [r.time, ...r.details.map((d) => (typeof d === 'string' ? d : d.user))].join(' | ');

describe('F-11.7 rows are sorted by start, createdAt, id; damaged records are their own group above the rows', () => {
  test('F-11.41 F-11.7 rows are newest first; equal starts: later createdAt first, then larger id first', () => {
    const start = at('2027-01-15T15:00:00Z');
    const early = buildDiaper({ id: eid(3), start: start - HOUR, createdAt: 5 });
    const a = buildDiaper({ id: eid(2), start, createdAt: 100 });
    const b = buildDiaper({ id: eid(1), start, createdAt: 200 });
    const c = buildDiaper({ id: eid(4), start, createdAt: 200 });
    const vm = vmOf([c, b, a, early]);
    expect(vm.rows.map((r) => r.id)).toEqual([eid(4), eid(1), eid(2), eid(3)]);
  });

  test('F-11.7 a damaged record is in vm.damaged, not in vm.rows, and rows are unaffected', () => {
    const good = buildDiaper({ id: eid(1) });
    const vm = vmOf([good], { data: { entries: [good], damaged: [{ id: eid(9), raw: { kind: 'sleep' }, usableStart: NOW - HOUR }], moreDamaged: false } });
    expect(vm.damaged).toHaveLength(1);
    expect(vm.damaged[0]!.canDelete).toBe(true);
    expect(vm.rows.map((r) => r.id)).toEqual([eid(1)]);
  });
});

describe('F-11.42 / F-11.43 newest-first tie-breaks and overlap flags', () => {
  test('F-11.42 same start and createdAt: the larger id is listed first (hand-ordered ids 1,2,3 give 3,2,1)', () => {
    const start = at('2027-01-15T15:00:00Z');
    const rows = [1, 2, 3].map((n) => buildDiaper({ id: eid(n), start, createdAt: 50 }));
    expect(vmOf(rows).rows.map((r) => r.id)).toEqual([eid(3), eid(2), eid(1)]);
  });

  test('F-11.41 start descending beats createdAt: a later start with an earlier createdAt is still first', () => {
    const late = buildDiaper({ id: eid(1), start: at('2027-01-15T16:00:00Z'), createdAt: 1 });
    const early = buildDiaper({ id: eid(2), start: at('2027-01-15T14:00:00Z'), createdAt: 999 });
    expect(vmOf([early, late]).rows.map((r) => r.id)).toEqual([eid(1), eid(2)]);
  });

  test('F-11.41 the damaged group stays above the rows (separate from vm.rows)', () => {
    const a = buildDiaper({ id: eid(1), start: at('2027-01-15T14:00:00Z') });
    const b = buildDiaper({ id: eid(2), start: at('2027-01-15T16:00:00Z') });
    const vm = vmOf([a, b], { data: { entries: [a, b], damaged: [{ id: eid(9), raw: { kind: 'sleep' }, usableStart: NOW - HOUR }], moreDamaged: false } });
    expect(vm.damaged.map((d) => d.id)).toEqual([eid(9)]);
    expect(vm.rows.map((r) => r.id)).toEqual([eid(2), eid(1)]);
  });

  test('F-11.43 overlap flags are the same for ascending and descending input (two overlapping naps flagged, a separate one not)', () => {
    const mk = (n: number, s: string, e: string) => buildSleep({ id: eid(n), details: { type: 'nap', rating: null, settleMinutes: null }, start: at(s), end: at(e) });
    const x = mk(1, '2027-01-15T14:00:00Z', '2027-01-15T15:00:00Z');
    const y = mk(2, '2027-01-15T14:30:00Z', '2027-01-15T15:30:00Z');
    const z = mk(3, '2027-01-15T17:00:00Z', '2027-01-15T18:00:00Z');
    const flagged = (rows: typeof x[]) =>
      vmOf(rows).rows.filter((r) => r.overlapsSleep).map((r) => r.id).sort();
    expect(flagged([x, y, z])).toEqual([eid(1), eid(2)]);
    expect(flagged([z, y, x])).toEqual([eid(1), eid(2)]);
  });
});

describe('F-11.8 an overnight sleep appears on both days with its full duration', () => {
  // 9:00 PM on 14 Jan to 6:10 AM on 15 Jan EST = 2027-01-15T02:00Z to 11:10Z = 9 h 10 min.
  const night = buildSleep({
    id: eid(1),
    details: { type: 'night', rating: 4, settleMinutes: 10 },
    start: at('2027-01-15T02:00:00Z'),
    end: at('2027-01-15T11:10:00Z'),
  });

  test('F-11.8 on the second day (15 Jan) the start is prefixed with its date: "Jan 14 9:00 PM – 6:10 AM", title with 9h 10m', () => {
    const r = rowVm(night, ctx() as never);
    expect(r.time).toBe('Jan 14 9:00 PM – 6:10 AM');
    expect(r.title).toBe(`Night sleep${DOT}9h 10m`);
    expect(r.details).toEqual(['Put-down 4/5', 'Settled in 10 min', 'This phone']);
    expect(r.running).toBe(false);
    expect(r.route).toEqual({ name: 'log', kind: 'sleep', id: eid(1) });
  });

  test('F-11.8 on the first day (14 Jan) the end is prefixed: "9:00 PM – Jan 15 6:10 AM", the same full duration (not clipped)', () => {
    const r = rowVm(night, ctx({ day: '2027-01-14' }) as never);
    expect(r.time).toBe('9:00 PM – Jan 15 6:10 AM');
    expect(r.title).toBe(`Night sleep${DOT}9h 10m`);
  });

  test('F-11.8 across spring forward the duration comes from UTC: 10:00 PM EST 13 Mar to 8:10 AM EDT 14 Mar is 9h 10m, not 10h 10m', () => {
    const dst = buildSleep({ id: eid(2), details: { type: 'night', rating: null, settleMinutes: null }, start: at('2027-03-14T03:00:00Z'), end: at('2027-03-14T12:10:00Z') });
    const r = rowVm(dst, ctx({ day: '2027-03-14' }) as never);
    expect(r.title).toBe(`Night sleep${DOT}9h 10m`);
    expect(r.time).toBe('Mar 13 10:00 PM – 8:10 AM');
  });

  test('F-11.8 across fall back the duration is again real time: 11:00 PM EDT 6 Nov to 7:10 AM EST 7 Nov is 9h 10m', () => {
    // 6 Nov 11:00 PM EDT = 2027-11-07T03:00Z; 7 Nov 7:10 AM EST = 12:10Z; 9 h 10 min of real time (wall clock says 8 h 10 min).
    const fall = buildSleep({ id: eid(3), details: { type: 'night', rating: null, settleMinutes: null }, start: at('2027-11-07T03:00:00Z'), end: at('2027-11-07T12:10:00Z') });
    expect(rowVm(fall, ctx({ day: '2027-11-07' }) as never).title).toBe(`Night sleep${DOT}9h 10m`);
  });

  test('F-11.8 sleep rated null and settle null: no rating or settle part, the parent part is still there', () => {
    const r = rowVm(buildSleep({ details: { type: 'nap', rating: null, settleMinutes: null }, start: at('2027-01-15T15:00:00Z'), end: at('2027-01-15T16:35:00Z') }), ctx() as never);
    expect(r.title).toBe(`Nap${DOT}1h 35m`);
    expect(r.details).toEqual(['This phone']);
  });
});

describe('F-11.9 and F-11.10 running rows', () => {
  test('F-11.9 running night sleep started 72 min before now: "Night sleep · running" and "1h 12m so far"', () => {
    const run = buildRunningSleep({ id: eid(1), start: NOW - 72 * MIN });
    const r = rowVm(run, ctx() as never);
    expect(r.title).toBe(`Night sleep${DOT}running`);
    expect(r.details[0]).toBe('1h 12m so far');
    expect(r.running).toBe(true);
    expect(r.time).toContain('8:48 PM'); // 01:48Z
  });

  test('F-11.9 the elapsed time grows with now: 10 minutes later it says 1h 22m so far', () => {
    const run = buildRunningSleep({ id: eid(1), start: NOW - 72 * MIN });
    expect(rowVm(run, ctx({ now: NOW + 10 * MIN }) as never).details[0]).toBe('1h 22m so far');
  });

  test('F-11.9 a running sleep that started on the 14th is a row on today (15th): elapsed is the whole time, from UTC', () => {
    const run = buildRunningSleep({ id: eid(1), start: NOW - 25 * HOUR + 5 * MIN }); // 24h 55m before now: allowed by the 24 h rule
    expect(rowVm(run, ctx() as never).details[0]).toBe('24h 55m so far');
  });

  test('F-11.10 running breast feed: the title shows the side that is open now (Right), elapsed from the first segment', () => {
    const feed = feedFromSegments([seg('left', NOW - 40 * MIN, NOW - 28 * MIN), seg('right', NOW - 23 * MIN, null)], { id: eid(1) });
    const r = rowVm(feed, ctx() as never);
    expect(r.title).toBe(`Breast feed${DOT}running${DOT}Right`);
    expect(r.details[0]).toBe('40m so far');
    expect(r.running).toBe(true);
  });

  test('F-11.10 after a switch back the title says Left', () => {
    const feed = feedFromSegments([seg('left', NOW - 40 * MIN, NOW - 30 * MIN), seg('right', NOW - 30 * MIN, NOW - 20 * MIN), seg('left', NOW - 20 * MIN, null)], { id: eid(1) });
    expect(rowVm(feed, ctx() as never).title).toBe(`Breast feed${DOT}running${DOT}Left`);
  });
});

describe('F-11.31 row texts of the finished kinds (hand-calculated)', () => {
  test('F-11.31 wet, dirty and both diapers; time is the start clock: 02:50Z = 9:50 PM', () => {
    expect(rowVm(buildDiaper({ details: { type: 'wet' } }), ctx() as never).title).toBe('Wet diaper');
    expect(rowVm(buildDiaper({ details: { type: 'dirty' } }), ctx() as never).title).toBe('Dirty diaper');
    const both = rowVm(buildDiaper({ details: { type: 'both' } }), ctx() as never);
    expect(both.title).toBe('Wet + dirty diaper');
    expect(both.time).toBe('9:50 PM');
  });

  test('F-11.31 bottle: "Bottle · 4 oz formula"; breast milk and millilitres are shown as stored', () => {
    expect(rowVm(buildBottle(), ctx() as never).title).toBe(`Bottle${DOT}4 oz formula`);
    const ml = buildBottle({ details: { method: 'bottle', milk: 'breast_milk', amount: { value: 120, unit: 'ml' } } });
    expect(rowVm(ml, ctx() as never).title).toBe(`Bottle${DOT}120 ml breast milk`);
  });

  test('F-11.31 stopped breast feed (left 12 min, right 10 min): "Breast feed · L 12m · R 10m"', () => {
    expect(rowVm(buildBreast(), ctx() as never).title).toBe(`Breast feed${DOT}L 12m${DOT}R 10m`);
  });

  test('F-11.31 solids: the food is user text (titleUser), the details start with the solids summary', () => {
    const s = buildSolids();
    const r = rowVm(s, ctx() as never);
    expect(r.titleUser).toBe('Banana');
    expect(r.details.slice(0, solidsSummary(s.details).length)).toEqual(solidsSummary(s.details));
    expect(r.group).toBe('feeds');
  });
});

describe('F-11.11 and F-11.12 filters', () => {
  const diaper = buildDiaper({ id: eid(1), start: at('2027-01-15T14:00:00Z') });
  const bottle = buildBottle({ id: eid(2), start: at('2027-01-15T15:00:00Z') });
  const breast = buildBreast({ id: eid(3) });
  const solids = buildSolids({ id: eid(4), start: at('2027-01-15T17:00:00Z') });
  const nap = buildSleep({ id: eid(5), details: { type: 'nap', rating: null, settleMinutes: null }, start: at('2027-01-15T18:00:00Z'), end: at('2027-01-15T19:00:00Z') });
  const all = [diaper, bottle, breast, solids, nap];
  const ids = (f: string) => vmOf(all, { filter: f }).rows.map((r) => r.id).sort();

  test('F-11.11 Feeds shows the bottle, the breast feed and the solids; not the sleep or the diaper', () => {
    expect(ids('feeds')).toEqual([eid(2), eid(3), eid(4)]);
  });

  test('F-11.12 Sleep shows only the nap; Diapers only the diaper; All shows all five', () => {
    expect(ids('sleep')).toEqual([eid(5)]);
    expect(ids('diapers')).toEqual([eid(1)]);
    expect(ids('all')).toEqual([eid(1), eid(2), eid(3), eid(4), eid(5)]);
  });

  test('F-11.12 the chips are All, Feeds, Sleep, Diapers (no Other in Phase 1); only the chosen one is pressed', () => {
    const vm = vmOf(all, { filter: 'sleep' });
    expect(vm.chips.map((c) => c.label)).toEqual(['All', 'Feeds', 'Sleep', 'Diapers']);
    expect(vm.chips.map((c) => c.filter)).toEqual(['all', 'feeds', 'sleep', 'diapers']);
    expect(vm.chips.filter((c) => c.pressed).map((c) => c.filter)).toEqual(['sleep']);
  });

  test('F-11.12 damaged records show under every filter', () => {
    const damaged = [{ id: eid(9), raw: {}, usableStart: NOW - HOUR }];
    for (const f of ['all', 'feeds', 'sleep', 'diapers']) {
      expect(vmOf([], { filter: f, data: { entries: [], damaged, moreDamaged: false } }).damaged, f).toHaveLength(1);
    }
  });
});

describe('F-11.13 empty states', () => {
  test('F-11.13 an empty day: "Nothing logged on this day." and no rows', () => {
    const vm = vmOf([]);
    expect(vm.empty).toBe('Nothing logged on this day.');
    expect(vm.rows).toEqual([]);
  });

  test('F-11.13 a filter with no match names the filter: feeds, sleep, diapers', () => {
    const only = [buildDiaper({ id: eid(1) })];
    expect(vmOf(only, { filter: 'feeds' }).empty).toBe('No feeds on this day.');
    expect(vmOf(only, { filter: 'sleep' }).empty).toBe('No sleep on this day.');
    expect(vmOf([buildBottle({ id: eid(2) })], { filter: 'diapers' }).empty).toBe('No diapers on this day.');
  });

  test('F-11.13 a day with rows has empty null', () => {
    expect(vmOf([buildDiaper({ id: eid(1) })]).empty).toBeNull();
  });
});

describe('F-11.14 day title and navigation', () => {
  test('F-11.14 dayTitle: Today, Yesterday, and "Wed, Jan 13" for 13 Jan 2027 (a Wednesday)', () => {
    expect(dayTitle('2027-01-15', '2027-01-15')).toBe('Today');
    expect(dayTitle('2027-01-14', '2027-01-15')).toBe('Yesterday');
    expect(dayTitle('2027-01-13', '2027-01-15')).toBe('Wed, Jan 13');
  });

  test('F-11.14 on today next is null, prev is the day before; the title is Today and the zone label is ET', () => {
    const vm = vmOf([]);
    expect(vm.title).toBe('Today');
    expect(vm.next).toBeNull();
    expect(vm.prev).toBe('2027-01-14');
    expect(vm.zoneLabel).toBe('ET');
  });

  test('F-11.14 prev and next cross a month end and a year end (non-leap February)', () => {
    const march10 = at('2027-03-10T12:00:00Z');
    const feb28 = vmOf([], { day: '2027-02-28', now: march10 });
    expect(feb28.next).toBe('2027-03-01');
    expect(feb28.prev).toBe('2027-02-27');
    const jan1 = vmOf([], { day: '2027-01-01', now: march10 });
    expect(jan1.prev).toBe('2026-12-31');
    expect(jan1.title).not.toBe('Today');
  });

  test('F-11.14 "today" comes from now in the HOME zone: 00:30 on the 16th Eastern (05:30Z) is the new day, 23:30 on the 15th is not', () => {
    expect(vmOf([], { day: '2027-01-16', now: at('2027-01-16T05:30:00Z') }).title).toBe('Today');
    expect(vmOf([], { day: '2027-01-16', now: at('2027-01-16T04:30:00Z') }).title).not.toBe('Today');
  });
});

describe('F-11.19 and F-11.20 damaged rows', () => {
  const dmg = (raw: Record<string, unknown>, id: unknown = eid(9), usableStart: number | null = at('2027-01-15T15:00:00Z')) =>
    damagedRowVm({ id, raw, usableStart } as never, NY, NOW, NY);

  test('F-11.19 a string comment and a string location name come as { user } parts, comment first', () => {
    const vm = dmg({ kind: 'sleep', comment: 'fussy', location: { placeId: PLACE_ID, name: 'Grandma' } });
    expect(vm.texts).toEqual([{ user: 'fussy' }, { user: 'Grandma' }]);
  });

  test.each([
    ['a number', 5],
    ['an object', { a: 1 }],
    ['null', null],
    ['an array', ['x']],
    ['a boolean', true],
  ])('F-11.19 a comment that is %s gives no text', (_n, comment) => {
    expect(dmg({ comment }).texts).toEqual([]);
  });

  test('F-11.19 a non-string location name, or a location that is not an object, gives no text and does not throw', () => {
    expect(dmg({ location: { placeId: 'x', name: 7 } }).texts).toEqual([]);
    expect(dmg({ location: 'Home' }).texts).toEqual([]);
    expect(dmg({ location: null }).texts).toEqual([]);
    expect(dmg({ comment: 'ok', location: { name: 7 } }).texts).toEqual([{ user: 'ok' }]);
  });

  test('F-11.19 a comment with markup stays one literal { user } text (no other field carries it)', () => {
    const vm = dmg({ comment: '<img src=x onerror=alert(1)>' });
    expect(vm.texts).toEqual([{ user: '<img src=x onerror=alert(1)>' }]);
    expect(vm.kindWord).toBeNull();
    expect(vm.time).not.toContain('<');
  });

  test('F-11.19 the kind word: "Sleep" for a known kind; null for an unknown kind, a non-string or markup', () => {
    expect(dmg({ kind: 'sleep' }).kindWord).toBe('Sleep');
    expect(dmg({ kind: 'telepathy' }).kindWord).toBeNull();
    expect(dmg({ kind: 5 }).kindWord).toBeNull();
    expect(dmg({ kind: '<b>sleep</b>' }).kindWord).toBeNull();
  });

  test('F-11.19 time: the usable start as a clock (15:00Z = 10:00 AM); a dash when there is none', () => {
    expect(dmg({}).time).toBe('10:00 AM');
    expect(dmg({}, eid(9), null).time).toBe('—');
  });

  test('F-11.20 canDelete is true for a string key and a numeric key; the key never appears in any shown text', () => {
    const s = dmg({ kind: 'sleep', comment: 'c' }, 'KEY-SECRET-123');
    const n = dmg({ kind: 'sleep', comment: 'c' }, 424242);
    expect(s.canDelete).toBe(true);
    expect(n.canDelete).toBe(true);
    const shown = (v: typeof s) => JSON.stringify({ time: v.time, kindWord: v.kindWord, texts: v.texts });
    expect(shown(s)).not.toContain('KEY-SECRET-123');
    expect(shown(n)).not.toContain('424242');
  });

  test('F-11.20 a raw that is not an object at all still gives a deletable row without throwing', () => {
    const vm = damagedRowVm({ id: eid(9), raw: null, usableStart: null } as never, NY, NOW, NY);
    expect(vm.canDelete).toBe(true);
    expect(vm.texts).toEqual([]);
  });
});

describe('F-11.21 canStopDamaged', () => {
  const runningWithStaleEnd = { ...buildRunningSleep({ id: eid(1) }), end: NOW - 3 * HOUR, endZone: NY };

  test('F-11.21 a running sleep whose only fault is a stale end can be stopped (end = now would be valid)', () => {
    expect(canStopDamaged(runningWithStaleEnd, NOW, NY)).toBe(true);
  });

  test('F-11.21 false for null details, for a stopped record, for a solids kind, for a non-running record', () => {
    expect(canStopDamaged({ ...runningWithStaleEnd, details: null }, NOW, NY)).toBe(false);
    expect(canStopDamaged({ ...buildSleep(), details: null }, NOW, NY)).toBe(false);
    expect(canStopDamaged({ ...buildSolids(), running: 1, end: NOW - HOUR }, NOW, NY)).toBe(false);
    expect(canStopDamaged({ ...runningWithStaleEnd, running: 0 }, NOW, NY)).toBe(false);
  });

  test('F-11.21 anything that is not an object gives false and does not throw', () => {
    for (const x of [null, undefined, 'sleep', 5, [], true]) expect(canStopDamaged(x, NOW, NY), String(x)).toBe(false);
  });

  test('F-11.21 the Stop flag follows canStopDamaged in the row view model', () => {
    expect(damagedRowVm({ id: eid(1), raw: runningWithStaleEnd, usableStart: runningWithStaleEnd.start } as never, NY, NOW, NY).canStop).toBe(true);
    expect(damagedRowVm({ id: eid(2), raw: { ...runningWithStaleEnd, details: null }, usableStart: runningWithStaleEnd.start } as never, NY, NOW, NY).canStop).toBe(false);
  });
});

describe('F-11.22 and F-11.23 rowVm on odd valid shapes and locations', () => {
  test('F-11.22 a breast feed with 20 segments and a 1,000-character comment: no throw, the comment is kept whole', () => {
    const comment = 'x'.repeat(1000);
    const feed = feedFromSegments(manySegments(20), { id: eid(1), comment });
    const r = rowVm(feed, ctx({ day: '2027-01-16', now: at('2027-01-16T12:00:00Z') }) as never);
    expect(r.title).toContain('Breast feed');
    expect(r.comment).toBe(comment);
  });

  test('F-11.22 an entry with no comment has comment null', () => {
    expect(rowVm(buildDiaper(), ctx() as never).comment).toBeNull();
  });

  test('F-11.22 a record the row builder cannot read becomes a damaged row with no texts, and buildTimelineVm does not throw', () => {
    const broken = { ...buildDiaper({ id: eid(1) }), details: null };
    const vm = vmOf([broken]);
    expect(vm.rows).toEqual([]);
    expect(vm.damaged).toHaveLength(1);
    expect(vm.damaged[0]!.texts).toEqual([]);
  });

  test('F-11.23 Home is not shown; a saved place is a { user } part; a place with no id is shown too', () => {
    expect(flat(rowVm(buildDiaper(), ctx() as never))).not.toContain('Home');
    const park = rowVm(buildDiaper({ location: { placeId: PLACE_ID, name: 'Grandma' } }), ctx() as never);
    expect(park.details).toContainEqual({ user: 'Grandma' });
    const free = rowVm(buildDiaper({ location: { placeId: null, name: 'Cafe' } }), ctx() as never);
    expect(free.details).toContainEqual({ user: 'Cafe' });
  });
});

describe('F-09.3 to F-09.5 parentLabel', () => {
  test('F-09.3 a set name is a { user } part, also for the phone that is not this one', () => {
    const names = new Map([[OTHER_DEVICE_ID, 'Parent B'], [DEVICE_ID, 'Parent A']]);
    expect(parentLabel(OTHER_DEVICE_ID, DEVICE_ID, names)).toEqual({ user: 'Parent B' });
    expect(parentLabel(DEVICE_ID, DEVICE_ID, names)).toEqual({ user: 'Parent A' });
  });

  test('F-09.4 no name: this phone is "This phone", another id is "Other phone"', () => {
    expect(parentLabel(DEVICE_ID, DEVICE_ID, noNames)).toBe('This phone');
    expect(parentLabel(OTHER_DEVICE_ID, DEVICE_ID, noNames)).toBe('Other phone');
  });

  test('F-09.5 an empty-string or non-string stored name falls back like F-09.4', () => {
    const odd = new Map<string, unknown>([[DEVICE_ID, ''], [OTHER_DEVICE_ID, 42]]) as unknown as Map<string, string>;
    expect(parentLabel(DEVICE_ID, DEVICE_ID, odd)).toBe('This phone');
    expect(parentLabel(OTHER_DEVICE_ID, DEVICE_ID, odd)).toBe('Other phone');
  });

  test('F-09.3 the rows show the label: Parent A, Parent B, and an unnamed third phone is "Other phone"', () => {
    const third = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    const names = new Map([[DEVICE_ID, 'Parent A'], [OTHER_DEVICE_ID, 'Parent B']]);
    const rows = [buildDiaper({ id: eid(1), createdBy: DEVICE_ID }), buildDiaper({ id: eid(2), createdBy: OTHER_DEVICE_ID }), buildDiaper({ id: eid(3), createdBy: third })];
    const vm = vmOf(rows, { names });
    const parents = vm.rows.map((r) => r.details[r.details.length - 1]);
    expect(parents).toEqual(['Other phone', { user: 'Parent B' }, { user: 'Parent A' }]);
  });
});

describe('D-11.7 homeZoneLabel', () => {
  test('D-11.7 New York is "ET" in winter and in summer; Los Angeles is "PT"', () => {
    expect(homeZoneLabel(NY, at('2027-01-15T12:00:00Z'))).toBe('ET');
    expect(homeZoneLabel(NY, at('2027-07-15T12:00:00Z'))).toBe('ET');
    expect(homeZoneLabel('America/Los_Angeles', at('2027-01-15T12:00:00Z'))).toBe('PT');
  });

  test('D-11.7 a zone with no generic short name still gives a non-empty label (the fallback is the abbreviation)', () => {
    for (const z of ['Asia/Kolkata', 'Australia/Lord_Howe', 'Etc/GMT+5']) expect(homeZoneLabel(z, at('2027-01-15T12:00:00Z')).length, z).toBeGreaterThan(0);
  });
});

describe('D-11.8 and D-11.9 local time of an entry logged in another zone', () => {
  // 04:00Z on 16 Jan = 11:00 PM EST on the 15th = 10:00 PM CST (Chicago, UTC-6).
  test('D-11.8 a Chicago entry shows the Eastern time and "(10:00 PM CST)"; a Detroit entry (same offset) shows no local time', () => {
    const start = at('2027-01-16T04:00:00Z');
    const chi = rowVm(buildDiaper({ start, startZone: CHI }), ctx() as never);
    expect(chi.time).toBe('11:00 PM');
    expect(flat(chi)).toContain('(10:00 PM CST)');
    const det = rowVm(buildDiaper({ start, startZone: 'America/Detroit' }), ctx() as never);
    expect(flat(det)).not.toContain('(');
  });

  test('D-11.9 an interval whose only the end is in another zone (TZ-02 shape) shows only the end local time: 5:10 AM CST', () => {
    // start 02:00Z in New York (9:00 PM), end 11:10Z logged in Chicago: 6:10 AM Eastern = 5:10 AM CST
    const sleep = buildSleep({ details: { type: 'night', rating: null, settleMinutes: null }, start: at('2027-01-15T02:00:00Z'), startZone: NY, end: at('2027-01-15T11:10:00Z'), endZone: CHI });
    const r = rowVm(sleep, ctx() as never);
    const text = flat(r);
    expect(text).toContain('(5:10 AM CST)');
    expect(text.split('(').length - 1).toBe(1);
  });
});

describe('D-11.10 to D-11.12 clock labels on days with a clock change', () => {
  test('D-11.10 fall-back day (NY, 7 Nov 2027): 05:30Z is 1:30 AM EDT and 06:30Z is 1:30 AM EST', () => {
    expect(clockLabel(at('2027-11-07T05:30:00Z'), NY)).toBe('1:30 AM EDT');
    expect(clockLabel(at('2027-11-07T06:30:00Z'), NY)).toBe('1:30 AM EST');
  });

  test('D-11.10 fall-back day: unambiguous clock faces get no suffix: 12:30 AM EDT, 2:30 AM EST, 3:00 PM EST', () => {
    expect(clockLabel(at('2027-11-07T04:30:00Z'), NY)).toBe('12:30 AM');
    expect(clockLabel(at('2027-11-07T07:30:00Z'), NY)).toBe('2:30 AM');
    expect(clockLabel(at('2027-11-07T20:00:00Z'), NY)).toBe('3:00 PM');
  });

  test('F-11.44 D-11.10 the rows (newest first) of the two 1:30 AM diapers and a 3 PM diaper on the fall-back day', () => {
    const day = '2027-11-07';
    const rows = [at('2027-11-07T05:30:00Z'), at('2027-11-07T06:30:00Z'), at('2027-11-07T20:00:00Z')].map((start, i) => buildDiaper({ id: eid(i + 1), start }));
    const vm = vmOf(rows, { day, now: at('2027-11-08T03:00:00Z') });
    expect(vm.rows.map((r) => r.time)).toEqual(['3:00 PM', '1:30 AM EST', '1:30 AM EDT']);
  });

  test('D-11.11 spring-forward day (NY, 14 Mar 2027): no suffix anywhere', () => {
    expect(clockLabel(at('2027-03-14T06:30:00Z'), NY)).toBe('1:30 AM');
    expect(clockLabel(at('2027-03-14T07:30:00Z'), NY)).toBe('3:30 AM');
    expect(clockLabel(at('2027-03-14T20:00:00Z'), NY)).toBe('4:00 PM');
  });

  test('D-11.11 a plain winter day never has a suffix', () => {
    expect(clockLabel(at('2027-01-15T06:30:00Z'), NY)).toBe('1:30 AM');
  });

  test('D-11.12 London fall back (31 Oct 2027, 60 min): 00:30Z and 01:30Z are both 1:30 AM and get different suffixes', () => {
    const first = clockLabel(at('2027-10-31T00:30:00Z'), 'Europe/London');
    const second = clockLabel(at('2027-10-31T01:30:00Z'), 'Europe/London');
    expect(first.startsWith('1:30 AM ')).toBe(true);
    expect(second.startsWith('1:30 AM ')).toBe(true);
    expect(first).not.toBe(second);
    expect(clockLabel(at('2027-10-31T02:30:00Z'), 'Europe/London')).toBe('2:30 AM');
  });

  test('D-11.12 Lord Howe fall back (4 Apr 2027, 30 min): 14:45Z and 15:15Z of the 3rd are both 1:45 AM and differ; 1:15 AM has no suffix', () => {
    const z = 'Australia/Lord_Howe';
    const first = clockLabel(at('2027-04-03T14:45:00Z'), z);
    const second = clockLabel(at('2027-04-03T15:15:00Z'), z);
    expect(first.startsWith('1:45 AM ')).toBe(true);
    expect(second.startsWith('1:45 AM ')).toBe(true);
    expect(first).not.toBe(second);
    expect(clockLabel(at('2027-04-03T14:15:00Z'), z)).toBe('1:15 AM');
  });
});

describe('D-11.13 the view model does not depend on the host zone', () => {
  test('D-11.13 fixed input gives the same rows under any host zone (run with npm run test:tz -- Asia/Kolkata)', () => {
    const rows = [
      buildDiaper({ id: eid(1), start: at('2027-01-15T15:00:00Z') }),
      buildSleep({ id: eid(2), details: { type: 'nap', rating: 5, settleMinutes: null }, start: at('2027-01-15T17:00:00Z'), end: at('2027-01-15T18:35:00Z') }),
    ];
    const vm = vmOf(rows);
    expect(vm.rows.map((r) => r.time)).toEqual(['12:00 PM – 1:35 PM', '10:00 AM']);
    expect(vm.rows.map((r) => r.title)).toEqual([`Nap${DOT}1h 35m`, 'Wet diaper']);
    expect(vm.title).toBe('Today');
    expect(vm.zoneLabel).toBe('ET');
  });
});

describe('F-15 the rating in a Timeline row is called "Put-down" (#308)', () => {
  test.each([1, 2, 3, 4, 5] as const)('F-15 a night sleep rated %i says Put-down, never "Rated"', (rating) => {
    const r = rowVm(buildSleep({ details: { type: 'night', rating, settleMinutes: null }, start: at('2027-01-15T15:00:00Z'), end: at('2027-01-15T16:00:00Z') }), ctx() as never);
    expect(r.details).toEqual([`Put-down ${rating}/5`, 'This phone']);
  });
  test('F-15 a running nap with a rating says "Put-down 2/5" too', () => {
    const run = buildRunningSleep({ start: NOW - 10 * MIN, details: { type: 'nap', rating: 2, settleMinutes: null } });
    expect(rowVm(run, ctx() as never).details).toEqual(['10m so far', 'Put-down 2/5', 'This phone']);
  });
});

describe('F-03 / F-07 the row of a breast feed with no length logged (#318)', () => {
  const T = at('2027-01-15T15:00:00Z');
  const none = (side: 'left' | 'right') => seg(side, T, T);
  const title = (...segments: ReturnType<typeof seg>[]) => rowVm(feedFromSegments(segments), ctx() as never).title;

  test.each<[string, Array<'left' | 'right'>, string]>([
    ['left', ['left'], 'Breast, left, no length logged'],
    ['right', ['right'], 'Breast, right, no length logged'],
    ['both', ['left', 'right'], 'Breast, left and right, no length logged'],
    ['both, stored right first', ['right', 'left'], 'Breast, left and right, no length logged'],
  ])('F-03 F-07 %s: the title says which side and that no length is logged', (_n, sides, expected) => {
    expect(title(...sides.map(none))).toBe(expected);
  });

  test('F-07 only the right side has no length: it says so for that side', () => {
    expect(title(seg('left', T, T + 5 * MIN), seg('right', T + 5 * MIN, T + 5 * MIN))).toBe(`Breast feed${DOT}L 5m${DOT}R no length logged`);
  });
  test('F-07 only the left side has no length: it says so for that side', () => {
    expect(title(seg('left', T, T), seg('right', T, T + 3 * MIN))).toBe(`Breast feed${DOT}L no length logged${DOT}R 3m`);
  });
  test('F-07 a side with one empty piece and one of 4 minutes has a length', () => {
    expect(title(seg('left', T, T), seg('left', T, T + 4 * MIN))).toBe(`Breast feed${DOT}L 4m`);
  });
  // Holds before the feature.
  test('F-07 a real feed of 3 seconds still says 1m', () => {
    expect(title(seg('left', T, T + 3000))).toBe(`Breast feed${DOT}L 1m`);
  });
  // Holds before the feature.
  test('F-04 a running feed that has only just started does not say "no length logged"', () => {
    expect(title(seg('left', NOW, null))).toBe(`Breast feed${DOT}running${DOT}Left`);
  });
});
