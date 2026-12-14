// #12 (docs/design/export-import.md 5.4, 13 D-09.29): moving cleanDetails from repo/entries.ts to domain/rebuild.ts must
// not change what the repository stores. These cases pin the stored record of every kind, written by create/update with
// hand-written expected objects, so they hold BEFORE and AFTER the move (they are a regression net, not a new feature).
// The existing repository suites must also pass unchanged. Zones are filled by completeSegments before cleaning.
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { describe, expect, test } from 'vitest';
import { CHI, HOUR, MIN, NOW, NY, S0 } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

const stored = async (h: Harness, id: string) => (await h.db.entries.get(id)) as unknown as Record<string, unknown>;
const common = (h: Harness, id: string, over: Record<string, unknown>) => ({
  id,
  schemaVersion: SCHEMA_VERSION,
  createdBy: h.deviceId,
  createdAt: NOW,
  updatedAt: NOW,
  rev: null,
  deleted: 0,
  location: { placeId: 'home', name: 'Home' },
  comment: '',
  dirty: 1,
  localSeq: 1,
  ...over,
});

describe('D-09.29 the stored record of each kind is unchanged by the cleanDetails move', () => {
  test('D-09.29 diaper: create stores exactly the fields of data-model 2.2 and no extra key from the input details', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await h.entries.create({ kind: 'diaper', details: { type: 'wet', stray: 1 } as never });
    expect(await stored(h, entry.id)).toEqual(
      common(h, entry.id, { kind: 'diaper', details: { type: 'wet' }, start: NOW, startZone: NY, end: null, endZone: null, running: 0 }),
    );
  });

  test('D-09.29 sleep: a stopped nap keeps type, rating and settleMinutes only', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await h.entries.create({
      kind: 'sleep',
      details: { type: 'nap', rating: 4, settleMinutes: 12, stray: 1 } as never,
      start: NOW - 2 * HOUR,
      end: NOW - HOUR,
    });
    expect(await stored(h, entry.id)).toEqual(
      common(h, entry.id, {
        kind: 'sleep',
        details: { type: 'nap', rating: 4, settleMinutes: 12 },
        start: NOW - 2 * HOUR,
        startZone: NY,
        end: NOW - HOUR,
        endZone: NY,
        running: 0,
      }),
    );
  });

  test('D-09.29 bottle: milk and amount { value, unit } only, amount rebuilt without extra keys', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await h.entries.create({
      kind: 'feed',
      details: { method: 'bottle', milk: 'breast_milk', amount: { value: 120, unit: 'ml', stray: 1 }, stray: 1 } as never,
      start: NOW - HOUR,
    });
    expect(await stored(h, entry.id)).toEqual(
      common(h, entry.id, {
        kind: 'feed',
        details: { method: 'bottle', milk: 'breast_milk', amount: { value: 120, unit: 'ml' } },
        start: NOW - HOUR,
        startZone: NY,
        end: null,
        endZone: null,
        running: 0,
      }),
    );
  });

  test('D-09.29 breast feed with omitted zones: completeSegments fills them from zone() (Chicago) before cleaning, and the entry mirrors the segments', async () => {
    const h = await openHarness({ now: S0 + HOUR, zone: CHI });
    const { entry } = await h.entries.create({
      kind: 'feed',
      details: {
        method: 'breast',
        segments: [
          { side: 'left', start: S0, end: S0 + 12 * MIN },
          { side: 'right', start: S0 + 15 * MIN, end: S0 + 25 * MIN },
        ],
      },
    } as never);
    expect(await stored(h, entry.id)).toEqual(
      common(h, entry.id, {
        createdAt: S0 + HOUR,
        updatedAt: S0 + HOUR,
        kind: 'feed',
        details: {
          method: 'breast',
          segments: [
            { side: 'left', start: S0, startZone: CHI, end: S0 + 12 * MIN, endZone: CHI },
            { side: 'right', start: S0 + 15 * MIN, startZone: CHI, end: S0 + 25 * MIN, endZone: CHI },
          ],
        },
        start: S0,
        startZone: CHI,
        end: S0 + 25 * MIN,
        endZone: CHI,
        running: 0,
      }),
    );
  });

  test('D-09.29 breast feed update: omitted zones come from the segment at the same index, else the entry startZone (not zone())', async () => {
    const h = await openHarness({ now: S0 + HOUR, zone: NY });
    const { entry } = await h.entries.create({
      kind: 'feed',
      details: {
        method: 'breast',
        segments: [
          { side: 'left', start: S0, end: S0 + 12 * MIN },
          { side: 'right', start: S0 + 15 * MIN, end: S0 + 25 * MIN },
        ],
      },
    } as never);
    h.zone.current = CHI; // the phone moved before the edit
    h.clock.advance(MIN);
    await h.entries.update(entry.id, {
      details: {
        method: 'breast',
        segments: [
          { side: 'left', start: S0, end: S0 + 12 * MIN },
          { side: 'right', start: S0 + 15 * MIN, end: S0 + 25 * MIN },
          { side: 'left', start: S0 + 30 * MIN, end: S0 + 40 * MIN },
        ],
      },
    } as never);
    const rec = await stored(h, entry.id);
    expect(rec.details).toEqual({
      method: 'breast',
      segments: [
        { side: 'left', start: S0, startZone: NY, end: S0 + 12 * MIN, endZone: NY },
        { side: 'right', start: S0 + 15 * MIN, startZone: NY, end: S0 + 25 * MIN, endZone: NY },
        { side: 'left', start: S0 + 30 * MIN, startZone: NY, end: S0 + 40 * MIN, endZone: NY },
      ],
    });
    expect(rec).toMatchObject({ start: S0, startZone: NY, end: S0 + 40 * MIN, endZone: NY, localSeq: 2 });
  });

  test('D-09.29 running breast feed: switching sides closes the open segment and opens the next; no stray keys; zones from zone()', async () => {
    const h = await openHarness({ now: S0, zone: NY });
    const { entry } = await h.entries.startBreastFeed('left');
    h.zone.current = CHI;
    h.clock.advance(10 * MIN);
    await h.entries.switchSide(entry.id);
    expect((await stored(h, entry.id)).details).toEqual({
      method: 'breast',
      segments: [
        { side: 'left', start: S0, startZone: NY, end: S0 + 10 * MIN, endZone: CHI },
        { side: 'right', start: S0 + 10 * MIN, startZone: CHI, end: null, endZone: null },
      ],
    });
  });

  test('D-09.29 sleep update (details replaced whole) drops an unknown key', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    await h.entries.update(entry.id, { details: { type: 'night', rating: 5, settleMinutes: 3, stray: 1 } as never });
    expect((await stored(h, entry.id)).details).toEqual({ type: 'night', rating: 5, settleMinutes: 3 });
  });
});
