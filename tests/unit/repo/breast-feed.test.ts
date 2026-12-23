// Breast feeds: one entry with ordered side segments (ADR 0011, design 2.4.1,
// 6.2, 6.5). Day bucketing, per-day side time and time-since-last are not here
// (#2, #10); undo of switchSide is #11.
import { describe, expect, test } from 'vitest';
import { currentSide, durationMs, feedingMs, sideMs } from '../../../src/domain/time-rules';
import type { FeedEntry } from '../../../src/domain/types';
import { ConflictError, NotFoundError, ValidationError } from '../../../src/repo/errors';
import { CHI, HOUR, MIN, NOW, NY, S0, manySegments } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

const KOLKATA = 'Asia/Kolkata';

/** Past-feed input, segments without zones (the repository fills them). */
const past = (segments: Array<Record<string, unknown>>, over: Record<string, unknown> = {}) =>
  ({ kind: 'feed' as const, details: { method: 'breast' as const, segments }, ...over }) as never;

const raw = async (h: Harness, id: string) => (await h.db.entries.get(id)) as unknown as FeedEntry & {
  dirty: number;
  localSeq: number;
};
const segsOf = (e: FeedEntry) => (e.details.method === 'breast' ? e.details.segments : []);

/** The design 2.4.1 example: left 9:00-9:12 PM, right 9:15-9:25 PM (EST). */
const example = () => [
  { side: 'left', start: S0, end: S0 + 12 * MIN },
  { side: 'right', start: S0 + 15 * MIN, end: S0 + 25 * MIN },
];

describe('F-01.1 a past breast feed typed in', () => {
  test('F-01.1 two segments save as ONE entry with start 9:00 PM and end 9:25 PM derived from the segments', async () => {
    const h = await openHarness({ now: S0 + HOUR });
    const { entry } = await h.entries.create(past(example()));
    expect(await h.db.entries.count()).toBe(1);
    expect(await raw(h, entry.id)).toMatchObject({
      kind: 'feed',
      start: S0,
      end: S0 + 25 * MIN,
      running: 0,
    });
  });

  test('F-01.1 omitted segment zones become zone() (and so do the derived entry zones)', async () => {
    const h = await openHarness({ now: S0 + HOUR, zone: CHI });
    const { entry } = await h.entries.create(past(example()));
    const stored = await raw(h, entry.id);
    expect(segsOf(stored)).toEqual([
      { side: 'left', start: S0, startZone: CHI, end: S0 + 12 * MIN, endZone: CHI },
      { side: 'right', start: S0 + 15 * MIN, startZone: CHI, end: S0 + 25 * MIN, endZone: CHI },
    ]);
    expect(stored).toMatchObject({ startZone: CHI, endZone: CHI });
  });

  test('F-01.1 / D-10 explicit segment zones are kept; entry zones mirror the first start and last end', async () => {
    const h = await openHarness({ now: S0 + HOUR, zone: KOLKATA });
    const { entry } = await h.entries.create(
      past([
        { side: 'left', start: S0, startZone: NY, end: S0 + 12 * MIN, endZone: CHI },
        { side: 'right', start: S0 + 15 * MIN, startZone: CHI, end: S0 + 25 * MIN, endZone: CHI },
      ]),
    );
    const stored = await raw(h, entry.id);
    expect(segsOf(stored)[0]).toMatchObject({ startZone: NY, endZone: CHI });
    expect(stored).toMatchObject({ startZone: NY, endZone: CHI, start: S0, end: S0 + 25 * MIN });
  });

  test('F-01.1 the stored feed has the derived values from the design example: duration 25, feeding 22, left 12, right 10 min', async () => {
    const h = await openHarness({ now: S0 + HOUR });
    const { entry } = await h.entries.create(past(example()));
    const stored = await raw(h, entry.id);
    expect(durationMs(stored, S0 + HOUR)).toBe(25 * MIN);
    expect(feedingMs(stored, S0 + HOUR)).toBe(22 * MIN);
    expect(sideMs(stored, 'left', S0 + HOUR)).toBe(12 * MIN);
    expect(sideMs(stored, 'right', S0 + HOUR)).toBe(10 * MIN);
  });

  test('F-01.1 a single-side feed (one segment) saves too, and survives a restart', async () => {
    const h = await openHarness({ now: S0 + HOUR });
    const { entry } = await h.entries.create(past([{ side: 'right', start: S0, end: S0 + 8 * MIN }]));
    const h2 = await h.reopen();
    const stored = await raw(h2, entry.id);
    expect(segsOf(stored)).toHaveLength(1);
    expect(stored).toMatchObject({ start: S0, end: S0 + 8 * MIN });
  });

  test('F-01.1 a gap between segments and two segments in a row on the same side are accepted', async () => {
    const h = await openHarness({ now: S0 + HOUR });
    await expect(
      h.entries.create(
        past([
          { side: 'left', start: S0, end: S0 + 5 * MIN },
          { side: 'left', start: S0 + 8 * MIN, end: S0 + 12 * MIN },
        ]),
      ),
    ).resolves.toBeDefined();
  });

  test('F-01.1 a feed with a comment and a typed location keeps them', async () => {
    const h = await openHarness({ now: S0 + HOUR });
    const { entry } = await h.entries.create(
      past(example(), { comment: 'sleepy feed', location: { placeId: null, name: 'Grandma' } }),
    );
    expect(await raw(h, entry.id)).toMatchObject({ comment: 'sleepy feed', location: { placeId: null, name: 'Grandma' } });
  });
});

