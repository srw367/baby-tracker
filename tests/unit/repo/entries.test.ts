// Entry repository: ids, persistence, soft delete, sync readiness, zones, and
// the shapes/validation of each entry kind at the repository boundary
// (design 6.2, 10). Timers live in timers.test.ts and breast-feed.test.ts.
// Out of scope here (other issues): day bucketing and listByDay (#2),
// summaries (#10), units (#9), undo (#11), export/import (#12).
import { describe, expect, test } from 'vitest';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { NotFoundError, ValidationError } from '../../../src/repo/errors';
import { CHI, HOME_LOCATION, HOUR, MIN, NOW, NY, PLACE_ID, seg, S0 } from '../../fixtures/builders';
import { UUID_V4, countDirtyInTables, openHarness, randomUuids, synced } from '../../fixtures/harness';

const diaper = (type: 'wet' | 'dirty' | 'both' = 'wet') => ({ kind: 'diaper' as const, details: { type } });
const sleepIn = (start: number, end: number, over: Record<string, unknown> = {}) => ({
  kind: 'sleep' as const,
  details: { type: 'nap' as const, rating: null, settleMinutes: null },
  start,
  end,
  ...over,
});
const bottle = (amount: { value: number; unit: 'oz' | 'ml' }, milk: 'formula' | 'breast_milk' = 'formula') => ({
  kind: 'feed' as const,
  details: { method: 'bottle' as const, milk, amount },
});

