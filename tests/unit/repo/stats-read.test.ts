// #283 piece 2: statsRange, the only read of the stats (S-01, D-05, D-11; design stats-and-charts.md 3.3, 7.1; ADR 0082).
//
//   statsRange(from, to, homeZone) = { now, entries (live, valid, all kinds, by start), unreadable,
//                                      first: { sleep, feeds, diapers, outings, medicine, temperature } }
// Made-up data only. NOW = 15 Jan 2027, 10 PM in New York.
import { IDBIndex, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb';
import { describe, expect, test, vi } from 'vitest';
import { dayStates, statsDays } from '../../../src/domain/stats/days';
import { feedFigures } from '../../../src/domain/stats/feeds';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { Entry, EntryRecord } from '../../../src/domain/types';
import type { StatsData } from '../../../src/repo/stats-read';
import { DAY, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { openHarness, type Harness } from '../../fixtures/harness';
import { bottle, diaper, dose, est, night, nursing, outing, reading, sleep, solids, uid } from '../../fixtures/stats';

interface Reader {
  statsRange(from: string, to: string, homeZone: string): Promise<StatsData>;
}
const read = (h: Harness, from = '2027-01-09', to = '2027-01-15'): Promise<StatsData> =>
  (h.entries as typeof h.entries & Reader).statsRange(from, to, NY);

async function withEntries(...entries: Entry[]): Promise<Harness> {
  const h = await openHarness();
  for (const e of entries) await h.db.entries.put({ ...e, dirty: 1, localSeq: 1 } as EntryRecord);
  return h;
}
const ids = (data: StatsData): string[] => data.entries.map((e: Entry) => e.id);
const NOTHING = { sleep: null, feeds: null, diapers: null, outings: null, medicine: null, temperature: null };

describe('S-01.8 statsRange', () => {
  test('S-01.8 an empty store', async () => {
    const h = await openHarness();
    expect(await read(h)).toEqual({ now: NOW, entries: [], unreadable: 0, first: NOTHING });
  });

  test('S-01.8 live entries of all kinds, by start, with the clock reading', async () => {
    const h = await withEntries(
      reading(6, est('2027-01-14 09:00')),
      diaper(2, est('2027-01-10 09:00')),
      solids(4, est('2027-01-12 09:00')),
      sleep(1, est('2027-01-09 09:00'), est('2027-01-09 10:00')),
      dose(5, est('2027-01-13 09:00')),
      outing(3, est('2027-01-11 09:00')),
      bottle(7, est('2027-01-15 09:00')),
    );
    const data = await read(h);
    expect(data.now).toBe(NOW);
    expect(ids(data)).toEqual([1, 2, 3, 4, 5, 6, 7].map(uid));
    expect(data.unreadable).toBe(0);
  });

  test('S-01.8 finds sleeps and feeds that began before the range, up to 2 days before', async () => {
    const h = await withEntries(
      night(1, est('2027-01-08 21:00'), est('2027-01-09 05:00')), // ends inside the range
      bottle(2, est('2027-01-07 01:00')), // the feed before the first one
      diaper(3, est('2026-12-01 09:00')), // long before: not read
    );
    const data = await read(h);
    expect(ids(data)).toEqual([uid(2), uid(1)]);
    expect(data.first.diapers).toBe(est('2026-12-01 09:00'));
  });

  test('S-01.8 finds a running timer whatever its age', async () => {
    const h = await withEntries(sleep(1, NOW - 40 * DAY, null), nursing(2, NOW - 10 * MIN, null));
    expect(ids(await read(h))).toEqual([uid(1), uid(2)]);
  });

  test('S-01.8 / D-05 deleted entries are not returned, running ones neither', async () => {
    const h = await withEntries(
      sleep(1, est('2027-01-12 09:00'), est('2027-01-12 10:00'), 'nap', { deleted: 1 }),
      night(2, NOW - HOUR, null, { deleted: 1 }),
      diaper(3, est('2027-01-12 09:00'), { deleted: 1 }),
      diaper(4, est('2027-01-12 11:00')),
    );
    const data = await read(h);
    expect(ids(data)).toEqual([uid(4)]);
    expect(data.unreadable).toBe(0);
  });

  test('S-01.8 counts the entries that cannot be read and leaves them out', async () => {
    const h = await withEntries(
      diaper(1, est('2027-01-12 09:00')),
      diaper(2, est('2027-01-12 10:00'), { startZone: 'Mars/Olympus' }),
      sleep(3, est('2027-01-13 10:00'), est('2027-01-13 11:00'), 'dream'),
      sleep(4, est('2027-01-10 10:00'), est('2027-01-11 11:00')), // 25 h: too long to be valid
      sleep(5, NOW - HOUR, null, 'dream'), // running and unreadable: counted once
      diaper(6, est('2027-01-12 11:00'), { startZone: 'Mars/Olympus', deleted: 1 }), // deleted: not counted
    );
    const data = await read(h);
    expect(ids(data)).toEqual([uid(1)]);
    expect(data.unreadable).toBe(4);
  });

  test('S-01.8 first is the earliest start of each group, however old', async () => {
    const h = await withEntries(
      sleep(1, est('2026-03-01 09:00'), est('2026-03-01 10:00')),
      sleep(2, est('2027-01-12 09:00'), est('2027-01-12 10:00')),
      solids(3, est('2026-04-01 09:00')), // older than the first bottle
      bottle(4, est('2026-05-01 09:00')),
      diaper(5, est('2026-06-01 09:00')),
      outing(6, est('2026-07-01 09:00')),
      dose(7, est('2026-08-01 09:00')),
      reading(8, est('2026-09-01 09:00')),
    );
    expect((await read(h)).first).toEqual({
      sleep: est('2026-03-01 09:00'),
      feeds: est('2026-04-01 09:00'),
      diapers: est('2026-06-01 09:00'),
      outings: est('2026-07-01 09:00'),
      medicine: est('2026-08-01 09:00'),
      temperature: est('2026-09-01 09:00'),
    });
  });

  test('S-01.8 first skips deleted entries', async () => {
    const h = await withEntries(
      sleep(1, est('2026-03-01 09:00'), est('2026-03-01 10:00'), 'nap', { deleted: 1 }),
      sleep(2, est('2026-12-01 09:00'), est('2026-12-01 10:00')),
      solids(3, est('2026-04-01 09:00'), { deleted: 1 }),
      nursing(4, est('2026-05-01 09:00'), est('2026-05-01 09:20')),
      diaper(5, est('2026-06-01 09:00'), { deleted: 1 }),
    );
    expect((await read(h)).first).toEqual({
      ...NOTHING,
      sleep: est('2026-12-01 09:00'),
      feeds: est('2026-05-01 09:00'),
    });
  });
});

describe('S-01 from the store to the sleep figures', () => {
  const figures = async (h: Harness, from: string, to: string) => sleepFigures(await read(h, from, to), statsDays(from, to, NY), NY);

  test('S-01.6 a timer forgotten for 40 days is reported, not added', async () => {
    const got = await figures(await withEntries(sleep(1, NOW - 40 * DAY, null)), '2027-01-09', '2027-01-15');
    expect(got.longTimers).toBe(1);
    expect(got.perDay.days.map((d) => d.totalMs)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  test('S-01.8 a nap at the end of a past range: the night that starts after the range is seen', async () => {
    const h = await withEntries(
      sleep(1, est('2027-01-12 23:00'), est('2027-01-13 01:00')),
      night(2, est('2027-01-13 00:30'), est('2027-01-13 06:00')),
    );
    const got = await figures(h, '2027-01-12', '2027-01-12');
    expect([got.perDay.days[0]!.napMs, got.perDay.days[0]!.nightMs]).toEqual([90 * MIN, 0]);
  });
});

describe('S-02 from the store to the feed figures', () => {
  test('S-02.2 S-01.8 solids as the last feed of the day before the range make the pair into its first day', async () => {
    const h = await withEntries(
      bottle(1, est('2027-01-09 09:00')), // so that the log does not start on the day before
      bottle(2, est('2027-01-11 07:00')),
      bottle(3, est('2027-01-11 13:00')),
      bottle(4, est('2027-01-11 19:00')),
      solids(5, est('2027-01-11 22:00')),
      bottle(6, est('2027-01-12 08:00')),
      bottle(7, est('2027-01-12 14:00')),
      bottle(8, est('2027-01-12 20:00')),
    );
    const got = feedFigures(await read(h, '2027-01-12', '2027-01-12'), statsDays('2027-01-12', '2027-01-12', NY), NY, 'us');
    // 22:00 to 08:00 is 10 h, then 6 h and 6 h.
    expect(got.between).toEqual({ meanMs: (22 * HOUR) / 3, pairs: 3 });
    expect(got.days[0]!.betweenMs).toBe((22 * HOUR) / 3);
  });
});

describe('S-01.8 the edges of the read (design 7.1)', () => {
  const figures = async (h: Harness, from: string, to: string) => sleepFigures(await read(h, from, to), statsDays(from, to, NY), NY);

  test('S-01.8 of the 24 hours after the range only the naps and nights are returned, and none is counted', async () => {
    const h = await withEntries(
      night(1, est('2027-01-13 00:00'), est('2027-01-13 01:00')),
      night(2, est('2027-01-13 23:59'), est('2027-01-14 01:00')),
      night(3, est('2027-01-14 00:00'), est('2027-01-14 01:00')), // 24 h after: not read
      sleep(4, est('2027-01-13 09:00'), est('2027-01-13 10:00')), // a nap
      sleep(9, est('2027-01-13 11:00'), est('2027-01-13 12:00'), 'dream'), // neither nap nor night
      diaper(5, est('2027-01-13 09:00')),
      diaper(6, est('2027-01-13 10:00'), { startZone: 'Mars/Olympus' }),
      night(7, est('2027-01-13 02:00'), est('2027-01-13 03:00'), { deleted: 1 }),
      night(8, est('2027-01-13 04:00'), est('2027-01-13 05:00'), { startZone: 'Mars/Olympus' }),
    );
    const data = await read(h, '2027-01-12', '2027-01-12');
    expect(ids(data)).toEqual([uid(1), uid(4), uid(2)]);
    expect(data.unreadable).toBe(0);
    const days = statsDays('2027-01-12', '2027-01-12', NY);
    const got = sleepFigures(data, days, NY);
    expect(got.perDay.days.map((d) => [d.totalMs, d.state])).toEqual([[0, 'before']]);
    expect(got.longest.days.map((d) => d.longestMs)).toEqual([null]);
    expect(dayStates(days, data, 'sleep')).toEqual(['before']);
    expect(got.longTimers).toBe(0);
  });

  test.each([
    ['later', '22:00', '23:00', '01:00', 1 * HOUR],
    // Joined without a gap: one stretch, which ended on the 13th, outside the range.
    ['from 00:00 on', '20:00', '00:00', '00:00', null],
  ])('S-01.8 a night %s, after the range, adds to no day, nor does the evening before it', async (_label, from, to, nextFrom, longest) => {
    const end = to === '00:00' ? est('2027-01-13 00:00') : est(`2027-01-12 ${to}`);
    const h = await withEntries(night(1, est(`2027-01-12 ${from}`), end), night(2, est(`2027-01-13 ${nextFrom}`), est('2027-01-13 06:00')));
    const got = await figures(h, '2027-01-12', '2027-01-12');
    // Both nights are in the bar of the 13th; the stretch keeps its own rule.
    expect(got.perDay.days.map((d) => [d.day, d.totalMs])).toEqual([['2027-01-12', 0]]);
    expect(got.longest.days.map((d) => d.longestMs)).toEqual([longest]);
  });

  test.each(['night', 'nap'])('S-01.2 a %s from 00:00 gives the same longest stretches for a range of one day or two', async (type) => {
    const h = await withEntries(
      night(1, est('2027-01-11 20:00'), est('2027-01-12 00:00')),
      sleep(2, est('2027-01-12 00:00'), est('2027-01-12 06:00'), type),
    );
    const longest = async (from: string, to: string) => (await figures(h, from, to)).longest.days.map((d) => d.longestMs);
    expect(await longest('2027-01-11', '2027-01-11')).toEqual([null]);
    expect(await longest('2027-01-11', '2027-01-12')).toEqual([null, 10 * HOUR]);
  });

  test('S-01.8 first and the states of an entry at exactly now', async () => {
    const h = await withEntries(diaper(1, NOW), sleep(2, NOW, null));
    const data = await read(h);
    expect(data.first).toEqual({ ...NOTHING, diapers: NOW, sleep: NOW });
    // The nap of no length takes part: a minute later the same read has its minute.
    const later = sleepFigures({ ...data, now: NOW + MIN }, statsDays('2027-01-15', '2027-01-15', NY), NY);
    expect(later.perDay.days[0]!.napMs).toBe(MIN);
  });

  test('S-01.8 / D-11 the read window follows the home zone at both ends', async () => {
    const jst = (wall: string) => Date.parse(`${wall.replace(' ', 'T')}:00+09:00`);
    // Range 10 to 12 January in Tokyo: read from 8 January 00:00 to 13 January 00:00, naps and nights 24 hours more.
    const h = await withEntries(
      diaper(1, jst('2027-01-07 23:59')),
      diaper(2, jst('2027-01-08 00:00')),
      diaper(3, jst('2027-01-12 23:59')),
      diaper(4, jst('2027-01-13 00:00')),
      night(5, jst('2027-01-13 23:59'), jst('2027-01-14 01:00')),
      night(6, jst('2027-01-14 00:00'), jst('2027-01-14 01:00')),
    );
    const data = await (h.entries as typeof h.entries & Reader).statsRange('2027-01-10', '2027-01-12', 'Asia/Tokyo');
    expect(ids(data)).toEqual([2, 3, 5].map(uid));
  });

  test('S-01.8 reads the entries only through an index and a range, never the whole table', async () => {
    const h = await withEntries(
      diaper(1, est('2027-01-12 09:00')),
      sleep(2, NOW - HOUR, null),
      outing(3, est('2027-01-04 09:00')),
    );
    const reads = ['get', 'getKey', 'getAll', 'getAllKeys', 'count', 'openCursor', 'openKeyCursor'] as const;
    const spies = (proto: object) => reads.map((name) => vi.spyOn(proto as Record<typeof name, (...args: unknown[]) => unknown>, name));
    const onStore = spies(IDBObjectStore.prototype);
    const onIndex = spies(IDBIndex.prototype);
    try {
      expect(ids(await read(h))).toHaveLength(3);
      expect(onStore.flatMap((s) => s.mock.calls)).toEqual([]);
      const ranges = onIndex.flatMap((s) => s.mock.calls.map((call) => call[0]));
      expect(ranges.length).toBeGreaterThan(0);
      // Dexie hands getAll an options object with the range as `query`.
      for (const range of ranges) expect((range as { query?: unknown } | undefined)?.query ?? range).toBeInstanceOf(IDBKeyRange);
    } finally {
      vi.restoreAllMocks();
    }
  });

  test('S-01.8 writes nothing, and returns the entries without the local fields', async () => {
    const h = await withEntries(
      diaper(1, est('2027-01-12 09:00')),
      sleep(2, NOW - 40 * DAY, null),
      diaper(3, est('2027-01-12 10:00'), { startZone: 'Mars/Olympus' }),
      night(4, est('2027-01-13 01:00'), est('2027-01-13 05:00')),
    );
    const stored = () => Promise.all(h.db.tables.map((t) => t.toArray()));
    const before = await stored();
    const data = await read(h, '2027-01-12', '2027-01-12');
    expect(await stored()).toEqual(before);
    expect(ids(data)).toEqual([2, 1, 4].map(uid));
    for (const e of data.entries) {
      expect(e).not.toHaveProperty('dirty');
      expect(e).not.toHaveProperty('localSeq');
    }
  });

  test('S-01.8 a timer over 24 h does not make a day first', async () => {
    const h = await withEntries(sleep(1, NOW - 40 * DAY, null), nursing(2, NOW - 3 * DAY, null));
    const data = await read(h);
    expect(data.first).toEqual(NOTHING);
    expect(dayStates(statsDays('2027-01-13', '2027-01-15', NY), data, 'feeds')).toEqual(['before', 'before', 'today']);
    expect(dayStates(statsDays('2027-01-13', '2027-01-15', NY), data, 'sleep')).toEqual(['before', 'before', 'today']);
  });

  test('S-01.8 first skips entries that cannot be read', async () => {
    const h = await withEntries(
      diaper(1, est('2026-03-01 09:00'), { startZone: 'Mars/Olympus' }),
      diaper(2, est('2026-06-01 09:00')),
    );
    expect((await read(h)).first.diapers).toBe(est('2026-06-01 09:00'));
  });

  test('S-01.8 / S-09 outings are read from 2 days before the Monday of the first week, other kinds not', async () => {
    // The range starts on Saturday the 9th; its week starts on Monday the 4th.
    const h = await withEntries(
      outing(1, est('2027-01-01 23:00')),
      outing(2, est('2027-01-02 00:00')),
      outing(3, est('2027-01-04 09:00')),
      diaper(4, est('2027-01-04 09:00')),
    );
    expect(ids(await read(h))).toEqual([uid(2), uid(3)]);
  });
});
