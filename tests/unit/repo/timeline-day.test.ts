// #11 (docs/design/timeline.md 3.2, 3.4, 9): listTimelineDay, the damaged-record rules, delete of every kind, and the
// two small repository fixes (stopTimer/switchSide on a damaged timer, latestBottle with a damaged feed).
// Cases F-11.6, F-11.15 to F-11.18, F-11.30, F-07.14, F-07.15, F-07.16, F-07.19. Synthetic data only.
//
// Reference instants (NY = EST, UTC-5 in January):
//   NOW = 2027-01-16T03:00Z = 10:00 PM on 15 Jan, so "today" for the repository is 2027-01-15.
//   day 2027-01-15 = [2027-01-15T05:00Z, 2027-01-16T05:00Z); day 2027-01-14 = [2027-01-14T05:00Z, 2027-01-15T05:00Z).
// Damaged records are written with the raw IndexedDB API (the repository is not told), as hardening.spec.ts does.
import { describe, expect, test } from 'vitest';
import { ConflictError, ValidationError } from '../../../src/repo/errors';
import { rawGet, rawPut } from '../../fixtures/backup-harness';
import { DAY, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { eid, fBottle, fDiaper, fRunningSleep, stored } from '../../fixtures/export-builders';
import { listDay, openHarness } from '../../fixtures/harness';

const at = (iso: string): number => Date.parse(iso);
const TODAY = '2027-01-15';
const YESTERDAY = '2027-01-14';
const LATER = at('2027-01-16T12:00:00Z');

type Day = { entries: Array<{ id: string }>; damaged: Array<{ id: unknown; usableStart: number | null; raw: Record<string, unknown> }>; moreDamaged: boolean };
const timeline = async (h: Awaited<ReturnType<typeof openHarness>>, day: string): Promise<Day> =>
  (await (h.entries as unknown as { listTimelineDay(d: string, z: string): Promise<Day> }).listTimelineDay(day, NY)) as Day;
const damagedIds = (d: Day): unknown[] => d.damaged.map((x) => x.id);
const put = (h: Awaited<ReturnType<typeof openHarness>>, rec: Record<string, unknown>) => rawPut(h.factory, h.name, 'entries', rec);

describe('F-11.6 listTimelineDay returns the same entries as listByDay', () => {
  test('F-11.6 a mixed day (diaper, bottle, breast, nap, solids): entries equal listByDay and nothing is damaged', async () => {
    const h = await openHarness({ now: LATER });
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: at('2027-01-15T15:00:00Z') });
    await h.entries.create({ kind: 'feed', details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } }, start: at('2027-01-15T16:00:00Z') });
    await h.entries.create({ kind: 'sleep', details: { type: 'nap', rating: 3, settleMinutes: 10 }, start: at('2027-01-15T17:00:00Z'), end: at('2027-01-15T19:00:00Z') });
    await h.entries.create({ kind: 'solids', details: { food: 'Banana' }, start: at('2027-01-15T20:00:00Z') });
    await h.entries.create({ kind: 'feed', details: { method: 'breast', segments: [{ side: 'left', start: at('2027-01-15T21:00:00Z'), end: at('2027-01-15T21:10:00Z') }] } } as never);
    const day = await timeline(h, TODAY);
    expect(day.entries).toEqual(await listDay(h, TODAY));
    expect(day.entries).toHaveLength(5);
    expect(day.damaged).toEqual([]);
    expect(day.moreDamaged).toBe(false);
  });

  test('F-11.6 a soft-deleted entry is in neither list', async () => {
    const h = await openHarness({ now: LATER });
    const r = await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: at('2027-01-15T15:00:00Z') });
    await h.entries.softDelete(r.entry.id);
    const day = await timeline(h, TODAY);
    expect(day.entries).toEqual([]);
    expect(day.damaged).toEqual([]);
  });
});

