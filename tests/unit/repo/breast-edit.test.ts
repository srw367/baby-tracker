// #83, ADR 0042: edit a stopped breast feed's Start and End. Start moves the first segment's start, End moves the
// last segment's end; the entry's start/end mirror them. Inner segments and all zones stay (decision 217).
// Hand-calculated fixture (NOW = 2027-01-16T03:00Z; S0 = NOW - 60 min):
//   seg1 Left  S0+0  .. S0+10   zones start CHI, end NY
//   seg2 Right S0+10 .. S0+20   zones NY, NY
//   seg3 Left  S0+20 .. S0+30   zones NY, CHI
import { describe, expect, test } from 'vitest';
import { ValidationError } from '../../../src/repo/errors';
import { CHI, MIN, NOW, NY, S0, seg } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

async function stoppedFeed() {
  const h = await openHarness();
  const segments = [
    seg('left', S0, S0 + 10 * MIN, CHI, NY),
    seg('right', S0 + 10 * MIN, S0 + 20 * MIN),
    seg('left', S0 + 20 * MIN, S0 + 30 * MIN, NY, CHI),
  ];
  const { entry } = await h.entries.create({ kind: 'feed', details: { method: 'breast', segments } });
  return { h, entry, segments };
}
const segsOf = (e: unknown) => (e as { details: { segments: ReturnType<typeof seg>[] } }).details.segments;

describe('F-07 edit a stopped breast feed start and end (#83)', () => {
  test('F-07.21 updating the start moves only the first segment start and the entry start; inner segments and zones stay', async () => {
    const { h, entry, segments } = await stoppedFeed();
    const { entry: e } = await h.entries.update(entry.id, { start: S0 - 5 * MIN });
    expect(e.start).toBe(S0 - 5 * MIN);
    expect(e.startZone).toBe(CHI);
    expect(e.end).toBe(S0 + 30 * MIN);
    expect(e.endZone).toBe(CHI);
    expect(segsOf(e)).toEqual([{ ...segments[0]!, start: S0 - 5 * MIN }, segments[1], segments[2]]);
    expect(await h.entries.get(entry.id)).toEqual(e); // persisted, so it passed validation
  });

  test('F-07.21 updating the end moves only the last segment end and the entry end; inner segments and zones stay', async () => {
    const { h, entry, segments } = await stoppedFeed();
    const { entry: e } = await h.entries.update(entry.id, { end: S0 + 25 * MIN });
    expect(e.end).toBe(S0 + 25 * MIN);
    expect(e.endZone).toBe(CHI);
    expect(e.start).toBe(S0);
    expect(e.startZone).toBe(CHI);
    expect(segsOf(e)).toEqual([segments[0], segments[1], { ...segments[2]!, end: S0 + 25 * MIN }]);
    expect(await h.entries.get(entry.id)).toEqual(e);
  });

  test('F-07.21 end may be extended up to now (not past it); a one-side feed changes that side duration', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ kind: 'feed', details: { method: 'breast', segments: [seg('left', S0, S0 + 10 * MIN)] } });
    const { entry: e } = await h.entries.update(entry.id, { end: NOW });
    expect(e.end).toBe(NOW);
    expect(segsOf(e)[0]!.end).toBe(NOW);
  });

  test('F-07.21 start and end together in one update save as one write, one Undo restores the original entry exactly', async () => {
    const { h, entry } = await stoppedFeed();
    const before = await h.entries.get(entry.id);
    const { entry: e, undo } = await h.entries.update(entry.id, { start: S0 - 2 * MIN, end: S0 + 28 * MIN });
    expect(e.start).toBe(S0 - 2 * MIN);
    expect(e.end).toBe(S0 + 28 * MIN);
    await h.entries.undoLast(undo);
    const after = await h.entries.get(entry.id);
    expect(after).toEqual({ ...before, updatedAt: after!.updatedAt });
  });

  test('F-07.22 a start at or after the first segment end is rejected and saves nothing', async () => {
    const { h, entry } = await stoppedFeed();
    await h.entries.update(entry.id, { start: S0 - MIN }); // the feature must exist: a valid start edit saves
    const before = await h.db.entries.get(entry.id);
    for (const start of [S0 + 10 * MIN, S0 + 15 * MIN]) {
      const err = await h.entries.update(entry.id, { start }).catch((x: unknown) => x);
      expect(err).toBeInstanceOf(ValidationError);
      expect((err as ValidationError).issues.map((i) => i.field)).toContain('start');
      expect((err as ValidationError).issues.map((i) => i.code)).not.toContain('derived-from-segments');
      expect(await h.db.entries.get(entry.id)).toEqual(before);
    }
  });

  test('F-07.22 an end at or before the last segment start is rejected and saves nothing', async () => {
    const { h, entry } = await stoppedFeed();
    await h.entries.update(entry.id, { end: S0 + 29 * MIN }); // the feature must exist
    const before = await h.db.entries.get(entry.id);
    for (const end of [S0 + 20 * MIN, S0 + 15 * MIN]) {
      const err = await h.entries.update(entry.id, { end }).catch((x: unknown) => x);
      expect(err).toBeInstanceOf(ValidationError);
      expect((err as ValidationError).issues.map((i) => i.field)).toContain('end');
      expect((err as ValidationError).issues.map((i) => i.code)).not.toContain('derived-from-segments');
      expect(await h.db.entries.get(entry.id)).toEqual(before);
    }
  });

  test('F-07.22 an end in the future is rejected and saves nothing', async () => {
    const { h, entry } = await stoppedFeed();
    await h.entries.update(entry.id, { end: NOW }); // the feature must exist: now itself is allowed
    const before = await h.db.entries.get(entry.id);
    const err = await h.entries.update(entry.id, { end: NOW + MIN }).catch((x: unknown) => x);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues.map((i) => i.code)).not.toContain('derived-from-segments');
    expect(await h.db.entries.get(entry.id)).toEqual(before);
  });

  test('F-07.22 a running breast feed refuses an end edit (it is stopped with Stop) and saves nothing', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left', { start: S0 });
    const before = await h.db.entries.get(entry.id);
    await expect(h.entries.update(entry.id, { end: S0 + 10 * MIN })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.get(entry.id)).toEqual(before);
  });

  test('F-07.22 an end of null on a stopped breast feed is rejected and saves nothing (#83)', async () => {
    const { h, entry } = await stoppedFeed();
    const before = await h.db.entries.get(entry.id);
    await expect(h.entries.update(entry.id, { end: null })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.get(entry.id)).toEqual(before);
  });
});

