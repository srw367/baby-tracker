// Entry builders with fixed ids and times. Synthetic data only (public repo).
// Every builder returns an entry that is VALID in user mode at `NOW`.
//
// Hand-calculated reference times (all UTC):
//   NOW = 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027
//   S0  = 2027-01-16T02:00Z =  9:00 PM EST on 15 Jan 2027
import type {
  BreastSegment,
  DiaperEntry,
  FeedEntry,
  SleepEntry,
  SolidsEntry,
} from '../../src/domain/types';
import { SCHEMA_VERSION } from '../../src/db/schema';

export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

export const NY = 'America/New_York';
export const CHI = 'America/Chicago';

export const NOW = Date.UTC(2027, 0, 16, 3, 0);
export const S0 = Date.UTC(2027, 0, 16, 2, 0);

export const DEVICE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const OTHER_DEVICE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const ID1 = '11111111-1111-4111-8111-111111111111';
export const ID2 = '22222222-2222-4222-8222-222222222222';
export const PLACE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

export const HOME_LOCATION = { placeId: 'home', name: 'Home' } as const;

function common(id: string) {
  return {
    id,
    schemaVersion: SCHEMA_VERSION,
    createdBy: DEVICE_ID,
    createdAt: NOW - 30 * MIN,
    updatedAt: NOW - 30 * MIN,
    rev: null,
    deleted: 0 as const,
    location: { ...HOME_LOCATION },
    comment: '',
  };
}

export function buildDiaper(over: Partial<DiaperEntry> = {}): DiaperEntry {
  return {
    ...common(ID1),
    kind: 'diaper',
    details: { type: 'wet' },
    start: NOW - 10 * MIN,
    startZone: NY,
    end: null,
    endZone: null,
    running: 0,
    ...over,
  };
}

/** Stopped nap, 7:00 PM to 9:00 PM EST (00:00Z to 02:00Z), rating 3, settled in 10 min. */
export function buildSleep(over: Partial<SleepEntry> = {}): SleepEntry {
  return {
    ...common(ID1),
    kind: 'sleep',
    details: { type: 'nap', rating: 3, settleMinutes: 10 },
    start: Date.UTC(2027, 0, 16, 0, 0),
    startZone: NY,
    end: Date.UTC(2027, 0, 16, 2, 0),
    endZone: NY,
    running: 0,
    ...over,
  };
}

/** Running night sleep started 2 h before NOW. */
export function buildRunningSleep(over: Partial<SleepEntry> = {}): SleepEntry {
  return buildSleep({
    details: { type: 'night', rating: null, settleMinutes: null },
    start: NOW - 2 * HOUR,
    end: null,
    endZone: null,
    running: 1,
    ...over,
  });
}

export function buildBottle(over: Partial<FeedEntry> = {}): FeedEntry {
  return {
    ...common(ID1),
    kind: 'feed',
    details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } },
    start: NOW - HOUR,
    startZone: NY,
    end: null,
    endZone: null,
    running: 0,
    ...over,
  };
}

/** Banana at 8:50 PM EST (NOW - 70 min), liking 4, scale 3, with formula, no reaction. A point entry (#33). */
export function buildSolids(over: Partial<SolidsEntry> = {}): SolidsEntry {
  return {
    ...common(ID1),
    kind: 'solids',
    details: { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: 'formula' },
    start: NOW - 70 * MIN,
    startZone: NY,
    end: null,
    endZone: null,
    running: 0,
    ...over,
  };
}

export function seg(
  side: 'left' | 'right',
  start: number,
  end: number | null,
  startZone: string = NY,
  endZone: string | null = end === null ? null : NY,
): BreastSegment {
  return { side, start, startZone, end, endZone };
}

/** A breast feed whose entry times mirror the given segments (design 2.4.1 rule 6). */
export function feedFromSegments(
  segments: BreastSegment[],
  over: Partial<FeedEntry> = {},
): FeedEntry {
  const first = segments[0]!;
  const last = segments[segments.length - 1]!;
  const running = last.end === null ? 1 : 0;
  return {
    ...common(ID1),
    kind: 'feed',
    details: { method: 'breast', segments },
    start: first.start,
    startZone: first.startZone,
    end: last.end,
    endZone: last.endZone,
    running,
    ...over,
  };
}

/**
 * The design 2.4.1 example: left 9:00-9:12 PM, pause, right 9:15-9:25 PM EST.
 * Entry 9:00-9:25 PM: duration 25 min, feeding 22 min, left 12 min, right 10 min.
 */
export function buildBreast(over: Partial<FeedEntry> = {}): FeedEntry {
  return feedFromSegments(
    [seg('left', S0, S0 + 12 * MIN), seg('right', S0 + 15 * MIN, S0 + 25 * MIN)],
    over,
  );
}

/** Running version: left closed 9:00-9:12 PM, right open since 9:15 PM. */
export function buildRunningBreast(over: Partial<FeedEntry> = {}): FeedEntry {
  return feedFromSegments(
    [seg('left', S0, S0 + 12 * MIN), seg('right', S0 + 15 * MIN, null)],
    over,
  );
}

/** n consecutive closed one-minute segments alternating sides, starting at S0. */
export function manySegments(n: number): BreastSegment[] {
  return Array.from({ length: n }, (_, i) =>
    seg(i % 2 === 0 ? 'left' : 'right', S0 + i * 2 * MIN, S0 + i * 2 * MIN + MIN),
  );
}
