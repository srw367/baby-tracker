// #30 item 1 (security review of #7, Sev 3): a tampered or invalid running entry must not block logging.
// Design entry-logging-ui 3.3 ("Bad records never break the screens") applied to running timers; data-model 2.4,
// 5.1, 6.5; D-05 (a record is never deleted), F-04.3 (one running timer per kind), F-04.6 (a forgotten timer is still a timer).
//
// DECISION APPLIED (the issue allows "treated as not running, or offer Stop"): the repository treats a running record
// that fails validateEntry as NOT running. It does not count for the "one running timer per kind" check, listRunning
// leaves it out (so no screen has to draw it), and it stays in the table untouched (D-05). Offering Stop is not an
// option here: stopTimer would have to re-validate the same bad record and refuse it.
//
// The bad records are written straight through Dexie (no repository), like the F-16.16 and F-19.13 tests.
import { describe, expect, test } from 'vitest';
import type { Entry } from '../../../src/domain/types';
import { ConflictError } from '../../../src/repo/errors';
import { buildBottle, buildRunningBreast, buildRunningSleep, CHI, feedFromSegments, HOUR, MIN, NOW, NY, S0, seg } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

const ID_BAD = '99999999-9999-4999-8999-999999999999';
const night = { type: 'night' as const, rating: null, settleMinutes: null };

async function putRaw(h: Harness, rec: Record<string, unknown>) {
  await h.db.entries.put({ ...rec, dirty: 1, localSeq: 1 } as never);
}
const stored = (h: Harness, id: string) => h.db.entries.get(id);

type Bad = [label: string, make: () => Record<string, unknown>];

const BAD_SLEEPS: Bad[] = [
  ['a startZone that is not a time zone', () => buildRunningSleep({ id: ID_BAD, start: NOW - 30 * MIN, startZone: 'Mars/Olympus_Mons' }) as never],
  ['details that are null', () => ({ ...buildRunningSleep({ id: ID_BAD, start: NOW - 30 * MIN }), details: null })],
  ['a sleep type that does not exist', () => ({ ...buildRunningSleep({ id: ID_BAD, start: NOW - 30 * MIN }), details: { type: 'doze', rating: null, settleMinutes: null } })],
  ['an end set while running', () => buildRunningSleep({ id: ID_BAD, start: NOW - 30 * MIN, end: NOW - 10 * MIN, endZone: NY }) as never],
  ['a start that is not a number', () => ({ ...buildRunningSleep({ id: ID_BAD }), start: 'yesterday' })],
];

const BAD_FEEDS: Bad[] = [
  ['segments that are not an array (an object)', () => ({ ...buildRunningBreast({ id: ID_BAD }), details: { method: 'breast', segments: {} } })],
  ['segments that are not an array (a string)', () => ({ ...buildRunningBreast({ id: ID_BAD }), details: { method: 'breast', segments: 'left' } })],
  ['a segment with a bad zone', () => ({ ...buildRunningBreast({ id: ID_BAD }), details: { method: 'breast', segments: [{ ...seg('left', S0, null), startZone: 'Nowhere/Land' }] } })],
  ['an entry startZone that is not a time zone', () => buildRunningBreast({ id: ID_BAD, startZone: 'Nowhere/Land' }) as never],
  ['a running bottle (a bottle has no timer)', () => buildBottle({ id: ID_BAD, start: NOW - 20 * MIN, running: 1 }) as never],
];

describe('F-04.23 a tampered running sleep does not block starting a sleep (#30.1)', () => {
  test.each(BAD_SLEEPS)('F-04.23 a running sleep with %s: startSleep succeeds and the bad record is untouched', async (_label, make) => {
    const h = await openHarness();
    await putRaw(h, make());
    const before = await stored(h, ID_BAD);
    const { entry } = await h.entries.startSleep(night);
    expect(entry).toMatchObject({ kind: 'sleep', running: 1, start: NOW, startZone: NY });
    expect(await stored(h, ID_BAD)).toEqual(before); // D-05: never deleted, never rewritten
    expect(await h.db.entries.count()).toBe(2);
  });

  test.each(BAD_SLEEPS)('F-04.23 a running sleep with %s: listRunning does not throw and returns only the valid timer', async (_label, make) => {
    const h = await openHarness();
    await putRaw(h, make());
    expect(await h.entries.listRunning()).toEqual([]);
    const { entry } = await h.entries.startSleep(night);
    expect((await h.entries.listRunning()).map((e: Entry) => e.id)).toEqual([entry.id]);
  });

  test('F-04.23 the new timer can be stopped, and then another sleep can start, with the bad record still in the table', async () => {
    const h = await openHarness();
    await putRaw(h, BAD_SLEEPS[0]![1]());
    const { entry } = await h.entries.startSleep(night);
    h.clock.advance(HOUR);
    const stopped = await h.entries.stopTimer(entry.id);
    expect(stopped.entry).toMatchObject({ running: 0, end: NOW + HOUR });
    await expect(h.entries.startSleep(night)).resolves.toBeDefined();
    expect(await stored(h, ID_BAD)).toBeDefined();
  });
});

