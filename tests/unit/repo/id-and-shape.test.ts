// D-03/D-05 repeated ids never overwrite, and decision-log row 32 (unknown keys
// in details/location are dropped so only the design 2.2 shape is stored).
import { describe, expect, test } from 'vitest';
import { HOUR, MIN, NOW, NY, S0 } from '../../fixtures/builders';
import { openHarness, synced } from '../../fixtures/harness';
import type { UuidSource } from '../../fixtures/harness';

const sameId = (id: string): UuidSource => ({ issued: [], next: () => id });
const REPEAT = '12345678-1234-4234-8234-123456789abc';

describe('D-03 / D-05 a repeated id never overwrites an existing record', () => {
  test('D-03 D-05 create rejects when uuid() repeats an existing entry id, and the original is unchanged', async () => {
    const h = await openHarness({ uuids: sameId(REPEAT) });
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' }, comment: 'original' });
    const before = await h.db.entries.get(REPEAT);
    h.clock.advance(5 * MIN);
    await expect(
      h.entries.create({ kind: 'diaper', details: { type: 'dirty' }, comment: 'second' }),
    ).rejects.toBeDefined();
    expect(await h.db.entries.get(REPEAT)).toEqual(before);
    expect(await h.db.entries.count()).toBe(1);
    h.db.close();
  });

  test('D-03 D-05 startSleep rejects when uuid() repeats an existing entry id, and the original is unchanged', async () => {
    const h = await openHarness({ uuids: sameId(REPEAT) });
    await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    const before = await h.db.entries.get(REPEAT);
    await expect(h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null })).rejects.toBeDefined();
    expect(await h.db.entries.get(REPEAT)).toEqual(before);
    h.db.close();
  });

  test('D-03 D-05 addPlace rejects when uuid() repeats an existing place id, and the original is unchanged', async () => {
    const h = await openHarness({ uuids: sameId(REPEAT) });
    await h.settings.addPlace('Grandma');
    const before = await h.db.places.get(REPEAT);
    expect(before?.name).toBe('Grandma');
    await expect(h.settings.addPlace('Daycare')).rejects.toBeDefined();
    expect(await h.db.places.get(REPEAT)).toEqual(before);
    expect(await h.db.places.count()).toBe(2); // home + Grandma
    h.db.close();
  });
});

describe('decision-log row 32: only the design 2.2 keys are stored', () => {
  const junk = { junk: 1, nested: { a: 2 } };
  const LOC_IN = { placeId: 'home', name: 'Home', extra: 'x', more: 9 };
  const LOC_OUT = { placeId: 'home', name: 'Home' };
  const SEG_KEYS = ['end', 'endZone', 'side', 'start', 'startZone'];

  test('row 32 create diaper drops unknown keys in details and location', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({
      kind: 'diaper',
      details: { type: 'wet', ...junk } as never,
      location: LOC_IN as never,
    });
    const stored = await h.db.entries.get(entry.id);
    expect(stored!.details).toEqual({ type: 'wet' });
    expect(stored!.location).toEqual(LOC_OUT);
    expect(Object.keys(stored!.details).sort()).toEqual(['type']);
    expect(Object.keys(stored!.location).sort()).toEqual(['name', 'placeId']);
    h.db.close();
  });

  test('row 32 create sleep drops unknown keys in details', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({
      kind: 'sleep',
      details: { type: 'nap', rating: 3, settleMinutes: 10, ...junk } as never,
      start: NOW - 2 * HOUR,
      end: NOW - HOUR,
    });
    const stored = await h.db.entries.get(entry.id);
    expect(Object.keys(stored!.details).sort()).toEqual(['rating', 'settleMinutes', 'type']);
    h.db.close();
  });

  test('row 32 create bottle feed drops unknown keys in details and in the amount', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({
      kind: 'feed',
      details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz', note: 'x' }, ...junk } as never,
    });
    const stored = await h.db.entries.get(entry.id);
    expect(stored!.details).toEqual({ method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } });
    h.db.close();
  });

  test('row 32 create breast feed drops unknown keys in details and in each segment', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({
      kind: 'feed',
      details: {
        method: 'breast',
        segments: [{ side: 'left', start: S0, end: S0 + 10 * MIN, bogus: true }],
        ...junk,
      } as never,
    });
    const stored = await h.db.entries.get(entry.id);
    const d = stored!.details as unknown as { segments: Record<string, unknown>[] };
    expect(Object.keys(d).sort()).toEqual(['method', 'segments']);
    expect(Object.keys(d.segments[0]!).sort()).toEqual(SEG_KEYS);
    h.db.close();
  });

  test('row 32 update replaces details and location keeping only the designed keys (sleep, bottle, breast)', async () => {
    const h = await openHarness();
    const sleep = await h.entries.create({
      kind: 'sleep',
      details: { type: 'nap', rating: null, settleMinutes: null },
      start: NOW - 3 * HOUR,
      end: NOW - 2 * HOUR,
    });
    await h.entries.update(sleep.entry.id, {
      details: { type: 'night', rating: 4, settleMinutes: 5, ...junk } as never,
      location: LOC_IN as never,
    });
    const s = await h.db.entries.get(sleep.entry.id);
    expect(s!.details).toEqual({ type: 'night', rating: 4, settleMinutes: 5 });
    expect(s!.location).toEqual(LOC_OUT);

    const bottle = await h.entries.create({
      kind: 'feed',
      details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } },
    });
    await h.entries.update(bottle.entry.id, {
      details: { method: 'bottle', milk: 'breast_milk', amount: { value: 90, unit: 'ml', z: 1 }, ...junk } as never,
    });
    expect((await h.db.entries.get(bottle.entry.id))!.details).toEqual({
      method: 'bottle',
      milk: 'breast_milk',
      amount: { value: 90, unit: 'ml' },
    });

    const breast = await h.entries.create({
      kind: 'feed',
      details: { method: 'breast', segments: [{ side: 'left', start: S0, end: S0 + 5 * MIN }] },
    });
    await h.entries.update(breast.entry.id, {
      details: {
        method: 'breast',
        segments: [{ side: 'right', start: S0, end: S0 + 6 * MIN, bogus: 1 }],
        ...junk,
      } as never,
    });
    const b = (await h.db.entries.get(breast.entry.id))!.details as unknown as {
      segments: Record<string, unknown>[];
    };
    expect(Object.keys(b).sort()).toEqual(['method', 'segments']);
    expect(Object.keys(b.segments[0]!).sort()).toEqual(SEG_KEYS);
    h.db.close();
  });

  test('row 32 startSleep drops unknown keys in details and location', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(
      { type: 'night', rating: null, settleMinutes: null, ...junk } as never,
      { location: LOC_IN as never },
    );
    const stored = await h.db.entries.get(entry.id);
    expect(stored!.details).toEqual({ type: 'night', rating: null, settleMinutes: null });
    expect(stored!.location).toEqual(LOC_OUT);
    expect(synced(stored!).startZone).toBe(NY);
    h.db.close();
  });
});