describe('F-01.5 breast-feed validation through the repository', () => {
  const rejects = async (input: unknown, now = S0 + HOUR) => {
    const h = await openHarness({ now });
    await expect(h.entries.create(input as never)).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  };

  test('F-01.5 start passed to create for a breast feed is rejected', () =>
    rejects(past(example(), { start: S0 })));

  test('F-01.5 end passed to create for a breast feed is rejected', () =>
    rejects(past(example(), { end: S0 + 25 * MIN })));

  test('F-01.5 no segments is rejected', () => rejects(past([])));

  test('F-01.5 more than 20 segments is rejected', () => rejects(past(manySegments(21))));

  test('F-01.5 exactly 20 segments is accepted', async () => {
    const h = await openHarness({ now: S0 + HOUR });
    await expect(h.entries.create(past(manySegments(20)))).resolves.toBeDefined();
  });

  test('F-01.5 a side other than left or right is rejected', () =>
    rejects(past([{ side: 'both', start: S0, end: S0 + MIN }])));

  test('F-01.5 a segment with end before start is rejected', () =>
    rejects(past([{ side: 'left', start: S0 + 10 * MIN, end: S0 + 5 * MIN }])));

  test('F-01.5 a middle segment with end before start is rejected (L 0-5, R 10-8, L 12-20)', () =>
    rejects(
      past([
        { side: 'left', start: S0, end: S0 + 5 * MIN },
        { side: 'right', start: S0 + 10 * MIN, end: S0 + 8 * MIN },
        { side: 'left', start: S0 + 12 * MIN, end: S0 + 20 * MIN },
      ]),
    ));

  test('D-10 a middle segment with an invalid start zone is rejected', () =>
    rejects(
      past([
        { side: 'left', start: S0, end: S0 + 5 * MIN },
        { side: 'right', start: S0 + 6 * MIN, end: S0 + 8 * MIN, startZone: 'Mars/Phobos', endZone: NY },
        { side: 'left', start: S0 + 12 * MIN, end: S0 + 20 * MIN },
      ]),
    ));

  test('D-10 a middle segment with an invalid end zone is rejected', () =>
    rejects(
      past([
        { side: 'left', start: S0, end: S0 + 5 * MIN },
        { side: 'right', start: S0 + 6 * MIN, end: S0 + 8 * MIN, startZone: NY, endZone: 'Mars/Phobos' },
        { side: 'left', start: S0 + 12 * MIN, end: S0 + 20 * MIN },
      ]),
    ));

  test('D-10 a closed middle segment with endZone null is rejected', () =>
    rejects(
      past([
        { side: 'left', start: S0, end: S0 + 5 * MIN },
        { side: 'right', start: S0 + 6 * MIN, end: S0 + 8 * MIN, startZone: NY, endZone: null },
        { side: 'left', start: S0 + 12 * MIN, end: S0 + 20 * MIN },
      ]),
    ));

  test('F-01.5 segments out of order are rejected', () =>
    rejects(
      past([
        { side: 'left', start: S0 + 20 * MIN, end: S0 + 25 * MIN },
        { side: 'right', start: S0, end: S0 + 5 * MIN },
      ]),
    ));

  test('F-01.5 overlapping segments are rejected', () =>
    rejects(
      past([
        { side: 'left', start: S0, end: S0 + 10 * MIN },
        { side: 'right', start: S0 + 9 * MIN, end: S0 + 15 * MIN },
      ]),
    ));

  test('F-01.5 an open segment (end null) is rejected: create always makes a stopped entry', () =>
    rejects(past([{ side: 'left', start: S0, end: null }])));

  test('F-01.5 an open segment that is not the last is rejected', () =>
    rejects(
      past([
        { side: 'left', start: S0, end: null },
        { side: 'right', start: S0 + 5 * MIN, end: S0 + 9 * MIN },
      ]),
    ));

  test('F-06.3 a segment more than 5 min in the future is rejected', () =>
    rejects(past([{ side: 'left', start: S0 + HOUR, end: S0 + HOUR + 10 * MIN }]), S0 + 10 * MIN));

  test('F-01.5 a whole feed longer than 24 h is rejected', () =>
    rejects(
      past([
        { side: 'left', start: NOW - 24 * HOUR - 2 * MIN, end: NOW - 24 * HOUR },
        { side: 'right', start: NOW - 5 * MIN, end: NOW - MIN },
      ]),
      NOW,
    ));
});

