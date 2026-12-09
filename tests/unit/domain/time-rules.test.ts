// Derived time values (design 2.4, 2.4.1, 3.2 overlapsDay). Pure. splitByDay is tested in tests/unit/time.
import { describe, expect, test } from 'vitest';
import {
  currentSide,
  durationMs,
  effectiveEnd,
  feedingMs,
  overlapsDay,
  segmentMs,
  sideMs,
} from '../../../src/domain/time-rules';
import {
  CHI,
  HOUR,
  MIN,
  NOW,
  NY,
  S0,
  buildBottle,
  buildBreast,
  buildDiaper,
  buildRunningBreast,
  buildRunningSleep,
  buildSleep,
  feedFromSegments,
  seg,
} from '../../fixtures/builders';

describe('F-01.6 breast-feed derived times (design 2.4.1 example)', () => {
  // left 9:00-9:12 PM (12 min), pause 3 min, right 9:15-9:25 PM (10 min)
  const feed = buildBreast();
  const later = S0 + 2 * HOUR;

  test('F-01.6 durationMs is entry end minus start and includes the pause: 25 min', () => {
    expect(durationMs(feed, later)).toBe(25 * MIN);
  });

  test('F-01.6 feedingMs sums the segments and excludes the pause: 22 min', () => {
    expect(feedingMs(feed, later)).toBe(22 * MIN);
  });

  test('F-01.6 sideMs left is 12 min and right is 10 min', () => {
    expect(sideMs(feed, 'left', later)).toBe(12 * MIN);
    expect(sideMs(feed, 'right', later)).toBe(10 * MIN);
  });

  test('F-01.6 segmentMs of a closed segment is end minus start, whatever now is', () => {
    expect(segmentMs(seg('left', S0, S0 + 12 * MIN), later)).toBe(12 * MIN);
    expect(segmentMs(seg('left', S0, S0 + 12 * MIN), S0)).toBe(12 * MIN);
  });

  test('F-01.6 currentSide of a stopped feed is null', () => {
    expect(currentSide(feed)).toBeNull();
  });

  test('F-01.6 two segments on the same side add up: left 5 + 10 = 15 min', () => {
    const f = feedFromSegments([seg('left', S0, S0 + 5 * MIN), seg('left', S0 + 10 * MIN, S0 + 20 * MIN)]);
    expect(sideMs(f, 'left', later)).toBe(15 * MIN);
    expect(sideMs(f, 'right', later)).toBe(0);
    expect(feedingMs(f, later)).toBe(15 * MIN);
    expect(durationMs(f, later)).toBe(20 * MIN);
  });

  test('F-01.6 with an open segment its time runs to now', () => {
    // left 12 min closed; right open since S0+15; now = S0+30 min -> right 15 min
    const running = buildRunningBreast();
    const now = S0 + 30 * MIN;
    expect(segmentMs(seg('right', S0 + 15 * MIN, null), now)).toBe(15 * MIN);
    expect(sideMs(running, 'left', now)).toBe(12 * MIN);
    expect(sideMs(running, 'right', now)).toBe(15 * MIN);
    expect(feedingMs(running, now)).toBe(27 * MIN);
    expect(durationMs(running, now)).toBe(30 * MIN);
    expect(currentSide(running)).toBe('right');
  });

  test('D-10 segment durations are plain UTC subtraction across a zone change: left NY->CHI 10 min, right CHI 15 min', () => {
    const f = feedFromSegments([
      seg('left', S0, S0 + 10 * MIN, NY, CHI),
      seg('right', S0 + 10 * MIN, S0 + 25 * MIN, CHI, CHI),
    ]);
    expect(sideMs(f, 'left', NOW)).toBe(10 * MIN);
    expect(sideMs(f, 'right', NOW)).toBe(15 * MIN);
    expect(durationMs(f, NOW)).toBe(25 * MIN);
  });
});

