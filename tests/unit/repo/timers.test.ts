// Sleep timers at the storage level (F-04, D-07.2, D-10 stored values).
// Breast-feed timers are in breast-feed.test.ts. Day bucketing of a timer that
// crosses zones or midnight (listByDay, splitByDay) is issue #2 (TZ-02 proper).
import { describe, expect, test } from 'vitest';
import { durationMs } from '../../../src/domain/time-rules';
import { ConflictError, NotFoundError, ValidationError } from '../../../src/repo/errors';
import { CHI, HOUR, MIN, NOW, NY, seg, S0 } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

const night = { type: 'night' as const, rating: null, settleMinutes: null };
const nap = { type: 'nap' as const, rating: null, settleMinutes: null };

describe('F-04.1 start a sleep timer', () => {
  test('F-04.1 startSleep saves a running entry: running 1, end null, endZone null, startZone = zone(), start = now()', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(night);
    expect(await h.db.entries.get(entry.id)).toMatchObject({
      kind: 'sleep',
      running: 1,
      start: NOW,
      startZone: NY,
      end: null,
      endZone: null,
      details: { type: 'night', rating: null, settleMinutes: null },
      createdBy: h.deviceId,
      createdAt: NOW,
      rev: null,
      deleted: 0,
      dirty: 1,
      localSeq: 1,
    });
  });

  test('F-04.1 startSleep takes the zone from zone() at that moment', async () => {
    const h = await openHarness({ zone: CHI });
    const { entry } = await h.entries.startSleep(nap);
    expect(entry.startZone).toBe(CHI);
  });

  test('F-04.1 startSleep accepts a location and comment (TimerInput) and stores them', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(nap, { location: { placeId: null, name: 'Car' }, comment: 'long drive' });
    expect(entry.location).toEqual({ placeId: null, name: 'Car' });
    expect(entry.comment).toBe('long drive');
  });

  test('F-04.1 startSleep with an invalid rating is rejected and nothing is written', async () => {
    const h = await openHarness();
    await expect(h.entries.startSleep({ type: 'night', rating: 9 as never, settleMinutes: null })).rejects.toBeInstanceOf(
      ValidationError,
    );
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-04.1 a started timer shows in listRunning and latestByKind(sleep)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(night);
    expect((await h.entries.listRunning()).map((e) => e.id)).toEqual([entry.id]);
    expect((await h.entries.latestByKind('sleep'))?.id).toBe(entry.id);
  });
});

describe('F-04.2 / D-07.2 the timer survives the app being closed', () => {
  test('F-04.2 after a restart with the clock moved 10 min, elapsed time is exactly 600,000 ms', async () => {
    const h = await openHarness();
    await h.entries.startSleep(night);
    const h2 = await h.reopen();
    h2.clock.advance(10 * MIN);
    const [running] = await h2.entries.listRunning();
    expect(running).toBeDefined();
    expect(durationMs(running!, h2.deps.now())).toBe(600_000);
  });

  test('D-07.2 a timer older than a day is still returned by listRunning after a restart', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(night);
    h.clock.advance(30 * HOUR);
    const h2 = await h.reopen();
    expect((await h2.entries.listRunning()).map((e) => e.id)).toEqual([entry.id]);
  });

  test('F-04.4 / D-07.2 a timer started before a restart can be stopped after it', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(night);
    const h2 = await h.reopen();
    h2.clock.advance(3 * HOUR);
    const res = await h2.entries.stopTimer(entry.id);
    expect(res.entry).toMatchObject({ running: 0, end: NOW + 3 * HOUR, endZone: NY, start: NOW });
    expect(await h2.entries.listRunning()).toEqual([]);
  });
});

describe('F-04.3 one running timer per kind', () => {
  test('F-04.3 a second startSleep while a sleep runs is a ConflictError and writes nothing', async () => {
    const h = await openHarness();
    await h.entries.startSleep(night);
    await expect(h.entries.startSleep(nap)).rejects.toBeInstanceOf(ConflictError);
    expect(await h.db.entries.count()).toBe(1);
  });

  test('F-04.3 a second startBreastFeed while a feed runs is a ConflictError', async () => {
    const h = await openHarness();
    await h.entries.startBreastFeed('left');
    await expect(h.entries.startBreastFeed('right')).rejects.toBeInstanceOf(ConflictError);
    expect(await h.db.entries.count()).toBe(1);
  });

  test('F-04.3 a feed timer may run while a sleep timer runs', async () => {
    const h = await openHarness();
    await h.entries.startSleep(night);
    await h.entries.startBreastFeed('left');
    const kinds = (await h.entries.listRunning()).map((e) => e.kind).sort();
    expect(kinds).toEqual(['feed', 'sleep']);
  });

  test('F-04.3 after the running sleep is stopped, a new one may start', async () => {
    const h = await openHarness();
    const first = await h.entries.startSleep(night);
    h.clock.advance(HOUR);
    await h.entries.stopTimer(first.entry.id);
    const second = await h.entries.startSleep(nap);
    expect(second.entry.running).toBe(1);
  });

  test('F-04.3 a running sleep blocks a new one even after a restart', async () => {
    const h = await openHarness();
    await h.entries.startSleep(night);
    const h2 = await h.reopen();
    await expect(h2.entries.startSleep(nap)).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.3 a stopped bottle feed or an earlier completed feed does not block a breast-feed timer', async () => {
    const h = await openHarness();
    await h.entries.create({ kind: 'feed', details: { method: 'bottle', milk: 'formula', amount: { value: 3, unit: 'oz' } } });
    await expect(h.entries.startBreastFeed('left')).resolves.toBeDefined();
  });
});