describe('F-01.7 update of a breast feed', () => {
  async function stoppedFeed() {
    const h = await openHarness({ now: S0 + HOUR });
    const { entry } = await h.entries.create(
      past([
        { side: 'left', start: S0, startZone: CHI, end: S0 + 12 * MIN, endZone: CHI },
        { side: 'right', start: S0 + 15 * MIN, startZone: NY, end: S0 + 25 * MIN, endZone: NY },
      ]),
    );
    return { h, id: entry.id };
  }

  test('F-01.7 update replaces the segments and re-derives entry start/end; zones of unchanged segments are kept', async () => {
    const { h, id } = await stoppedFeed();
    h.zone.current = KOLKATA; // must not leak into the edit
    h.clock.advance(MIN);
    await h.entries.update(id, {
      details: {
        method: 'breast',
        segments: [
          { side: 'left', start: S0 + MIN, end: S0 + 12 * MIN },
          { side: 'right', start: S0 + 15 * MIN, end: S0 + 25 * MIN },
          { side: 'left', start: S0 + 30 * MIN, end: S0 + 40 * MIN },
        ],
      },
    });
    const stored = await raw(h, id);
    expect(segsOf(stored)).toEqual([
      { side: 'left', start: S0 + MIN, startZone: CHI, end: S0 + 12 * MIN, endZone: CHI },
      { side: 'right', start: S0 + 15 * MIN, startZone: NY, end: S0 + 25 * MIN, endZone: NY },
      // an added segment takes the entry's startZone (CHI, from the first segment)
      { side: 'left', start: S0 + 30 * MIN, startZone: CHI, end: S0 + 40 * MIN, endZone: CHI },
    ]);
    expect(stored).toMatchObject({
      start: S0 + MIN,
      startZone: CHI,
      end: S0 + 40 * MIN,
      endZone: CHI,
      running: 0,
    });
  });

  test('F-01.7 the update persists after a restart', async () => {
    const { h, id } = await stoppedFeed();
    await h.entries.update(id, {
      details: { method: 'breast', segments: [{ side: 'right', start: S0, end: S0 + 5 * MIN }] },
    });
    const h2 = await h.reopen();
    const stored = await raw(h2, id);
    expect(segsOf(stored)).toHaveLength(1);
    expect(stored).toMatchObject({ start: S0, end: S0 + 5 * MIN });
  });

  test('F-01.7 an invalid start or end in the patch of a stopped breast feed is rejected and nothing is written (valid ones: F-07.21, ADR 0042)', async () => {
    const { h, id } = await stoppedFeed();
    await expect(h.entries.update(id, { start: S0 + 25 * MIN })).rejects.toThrow(); // at the last segment end
    await expect(h.entries.update(id, { end: S0 })).rejects.toThrow(); // at the first segment start
    await expect(h.entries.update(id, { end: NOW + 10 * MIN })).rejects.toThrow(); // in the future
    expect(await raw(h, id)).toMatchObject({ start: S0, end: S0 + 25 * MIN, localSeq: 1 });
  });

  test('F-01.7 patching details of a running feed is rejected; location and comment can still be patched', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    await expect(
      h.entries.update(entry.id, {
        details: { method: 'breast', segments: [{ side: 'right', start: NOW, end: null }] },
      }),
    ).rejects.toThrow();
    await h.entries.update(entry.id, { comment: 'cluster feed', location: { placeId: null, name: 'Car' } });
    expect(await raw(h, entry.id)).toMatchObject({
      running: 1,
      comment: 'cluster feed',
      location: { placeId: null, name: 'Car' },
    });
  });

  test('F-01.7 an invalid replacement (overlap) is a ValidationError and changes nothing', async () => {
    const { h, id } = await stoppedFeed();
    const before = await raw(h, id);
    await expect(
      h.entries.update(id, {
        details: {
          method: 'breast',
          segments: [
            { side: 'left', start: S0, end: S0 + 10 * MIN },
            { side: 'right', start: S0 + 5 * MIN, end: S0 + 12 * MIN },
          ],
        },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await raw(h, id)).toEqual(before);
  });

  test('F-01.7 a stopped breast feed may be changed to a bottle feed (new details validated whole)', async () => {
    const { h, id } = await stoppedFeed();
    await h.entries.update(id, { details: { method: 'bottle', milk: 'breast_milk', amount: { value: 90, unit: 'ml' } } });
    expect((await raw(h, id)).details).toEqual({ method: 'bottle', milk: 'breast_milk', amount: { value: 90, unit: 'ml' } });
  });

  test('F-01.7 a bottle feed may be changed to a breast feed; entry times come from the new segments', async () => {
    const h = await openHarness({ now: S0 + HOUR });
    const { entry } = await h.entries.create({
      kind: 'feed',
      details: { method: 'bottle', milk: 'formula', amount: { value: 3, unit: 'oz' } },
      start: S0 + 40 * MIN,
    });
    await h.entries.update(entry.id, {
      details: { method: 'breast', segments: [{ side: 'left', start: S0, end: S0 + 10 * MIN }] },
    });
    expect(await raw(h, entry.id)).toMatchObject({ start: S0, end: S0 + 10 * MIN, running: 0 });
  });
});

describe('F-04.7 start a breast-feed timer', () => {
  test('F-04.7 startBreastFeed(left) saves a running feed with one open left segment starting at now() in zone()', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    const stored = await raw(h, entry.id);
    expect(stored).toMatchObject({
      kind: 'feed',
      running: 1,
      start: NOW,
      startZone: NY,
      end: null,
      endZone: null,
      createdBy: h.deviceId,
      rev: null,
      deleted: 0,
      dirty: 1,
      localSeq: 1,
    });
    expect(segsOf(stored)).toEqual([{ side: 'left', start: NOW, startZone: NY, end: null, endZone: null }]);
    expect(currentSide(stored)).toBe('left');
  });

  test('F-04.7 startBreastFeed(right) opens a right segment', async () => {
    const h = await openHarness({ zone: CHI });
    const { entry } = await h.entries.startBreastFeed('right');
    expect(segsOf(await raw(h, entry.id))).toEqual([{ side: 'right', start: NOW, startZone: CHI, end: null, endZone: null }]);
  });

  test('F-04.7 the running feed shows in listRunning and as latestByKind(feed)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    expect((await h.entries.listRunning()).map((e) => e.id)).toEqual([entry.id]);
    expect((await h.entries.latestByKind('feed'))?.id).toBe(entry.id);
  });

  test('F-04.7 startBreastFeed takes a location and comment', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left', { comment: 'night feed', location: { placeId: null, name: 'Car' } });
    expect(entry).toMatchObject({ comment: 'night feed', location: { placeId: null, name: 'Car' } });
  });
});