describe('D-03 ids and timestamps', () => {
  test('D-03.1 create assigns the id issued by the injected uuid()', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    expect(h.uuids.issued).toContain(entry.id);
    expect(entry.id).toMatch(UUID_V4);
  });

  test('D-03.1 with real crypto.randomUUID() ids, 1,000 creates give 1,000 distinct lowercase v4 ids', async () => {
    const h = await openHarness({ uuids: randomUuids() });
    const ids = new Set<string>();
    for (let i = 0; i < 1000; i += 1) {
      const { entry } = await h.entries.create(diaper());
      expect(entry.id).toMatch(UUID_V4);
      ids.add(entry.id);
    }
    expect(ids.size).toBe(1000);
    expect(await h.db.entries.count()).toBe(1000);
  }, 120_000);

  test('D-03.2 create sets createdBy = deviceId, createdAt = updatedAt = now(), rev null, deleted 0, schemaVersion', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    expect(entry).toMatchObject({
      createdBy: h.deviceId,
      createdAt: NOW,
      updatedAt: NOW,
      rev: null,
      deleted: 0,
      running: 0,
      schemaVersion: SCHEMA_VERSION,
    });
    expect(entry.createdBy).toMatch(UUID_V4);
  });

  test('D-03.3 update sets updatedAt to the new now() and leaves createdAt, createdBy, id, rev unchanged', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    h.clock.advance(5 * MIN);
    const res = await h.entries.update(entry.id, { comment: 'changed' });
    expect(res.entry).toMatchObject({
      id: entry.id,
      createdBy: entry.createdBy,
      createdAt: NOW,
      updatedAt: NOW + 5 * MIN,
      rev: null,
      comment: 'changed',
    });
  });

  test.each([
    ['id', '99999999-9999-4999-8999-999999999999'],
    ['kind', 'sleep'],
    ['createdBy', '99999999-9999-4999-8999-999999999999'],
    ['createdAt', NOW - HOUR],
    ['rev', 5],
    ['deleted', 1],
    ['running', 1],
    ['schemaVersion', 99],
  ])('D-03.3 patching %s is rejected and nothing changes', async (field, value) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    const before = await h.db.entries.get(entry.id);
    h.clock.advance(MIN);
    await expect(h.entries.update(entry.id, { [field]: value } as never)).rejects.toThrow();
    expect(await h.db.entries.get(entry.id)).toEqual(before);
  });

  test('D-03 get returns undefined for an unknown id; update, softDelete and restore throw NotFoundError', async () => {
    const h = await openHarness();
    const unknown = '99999999-9999-4999-8999-999999999999';
    expect(await h.entries.get(unknown)).toBeUndefined();
    await expect(h.entries.update(unknown, { comment: 'x' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(h.entries.softDelete(unknown)).rejects.toBeInstanceOf(NotFoundError);
    await expect(h.entries.restore(unknown)).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('D-01 / D-07 saved immediately, survives restart', () => {
  test('D-01.1 after create resolves, a new db instance on the same factory returns the entry', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper('both'));
    const h2 = await h.reopen();
    const got = await h2.entries.get(entry.id);
    expect(got).toBeDefined();
    expect(synced(got!)).toEqual(synced(entry));
  });

  test('D-01.1 every kind survives a restart exactly as saved', async () => {
    const h = await openHarness();
    const made = [
      await h.entries.create(diaper()),
      await h.entries.create(sleepIn(NOW - 2 * HOUR, NOW - HOUR)),
      await h.entries.create(bottle({ value: 4, unit: 'oz' })),
      await h.entries.create({
        kind: 'feed',
        details: { method: 'breast', segments: [seg('left', S0, S0 + 10 * MIN, NY, NY)] },
      }),
    ];
    const h2 = await h.reopen();
    for (const { entry } of made) {
      expect(synced((await h2.entries.get(entry.id))!)).toEqual(synced(entry));
    }
  });

  test('D-07.1 entries with dirty = 1 are still dirty after a restart and countPending is unchanged', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    await h.entries.create(diaper('dirty'));
    const pending = await h.entries.countPending();
    expect(pending).toBeGreaterThanOrEqual(2);
    const h2 = await h.reopen();
    expect((await h2.db.entries.get(entry.id))!.dirty).toBe(1);
    expect(await h2.entries.countPending()).toBe(pending);
  });

  test('D-07.2 a running timer is still returned by listRunning() after a restart', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    const h2 = await h.reopen();
    expect((await h2.entries.listRunning()).map((e) => e.id)).toEqual([entry.id]);
  });

  test('D-01 a rejected write leaves nothing behind, even after a restart', async () => {
    const h = await openHarness();
    await expect(h.entries.create(bottle({ value: 0, unit: 'oz' }))).rejects.toBeInstanceOf(ValidationError);
    const h2 = await h.reopen();
    expect(await h2.db.entries.count()).toBe(0);
  });
});

describe('D-05 soft delete', () => {
  test('D-05.1 softDelete keeps the record with deleted = 1, dirty = 1, bumped updatedAt; table count unchanged', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ ...diaper(), comment: 'keep me' });
    h.clock.advance(MIN);
    const res = await h.entries.softDelete(entry.id);
    expect(res.entry.deleted).toBe(1);
    const raw = await h.db.entries.get(entry.id);
    expect(raw).toMatchObject({ deleted: 1, dirty: 1, updatedAt: NOW + MIN, comment: 'keep me', createdAt: NOW });
    expect(await h.db.entries.count()).toBe(1);
  });

  test('D-05.1 softDelete leaves every other field as it was', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper('dirty'));
    h.clock.advance(MIN);
    await h.entries.softDelete(entry.id);
    const raw = (await h.db.entries.get(entry.id))!;
    expect(synced(raw)).toEqual({ ...entry, deleted: 1, updatedAt: NOW + MIN });
  });

  test('D-05.2 get hides a deleted entry by default and returns it with includeDeleted', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    await h.entries.softDelete(entry.id);
    expect(await h.entries.get(entry.id)).toBeUndefined();
    expect((await h.entries.get(entry.id, { includeDeleted: true }))?.id).toBe(entry.id);
  });

  test('D-05.2 / F-05.2 latestByKind skips a deleted latest entry in favour of the previous one', async () => {
    const h = await openHarness();
    const older = await h.entries.create({ ...diaper(), start: NOW - 3 * HOUR });
    const newer = await h.entries.create({ ...diaper(), start: NOW - HOUR });
    expect((await h.entries.latestByKind('diaper'))?.id).toBe(newer.entry.id);
    await h.entries.softDelete(newer.entry.id);
    expect((await h.entries.latestByKind('diaper'))?.id).toBe(older.entry.id);
    await h.entries.softDelete(older.entry.id);
    expect(await h.entries.latestByKind('diaper')).toBeUndefined();
  });

  test('D-05.2 listRunning excludes a deleted running timer, and a new timer of that kind may then start', async () => {
    const h = await openHarness();
    const first = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    await h.entries.softDelete(first.entry.id);
    expect(await h.entries.listRunning()).toEqual([]);
    const second = await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null });
    expect((await h.entries.listRunning()).map((e) => e.id)).toEqual([second.entry.id]);
  });

  test('D-05.3 update on a deleted entry is rejected', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    await h.entries.softDelete(entry.id);
    await expect(h.entries.update(entry.id, { comment: 'x' })).rejects.toThrow();
    expect((await h.db.entries.get(entry.id))!.comment).toBe('');
  });

  test('D-05 restore turns a tombstone back into a visible entry (dirty, updatedAt bumped)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    await h.entries.softDelete(entry.id);
    h.clock.advance(MIN);
    await h.entries.restore(entry.id);
    expect((await h.entries.get(entry.id))?.deleted).toBe(0);
    expect(await h.db.entries.get(entry.id)).toMatchObject({ deleted: 0, dirty: 1, updatedAt: NOW + MIN });
  });

  test('D-05 deleted entries survive a restart as tombstones', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    await h.entries.softDelete(entry.id);
    const h2 = await h.reopen();
    expect(await h2.db.entries.count()).toBe(1);
    expect((await h2.db.entries.get(entry.id))!.deleted).toBe(1);
    expect(await h2.entries.get(entry.id)).toBeUndefined();
  });

  test('D-05.4 the repository has no hard-delete operation', async () => {
    const h = await openHarness();
    for (const name of ['hardDelete', 'delete', 'remove', 'clear', 'purge']) {
      expect(name in h.entries, name).toBe(false);
    }
  });
});