describe('F-04.4 stop a timer', () => {
  test('F-04.4 stopTimer sets end = now(), endZone = zone(), running = 0 and keeps the start, details and comment', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep({ type: 'night', rating: 4, settleMinutes: 20 }, { comment: 'ok night' });
    h.clock.advance(8 * HOUR);
    const res = await h.entries.stopTimer(entry.id);
    expect(await h.db.entries.get(entry.id)).toMatchObject({
      running: 0,
      start: NOW,
      startZone: NY,
      end: NOW + 8 * HOUR,
      endZone: NY,
      details: { type: 'night', rating: 4, settleMinutes: 20 },
      comment: 'ok night',
      updatedAt: NOW + 8 * HOUR,
      dirty: 1,
      localSeq: 2,
    });
    expect(res.entry.running).toBe(0);
  });

  test('F-04.4 stopTimer with an explicit time stores that time as end (corrected end)', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(nap);
    h.clock.advance(5 * HOUR);
    const res = await h.entries.stopTimer(entry.id, NOW + 90 * MIN);
    expect(res.entry.end).toBe(NOW + 90 * MIN);
    expect(res.entry.updatedAt).toBe(NOW + 5 * HOUR);
  });

  test('F-04.4 stopping a non-running entry is a ConflictError', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(nap);
    h.clock.advance(HOUR);
    await h.entries.stopTimer(entry.id);
    await expect(h.entries.stopTimer(entry.id)).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.4 stopTimer on a diaper or a bottle feed is a ConflictError', async () => {
    const h = await openHarness();
    const d = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    const b = await h.entries.create({ kind: 'feed', details: { method: 'bottle', milk: 'formula', amount: { value: 3, unit: 'oz' } } });
    await expect(h.entries.stopTimer(d.entry.id)).rejects.toBeInstanceOf(ConflictError);
    await expect(h.entries.stopTimer(b.entry.id)).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.4 stopTimer on an unknown id is a NotFoundError; on a deleted running timer a ConflictError', async () => {
    const h = await openHarness();
    await expect(h.entries.stopTimer('99999999-9999-4999-8999-999999999999')).rejects.toBeInstanceOf(NotFoundError);
    const { entry } = await h.entries.startSleep(nap);
    await h.entries.softDelete(entry.id);
    await expect(h.entries.stopTimer(entry.id)).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.4 a stopTimer end before the start is a ValidationError and the timer keeps running', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(nap);
    h.clock.advance(HOUR);
    await expect(h.entries.stopTimer(entry.id, NOW - MIN)).rejects.toBeInstanceOf(ValidationError);
    expect((await h.db.entries.get(entry.id))!.running).toBe(1);
  });

  test('F-04.4 a stopTimer end more than 5 min in the future is a ValidationError', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(nap);
    h.clock.advance(HOUR);
    await expect(h.entries.stopTimer(entry.id, h.clock.t + 6 * MIN)).rejects.toBeInstanceOf(ValidationError);
  });

  test('F-04.4 an instant stop (end = start) is allowed: a zero-length sleep', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(nap);
    const res = await h.entries.stopTimer(entry.id);
    expect(res.entry.end).toBe(NOW);
  });
});

describe('F-04.6 a forgotten timer', () => {
  test('F-04.6 stopping a timer older than 24 h without a corrected end is a ValidationError; the timer keeps running', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(night);
    h.clock.advance(24 * HOUR + MIN);
    await expect(h.entries.stopTimer(entry.id)).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.get(entry.id)).toMatchObject({ running: 1, end: null, localSeq: 1 });
  });

  test('F-04.6 exactly 24 h old can be stopped', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(night);
    h.clock.advance(24 * HOUR);
    const res = await h.entries.stopTimer(entry.id);
    expect(res.entry.end! - res.entry.start).toBe(24 * HOUR);
  });

  test('F-04.6 the same old timer can be stopped with a corrected end inside 24 h of the start', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(night);
    h.clock.advance(48 * HOUR);
    const res = await h.entries.stopTimer(entry.id, NOW + 9 * HOUR);
    expect(res.entry).toMatchObject({ running: 0, end: NOW + 9 * HOUR });
  });
});