describe('F-04.8 switch sides', () => {
  test('F-04.8 switchSideTo the other side switches at the given instant', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    const res = await h.entries.switchSideTo(entry.id, 'right', NOW + 6 * MIN);
    expect(res).not.toBeNull();
    expect(segsOf(await raw(h, entry.id))).toMatchObject([
      { side: 'left', end: NOW + 6 * MIN },
      { side: 'right', start: NOW + 6 * MIN, end: null },
    ]);
  });

  test('F-04.8 switchSideTo the side that is already open stores nothing and keeps the Undo of the last write', async () => {
    const h = await openHarness();
    const { entry, undo } = await h.entries.startBreastFeed('left');
    h.clock.advance(MIN);
    expect(await h.entries.switchSideTo(entry.id, 'left')).toBeNull();
    const stored = await raw(h, entry.id);
    expect(segsOf(stored)).toHaveLength(1);
    expect(stored).toMatchObject({ localSeq: 1 });
    expect(await h.entries.undoLast(undo)).not.toBeNull();
  });

  test('F-04.8 switchSideTo never ends a side before it started', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    await h.entries.switchSide(entry.id);
    await h.entries.switchSideTo(entry.id, 'left', NOW + 4 * MIN);
    const segs = segsOf(await raw(h, entry.id));
    expect(segs[1]).toMatchObject({ start: NOW + 10 * MIN, end: NOW + 10 * MIN });
    expect(segs[2]).toMatchObject({ side: 'left', start: NOW + 10 * MIN, end: null });
  });

  test('F-04.8 switchSide closes the open segment at now() with endZone = zone() and opens a right segment at the same instant', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    h.zone.current = CHI; // zone read fresh at the switch
    await h.entries.switchSide(entry.id);
    const stored = await raw(h, entry.id);
    expect(segsOf(stored)).toEqual([
      { side: 'left', start: NOW, startZone: NY, end: NOW + 10 * MIN, endZone: CHI },
      { side: 'right', start: NOW + 10 * MIN, startZone: CHI, end: null, endZone: null },
    ]);
    expect(stored).toMatchObject({ running: 1, end: null, endZone: null, start: NOW, startZone: NY, localSeq: 2, dirty: 1 });
    expect(currentSide(stored)).toBe('right');
  });

  test('F-04.8 switching again opens left; the entry stays one entry and stays running', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    await h.entries.switchSide(entry.id);
    h.clock.advance(7 * MIN);
    await h.entries.switchSide(entry.id);
    const stored = await raw(h, entry.id);
    expect(segsOf(stored).map((s) => [s.side, s.start - NOW, s.end === null ? null : s.end - NOW])).toEqual([
      ['left', 0, 10 * MIN],
      ['right', 10 * MIN, 17 * MIN],
      ['left', 17 * MIN, null],
    ]);
    expect(stored).toMatchObject({ running: 1, end: null, localSeq: 3 });
    expect(await h.db.entries.count()).toBe(1);
    expect(currentSide(stored)).toBe('left');
  });

  test('F-04.8 switchSide(id, at) closes and opens at the given instant, not now()', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    await h.entries.switchSide(entry.id, NOW + 6 * MIN);
    const segs = segsOf(await raw(h, entry.id));
    expect(segs[0]).toMatchObject({ end: NOW + 6 * MIN });
    expect(segs[1]).toMatchObject({ side: 'right', start: NOW + 6 * MIN, end: null });
  });

  test('F-04.8 the result carries the updated entry (running, two segments)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(MIN);
    const res = await h.entries.switchSide(entry.id);
    expect(res.entry.running).toBe(1);
    expect(segsOf(res.entry as FeedEntry)).toHaveLength(2);
  });
});