describe('D-04 readiness (Phase 1): rev is never touched', () => {
  test('D-04.1 no Phase 1 write changes rev (create, update, softDelete, restore, start, stop)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    await h.entries.update(entry.id, { comment: 'x' });
    await h.entries.softDelete(entry.id);
    await h.entries.restore(entry.id);
    const timer = await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null });
    h.clock.advance(MIN);
    await h.entries.stopTimer(timer.entry.id);
    for (const rec of await h.db.entries.toArray()) expect(rec.rev).toBeNull();
  });

  test('D-04 / ADR 0009 dirty and localSeq are local-only: not part of the returned entry', async () => {
    const h = await openHarness();
    const res = await h.entries.create(diaper());
    expect(res.entry).not.toHaveProperty('dirty');
    expect(res.entry).not.toHaveProperty('localSeq');
  });
});

describe('D-06 / ADR 0009 dirty and localSeq', () => {
  test('D-06.1 create gives dirty = 1, localSeq = 1; each later write adds 1 (update, delete, restore)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    expect(await h.db.entries.get(entry.id)).toMatchObject({ dirty: 1, localSeq: 1 });
    await h.entries.update(entry.id, { comment: 'a' });
    expect((await h.db.entries.get(entry.id))!.localSeq).toBe(2);
    await h.entries.softDelete(entry.id);
    expect((await h.db.entries.get(entry.id))!.localSeq).toBe(3);
    await h.entries.restore(entry.id);
    expect(await h.db.entries.get(entry.id)).toMatchObject({ dirty: 1, localSeq: 4 });
  });

  test('D-06.1 a timer start is localSeq 1 and stop is localSeq 2, both dirty', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null });
    expect(await h.db.entries.get(entry.id)).toMatchObject({ dirty: 1, localSeq: 1 });
    h.clock.advance(MIN);
    await h.entries.stopTimer(entry.id);
    expect(await h.db.entries.get(entry.id)).toMatchObject({ dirty: 1, localSeq: 2 });
  });

  test('D-06.1 a write on a record that was synced (dirty 0) sets dirty back to 1 and still adds 1 to localSeq', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    await h.db.entries.update(entry.id, { dirty: 0, localSeq: 7 });
    await h.entries.update(entry.id, { comment: 'edited after sync' });
    expect(await h.db.entries.get(entry.id)).toMatchObject({ dirty: 1, localSeq: 8 });
  });

  test('D-06.1 a rejected write does not change dirty or localSeq', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    const before = await h.db.entries.get(entry.id);
    await expect(h.entries.update(entry.id, { comment: 'x'.repeat(1001) })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.get(entry.id)).toEqual(before);
  });

  test('D-06.2 countPending equals the dirty records across entries, places and shared settings', async () => {
    const h = await openHarness();
    await h.entries.create(diaper());
    await h.settings.addPlace('Grandma');
    await h.settings.setTempLocation({ placeId: null, name: 'Park' });
    expect(await h.entries.countPending()).toBe(await countDirtyInTables(h.db));
  });

  test('D-06.2 a new entry adds 1 to countPending, editing it again adds nothing, a new place adds 1', async () => {
    const h = await openHarness();
    const base = await h.entries.countPending();
    const { entry } = await h.entries.create(diaper());
    expect(await h.entries.countPending()).toBe(base + 1);
    await h.entries.update(entry.id, { comment: 'x' });
    expect(await h.entries.countPending()).toBe(base + 1);
    await h.settings.addPlace('Grandma');
    expect(await h.entries.countPending()).toBe(base + 2);
  });

  test('D-06.2 a record with dirty = 0 is not pending', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    const withIt = await h.entries.countPending();
    await h.db.entries.update(entry.id, { dirty: 0 });
    expect(await h.entries.countPending()).toBe(withIt - 1);
  });
});