describe('F-07 the start of a stopped breast feed with no length logged (#318)', () => {
  const empty = (side: 'left' | 'right', at: number) => seg(side, at, at, CHI, CHI);
  async function noLength(sides: Array<'left' | 'right'>) {
    const h = await openHarness();
    const { entry } = await h.entries.create({ kind: 'feed', details: { method: 'breast', segments: sides.map((s) => empty(s, S0)) } });
    return { h, entry };
  }
  test.each<[string, Array<'left' | 'right'>, number]>([
    ['left, later', ['left'], S0 + 20 * MIN],
    ['left, earlier', ['left'], S0 - 20 * MIN],
    ['both, later', ['left', 'right'], S0 + 20 * MIN],
    ['both, earlier', ['left', 'right'], S0 - 20 * MIN],
    ['right, one day earlier', ['right'], S0 - 24 * 60 * MIN],
  ])('F-07 %s: the whole feed moves and still has no length; one Undo restores it', async (_n, sides, to) => {
    const { h, entry } = await noLength(sides);
    const { entry: e, undo } = await h.entries.update(entry.id, { start: to });
    expect(e).toMatchObject({ start: to, startZone: CHI, end: to, endZone: CHI });
    expect(segsOf(e)).toEqual(sides.map((s) => empty(s, to)));
    expect(await h.entries.get(entry.id)).toEqual(e);
    await h.entries.undoLast(undo);
    expect(segsOf(await h.entries.get(entry.id))).toEqual(sides.map((s) => empty(s, S0)));
  });
});

describe('F-07 start and end saved together on a feed with no length logged (#318)', () => {
  const empty = (side: 'left' | 'right', at: number) => seg(side, at, at, CHI, CHI);
  async function noLength(sides: Array<'left' | 'right'>) {
    const h = await openHarness();
    const { entry } = await h.entries.create({ kind: 'feed', details: { method: 'breast', segments: sides.map((s) => empty(s, S0)) } });
    return { h, entry };
  }
  test('F-07 the same new time for both gives no length', async () => {
    const { h, entry } = await noLength(['left', 'right']);
    const { entry: e } = await h.entries.update(entry.id, { start: S0 - 20 * MIN, end: S0 - 20 * MIN });
    expect(segsOf(e)).toEqual([empty('left', S0 - 20 * MIN), empty('right', S0 - 20 * MIN)]);
  });
  test('F-07 a later end is a length, on the last side only', async () => {
    const { h, entry } = await noLength(['left', 'right']);
    const { entry: e } = await h.entries.update(entry.id, { start: S0 - 20 * MIN, end: S0 });
    expect(segsOf(e)).toEqual([empty('left', S0 - 20 * MIN), seg('right', S0 - 20 * MIN, S0, CHI, CHI)]);
  });
  test('F-07 an end before the new start is refused and nothing is written', async () => {
    const { h, entry } = await noLength(['left']);
    await expect(h.entries.update(entry.id, { start: S0 - 20 * MIN, end: S0 - 30 * MIN })).rejects.toThrow(ValidationError);
    expect(await h.entries.get(entry.id)).toEqual(entry);
  });
});

describe('F-07 an end at the start of a stopped breast feed with a length (#318)', () => {
  test('F-07 is refused as an end before the start, and nothing is written', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ kind: 'feed', details: { method: 'breast', segments: [seg('left', S0, S0 + 10 * MIN)] } });
    const err = await h.entries.update(entry.id, { end: S0 }).catch((x: unknown) => x);
    expect(err).toBeInstanceOf(ValidationError);
    expect((err as ValidationError).issues).toEqual([{ field: 'end', code: 'before-start' }]);
    expect(await h.entries.get(entry.id)).toEqual(entry);
  });
});