describe('F-04.9 the running feed survives the app being closed', () => {
  test('F-04.9 start, switch, restart, +5 min: still running on the right; per-side times exact to the ms', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    await h.entries.switchSide(entry.id);

    const h2 = await h.reopen();
    h2.clock.advance(5 * MIN); // now = NOW + 15 min
    const running = await h2.entries.listRunning();
    expect(running.map((e) => e.id)).toEqual([entry.id]);
    const feed = running[0] as FeedEntry;
    const now = h2.deps.now();
    expect(currentSide(feed)).toBe('right');
    expect(sideMs(feed, 'left', now)).toBe(600_000);
    expect(sideMs(feed, 'right', now)).toBe(300_000);
    expect(feedingMs(feed, now)).toBe(900_000);
    expect(durationMs(feed, now)).toBe(900_000);
  });

  test('F-04.9 stopTimer then closes the open segment and the entry with the same end and zone', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    await h.entries.switchSide(entry.id);
    const h2 = await h.reopen();
    h2.clock.advance(5 * MIN);
    h2.zone.current = CHI;
    const res = await h2.entries.stopTimer(entry.id);
    const stored = await raw(h2, entry.id);
    const segs = segsOf(stored);
    expect(segs[1]).toMatchObject({ side: 'right', start: NOW + 10 * MIN, end: NOW + 15 * MIN, endZone: CHI });
    expect(stored).toMatchObject({ running: 0, end: NOW + 15 * MIN, endZone: CHI, start: NOW, startZone: NY });
    expect(stored.end).toBe(segs[segs.length - 1]!.end);
    expect(stored.endZone).toBe(segs[segs.length - 1]!.endZone);
    expect(res.entry).toMatchObject({ running: 0, end: NOW + 15 * MIN });
    expect(sideMs(stored, 'left', NOW + 99 * HOUR)).toBe(10 * MIN);
    expect(sideMs(stored, 'right', NOW + 99 * HOUR)).toBe(5 * MIN);
    expect(await h2.entries.listRunning()).toEqual([]);
  });

  test('F-04.9 stopping with no switch closes the single open segment', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('right');
    h.clock.advance(12 * MIN);
    await h.entries.stopTimer(entry.id);
    const stored = await raw(h, entry.id);
    expect(segsOf(stored)).toEqual([{ side: 'right', start: NOW, startZone: NY, end: NOW + 12 * MIN, endZone: NY }]);
    expect(stored).toMatchObject({ running: 0, end: NOW + 12 * MIN, endZone: NY });
  });

  test('F-04.9 stopTimer(id, at) closes the open segment and the entry at the given instant', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(30 * MIN);
    await h.entries.stopTimer(entry.id, NOW + 20 * MIN);
    const stored = await raw(h, entry.id);
    expect(segsOf(stored)[0]).toMatchObject({ end: NOW + 20 * MIN });
    expect(stored.end).toBe(NOW + 20 * MIN);
  });

  test('F-04.9 stopping a feed older than 24 h without a corrected end is a ValidationError and it keeps running', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(24 * HOUR + MIN);
    await expect(h.entries.stopTimer(entry.id)).rejects.toBeInstanceOf(ValidationError);
    const stored = await raw(h, entry.id);
    expect(stored).toMatchObject({ running: 1, end: null, localSeq: 1 });
    expect(segsOf(stored)[0]!.end).toBeNull();
  });
});