describe('D-10 storage: UTC ms plus the IANA zone of each end, zone read fresh at each write', () => {
  test('D-10 a point entry stores start as the given UTC ms and startZone = zone(); endZone is null', async () => {
    const h = await openHarness();
    const start = NOW - 3 * HOUR;
    const { entry } = await h.entries.create({ ...diaper(), start });
    const raw = (await h.db.entries.get(entry.id))!;
    expect(raw.start).toBe(start);
    expect(Number.isSafeInteger(raw.start)).toBe(true);
    expect(raw).toMatchObject({ startZone: NY, end: null, endZone: null });
  });

  test('D-10 an interval stores both ends in UTC ms with startZone = endZone = zone() when written together', async () => {
    const h = await openHarness({ zone: CHI });
    const { entry } = await h.entries.create(sleepIn(NOW - 2 * HOUR, NOW - HOUR));
    expect(await h.db.entries.get(entry.id)).toMatchObject({
      start: NOW - 2 * HOUR,
      end: NOW - HOUR,
      startZone: CHI,
      endZone: CHI,
    });
  });

  test('D-10 zone() is read fresh at each write: a create after the phone changes zone stores the new zone', async () => {
    const h = await openHarness();
    const a = await h.entries.create(diaper());
    h.zone.current = CHI;
    const b = await h.entries.create(diaper());
    h.zone.current = 'Asia/Kolkata';
    const c = await h.entries.create(diaper());
    expect((await h.db.entries.get(a.entry.id))!.startZone).toBe(NY);
    expect((await h.db.entries.get(b.entry.id))!.startZone).toBe(CHI);
    expect((await h.db.entries.get(c.entry.id))!.startZone).toBe('Asia/Kolkata');
  });

  test('D-10 editing a time keeps that endpoint zone (start and end stay in New York after the phone moved to Chicago)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(sleepIn(NOW - 3 * HOUR, NOW - HOUR));
    h.zone.current = CHI;
    await h.entries.update(entry.id, { start: NOW - 4 * HOUR, end: NOW - 2 * HOUR });
    expect(await h.db.entries.get(entry.id)).toMatchObject({
      start: NOW - 4 * HOUR,
      end: NOW - 2 * HOUR,
      startZone: NY,
      endZone: NY,
    });
  });

  test('D-10 adding an end to a bottle feed takes endZone = startZone, not the current zone()', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ ...bottle({ value: 4, unit: 'oz' }), start: NOW - HOUR });
    h.zone.current = CHI;
    await h.entries.update(entry.id, { end: NOW - 50 * MIN });
    expect(await h.db.entries.get(entry.id)).toMatchObject({ end: NOW - 50 * MIN, startZone: NY, endZone: NY });
  });

  test('D-10 a bottle feed created with an end stores endZone = zone()', async () => {
    const h = await openHarness({ zone: CHI });
    const { entry } = await h.entries.create({ ...bottle({ value: 4, unit: 'oz' }), start: NOW - HOUR, end: NOW - 50 * MIN });
    expect(await h.db.entries.get(entry.id)).toMatchObject({ startZone: CHI, endZone: CHI });
  });

  test('D-10 a time with a non-integer ms value is rejected (UTC ms must be a safe integer)', async () => {
    const h = await openHarness();
    await expect(h.entries.create({ ...diaper(), start: NOW - 1000.5 })).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('F-06 time defaults to now', () => {
  test('F-06.1 create without start stores now()', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    expect(entry.start).toBe(NOW);
  });

  test('F-06.2 an entry 3 h in the past saves with exactly that start', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ ...diaper(), start: NOW - 3 * HOUR });
    expect((await h.entries.get(entry.id))!.start).toBe(NOW - 3 * HOUR);
  });

  test('F-06.3 start more than 5 min in the future is rejected and nothing is written', async () => {
    const h = await openHarness();
    await expect(h.entries.create({ ...diaper(), start: NOW + 5 * MIN + 1 })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-06.3 start exactly 5 min in the future is accepted', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ ...diaper(), start: NOW + 5 * MIN });
    expect(entry.start).toBe(NOW + 5 * MIN);
  });
});