describe('F-11.15 a damaged record with a usable start is shown on that day, never dropped', () => {
  test('F-11.15 details null, start on the day: one damaged record, no entry; the day before shows nothing', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fDiaper(1), details: null }));
    const day = await timeline(h, TODAY);
    expect(day.entries).toEqual([]);
    expect(damagedIds(day)).toEqual([eid(1)]);
    expect(day.damaged[0]!.usableStart).toBe(NOW - 10 * MIN);
    expect(await timeline(h, YESTERDAY)).toMatchObject({ entries: [], damaged: [], moreDamaged: false });
  });

  test('F-11.15 a damaged record does not hide its good neighbours: the good diaper is still an entry', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fDiaper(1), details: null }));
    await put(h, stored(fDiaper(2, { start: NOW - 30 * MIN })));
    const day = await timeline(h, TODAY);
    expect(day.entries.map((e) => e.id)).toEqual([eid(2)]);
    expect(damagedIds(day)).toEqual([eid(1)]);
  });

  test('F-11.15 the damaged record is not written to by the read (stored bytes are unchanged)', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fDiaper(1), details: null }, 4));
    const before = await rawGet(h.factory, h.name, 'entries', eid(1));
    await timeline(h, TODAY);
    expect(await rawGet(h.factory, h.name, 'entries', eid(1))).toEqual(before);
  });
});

describe('F-11.16 a damaged running record shows on today however old its start', () => {
  test('F-11.16 running, details null, started 3 days ago: on today and on its start day, not on the days between', async () => {
    const h = await openHarness({ now: NOW });
    // start = NOW - 3 days = 2027-01-13T03:00Z = 10:00 PM on 12 Jan (home zone)
    await put(h, stored({ ...fRunningSleep(1, { start: NOW - 3 * DAY }), details: null }));
    expect(damagedIds(await timeline(h, TODAY))).toEqual([eid(1)]);
    expect(damagedIds(await timeline(h, '2027-01-12'))).toEqual([eid(1)]);
    expect(damagedIds(await timeline(h, '2027-01-13'))).toEqual([]);
    expect(damagedIds(await timeline(h, YESTERDAY))).toEqual([]);
  });
});

describe('F-11.17 a record with no usable start is shown on today only (unindexed path)', () => {
  test('F-11.17 start as a string, a missing start and a NaN start: three damaged records on today, none yesterday', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fDiaper(1), start: 'soon' }));
    const noStart = { ...fDiaper(2) } as Record<string, unknown>;
    delete noStart.start;
    await put(h, stored(noStart));
    await put(h, stored({ ...fDiaper(3), start: Number.NaN }));
    const today = await timeline(h, TODAY);
    expect(new Set(damagedIds(today))).toEqual(new Set([eid(1), eid(2), eid(3)]));
    expect(today.damaged.every((d) => d.usableStart === null)).toBe(true);
    expect(await timeline(h, YESTERDAY)).toMatchObject({ entries: [], damaged: [], moreDamaged: false });
  });

  test('F-11.17 a start outside 2020..2100 (an out-of-range number) is also found on today', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fDiaper(1), start: 12 })); // 12 ms after 1970: seconds-vs-ms style mistake
    await put(h, stored({ ...fDiaper(2), start: Date.UTC(2200, 0, 1) }));
    expect(new Set(damagedIds(await timeline(h, TODAY)))).toEqual(new Set([eid(1), eid(2)]));
  });

  test('F-11.17 25 records with no start: the scan stops at the cap, 20 listed and moreDamaged is true', async () => {
    const h = await openHarness({ now: NOW });
    for (let n = 1; n <= 25; n++) {
      const r = { ...fDiaper(n) } as Record<string, unknown>;
      delete r.start;
      await put(h, stored(r));
    }
    const today = await timeline(h, TODAY);
    expect(today.damaged).toHaveLength(20);
    expect(today.moreDamaged).toBe(true);
  });

  test('F-11.17 exactly 20 damaged records: all listed and moreDamaged is false (the cap is not a false alarm)', async () => {
    const h = await openHarness({ now: NOW });
    for (let n = 1; n <= 20; n++) await put(h, stored({ ...fDiaper(n), start: 'x' }));
    const today = await timeline(h, TODAY);
    expect(today.damaged).toHaveLength(20);
    expect(today.moreDamaged).toBe(false);
  });
});