describe('F-04.10 switchSide and stopTimer error cases', () => {
  test('F-04.10 switchSide on a stopped feed is a ConflictError', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(MIN);
    await h.entries.stopTimer(entry.id);
    await expect(h.entries.switchSide(entry.id)).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.10 switchSide on a deleted running feed is a ConflictError', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    await h.entries.softDelete(entry.id);
    await expect(h.entries.switchSide(entry.id)).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.10 switchSide on a bottle feed is a ConflictError', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({
      kind: 'feed',
      details: { method: 'bottle', milk: 'formula', amount: { value: 3, unit: 'oz' } },
    });
    await expect(h.entries.switchSide(entry.id)).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.10 switchSide on a running sleep is a ConflictError', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    await expect(h.entries.switchSide(entry.id)).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.10 switchSide on an unknown id is a NotFoundError', async () => {
    const h = await openHarness();
    await expect(h.entries.switchSide('99999999-9999-4999-8999-999999999999')).rejects.toBeInstanceOf(NotFoundError);
  });

  test("F-04.10 switchSide with `at` before the open segment's start is a ValidationError and changes nothing", async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    const before = await raw(h, entry.id);
    await expect(h.entries.switchSide(entry.id, NOW - MIN)).rejects.toBeInstanceOf(ValidationError);
    expect(await raw(h, entry.id)).toEqual(before);
  });

  test('F-04.10 switchSide with `at` more than 5 min in the future is a ValidationError', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(MIN);
    await expect(h.entries.switchSide(entry.id, h.clock.t + 6 * MIN)).rejects.toBeInstanceOf(ValidationError);
  });

  test('F-01.5 switching past 20 segments is a ValidationError (the 20th segment is allowed, the 21st is not)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    for (let i = 1; i < 20; i += 1) {
      h.clock.advance(MIN);
      await h.entries.switchSide(entry.id); // segment count now i + 1
    }
    expect(segsOf(await raw(h, entry.id))).toHaveLength(20);
    h.clock.advance(MIN);
    await expect(h.entries.switchSide(entry.id)).rejects.toBeInstanceOf(ValidationError);
    expect(segsOf(await raw(h, entry.id))).toHaveLength(20);
  });

  test('F-04.10 a rejected switch leaves the feed running on the same side and a later switch still works', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    await expect(h.entries.switchSide(entry.id, NOW - HOUR)).rejects.toBeInstanceOf(ValidationError);
    expect(currentSide(await raw(h, entry.id))).toBe('left');
    await h.entries.switchSide(entry.id);
    expect(currentSide(await raw(h, entry.id))).toBe('right');
  });
});

