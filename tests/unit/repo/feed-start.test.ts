// #7 repository additions (design entry-logging-ui 6.2, 6.3, 10): TimerInput.start (F-04.11) and latestBottle (F-01.8).
// Times: NOW = 2027-01-16T03:00Z = 10:00 PM EST. A feed or sleep timer may start in the past (the "-15 min" chip).
import { describe, expect, test } from 'vitest';
import { ConflictError, ValidationError } from '../../../src/repo/errors';
import { buildBottle, buildBreast, CHI, HOUR, ID1, ID2, MIN, NOW, NY } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

const nap = { type: 'nap' as const, rating: null, settleMinutes: null };
const bottle = (milk: 'breast_milk' | 'formula', value: number, unit: 'oz' | 'ml' = 'oz') => ({
  method: 'bottle' as const,
  milk,
  amount: { value, unit },
});

/** Writes a finished entry straight into the table (a record from earlier use). */
async function put(h: Harness, e: object) {
  await h.db.entries.put({ ...e, dirty: 0, localSeq: 1 } as never);
}

describe('F-04.11 startBreastFeed and startSleep accept a start in the past', () => {
  test('F-04.11 startBreastFeed("left", { start: now - 10 min }) stores one open left segment and the entry starting then, in zone()', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left', { start: NOW - 10 * MIN });
    const rec = await h.db.entries.get(entry.id);
    expect(rec).toMatchObject({
      kind: 'feed',
      running: 1,
      start: NOW - 10 * MIN,
      startZone: NY,
      end: null,
      endZone: null,
      details: { method: 'breast', segments: [{ side: 'left', start: NOW - 10 * MIN, startZone: NY, end: null, endZone: null }] },
    });
    expect(rec!.createdAt).toBe(NOW); // created now, started earlier
  });

  test('F-04.11 the start takes the zone from zone() at the write (Chicago phone: startZone Chicago)', async () => {
    const h = await openHarness({ zone: CHI });
    const { entry } = await h.entries.startBreastFeed('right', { start: NOW - 15 * MIN });
    expect(entry.startZone).toBe(CHI);
    expect(entry.details).toMatchObject({ segments: [{ side: 'right', start: NOW - 15 * MIN, startZone: CHI }] });
  });

  test('F-04.11 elapsed time counts from the stored start: 10 min offset plus 10 min after the tap = 20 min', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left', { start: NOW - 10 * MIN });
    h.clock.advance(10 * MIN);
    await h.entries.stopTimer(entry.id);
    const stored = await h.entries.get(entry.id);
    expect(stored!.end! - stored!.start).toBe(20 * MIN);
  });

  test('F-04.11 start omitted still means now() (regression guard for the 2-tap quick log)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left', { comment: 'x' });
    expect(entry.start).toBe(NOW);
  });

  test('F-04.11 a start exactly 5 min ahead is accepted', async () => {
    const h = await openHarness();
    const ok = await h.entries.startBreastFeed('left', { start: NOW + 5 * MIN });
    expect(ok.entry.start).toBe(NOW + 5 * MIN);
  });

  test('F-04.11 a start 5 min + 1 ms ahead, or 1 h ahead, is a ValidationError and nothing is written', async () => {
    const h = await openHarness();
    await expect(h.entries.startBreastFeed('left', { start: NOW + 5 * MIN + 1 })).rejects.toBeInstanceOf(ValidationError);
    await expect(h.entries.startBreastFeed('left', { start: NOW + HOUR })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-04.11 a non-integer start or one in seconds (before 2020) is a ValidationError', async () => {
    const h = await openHarness();
    await expect(h.entries.startBreastFeed('left', { start: 1.5 })).rejects.toBeInstanceOf(ValidationError);
    await expect(h.entries.startBreastFeed('left', { start: 1_700_000 })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-04.11 startSleep takes the same start: stored on the entry in zone()', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(nap, { start: NOW - 30 * MIN });
    expect(entry).toMatchObject({ kind: 'sleep', running: 1, start: NOW - 30 * MIN, startZone: NY, end: null });
  });

  test('F-04.11 startSleep with a start more than 5 min ahead is a ValidationError', async () => {
    const h = await openHarness();
    await expect(h.entries.startSleep(nap, { start: NOW + 6 * MIN })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-04.11 a start does not bypass "one feed timer at a time": a second feed timer is still a ConflictError', async () => {
    const h = await openHarness();
    await h.entries.startBreastFeed('left');
    await expect(h.entries.startBreastFeed('right', { start: NOW - 5 * MIN })).rejects.toBeInstanceOf(ConflictError);
    expect(await h.db.entries.count()).toBe(1);
  });

  test('F-04.11 the start survives a restart and the timer can be stopped after it', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left', { start: NOW - 10 * MIN });
    const h2 = await h.reopen();
    h2.clock.advance(5 * MIN);
    const [running] = await h2.entries.listRunning();
    expect(running!.start).toBe(NOW - 10 * MIN);
    await h2.entries.stopTimer(entry.id);
    expect((await h2.entries.get(entry.id))!.running).toBe(0);
  });
});

