// #57, design outings-and-growth.md 8.2, 8.5, 4.4 and 9.6: the repository guards a details patch of a stopped breast
// feed, keeps zones, and reads an entry with its localSeq for the edit screen. NOW = 10:00 AM EST on 15 Jan 2027.
// Refusals that the repository already made before #57 (future end, overlap, 21 sides, over 24 h, running) are guards.
import { describe, expect, test } from 'vitest';
import type { BreastSegment } from '../../../src/domain/types';
import { ValidationError } from '../../../src/repo/errors';
import { CHI, NY, d, feedA, manySides, sd, z } from '../../fixtures/feed-sides';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

const NOW = z('15:00');

async function stored(segments: BreastSegment[] = feedA()) {
  const h = await openHarness({ now: NOW });
  const { entry } = await h.entries.create({ kind: 'feed', details: { method: 'breast', segments } });
  return { h, id: entry.id };
}
const patch = (h: Harness, id: string, segments: BreastSegment[]) =>
  h.entries.update(id, { details: { method: 'breast', segments } });

/** The patch is refused with a ValidationError and the stored record (localSeq included) does not change. */
async function refused(h: Harness, id: string, segments: BreastSegment[]): Promise<ValidationError> {
  const before = await h.db.entries.get(id);
  const err = await patch(h, id, segments).then(
    () => null,
    (x: unknown) => x,
  );
  expect(err).toBeInstanceOf(ValidationError);
  expect(await h.db.entries.get(id)).toEqual(before);
  return err as ValidationError;
}

