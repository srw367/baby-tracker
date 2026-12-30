// D-12: when two entries look like one event, and what to ask about them (docs/design/same-event.md 2 and 8).
// STUB for #250: types and signatures only, not built. Nothing in the app imports it yet.
import type { Entry } from './types';

/** The diaper and bottle window, which Catch up takes too (design 2.1). */
export const SAME_TIME_MS = 10 * 60_000;

export interface Shown {
  entry: Entry;
  localSeq: number;
}
/** twice = "Logged twice?"; gone = both gone; two = kept as two; changed = replaced, but changed since (design 2.3). */
export type Ask = 'twice' | 'gone' | 'two' | 'changed';
/** `a` starts first (ties by id). `b` is null when the other entry is not on this phone. `nearby`: at most 3 others. */
export interface Question {
  ask: Ask;
  a: Shown;
  b: Shown | null;
  nearby: Entry[];
}
export interface SearchOptions {
  /** Called once for each comparison of two entries, so that the bound of design 8 can be counted. */
  onCompare?: () => void;
}

export function looksAlike(_x: Entry, _y: Entry): boolean {
  throw new Error('D-12: not built');
}

/**
 * `entries`: deleted ones too. `answers`: the keys of the `pair:` records whose value is true.
 * Medicine first, then newest first.
 */
export function findQuestions(_entries: readonly Shown[], _answers: ReadonlySet<string>, _opts?: SearchOptions): Question[] {
  throw new Error('D-12: not built');
}