describe('F-01.8 latestBottle', () => {
  test('F-01.8 with no feed at all, and with only breast feeds, it is undefined', async () => {
    const h = await openHarness();
    expect(await h.entries.latestBottle()).toBeUndefined();
    await put(h, buildBreast());
    expect(await h.entries.latestBottle()).toBeUndefined();
  });

  test('F-01.8 it returns the newest bottle by start, with milk and amount as stored', async () => {
    const h = await openHarness();
    await put(h, buildBottle({ id: ID1, start: NOW - 3 * HOUR, details: bottle('formula', 4) }));
    await put(h, buildBottle({ id: ID2, start: NOW - HOUR, details: bottle('breast_milk', 90, 'ml') }));
    const last = await h.entries.latestBottle();
    expect(last?.id).toBe(ID2);
    expect(last?.details).toEqual(bottle('breast_milk', 90, 'ml'));
  });

  test('F-01.8 it skips a newer breast feed', async () => {
    const h = await openHarness();
    await put(h, buildBottle({ id: ID1, start: NOW - 3 * HOUR }));
    await put(h, buildBreast({ id: ID2 })); // 9:00 PM, newer than the bottle
    expect((await h.entries.latestBottle())?.id).toBe(ID1);
  });

  test('F-01.8 it skips a newer deleted bottle', async () => {
    const h = await openHarness();
    await put(h, buildBottle({ id: ID1, start: NOW - 3 * HOUR }));
    await put(h, buildBottle({ id: ID2, start: NOW - HOUR, deleted: 1 }));
    expect((await h.entries.latestBottle())?.id).toBe(ID1);
  });

  test('F-01.8 when the only bottle is deleted it is undefined', async () => {
    const h = await openHarness();
    await put(h, buildBottle({ id: ID1, deleted: 1 }));
    expect(await h.entries.latestBottle()).toBeUndefined();
  });

  test('F-01.8 it does not return the local-only fields (dirty, localSeq)', async () => {
    const h = await openHarness();
    await h.entries.create({ kind: 'feed', details: bottle('formula', 4) });
    const last = await h.entries.latestBottle();
    expect(last).toBeDefined();
    expect(last).not.toHaveProperty('dirty');
    expect(last).not.toHaveProperty('localSeq');
  });

  test('F-01.8 a bottle logged through create is found, and a later one replaces it', async () => {
    const h = await openHarness();
    const a = await h.entries.create({ kind: 'feed', details: bottle('formula', 4), start: NOW - 2 * HOUR });
    expect((await h.entries.latestBottle())?.id).toBe(a.entry.id);
    const b = await h.entries.create({ kind: 'feed', details: bottle('breast_milk', 3.5), start: NOW - HOUR });
    expect((await h.entries.latestBottle())?.id).toBe(b.entry.id);
  });
});
