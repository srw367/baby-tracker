// F-05 "Last feed" counts solids too (ADR 0085; design stats-and-charts.md 4.3).
// CONTRACT: lastFeed(feed: Entry | undefined, solids: Entry | undefined): Entry | undefined, from src/domain/summary.ts.
// A running feed wins, else the later `start`. Made-up data only.
import { describe, expect, test } from 'vitest';
import { lastFeed } from '../../../src/domain/summary';
import { buildBottle, buildBreast, buildRunningBreast, buildSolids, HOUR, MIN, NOW, S0 } from '../../fixtures/builders';

const id = (n: number): string => `${n}0000000-0000-4000-8000-000000000000`;

describe('F-05.20 lastFeed: the newest of feed and solids by start', () => {
  test('F-05.20 solids after a bottle are the last feed', () => {
    const feed = buildBottle({ id: id(1), start: NOW - 2 * HOUR });
    const solids = buildSolids({ id: id(2), start: NOW - 30 * MIN });
    expect(lastFeed(feed, solids)).toBe(solids);
  });
  test('F-05.20 a bottle after solids is the last feed', () => {
    const feed = buildBottle({ id: id(1), start: NOW - 30 * MIN });
    const solids = buildSolids({ id: id(2), start: NOW - 2 * HOUR });
    expect(lastFeed(feed, solids)).toBe(feed);
  });
  test('F-05.20 the start decides, not the end: solids 9:10 PM beat nursing 9:00 to 9:25 PM', () => {
    const solids = buildSolids({ id: id(2), start: S0 + 10 * MIN });
    expect(lastFeed(buildBreast({ id: id(1) }), solids)).toBe(solids);
  });
  test('F-05.20 a running nursing timer wins over solids logged after it started', () => {
    const feed = buildRunningBreast({ id: id(1) });
    expect(lastFeed(feed, buildSolids({ id: id(2), start: S0 + 30 * MIN }))).toBe(feed);
  });
  test('F-05.20 only one of them: that one', () => {
    const feed = buildBottle({ id: id(1) });
    const solids = buildSolids({ id: id(2) });
    expect(lastFeed(feed, undefined)).toBe(feed);
    expect(lastFeed(undefined, solids)).toBe(solids);
  });
  test('F-05.20 neither: undefined', () => {
    expect(lastFeed(undefined, undefined)).toBeUndefined();
  });
});