describe('F-04.2 / D-10 effectiveEnd and durationMs', () => {
  test('F-04.2 a running sleep started 10 min before now has elapsed exactly 600,000 ms', () => {
    const e = buildRunningSleep({ start: NOW - 10 * MIN });
    expect(effectiveEnd(e, NOW)).toBe(NOW);
    expect(durationMs(e, NOW)).toBe(600_000);
  });

  test('F-04.2 the elapsed time follows now (+5 min)', () => {
    const e = buildRunningSleep({ start: NOW - 10 * MIN });
    expect(durationMs(e, NOW + 5 * MIN)).toBe(900_000);
  });

  test('D-10 a stopped sleep 7:00-9:00 PM has duration 7,200,000 ms regardless of now', () => {
    const e = buildSleep();
    expect(effectiveEnd(e, NOW + 99 * HOUR)).toBe(e.end);
    expect(durationMs(e, NOW)).toBe(7_200_000);
    expect(durationMs(e, NOW + 99 * HOUR)).toBe(7_200_000);
  });

  test('D-10 duration is pure UTC subtraction when the two ends are in different zones', () => {
    const e = buildSleep({
      start: Date.UTC(2027, 0, 15, 2, 0),
      startZone: NY,
      end: Date.UTC(2027, 0, 15, 4, 0),
      endZone: CHI,
    });
    expect(durationMs(e, NOW)).toBe(7_200_000);
  });

  test('F-03 a diaper is a point: effectiveEnd = start, duration 0', () => {
    const e = buildDiaper();
    expect(effectiveEnd(e, NOW)).toBe(e.start);
    expect(durationMs(e, NOW)).toBe(0);
  });

  test('F-01 a bottle without an end is a point; with an end its duration is end minus start', () => {
    expect(durationMs(buildBottle(), NOW)).toBe(0);
    const e = buildBottle({ start: NOW - 30 * MIN, end: NOW - 20 * MIN, endZone: NY });
    expect(durationMs(e, NOW)).toBe(10 * MIN);
  });
});

// D-10 / design 3.2: overlapsDay(entry, [start, end), now). Day = 2027-01-15 in
// New York = 05:00:00Z Jan 15 to 05:00:00Z Jan 16 (hand-calculated, EST = UTC-5).
describe('D-10 overlapsDay (half-open day bounds)', () => {
  const DS = Date.UTC(2027, 0, 15, 5, 0);
  const DE = Date.UTC(2027, 0, 16, 5, 0);
  const day = { start: DS, end: DE };
  const now = DE + 10 * HOUR;

  test('D-10 a point entry inside the day overlaps', () => {
    expect(overlapsDay(buildDiaper({ start: DS + 3 * HOUR }), day, now)).toBe(true);
  });

  test('D-10 a point entry exactly at the day start overlaps, exactly at the day end does not', () => {
    expect(overlapsDay(buildDiaper({ start: DS }), day, now)).toBe(true);
    expect(overlapsDay(buildDiaper({ start: DE }), day, now)).toBe(false);
  });

  test('D-10 a point entry before or after the day does not overlap', () => {
    expect(overlapsDay(buildDiaper({ start: DS - 1 }), day, now)).toBe(false);
    expect(overlapsDay(buildDiaper({ start: DE + HOUR }), day, now)).toBe(false);
  });

  test('D-10 an interval crossing the day start overlaps', () => {
    expect(overlapsDay(buildSleep({ start: DS - HOUR, end: DS + HOUR }), day, now)).toBe(true);
  });

  test('D-10 an interval crossing the day end overlaps', () => {
    expect(overlapsDay(buildSleep({ start: DE - HOUR, end: DE + HOUR }), day, now)).toBe(true);
  });

  test('D-10 an interval ending exactly at the day start is excluded', () => {
    expect(overlapsDay(buildSleep({ start: DS - 2 * HOUR, end: DS }), day, now)).toBe(false);
  });

  test('D-10 an interval starting exactly at the day end is excluded', () => {
    expect(overlapsDay(buildSleep({ start: DE, end: DE + HOUR }), day, now)).toBe(false);
  });

  test('D-10 an interval wholly inside the day overlaps; one spanning the whole day overlaps', () => {
    expect(overlapsDay(buildSleep({ start: DS + HOUR, end: DS + 2 * HOUR }), day, now)).toBe(true);
    expect(overlapsDay(buildSleep({ start: DS - HOUR, end: DE + HOUR }), day, now)).toBe(true);
  });

  test('D-10 a running entry uses now as its end: started before the day, now inside, overlaps', () => {
    expect(overlapsDay(buildRunningSleep({ start: DS - 2 * HOUR }), day, DS + HOUR)).toBe(true);
  });

  test('D-10 a running entry that started before the day with now exactly at the day start is excluded', () => {
    expect(overlapsDay(buildRunningSleep({ start: DS - 2 * HOUR }), day, DS)).toBe(false);
  });

  test('D-10 a running entry started after the day end does not overlap; one started in the day still does after now passes the end', () => {
    expect(overlapsDay(buildRunningSleep({ start: DE + HOUR }), day, DE + 2 * HOUR)).toBe(false);
    expect(overlapsDay(buildRunningSleep({ start: DS + HOUR }), day, DE + 2 * HOUR)).toBe(true);
  });
});