describe('F-11.18 only deleted === 1 hides a record', () => {
  test('F-11.18 deleted "x" with a start on the day is shown as damaged; deleted 1 with details null is not', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fDiaper(1), deleted: 'x' }));
    await put(h, stored({ ...fDiaper(2), details: null, deleted: 1 }));
    const day = await timeline(h, TODAY);
    expect(damagedIds(day)).toEqual([eid(1)]);
    expect(day.entries).toEqual([]);
  });

  test('F-11.18 deleted true (not the number 1) and deleted undefined are also shown, not hidden', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fDiaper(1), deleted: true }));
    const noFlag = { ...fDiaper(2) } as Record<string, unknown>;
    delete noFlag.deleted;
    await put(h, stored(noFlag));
    expect(new Set(damagedIds(await timeline(h, TODAY)))).toEqual(new Set([eid(1), eid(2)]));
  });
});

describe('F-11.30 the damaged list is capped at 20', () => {
  test('F-11.30 25 damaged records with a start today: 20 listed, moreDamaged true; delete the 20 shown and the other 5 appear', async () => {
    const h = await openHarness({ now: NOW });
    for (let n = 1; n <= 25; n++) await put(h, stored({ ...fDiaper(n, { start: NOW - n * MIN }), details: null }));
    const first = await timeline(h, TODAY);
    expect(first.damaged).toHaveLength(20);
    expect(first.moreDamaged).toBe(true);
    for (const d of first.damaged) await h.entries.softDelete(d.id as string);
    const second = await timeline(h, TODAY);
    expect(second.damaged).toHaveLength(5);
    expect(second.moreDamaged).toBe(false);
    const shown = new Set([...damagedIds(first), ...damagedIds(second)]);
    expect(shown.size).toBe(25); // every one of them was reachable
  });
});

describe('F-07.14 softDelete changes only deleted, updatedAt, dirty and localSeq (D-05)', () => {
  async function create(h: Awaited<ReturnType<typeof openHarness>>, which: string) {
    const e = h.entries;
    if (which === 'diaper') return e.create({ kind: 'diaper', details: { type: 'both' }, start: NOW - 10 * MIN });
    if (which === 'bottle') return e.create({ kind: 'feed', details: { method: 'bottle', milk: 'breast_milk', amount: { value: 3, unit: 'oz' } }, start: NOW - HOUR });
    if (which === 'breast') return e.create({ kind: 'feed', details: { method: 'breast', segments: [{ side: 'left', start: NOW - 2 * HOUR, end: NOW - HOUR }] } } as never);
    if (which === 'nap') return e.create({ kind: 'sleep', details: { type: 'nap', rating: 4, settleMinutes: 5 }, start: NOW - 3 * HOUR, end: NOW - 2 * HOUR });
    if (which === 'solids') return e.create({ kind: 'solids', details: { food: 'Pear' }, start: NOW - 70 * MIN });
    if (which === 'running sleep') return e.startSleep({ type: 'night', rating: null, settleMinutes: null });
    return e.startBreastFeed('right');
  }
  test.each(['diaper', 'bottle', 'breast', 'nap', 'solids', 'running sleep', 'running breast'])(
    'F-07.14 %s: only the four fields change and the record stays stored',
    async (which) => {
      const h = await openHarness({ now: NOW });
      const r = await create(h, which);
      const before = (await rawGet(h.factory, h.name, 'entries', r.entry.id))!;
      h.clock.advance(5 * MIN);
      await h.entries.softDelete(r.entry.id);
      const after = (await rawGet(h.factory, h.name, 'entries', r.entry.id))!;
      expect(after).toEqual({ ...before, deleted: 1, updatedAt: NOW + 5 * MIN, dirty: 1, localSeq: (before.localSeq as number) + 1 });
      expect(await h.db.entries.count()).toBe(1);
    },
  );
});

