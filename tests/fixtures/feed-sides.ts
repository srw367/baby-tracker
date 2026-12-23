// #57, design outings-and-growth.md 9.6: the made-up feeds A to D. Synthetic data only. Types only from src, so the
// Vitest and the Playwright cases share the same literal instants.
//
// Hand-calculated (America/New_York):
//   Feeds A, B, C are on the evening of 2027-01-14, EST = UTC-5: 9:00 PM = 2027-01-15T02:00Z, 9:30 AM next day = 14:30Z.
//   Feed D is the night of 2026-11-01, when 2:00 AM EDT becomes 1:00 AM EST at 06:00Z:
//     12:50 AM EDT = 04:50Z, 1:30 AM EDT = 05:30Z, 1:30 AM EST = 06:30Z, 2:10 AM EST = 07:10Z.
import type { BreastSegment } from '../../src/domain/types';

export const NY = 'America/New_York';
export const CHI = 'America/Chicago';

/** UTC on 2027-01-15, the evening of 14 Jan in New York: z('02:00') is 9:00 PM EST. */
export const z = (hms: string): number => Date.parse(`2027-01-15T${hms}Z`);
/** UTC on 2026-11-01 (feed D). */
export const d = (hms: string): number => Date.parse(`2026-11-01T${hms}Z`);

export function sd(side: 'left' | 'right', start: number, end: number, startZone: string = NY, endZone: string = NY): BreastSegment {
  return { side, start, startZone, end, endZone };
}

/** A: Left 9:00-9:10 PM, Right 9:10-9:20, Left 9:20-9:31. */
export const feedA = (): BreastSegment[] => [
  sd('left', z('02:00'), z('02:10')),
  sd('right', z('02:10'), z('02:20')),
  sd('left', z('02:20'), z('02:31')),
];
/** B (break): Left 9:00-9:10 PM, Right 9:30-9:40. */
export const feedB = (): BreastSegment[] => [sd('left', z('02:00'), z('02:10')), sd('right', z('02:30'), z('02:40'))];
/** C (long): Left, 9:00 PM to 9:30 AM next day. */
export const feedC = (): BreastSegment[] => [sd('left', z('02:00'), z('14:30'))];
/** D (autumn): Left, 12:50 AM EDT to 2:10 AM EST on 2026-11-01. */
export const feedD = (): BreastSegment[] => [sd('left', d('04:50'), d('07:10'))];

/** n touching sides of 2 minutes each from 9:00 PM, alternating Left and Right. */
export const manySides = (n: number): BreastSegment[] =>
  Array.from({ length: n }, (_, i) => sd(i % 2 === 0 ? 'left' : 'right', z('02:00') + i * 120_000, z('02:00') + (i + 1) * 120_000));

/** Frozen list and sides: an operation that changes its input throws. */
export function frozen(sides: BreastSegment[]): BreastSegment[] {
  for (const s of sides) Object.freeze(s);
  return Object.freeze(sides) as BreastSegment[];
}