describe('F-04.23 a tampered running feed does not block starting a breast feed (#30.1)', () => {
  test.each(BAD_FEEDS)('F-04.23 a running feed with %s: startBreastFeed succeeds and the bad record is untouched', async (_label, make) => {
    const h = await openHarness();
    await putRaw(h, make());
    const before = await stored(h, ID_BAD);
    const { entry } = await h.entries.startBreastFeed('left');
    expect(entry).toMatchObject({ kind: 'feed', running: 1, start: NOW, startZone: NY });
    expect(await stored(h, ID_BAD)).toEqual(before);
    expect(await h.db.entries.count()).toBe(2);
  });

  test.each(BAD_FEEDS)('F-04.23 a running feed with %s: listRunning does not throw and returns only the valid timer', async (_label, make) => {
    const h = await openHarness();
    await putRaw(h, make());
    expect(await h.entries.listRunning()).toEqual([]);
    const { entry } = await h.entries.startBreastFeed('right');
    expect((await h.entries.listRunning()).map((e: Entry) => e.id)).toEqual([entry.id]);
  });

  test('F-04.23 switchSide and stopTimer work on the new feed while the bad record is in the table', async () => {
    const h = await openHarness();
    await putRaw(h, BAD_FEEDS[0]![1]());
    const { entry } = await h.entries.startBreastFeed('left');
    h.clock.advance(5 * MIN);
    await h.entries.switchSide(entry.id);
    h.clock.advance(5 * MIN);
    const stopped = await h.entries.stopTimer(entry.id);
    expect(stopped.entry).toMatchObject({ running: 0, end: NOW + 10 * MIN });
  });
});

describe('F-04.23 the fix is narrow: valid running timers still count, and bad ones in the other kind do not matter', () => {
  test('F-04.23 a valid running sleep still blocks a new one, even with a tampered running sleep beside it', async () => {
    const h = await openHarness();
    await putRaw(h, BAD_SLEEPS[0]![1]());
    const first = await h.entries.startSleep(night);
    await expect(h.entries.startSleep(night)).rejects.toBeInstanceOf(ConflictError);
    expect((await h.entries.listRunning()).map((e: Entry) => e.id)).toEqual([first.entry.id]);
  });

  test('F-04.23 a valid running feed still blocks a new one, even with a tampered running feed beside it', async () => {
    const h = await openHarness();
    await putRaw(h, BAD_FEEDS[0]![1]());
    await h.entries.startBreastFeed('left');
    await expect(h.entries.startBreastFeed('right')).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.23 a valid sleep running 25 h (a forgotten timer, F-04.6) still counts as running and blocks a new one', async () => {
    const h = await openHarness();
    await putRaw(h, buildRunningSleep({ id: ID_BAD, start: NOW - 25 * HOUR }) as never);
    await expect(h.entries.startSleep(night)).rejects.toBeInstanceOf(ConflictError);
    expect((await h.entries.listRunning()).map((e: Entry) => e.id)).toEqual([ID_BAD]);
  });

  test('F-04.23 a valid breast feed running 25 h still counts as running and blocks a new one', async () => {
    const h = await openHarness();
    await putRaw(h, feedFromSegments([seg('right', NOW - 25 * HOUR, null)], { id: ID_BAD }) as never);
    await expect(h.entries.startBreastFeed('left')).rejects.toBeInstanceOf(ConflictError);
  });

  test('F-04.23 a tampered running sleep does not stop a feed from starting, and a tampered feed does not stop a sleep (kinds are independent)', async () => {
    const h = await openHarness();
    await putRaw(h, BAD_SLEEPS[0]![1]());
    await expect(h.entries.startBreastFeed('left')).resolves.toBeDefined();
    const h2 = await openHarness();
    await putRaw(h2, BAD_FEEDS[0]![1]());
    await expect(h2.entries.startSleep(night)).resolves.toBeDefined();
  });

  test('F-04.23 a tampered running entry in another zone is still the same bad record after a restart (D-07, D-05)', async () => {
    const h0 = await openHarness({ zone: CHI });
    await putRaw(h0, BAD_SLEEPS[0]![1]());
    const before = await stored(h0, ID_BAD);
    const h = await h0.reopen();
    await h.entries.startSleep(night);
    expect(await stored(h, ID_BAD)).toEqual(before);
  });
});