describe('F-07.15 softDelete of a damaged record works (no validation on delete)', () => {
  test('F-07.15 a feed with details null is soft-deleted, keeps its damaged fields, and leaves the timeline', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fDiaper(1), kind: 'feed', details: null }, 3));
    await expect(h.entries.softDelete(eid(1))).resolves.toBeDefined();
    const after = (await rawGet(h.factory, h.name, 'entries', eid(1)))!;
    expect(after.deleted).toBe(1);
    expect(after.details).toBeNull();
    expect(after.dirty).toBe(1);
    expect(after.localSeq).toBe(4);
    expect(damagedIds(await timeline(h, TODAY))).toEqual([]);
  });

  test('F-07.15 a record whose deleted flag is the string "x" can be deleted too', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fDiaper(1), deleted: 'x' }));
    await h.entries.softDelete(eid(1));
    expect((await rawGet(h.factory, h.name, 'entries', eid(1)))!.deleted).toBe(1);
  });
});

describe('F-07.16 stopTimer and switchSide on a damaged running record never throw a TypeError', () => {
  const notTypeError = (e: unknown) => !(e instanceof TypeError) && (e instanceof ConflictError || e instanceof ValidationError);
  test('F-07.16 stopTimer on a running feed with details null: ConflictError or ValidationError, and nothing is written', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fRunningSleep(1), kind: 'feed', details: null }, 2));
    await expect(h.entries.stopTimer(eid(1))).rejects.toSatisfy(notTypeError);
    expect((await rawGet(h.factory, h.name, 'entries', eid(1)))!.localSeq).toBe(2);
  });

  test('F-07.16 switchSide on a running feed with details null: ConflictError or ValidationError', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fRunningSleep(1), kind: 'feed', details: null }, 2));
    await expect(h.entries.switchSide(eid(1))).rejects.toSatisfy(notTypeError);
  });

  test('F-07.16 stopTimer on a running feed whose details are a string or an array behaves the same', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fRunningSleep(1), kind: 'feed', details: 'x' }));
    await put(h, stored({ ...fRunningSleep(2), kind: 'feed', details: [] }));
    await expect(h.entries.stopTimer(eid(1))).rejects.toSatisfy(notTypeError);
    await expect(h.entries.stopTimer(eid(2))).rejects.toSatisfy(notTypeError);
  });
});

describe('F-07.16 a running breast feed whose segments are damaged (#58)', () => {
  const notTypeError = (e: unknown) => !(e instanceof TypeError) && (e instanceof ConflictError || e instanceof ValidationError);
  test.each([null, 'x', {}])('F-07.16 stopTimer and switchSide on {method:"breast", segments: %j}: ConflictError or ValidationError, nothing written', async (segments) => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fRunningSleep(1), kind: 'feed', details: { method: 'breast', segments } }, 2));
    await expect(h.entries.stopTimer(eid(1))).rejects.toSatisfy(notTypeError);
    await expect(h.entries.switchSide(eid(1))).rejects.toSatisfy(notTypeError);
    expect((await rawGet(h.factory, h.name, 'entries', eid(1)))!.localSeq).toBe(2);
  });
});

describe('F-07.19 latestBottle skips a damaged feed', () => {
  test('F-07.19 a feed with details null, newer than a good bottle: the good bottle comes back, no TypeError', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored(fBottle(1, { start: NOW - 2 * HOUR })));
    await put(h, stored({ ...fBottle(2, { start: NOW - 10 * MIN }), details: null }));
    const last = await h.entries.latestBottle();
    expect(last?.id).toBe(eid(1));
  });

  test('F-07.19 only damaged feeds exist: undefined, not a throw', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored({ ...fBottle(1), details: null }));
    await put(h, stored({ ...fBottle(2, { start: NOW - HOUR }), details: 'bottle' }));
    await expect(h.entries.latestBottle()).resolves.toBeUndefined();
  });

  test('F-07.19 the builder bottle (fixture sanity): a good bottle alone is returned', async () => {
    const h = await openHarness({ now: NOW });
    await put(h, stored(fBottle(1)));
    expect((await h.entries.latestBottle())?.id).toBe(eid(1));
  });
});