describe('D-10 stored zones for a timer (TZ-02 worked example 3.3, storage side)', () => {
  const T1 = Date.UTC(2027, 0, 15, 2, 0); // 9:00 PM EST on 14 Jan
  const T3 = Date.UTC(2027, 0, 15, 4, 0); // 10:00 PM CST on 14 Jan

  test('D-10.1 start in New York, phone moves to Chicago, stop: start 02:00Z/New York, end 04:00Z/Chicago, duration 2 h', async () => {
    const h = await openHarness({ now: T1, zone: NY });
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    expect(await h.db.entries.get(entry.id)).toMatchObject({ start: T1, startZone: NY, end: null, endZone: null, running: 1 });

    h.clock.set(Date.UTC(2027, 0, 15, 3, 0));
    h.zone.current = CHI; // the phone changes zone; nothing is written
    const untouched = await h.db.entries.get(entry.id);
    expect(untouched).toMatchObject({ startZone: NY, end: null, endZone: null, running: 1, localSeq: 1 });
    expect(durationMs(untouched!, h.deps.now())).toBe(HOUR); // elapsed shown = 1 h

    h.clock.set(T3);
    const res = await h.entries.stopTimer(entry.id);
    expect(await h.db.entries.get(entry.id)).toMatchObject({
      start: T1,
      startZone: NY,
      end: T3,
      endZone: CHI,
      running: 0,
    });
    expect(durationMs(res.entry, T3)).toBe(7_200_000);
  });

  test('D-10.2 the zone change survives a restart between start and stop', async () => {
    const h = await openHarness({ now: T1, zone: NY });
    const { entry } = await h.entries.startSleep({ type: 'night', rating: null, settleMinutes: null });
    const h2 = await h.reopen();
    h2.zone.current = CHI;
    h2.clock.set(T3);
    await h2.entries.stopTimer(entry.id);
    expect(await h2.db.entries.get(entry.id)).toMatchObject({ startZone: NY, endZone: CHI, start: T1, end: T3 });
  });

  test('D-10.2 across home midnight: start 04:30Z New York, stop 06:30Z Chicago stores both zones; duration 2 h', async () => {
    const start = Date.UTC(2027, 0, 15, 4, 30); // 11:30 PM EST, 14 Jan
    const stop = Date.UTC(2027, 0, 15, 6, 30); // 12:30 AM CST, 15 Jan
    const h = await openHarness({ now: start, zone: NY });
    const { entry } = await h.entries.startSleep(night);
    h.zone.current = CHI;
    h.clock.set(stop);
    const res = await h.entries.stopTimer(entry.id);
    expect(res.entry).toMatchObject({ start, startZone: NY, end: stop, endZone: CHI });
    expect(durationMs(res.entry, stop)).toBe(2 * HOUR);
  });

  test('D-10 stopping in the same zone stores the same zone on both ends', async () => {
    const h = await openHarness({ zone: CHI });
    const { entry } = await h.entries.startSleep(nap);
    h.clock.advance(HOUR);
    const res = await h.entries.stopTimer(entry.id);
    expect(res.entry).toMatchObject({ startZone: CHI, endZone: CHI });
  });

  test('D-10 a corrected end passed to stopTimer still takes its zone from zone() at the moment of the write', async () => {
    const h = await openHarness({ now: T1, zone: NY });
    const { entry } = await h.entries.startSleep(night);
    h.zone.current = CHI;
    h.clock.set(T3);
    const res = await h.entries.stopTimer(entry.id, T1 + HOUR);
    expect(res.entry).toMatchObject({ end: T1 + HOUR, endZone: CHI });
  });
});

describe('F-04 interaction with other kinds', () => {
  test('F-04 stopping a sleep does not touch a running breast feed', async () => {
    const h = await openHarness();
    const sleep = await h.entries.startSleep(nap);
    const feed = await h.entries.startBreastFeed('left');
    h.clock.advance(10 * MIN);
    await h.entries.stopTimer(sleep.entry.id);
    expect((await h.entries.listRunning()).map((e) => e.id)).toEqual([feed.entry.id]);
  });

  test('F-04 a completed past feed (created with segments) is never reported as running', async () => {
    const h = await openHarness();
    await h.entries.create({
      kind: 'feed',
      details: { method: 'breast', segments: [seg('left', S0, S0 + 10 * MIN, NY, NY)] },
    });
    expect(await h.entries.listRunning()).toEqual([]);
  });
});