describe('F-01 bottle feeds', () => {
  test.each([
    [{ value: 4, unit: 'oz' as const }, 'formula' as const],
    [{ value: 120, unit: 'ml' as const }, 'breast_milk' as const],
    [{ value: 2.25, unit: 'oz' as const }, 'formula' as const],
  ])('F-01.2 bottle %j %s saves exactly as entered (no unit conversion)', async (amount, milk) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(bottle(amount, milk));
    const got = (await h.db.entries.get(entry.id))!;
    expect(got.kind).toBe('feed');
    expect(got.details).toEqual({ method: 'bottle', milk, amount });
  });

  test('F-01.2 a bottle feed is a point entry: end null, endZone null, running 0', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(bottle({ value: 4, unit: 'oz' }));
    expect(entry).toMatchObject({ end: null, endZone: null, running: 0 });
  });

  test.each([
    ['zero', { value: 0, unit: 'oz' as const }],
    ['negative', { value: -1, unit: 'oz' as const }],
    ['over 32 oz', { value: 32.01, unit: 'oz' as const }],
    ['over 1000 ml', { value: 1000.01, unit: 'ml' as const }],
    ['three decimals', { value: 1.234, unit: 'oz' as const }],
  ])('F-01.2 a bottle amount that is %s is rejected with ValidationError and not written', async (_n, amount) => {
    const h = await openHarness();
    await expect(h.entries.create(bottle(amount))).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-01.2 the amount is required for a bottle feed', async () => {
    const h = await openHarness();
    await expect(
      h.entries.create({ kind: 'feed', details: { method: 'bottle', milk: 'formula' } } as never),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  test('F-01.3 method solids is rejected', async () => {
    const h = await openHarness();
    await expect(h.entries.create({ kind: 'feed', details: { method: 'solids' } } as never)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  test('F-01.3 unknown kinds (a Phase 3 kind) are rejected', async () => {
    const h = await openHarness();
    await expect(h.entries.create({ kind: 'pumping', details: {} } as never)).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-04.5 create never produces a running bottle feed or diaper', async () => {
    const h = await openHarness();
    const b = await h.entries.create(bottle({ value: 4, unit: 'oz' }));
    const d = await h.entries.create(diaper());
    expect(b.entry.running).toBe(0);
    expect(d.entry.running).toBe(0);
    expect(await h.entries.listRunning()).toEqual([]);
  });
});

describe('F-02 sleep entries', () => {
  test.each(['nap', 'night'] as const)('F-02.1 a %s sleep saves with start, end and type', async (type) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(
      sleepIn(NOW - 3 * HOUR, NOW - HOUR, { details: { type, rating: null, settleMinutes: null } }),
    );
    expect(await h.db.entries.get(entry.id)).toMatchObject({
      kind: 'sleep',
      start: NOW - 3 * HOUR,
      end: NOW - HOUR,
      running: 0,
      details: { type },
    });
  });

  test('F-02.1 a sleep created without an end is rejected (create makes a stopped entry)', async () => {
    const h = await openHarness();
    await expect(
      h.entries.create({ kind: 'sleep', details: { type: 'nap', rating: null, settleMinutes: null } }),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-02.2 an interval longer than 24 h is rejected; exactly 24 h is accepted', async () => {
    const h = await openHarness();
    await expect(h.entries.create(sleepIn(NOW - 24 * HOUR - 1, NOW))).rejects.toBeInstanceOf(ValidationError);
    const { entry } = await h.entries.create(sleepIn(NOW - 24 * HOUR, NOW));
    expect(entry.end! - entry.start).toBe(24 * HOUR);
  });

  test('F-02 an end before the start is rejected', async () => {
    const h = await openHarness();
    await expect(h.entries.create(sleepIn(NOW - HOUR, NOW - 2 * HOUR))).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('F-03 diaper entries', () => {
  test.each(['wet', 'dirty', 'both'] as const)('F-03.1 a %s diaper saves as a point entry', async (type) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper(type));
    expect(await h.db.entries.get(entry.id)).toMatchObject({
      kind: 'diaper',
      details: { type },
      end: null,
      endZone: null,
      running: 0,
    });
  });

  test('F-03.1 a diaper with an end is rejected', async () => {
    const h = await openHarness();
    await expect(h.entries.create({ ...diaper(), end: NOW } as never)).rejects.toBeInstanceOf(ValidationError);
  });

  test('F-03 an unknown diaper type is rejected', async () => {
    const h = await openHarness();
    await expect(h.entries.create({ kind: 'diaper', details: { type: 'messy' } } as never)).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});

describe('F-07 edit', () => {
  test('F-07.1 update of start, end, location, comment and details persists after a restart', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(sleepIn(NOW - 3 * HOUR, NOW - HOUR));
    await h.entries.update(entry.id, {
      start: NOW - 4 * HOUR,
      end: NOW - 30 * MIN,
      location: { placeId: PLACE_ID, name: 'Grandma' },
      comment: 'woke up twice',
      details: { type: 'night', rating: 2, settleMinutes: 20 },
    });
    const h2 = await h.reopen();
    expect(await h2.entries.get(entry.id)).toMatchObject({
      start: NOW - 4 * HOUR,
      end: NOW - 30 * MIN,
      location: { placeId: PLACE_ID, name: 'Grandma' },
      comment: 'woke up twice',
      details: { type: 'night', rating: 2, settleMinutes: 20 },
    });
  });

  test('F-07.2 details for the wrong kind are rejected (sleep details on a diaper, diaper details on a sleep)', async () => {
    const h = await openHarness();
    const d = await h.entries.create(diaper());
    const s = await h.entries.create(sleepIn(NOW - 2 * HOUR, NOW - HOUR));
    await expect(
      h.entries.update(d.entry.id, { details: { type: 'nap', rating: null, settleMinutes: null } }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(h.entries.update(s.entry.id, { details: { type: 'wet' } })).rejects.toBeInstanceOf(ValidationError);
  });

  test('F-07 an update that fails validation changes nothing', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(sleepIn(NOW - 3 * HOUR, NOW - HOUR));
    const before = await h.db.entries.get(entry.id);
    await expect(h.entries.update(entry.id, { end: NOW - 4 * HOUR })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.get(entry.id)).toEqual(before);
  });

  test('F-07 end cannot be set on a running entry through update (use stopTimer)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null });
    h.clock.advance(MIN);
    await expect(h.entries.update(entry.id, { end: h.clock.t })).rejects.toThrow();
    expect((await h.db.entries.get(entry.id))!.running).toBe(1);
  });
});

describe('F-08 comment', () => {
  test.each([
    ['diaper', () => diaper()],
    ['sleep', () => sleepIn(NOW - 2 * HOUR, NOW - HOUR)],
    ['bottle', () => bottle({ value: 3, unit: 'oz' })],
    ['breast', () => ({ kind: 'feed' as const, details: { method: 'breast' as const, segments: [seg('left', S0, S0 + 5 * MIN)] } })],
  ])('F-08.1 a comment saves on a %s entry', async (_n, make) => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ ...make(), comment: 'fussy' } as never);
    expect((await h.db.entries.get(entry.id))!.comment).toBe('fussy');
  });

  test("F-08.1 the default comment is ''", async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    expect(entry.comment).toBe('');
  });

  test('F-08.1 a comment is trimmed', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create({ ...diaper(), comment: '  spit up a lot \n' });
    expect(entry.comment).toBe('spit up a lot');
    const upd = await h.entries.update(entry.id, { comment: '\t second \t' });
    expect(upd.entry.comment).toBe('second');
  });

  test('F-08.1 1000 chars are accepted and 1001 are rejected', async () => {
    const h = await openHarness();
    await h.entries.create({ ...diaper(), comment: 'x'.repeat(1000) });
    await expect(h.entries.create({ ...diaper(), comment: 'x'.repeat(1001) })).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(1);
  });
});

describe('F-09 who logged it', () => {
  test('F-09.1 createdBy equals the device deviceId on every kind and after a restart', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    const sleep = await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null });
    expect(entry.createdBy).toBe(h.deviceId);
    expect(sleep.entry.createdBy).toBe(h.deviceId);
    const h2 = await h.reopen();
    expect(h2.deviceId).toBe(h.deviceId);
    const later = await h2.entries.create(diaper());
    expect(later.entry.createdBy).toBe(h.deviceId);
  });

  test('F-09.1 two phones (separate databases) stamp their own, different, createdBy', async () => {
    const a = await openHarness();
    const b = await openHarness();
    const ea = await a.entries.create(diaper());
    const eb = await b.entries.create(diaper());
    expect(ea.entry.createdBy).not.toBe(eb.entry.createdBy);
  });

  test('F-09.1 update does not change who created the entry', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    const res = await h.entries.update(entry.id, { comment: 'edited' });
    expect(res.entry.createdBy).toBe(h.deviceId);
  });
});