// D-11.11 (and TZ-04): home-zone day bounds on days with a clock change, and entries that cross midnight.
//   spring forward, 14 Mar 2027 in NY: [2027-03-14T05:00Z, 2027-03-15T04:00Z), 23 h.
//   fall back, 7 Nov 2027 in NY:       [2027-11-07T04:00Z, 2027-11-08T05:00Z), 25 h.
describe('D-11.11 listTimelineDay uses the 23 h and 25 h home days', () => {
  const diaperAt = (h: Awaited<ReturnType<typeof openHarness>>, iso: string) => h.entries.create({ kind: 'diaper', details: { type: 'wet' }, start: at(iso) });

  test('D-11.11 spring-forward day: its first ms and the last ms before the next midnight are in; one ms either side is out', async () => {
    const h = await openHarness({ now: at('2027-03-16T12:00:00Z') });
    const before = await diaperAt(h, '2027-03-14T04:59:59.999Z'); // 11:59:59.999 PM on the 13th
    const first = await diaperAt(h, '2027-03-14T05:00:00.000Z');
    const last = await diaperAt(h, '2027-03-15T03:59:59.999Z'); // 11:59:59.999 PM EDT on the 14th
    const after = await diaperAt(h, '2027-03-15T04:00:00.000Z');
    expect((await timeline(h, '2027-03-14')).entries.map((e) => e.id)).toEqual([first.entry.id, last.entry.id]);
    expect((await timeline(h, '2027-03-13')).entries.map((e) => e.id)).toEqual([before.entry.id]);
    expect((await timeline(h, '2027-03-15')).entries.map((e) => e.id)).toEqual([after.entry.id]);
  });

  test('D-11.11 fall-back day: 25 h long; the diaper at 2027-11-08T04:59:59.999Z is still on the 7th, 05:00Z is the 8th', async () => {
    const h = await openHarness({ now: at('2027-11-09T12:00:00Z') });
    const lateOn7 = await diaperAt(h, '2027-11-08T04:59:59.999Z');
    const on8 = await diaperAt(h, '2027-11-08T05:00:00.000Z');
    expect((await timeline(h, '2027-11-07')).entries.map((e) => e.id)).toEqual([lateOn7.entry.id]);
    expect((await timeline(h, '2027-11-08')).entries.map((e) => e.id)).toEqual([on8.entry.id]);
  });

  test('D-11.11 an overnight sleep (10 PM EST 13 Mar to 8:10 AM EDT 14 Mar) is on both days, not on the 12th or the 15th', async () => {
    const h = await openHarness({ now: at('2027-03-16T12:00:00Z') });
    const s = await h.entries.create({ kind: 'sleep', details: { type: 'night', rating: null, settleMinutes: null }, start: at('2027-03-14T03:00:00Z'), end: at('2027-03-14T12:10:00Z') });
    for (const [day, expected] of [['2027-03-12', []], ['2027-03-13', [s.entry.id]], ['2027-03-14', [s.entry.id]], ['2027-03-15', []]] as const) {
      expect((await timeline(h, day)).entries.map((e) => e.id), day).toEqual(expected);
    }
  });

  test('D-11.14 home Eastern, phone in Chicago: a 11:30 PM CST entry (05:30Z on the 16th) is on the next Eastern day (the 16th)', async () => {
    const h = await openHarness({ now: at('2027-01-16T12:00:00Z'), zone: 'America/Chicago' });
    const r = await diaperAt(h, '2027-01-16T05:30:00Z');
    expect(r.entry.startZone).toBe('America/Chicago');
    expect((await timeline(h, '2027-01-15')).entries).toEqual([]);
    expect((await timeline(h, '2027-01-16')).entries.map((e) => e.id)).toEqual([r.entry.id]);
  });
});
