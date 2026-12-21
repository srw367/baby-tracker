// Verifier 118 follow-up (issue #35 comments, item 2): repository coverage for moving a running breast feed's start
// (the #36 Change on the running feed screen). F-04.27 (design entry-logging-ui 6.2, 10).
//
// NOTE: the behaviour exists since #36, so these are coverage tests and are expected to PASS now (they pin the rules for #35).
//
// Hand-calculated fixture (harness NOW = 2027-01-16T03:00Z = 10:00 PM EST, zone New York):
//   Left starts at NOW - 30 min (9:30 PM EST), Switch to Right at NOW - 10 min (9:50 PM EST), Right still open.
//   Moving the start to NOW - 40 min (9:20 PM EST) moves segment 0's start and the entry start; segment 0's end (9:50 PM) stays.
import { describe, expect, test } from 'vitest';
import { ValidationError } from '../../../src/repo/errors';
import { CHI, MIN, NOW, NY } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

type Seg = { side: string; start: number; startZone: string; end: number | null; endZone: string | null };
const segs = async (h: Harness, id: string) => ((await h.db.entries.get(id))!.details as unknown as { segments: Seg[] }).segments;

async function twoSegmentFeed(h: Harness) {
  const { entry } = await h.entries.startBreastFeed('left', { start: NOW - 30 * MIN });
  await h.entries.switchSide(entry.id, NOW - 10 * MIN);
  return entry.id;
}

describe('F-04.27 update(id, { start }) on a running breast feed', () => {
  test('F-04.27 two segments after a Switch: the start moves segment 0 and the entry; startZone and the other segment are kept', async () => {
    const h = await openHarness();
    const id = await twoSegmentFeed(h);
    h.zone.current = CHI; // the phone travelled: the stored zones must not change
    const before = (await h.db.entries.get(id))!;
    await h.entries.update(id, { start: NOW - 40 * MIN });
    const after = (await h.db.entries.get(id))!;
    expect(after).toMatchObject({ start: NOW - 40 * MIN, startZone: NY, end: null, endZone: null, running: 1, localSeq: before.localSeq + 1, dirty: 1 });
    expect(await segs(h, id)).toEqual([
      { side: 'left', start: NOW - 40 * MIN, startZone: NY, end: NOW - 10 * MIN, endZone: NY },
      { side: 'right', start: NOW - 10 * MIN, startZone: NY, end: null, endZone: null },
    ]);
  });

  test('F-04.27 a start 1 min before the first switch (9:49 PM) is accepted', async () => {
    const h = await openHarness();
    const id = await twoSegmentFeed(h);
    await h.entries.update(id, { start: NOW - 11 * MIN });
    expect((await h.db.entries.get(id))!.start).toBe(NOW - 11 * MIN);
    expect((await segs(h, id))[0]!.start).toBe(NOW - 11 * MIN);
  });

  test('F-04.27 a start past the first segment end (9:55 PM, switch at 9:50 PM): ValidationError details.segments[0].end/before-start, nothing written', async () => {
    const h = await openHarness();
    const id = await twoSegmentFeed(h);
    const before = await h.db.entries.get(id);
    let caught: unknown;
    try {
      await h.entries.update(id, { start: NOW - 5 * MIN });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ValidationError);
    expect((caught as ValidationError).issues).toContainEqual({ field: 'details.segments[0].end', code: 'before-start' });
    expect(await h.db.entries.get(id)).toEqual(before);
  });

  test('F-04.27 a start in the future (more than 5 min ahead) is a ValidationError and nothing is written', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left', { start: NOW - 30 * MIN });
    const before = await h.db.entries.get(entry.id);
    await expect(h.entries.update(entry.id, { start: NOW + 6 * MIN })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.get(entry.id)).toEqual(before);
  });

  test('F-04.27 a start exactly 5 min ahead is accepted (the same tolerance as every start)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left', { start: NOW - 30 * MIN });
    await h.entries.update(entry.id, { start: NOW + 5 * MIN });
    expect((await h.db.entries.get(entry.id))!.start).toBe(NOW + 5 * MIN);
  });

  test('F-04.27 a single open segment: the start moves, the side and the open segment are kept', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('right', { start: NOW - 30 * MIN });
    await h.entries.update(entry.id, { start: NOW - 90 * MIN });
    expect((await h.db.entries.get(entry.id))!.start).toBe(NOW - 90 * MIN);
    expect(await segs(h, entry.id)).toEqual([{ side: 'right', start: NOW - 90 * MIN, startZone: NY, end: null, endZone: null }]);
  });

  test('F-04.27 start together with a details patch on a running feed is refused and nothing is written', async () => {
    const h = await openHarness();
    const id = await twoSegmentFeed(h);
    const before = await h.db.entries.get(id);
    await expect(
      h.entries.update(id, {
        start: NOW - 40 * MIN,
        details: { method: 'breast', segments: [{ side: 'left', start: NOW - 40 * MIN, end: NOW - 10 * MIN }] },
      }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.get(id)).toEqual(before);
  });

  test('F-04.27 start together with a comment patch moves the start and sets the comment in one write', async () => {
    const h = await openHarness();
    const id = await twoSegmentFeed(h);
    const before = await h.db.entries.get(id);
    await h.entries.update(id, { start: NOW - 40 * MIN, comment: 'burped' });
    const after = (await h.db.entries.get(id))!;
    expect(after.comment).toBe('burped');
    expect(after.start).toBe(NOW - 40 * MIN);
    expect(after.localSeq).toBe(before!.localSeq + 1);
  });

  test('F-04.27 on a STOPPED breast feed a start patch moves segments[0].start and the entry start only; zones and the other segment are kept (ADR 0042)', async () => {
    const h = await openHarness();
    const id = await twoSegmentFeed(h);
    await h.entries.stopTimer(id);
    h.zone.current = CHI; // the phone travelled: the stored zones must not change
    const before = (await h.db.entries.get(id))!;
    const segsBefore = await segs(h, id);
    await h.entries.update(id, { start: NOW - 40 * MIN });
    const after = (await h.db.entries.get(id))!;
    expect(after).toMatchObject({ start: NOW - 40 * MIN, startZone: NY, end: before.end, endZone: before.endZone, running: 0 });
    expect(await segs(h, id)).toEqual([{ ...segsBefore[0]!, start: NOW - 40 * MIN }, segsBefore[1]]);
  });

  test('F-04.27 the moved start is stored: it survives a restart with the segments still contiguous', async () => {
    const h = await openHarness();
    const id = await twoSegmentFeed(h);
    await h.entries.update(id, { start: NOW - 40 * MIN });
    const h2 = await h.reopen();
    expect((await h2.db.entries.get(id))!.start).toBe(NOW - 40 * MIN);
    const s = await segs(h2, id);
    expect(s[0]!.end).toBe(s[1]!.start);
  });
});
