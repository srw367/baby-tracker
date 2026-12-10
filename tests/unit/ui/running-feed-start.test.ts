// #35 a running breast feed's Started cannot move to or past the first side switch (design entry-logging-ui 4.5, 4.6,
// 6.2): F-04.26 (V half).
//
// API ASSUMPTION (design 4.5 gives the name and the rule, not the return type): src/ui/view/feed-vm.ts
//   checkRunningFeedStart(at: UtcMs, segments: BreastSegment[]): Issue[]
//   -> [{ field: 'start', code: 'after-first-switch' }] when segments[0].end is not null and at >= segments[0].end; else [].
//   Same shape as checkTimerStart in the same file, which returns Issue[].
//
// Hand-calculated fixture: first segment Left 9:00 PM to 9:12 PM EST (02:00Z to 02:12Z), then Right open from 9:12 PM.
import { describe, expect, test } from 'vitest';
import type { BreastSegment } from '../../../src/domain/types';
import { checkRunningFeedStart } from '../../../src/ui/view/feed-vm';
import { issueText } from '../../../src/ui/view/issue-text';
import { MIN, S0, seg } from '../../fixtures/builders';

const SWITCHED: BreastSegment[] = [seg('left', S0, S0 + 12 * MIN), seg('right', S0 + 12 * MIN, null)];
const SINGLE_OPEN: BreastSegment[] = [seg('left', S0, null)];
const AFTER_FIRST_SWITCH = [{ field: 'start', code: 'after-first-switch' }];
const MESSAGE = 'The start must be before the first side switch.';

describe('F-04.26 checkRunningFeedStart', () => {
  test('F-04.26 a start after the first switch (9:30 PM, switch at 9:12 PM) gives start/after-first-switch', () => {
    expect(checkRunningFeedStart(S0 + 30 * MIN, SWITCHED)).toEqual(AFTER_FIRST_SWITCH);
  });

  test('F-04.26 a start exactly at the first switch (9:12 PM) is refused too: at >= segments[0].end', () => {
    expect(checkRunningFeedStart(S0 + 12 * MIN, SWITCHED)).toEqual(AFTER_FIRST_SWITCH);
  });

  test('F-04.26 a start 1 ms before the first switch is accepted', () => {
    expect(checkRunningFeedStart(S0 + 12 * MIN - 1, SWITCHED)).toEqual([]);
  });

  test('F-04.26 a start earlier than the current one (8:00 PM) is accepted', () => {
    expect(checkRunningFeedStart(S0 - 60 * MIN, SWITCHED)).toEqual([]);
  });

  test('F-04.26 a single open segment has no first switch: any start is accepted by this check (nothing to compare)', () => {
    expect(checkRunningFeedStart(S0 + 30 * MIN, SINGLE_OPEN)).toEqual([]);
    expect(checkRunningFeedStart(S0 - 60 * MIN, SINGLE_OPEN)).toEqual([]);
  });

  test('F-04.26 with three segments only the FIRST switch matters: a start after segments[0].end is refused even if it is before the second switch', () => {
    const three: BreastSegment[] = [seg('left', S0, S0 + 5 * MIN), seg('right', S0 + 5 * MIN, S0 + 20 * MIN), seg('left', S0 + 20 * MIN, null)];
    expect(checkRunningFeedStart(S0 + 10 * MIN, three)).toEqual(AFTER_FIRST_SWITCH);
    expect(checkRunningFeedStart(S0 + 4 * MIN, three)).toEqual([]);
  });

  test('F-04.26 the check does not change its input', () => {
    const copy = structuredClone(SWITCHED);
    checkRunningFeedStart(S0 + 30 * MIN, SWITCHED);
    expect(SWITCHED).toEqual(copy);
  });
});

describe('F-04.26 issueText for the after-first-switch messages', () => {
  test('F-04.26 start/after-first-switch reads "The start must be before the first side switch."', () => {
    expect(issueText({ field: 'start', code: 'after-first-switch' })).toBe(MESSAGE);
  });

  test('F-04.26 the repository code details.segments[0].end/before-start gets the same text, never the fallback', () => {
    const text = issueText({ field: 'details.segments[0].end', code: 'before-start' });
    expect(text).toBe(MESSAGE);
    expect(text).not.toBe('Please check this field.');
  });

  test('F-04.26 the index is dropped before the lookup: [0] and [3] (and any index) give the one key details.segments.end/before-start', () => {
    for (const i of [0, 1, 3, 19]) {
      expect(issueText({ field: `details.segments[${i}].end`, code: 'before-start' })).toBe(MESSAGE);
    }
    expect(issueText({ field: 'details.segments.end', code: 'before-start' })).toBe(MESSAGE);
  });

  test('F-04.26 an unknown code on an indexed segment field still falls back to "Please check this field."', () => {
    expect(issueText({ field: 'details.segments[0].end', code: 'something-else' })).toBe('Please check this field.');
  });

  test('F-04.26 the existing texts are unchanged by the index rule', () => {
    expect(issueText({ field: 'end', code: 'before-start' })).toBe('The end is before the start.');
    expect(issueText({ field: 'start', code: 'future' })).toBe('That time is in the future.');
    expect(issueText({ field: 'details.segments.minutes', code: 'out-of-range' })).toBe('Minutes are 1 to 120 for each side.');
  });
});
