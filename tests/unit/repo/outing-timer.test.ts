// #157, starting an outing or walk (design outings-and-growth.md 4.2, 4.4, 9.2; ADR 0052): `startOuting` and what Stop
// and Undo do after it. Validation, past outings, stored running outings, Undo of Stop and import are under #156b
// (v4-entries, v4-validate, v4-files). Synthetic data only.
import { describe, expect, test } from 'vitest';
import { durationMs } from '../../../src/domain/time-rules';
import { ConflictError, ValidationError } from '../../../src/repo/errors';
import { CHI, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

describe('F-14.2 start an outing or a walk', () => {
  test.each(['outing', 'walk'] as const)('F-14.2 startOuting(%s) stores a running entry with now, the zone, Home and no comment', async (type) => {
    const h = await openHarness({ now: NOW });
    const { entry } = await h.entries.startOuting(type);
    expect(await h.db.entries.get(entry.id)).toMatchObject({
      kind: 'outing', details: { type }, start: NOW, startZone: NY, end: null, endZone: null, running: 1,
      location: { placeId: 'home', name: 'Home' }, comment: '', createdBy: h.deviceId, rev: null, deleted: 0, dirty: 1, localSeq: 1,
    });
  });

  test('F-14.2 F-06 F-08 startOuting takes an earlier start, a place and a comment', async () => {
    const h = await openHarness({ now: NOW });
    const location = { placeId: null, name: 'Test park' };
    const { entry } = await h.entries.startOuting('walk', { start: NOW - 15 * MIN, location, comment: 'around the pond' });
    expect(await h.db.entries.get(entry.id)).toMatchObject({ start: NOW - 15 * MIN, location, comment: 'around the pond', running: 1 });
  });

  test('F-14.2 F-04 the running outing is still there, and counting, after the app is closed', async () => {
    const h = await openHarness({ now: NOW });
    const { entry } = await h.entries.startOuting('walk');
    const again = await h.reopen();
    again.clock.advance(10 * MIN);
    const running = await again.entries.listRunning();
    expect(running.map((e) => e.id)).toEqual([entry.id]);
    expect(durationMs(running[0]!, again.clock.t)).toBe(10 * MIN);
  });

  test('F-14.1 startOuting refuses an unknown type and writes nothing', async () => {
    const h = await openHarness({ now: NOW });
    await expect(h.entries.startOuting('hike' as never)).rejects.toBeInstanceOf(ValidationError);
    expect(await h.db.entries.count()).toBe(0);
  });
});

describe('F-14.5 one running outing at a time', () => {
  test.each(['outing', 'walk'] as const)('F-14.5 while a walk runs, starting a second one (%s) is refused and nothing changes', async (type) => {
    const h = await openHarness({ now: NOW });
    const { entry } = await h.entries.startOuting('walk');
    const before = await h.db.entries.toArray();
    h.clock.advance(5 * MIN);
    const error = await h.entries.startOuting(type).then(() => undefined, (e: unknown) => e);
    expect(error).toBeInstanceOf(ConflictError);
    expect((error as ConflictError).reason).toBe('timer-running');
    expect(await h.db.entries.toArray()).toStrictEqual(before);
    expect((await h.entries.listRunning()).map((e) => e.id)).toEqual([entry.id]);
  });

  test('F-14.6 an outing runs beside a sleep and a feed, and stopping it leaves them running', async () => {
    const h = await openHarness({ now: NOW });
    const sleep = (await h.entries.startSleep({ type: 'nap', rating: null, settleMinutes: null })).entry;
    const feed = (await h.entries.startBreastFeed('left')).entry;
    const outing = (await h.entries.startOuting('outing')).entry;
    h.clock.advance(MIN);
    await h.entries.stopTimer(outing.id);
    expect((await h.entries.listRunning()).map((e) => e.id).sort()).toEqual([sleep.id, feed.id].sort());
  });
});

describe('D-10.30 a timed outing keeps the zone of each end', () => {
  test('D-10.30 startOuting in New York, stop in Chicago: both zones are kept and the length is from UTC', async () => {
    const h = await openHarness({ now: NOW, zone: NY });
    const { entry } = await h.entries.startOuting('walk');
    h.zone.current = CHI;
    h.clock.advance(2 * HOUR);
    const stopped = (await h.entries.stopTimer(entry.id)).entry;
    expect(stopped).toMatchObject({ startZone: NY, endZone: CHI, start: NOW, end: NOW + 2 * HOUR });
    expect(durationMs(stopped, h.clock.t)).toBe(2 * HOUR);
  });
});

describe('N-09.30 Undo of a start', () => {
  test('N-09.30 Undo of startOuting deletes the outing and keeps the record', async () => {
    const h = await openHarness({ now: NOW });
    const started = await h.entries.startOuting('walk');
    await h.entries.undoLast(started.undo);
    expect(await h.db.entries.get(started.entry.id)).toMatchObject({ deleted: 1, details: { type: 'walk' } });
    expect(await h.entries.listRunning()).toEqual([]);
  });
});