describe('F-07.43 a details patch on a stopped breast feed', () => {
  test('F-07.43 Start on the first switch (a new 0-second side) throws start/after-first-switch and saves nothing', async () => {
    const { h, id } = await stored();
    const err = await refused(h, id, [sd('left', z('02:10'), z('02:10')), feedA()[1]!, feedA()[2]!]);
    expect(err.issues).toContainEqual({ field: 'start', code: 'after-first-switch' });
  });

  test('F-07.43 End on the last switch throws end/after-last-switch and saves nothing', async () => {
    const { h, id } = await stored();
    const err = await refused(h, id, [feedA()[0]!, feedA()[1]!, sd('left', z('02:20'), z('02:20'))]);
    expect(err.issues).toContainEqual({ field: 'end', code: 'after-last-switch' });
  });

  test('F-07.43 a switch on its neighbour throws details.segments/zero-length and saves nothing', async () => {
    const { h, id } = await stored();
    const err = await refused(h, id, [sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:10')), sd('left', z('02:10'), z('02:31'))]);
    expect(err.issues).toContainEqual({ field: 'details.segments', code: 'zero-length' });
  });

  test('F-07.43 a second 0-second side beside a stored one is refused', async () => {
    const zeroed = [sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:10')), sd('left', z('02:10'), z('02:20')), sd('right', z('02:20'), z('02:30'))];
    const { h, id } = await stored(zeroed);
    const err = await refused(h, id, [zeroed[0]!, zeroed[1]!, zeroed[2]!, sd('right', z('02:20'), z('02:20')), sd('left', z('02:20'), z('02:30'))]);
    expect(err.issues).toContainEqual({ field: 'details.segments', code: 'zero-length' });
  });

  test('F-07.43 a stored 0-second side passes: another side can still be changed', async () => {
    const zeroed = [sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:10')), sd('left', z('02:10'), z('02:20'))];
    const { h, id } = await stored(zeroed);
    const changed = [sd('right', z('02:00'), z('02:10')), zeroed[1]!, zeroed[2]!];
    const { entry } = await patch(h, id, changed);
    expect(entry.details).toEqual({ method: 'breast', segments: changed });
    expect(await h.entries.get(id)).toEqual(entry);
  });

  test('F-07.43 an end 6 minutes in the future is refused', async () => {
    const { h, id } = await stored();
    await refused(h, id, [feedA()[0]!, feedA()[1]!, sd('left', z('02:20'), z('15:06'))]);
  });

  test('F-07.43 overlapping sides are refused', async () => {
    const { h, id } = await stored();
    await refused(h, id, [sd('left', z('02:00'), z('02:10')), sd('right', z('02:05'), z('02:20')), feedA()[2]!]);
  });

  test('F-07.43 21 sides are refused', async () => {
    const { h, id } = await stored(manySides(20));
    await refused(h, id, manySides(21));
  });

  test('F-07.43 more than 24 hours from start to end is refused', async () => {
    const { h, id } = await stored();
    // A ends 02:31Z on 15 Jan; 24 h and 1 min before that is 02:30Z on 14 Jan
    await refused(h, id, [sd('left', Date.parse('2027-01-14T02:30:00Z'), z('02:10')), feedA()[1]!, feedA()[2]!]);
  });

  test('F-07.43 a running feed refuses a details patch', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await h.entries.startBreastFeed('left', { start: z('14:50') });
    await refused(h, entry.id, [sd('right', z('14:50'), z('14:55'))]);
  });
});

describe('F-07.44 zones and instants are stored as given', () => {
  test('F-07.44 a feed that started in Chicago and ended in New York keeps both after a switch is moved', async () => {
    const mixed = [sd('left', z('02:00'), z('02:10'), CHI, CHI), sd('right', z('02:10'), z('02:20'), CHI, NY)];
    const { h, id } = await stored(mixed);
    h.zone.current = 'Asia/Kolkata'; // the phone's zone at the time of the edit must not leak in
    const moved = [sd('left', z('02:00'), z('02:12'), CHI, CHI), sd('right', z('02:12'), z('02:20'), CHI, NY)];
    const { entry } = await patch(h, id, moved);
    expect(entry.details).toEqual({ method: 'breast', segments: moved });
    expect(entry).toMatchObject({ start: z('02:00'), startZone: CHI, end: z('02:20'), endZone: NY });
  });

  test('F-07.44 instants in the repeated autumn hour are stored unchanged', async () => {
    const autumn = [sd('left', d('04:50'), d('06:20')), sd('right', d('06:20'), d('07:10'))];
    const { h, id } = await stored(autumn);
    const changed = [sd('right', d('04:50'), d('06:20')), autumn[1]!];
    const { entry } = await patch(h, id, changed);
    expect(entry.details).toEqual({ method: 'breast', segments: changed });
    expect(entry).toMatchObject({ start: d('04:50'), end: d('07:10') });
  });
});

describe('F-07.54 getForEdit', () => {
  test('F-07.54 gives the entry and its localSeq, which follows each write', async () => {
    const { h, id } = await stored();
    expect(await h.entries.getForEdit('feed', id)).toEqual({ entry: await h.entries.get(id), localSeq: 1 });
    await h.entries.update(id, { comment: 'synthetic note' });
    const second = await h.entries.getForEdit('feed', id);
    expect(second).toEqual({ entry: await h.entries.get(id), localSeq: 2 });
    expect(second!.entry.comment).toBe('synthetic note');
    expect(second!.entry).not.toHaveProperty('localSeq');
    expect(second!.entry).not.toHaveProperty('dirty');
  });

  test('F-07.54 a missing id is undefined', async () => {
    const h = await openHarness({ now: NOW });
    expect(await h.entries.getForEdit('feed', '11111111-1111-4111-8111-111111111111')).toBeUndefined();
  });

  test('F-07.54 a deleted entry is undefined', async () => {
    const { h, id } = await stored();
    await h.entries.softDelete(id);
    expect(await h.entries.getForEdit('feed', id)).toBeUndefined();
  });

  test('F-07.54 an entry of another kind is undefined', async () => {
    const { h, id } = await stored();
    expect(await h.entries.getForEdit('sleep', id)).toBeUndefined();
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    expect(await h.entries.getForEdit('feed', entry.id)).toBeUndefined();
  });

  test.each<[string, Record<string, unknown>]>([
    ['segments that are not a list', { details: { method: 'breast', segments: {} } }],
    ['no details', { details: null }],
    ['a start that does not match the first side', { start: z('01:00') }],
  ])('F-07.54 an invalid record (%s) is undefined', async (_name, damage) => {
    const { h, id } = await stored();
    const rec = await h.db.entries.get(id);
    await h.db.entries.put({ ...rec, ...damage } as never);
    expect(await h.entries.getForEdit('feed', id)).toBeUndefined();
  });
});

describe('F-07.54 getForEdit and what a save can be checked against', () => {
  test.each<[string, unknown]>([
    ['no localSeq', undefined],
    ['a text', '1'],
    ['a fraction', 1.5],
    ['an unsafe integer', 2 ** 53],
  ])('F-07.54 a record with %s as localSeq is undefined', async (_name, localSeq) => {
    const { h, id } = await stored();
    const rec = await h.db.entries.get(id);
    await h.db.entries.put({ ...rec, localSeq } as never);
    expect(await h.entries.getForEdit('feed', id)).toBeUndefined();
  });

  test('F-07.54 a stored feed dated in the future still opens', async () => {
    const { h, id } = await stored();
    h.clock.set(z('02:00') - 86_400_000);
    expect(await h.entries.getForEdit('feed', id)).toEqual({ entry: await h.entries.get(id), localSeq: 1 });
  });
});