describe('F-15 put-down rating', () => {
  test.each([1, 2, 3, 4, 5])('F-15.1 rating %i saves on a nap and on a night sleep', async (rating) => {
    const h = await openHarness();
    for (const type of ['nap', 'night'] as const) {
      const { entry } = await h.entries.create(
        sleepIn(NOW - 3 * HOUR, NOW - HOUR, { details: { type, rating, settleMinutes: null } }),
      );
      expect((await h.db.entries.get(entry.id))!.details).toMatchObject({ type, rating });
    }
  });

  test.each([0, 6, 2.5, -1])('F-15.1 rating %j is rejected and nothing is written', async (rating) => {
    const h = await openHarness();
    await expect(
      h.entries.create(sleepIn(NOW - 3 * HOUR, NOW - HOUR, { details: { type: 'night', rating, settleMinutes: null } })),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-15.1 a null rating (not rated) saves for both types', async () => {
    const h = await openHarness();
    for (const type of ['nap', 'night'] as const) {
      const { entry } = await h.entries.create(
        sleepIn(NOW - 3 * HOUR, NOW - HOUR, { details: { type, rating: null, settleMinutes: null } }),
      );
      expect((await h.db.entries.get(entry.id))!.details).toMatchObject({ rating: null });
    }
  });

  test('F-15.2 the rating can be set by update on a running sleep and changed after it ends', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    await h.entries.update(entry.id, { details: { type: 'night', rating: 4, settleMinutes: null } });
    expect(await h.db.entries.get(entry.id)).toMatchObject({ running: 1, details: { rating: 4 } });
    h.clock.advance(2 * HOUR);
    await h.entries.stopTimer(entry.id);
    await h.entries.update(entry.id, { details: { type: 'night', rating: 2, settleMinutes: null } });
    expect(await h.db.entries.get(entry.id)).toMatchObject({ running: 0, details: { rating: 2 } });
  });

  test('F-15.2 an invalid rating given to update on a running sleep is rejected', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    await expect(
      h.entries.update(entry.id, { details: { type: 'night', rating: 6, settleMinutes: null } }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe('F-16 location', () => {
  test.each([
    ['diaper', () => diaper()],
    ['sleep', () => sleepIn(NOW - 2 * HOUR, NOW - HOUR)],
    ['bottle', () => bottle({ value: 3, unit: 'oz' })],
    ['breast', () => ({ kind: 'feed' as const, details: { method: 'breast' as const, segments: [seg('left', S0, S0 + 5 * MIN)] } })],
  ])('F-16.1 with no temporary default a new %s entry saves { placeId: home, name: Home }', async (_n, make) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(make() as never);
    expect(entry.location).toEqual(HOME_LOCATION);
  });

  test('F-16.1 a timer started with no location also defaults to Home', async () => {
    const h = await openHarness();
    const s = await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null });
    const f = await h.entries.startBreastFeed('left');
    expect(s.entry.location).toEqual(HOME_LOCATION);
    expect(f.entry.location).toEqual(HOME_LOCATION);
  });

  test('F-16.2 a saved place and a typed place (placeId null) both store their names', async () => {
    const h = await openHarness();
    const saved = await h.entries.create({ ...diaper(), location: { placeId: PLACE_ID, name: 'Grandma' } });
    const typed = await h.entries.create({ ...diaper(), location: { placeId: null, name: 'Park' } });
    expect((await h.db.entries.get(saved.entry.id))!.location).toEqual({ placeId: PLACE_ID, name: 'Grandma' });
    expect((await h.db.entries.get(typed.entry.id))!.location).toEqual({ placeId: null, name: 'Park' });
  });

  test('F-16 a location name is trimmed; blank, over 80 chars, or a bad placeId is rejected', async () => {
    const h = await openHarness();
    const ok = await h.entries.create({ ...diaper(), location: { placeId: null, name: '  Park  ' } });
    expect(ok.entry.location.name).toBe('Park');
    for (const location of [
      { placeId: null, name: '   ' },
      { placeId: null, name: 'n'.repeat(81) },
      { placeId: 'garage', name: 'Garage' },
    ]) {
      await expect(h.entries.create({ ...diaper(), location } as never)).rejects.toBeInstanceOf(ValidationError);
    }
  });

  test('F-16 the location of an entry can be changed by update (persists)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(diaper());
    await h.entries.update(entry.id, { location: { placeId: null, name: 'Car' } });
    expect((await h.entries.get(entry.id))!.location).toEqual({ placeId: null, name: 'Car' });
  });
});

describe('F-17 time to put down', () => {
  test('F-17.1 a sleep saves with settleMinutes as whole minutes, and without it (null)', async () => {
    const h = await openHarness();
    const withMin = await h.entries.create(
      sleepIn(NOW - 3 * HOUR, NOW - HOUR, { details: { type: 'night', rating: 3, settleMinutes: 15 } }),
    );
    const without = await h.entries.create(sleepIn(NOW - 3 * HOUR, NOW - HOUR));
    expect((await h.db.entries.get(withMin.entry.id))!.details).toMatchObject({ settleMinutes: 15 });
    expect((await h.db.entries.get(without.entry.id))!.details).toMatchObject({ settleMinutes: null });
  });

  test.each([0, 240])('F-17.1 settleMinutes %i is accepted', async (settleMinutes) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(
      sleepIn(NOW - 3 * HOUR, NOW - HOUR, { details: { type: 'nap', rating: null, settleMinutes } }),
    );
    expect((await h.db.entries.get(entry.id))!.details).toMatchObject({ settleMinutes });
  });

  test.each([-1, 241, 2.5])('F-17.1 settleMinutes %j is rejected and nothing is written', async (settleMinutes) => {
    const h = await openHarness();
    await expect(
      h.entries.create(sleepIn(NOW - 3 * HOUR, NOW - HOUR, { details: { type: 'nap', rating: null, settleMinutes } })),
    ).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });
});

describe('F-05 storage side: latestByKind', () => {
  test('F-05 latestByKind returns the newest start of that kind, not the newest write', async () => {
    const h = await openHarness();
    const newer = await h.entries.create({ ...diaper(), start: NOW - HOUR });
    await h.entries.create({ ...diaper(), start: NOW - 3 * HOUR }); // written later, older event
    await h.entries.create({ kind: 'feed', details: { method: 'bottle', milk: 'formula', amount: { value: 3, unit: 'oz' } }, start: NOW - 10 * MIN });
    expect((await h.entries.latestByKind('diaper'))?.id).toBe(newer.entry.id);
  });

  test('F-05 latestByKind of a kind with no entries is undefined', async () => {
    const h = await openHarness();
    await h.entries.create(diaper());
    expect(await h.entries.latestByKind('sleep')).toBeUndefined();
  });
});