describe('D-10 breast-feed zones (design 3.3 breast-feed variant, storage side)', () => {
  test('D-10.2 left 02:00Z-02:10Z (New York -> Chicago), right 02:10Z-02:25Z (Chicago): zones, side times, duration', async () => {
    const t0 = Date.UTC(2027, 0, 15, 2, 0);
    const h = await openHarness({ now: t0, zone: NY });
    const { entry } = await h.entries.startBreastFeed('left');
    h.zone.current = CHI; // the phone changes zone; nothing is written
    h.clock.set(Date.UTC(2027, 0, 15, 2, 10));
    await h.entries.switchSide(entry.id);
    h.clock.set(Date.UTC(2027, 0, 15, 2, 25));
    await h.entries.stopTimer(entry.id);

    const stored = await raw(h, entry.id);
    expect(segsOf(stored)).toEqual([
      { side: 'left', start: t0, startZone: NY, end: t0 + 10 * MIN, endZone: CHI },
      { side: 'right', start: t0 + 10 * MIN, startZone: CHI, end: t0 + 25 * MIN, endZone: CHI },
    ]);
    expect(stored).toMatchObject({ start: t0, startZone: NY, end: t0 + 25 * MIN, endZone: CHI, running: 0 });
    const now = t0 + 99 * HOUR;
    expect(sideMs(stored, 'left', now)).toBe(10 * MIN);
    expect(sideMs(stored, 'right', now)).toBe(15 * MIN);
    expect(durationMs(stored, now)).toBe(25 * MIN);
  });

  test('D-10 the zone is read fresh at every step: start NY, switch KOLKATA, stop CHI', async () => {
    const h = await openHarness({ zone: NY });
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(5 * MIN);
    h.zone.current = KOLKATA;
    await h.entries.switchSide(entry.id);
    h.clock.advance(5 * MIN);
    h.zone.current = CHI;
    await h.entries.stopTimer(entry.id);
    expect(segsOf(await raw(h, entry.id))).toEqual([
      { side: 'left', start: NOW, startZone: NY, end: NOW + 5 * MIN, endZone: KOLKATA },
      { side: 'right', start: NOW + 5 * MIN, startZone: KOLKATA, end: NOW + 10 * MIN, endZone: CHI },
    ]);
  });
});

describe('D-04 / D-05 / D-06 for breast-feed writes', () => {
  test('D-06.1 start = localSeq 1, each switch +1, stop +1; always dirty, rev stays null', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    const seq = async () => (await raw(h, entry.id)).localSeq;
    expect(await seq()).toBe(1);
    h.clock.advance(MIN);
    await h.entries.switchSide(entry.id);
    expect(await seq()).toBe(2);
    h.clock.advance(MIN);
    await h.entries.stopTimer(entry.id);
    expect(await seq()).toBe(3);
    expect(await raw(h, entry.id)).toMatchObject({ dirty: 1, rev: null });
  });

  test('D-05 a running feed that is soft-deleted no longer counts as running, and a new feed timer may start', async () => {
    const h = await openHarness();
    const first = await h.entries.startBreastFeed('left');
    await h.entries.softDelete(first.entry.id);
    expect(await h.entries.listRunning()).toEqual([]);
    expect(await h.db.entries.count()).toBe(1);
    await expect(h.entries.startBreastFeed('right')).resolves.toBeDefined();
  });

  test('D-03 a breast-feed timer has a UUID id from uuid(), createdBy = deviceId, createdAt = updatedAt = now()', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left');
    expect(h.uuids.issued).toContain(entry.id);
    expect(entry).toMatchObject({ createdBy: h.deviceId, createdAt: NOW, updatedAt: NOW });
  });
});
