// #7 breast-feed view model (design entry-logging-ui 4.1, 6.2, 10): F-04.11 (client half), F-01.11, F-06, F-08.
//
// API ASSUMPTIONS (the design names the behaviour, not the signatures):
//   src/ui/view/entry-form-vm.ts
//     buildTimerInput(state: FormState, location: LocationRef): TimerInput
//         { location, comment: normalizeComment(state.comment), start?: resolveTime(state.time) }  (start omitted for "now")
//   src/ui/view/feed-vm.ts
//     type PastRow = { side: 'left' | 'right'; minutes: number }
//     checkTimerStart(at: UtcMs | undefined, now: UtcMs): Issue[]
//         older than 24 h -> one issue whose issueText is "Use Past feed for older feeds." (code not fixed by the design)
//     buildPastFeedInput(rows: PastRow[], state: FormState, location: LocationRef): NewEntryInput
//         state.time must be an 'at' choice (the start T); contiguous segments, no start/end on the input
//     checkPastFeed(rows: PastRow[], state: FormState, now: UtcMs): Issue[]
//         [] when valid; any issue when: no rows, a row outside 1-120 min, the whole feed over 24 h, start unset (now),
//         start or end more than 5 min ahead
//     addSide(rows: PastRow[]): PastRow[]    appends a row for the other side than the last row
import { describe, expect, test } from 'vitest';
import { validateEntry } from '../../../src/domain/validate';
import { buildTimerInput, initialFormState } from '../../../src/ui/view/entry-form-vm';
import { addSide, buildPastFeedInput, checkPastFeed, checkTimerStart } from '../../../src/ui/view/feed-vm';
import type { PastRow } from '../../../src/ui/view/feed-vm';
import { issueText } from '../../../src/ui/view/issue-text';
import { chooseOffset } from '../../../src/ui/view/time-vm';
import { HOME_LOCATION, HOUR, MIN, NOW, NY, S0 } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

const HOME = HOME_LOCATION;
const PARK = { placeId: null, name: 'Park' };
const form = () => initialFormState(HOME);
const at = (t: number) => ({ ...form(), time: { mode: 'at' as const, at: t, via: 'picker' as const } });

describe('F-06.5 / F-04.11 buildTimerInput: the chooser time, location and comment go to startBreastFeed', () => {
  test('F-04.11 time "now" omits start, so the repository stamps now() (2-tap quick log)', () => {
    const input = buildTimerInput(form(), HOME);
    expect(input).toEqual({ location: HOME, comment: '' });
    expect(input.start).toBeUndefined();
  });
  test.each([5, 10, 15, 30, 60] as const)('F-06.5 chip -%s min tapped at NOW gives start = NOW - that many minutes', (m) => {
    expect(buildTimerInput({ ...form(), time: chooseOffset(m, NOW) }, HOME).start).toBe(NOW - m * MIN);
  });
  test('F-08.2 the comment is normalised (trimmed) and the location is passed through', () => {
    const input = buildTimerInput({ ...form(), comment: '  fussy  \r\n' }, PARK);
    expect(input.comment).toBe('fussy');
    expect(input.location).toEqual(PARK);
  });
  test('F-08.2 a whitespace-only comment is an empty comment', () => {
    expect(buildTimerInput({ ...form(), comment: '  \n ' }, HOME).comment).toBe('');
  });
  test('F-04.11 the input starts a valid running feed when handed to startBreastFeed', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('right', buildTimerInput({ ...form(), time: chooseOffset(15, NOW), comment: 'x' }, PARK));
    expect(validateEntry(entry, { now: NOW, mode: 'user' })).toEqual([]);
    expect(entry).toMatchObject({ running: 1, start: NOW - 15 * MIN, startZone: NY, comment: 'x', location: PARK });
  });
});

describe('F-04.11 checkTimerStart: a start older than 24 h is refused by the form', () => {
  test('F-04.11 no start (now), a start 1 h ago and exactly 24 h ago are accepted', () => {
    expect(checkTimerStart(undefined, NOW)).toEqual([]);
    expect(checkTimerStart(NOW - HOUR, NOW)).toEqual([]);
    expect(checkTimerStart(NOW - 24 * HOUR, NOW)).toEqual([]);
  });
  test('F-04.11 24 h + 1 ms ago is refused with "Use Past feed for older feeds."', () => {
    const issues = checkTimerStart(NOW - 24 * HOUR - 1, NOW);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.field).toBe('start');
    expect(issueText(issues[0]!)).toBe('Use Past feed for older feeds.');
  });
  test('F-04.11 a start 3 days ago is refused', () => {
    expect(checkTimerStart(NOW - 72 * HOUR, NOW)).toHaveLength(1);
  });
});

describe('F-01.11 past breast feed rows build contiguous segments', () => {
  // Start T = 9:00 PM EST (S0 = 02:00Z). Left 12 min, Right 10 min:
  //   Left  T .. T+12   = 02:00Z .. 02:12Z
  //   Right T+12 .. T+22 = 02:12Z .. 02:22Z   (no gap)
  const rows: PastRow[] = [
    { side: 'left', minutes: 12 },
    { side: 'right', minutes: 10 },
  ];

  test('F-01.11 segments are T-T+12 and T+12-T+22, and the input has no start or end (derived by the repository)', () => {
    const input = buildPastFeedInput(rows, at(S0), HOME);
    expect(input.kind).toBe('feed');
    expect(input.details).toMatchObject({
      method: 'breast',
      segments: [
        { side: 'left', start: S0, end: S0 + 12 * MIN },
        { side: 'right', start: S0 + 12 * MIN, end: S0 + 22 * MIN },
      ],
    });
    expect(input.start).toBeUndefined();
    expect(input.end).toBeUndefined();
  });
  test('F-01.11 one row builds one segment', () => {
    const input = buildPastFeedInput([{ side: 'right', minutes: 7 }], at(S0), HOME);
    expect((input.details as { segments: unknown[] }).segments).toEqual([expect.objectContaining({ side: 'right', start: S0, end: S0 + 7 * MIN })]);
  });
  test('F-01.11 three rows with the same side twice stay in row order (L 5, R 6, L 4 = 15 min, contiguous)', () => {
    const input = buildPastFeedInput(
      [
        { side: 'left', minutes: 5 },
        { side: 'right', minutes: 6 },
        { side: 'left', minutes: 4 },
      ],
      at(S0),
      HOME,
    );
    const segs = (input.details as { segments: Array<{ side: string; start: number; end: number }> }).segments;
    expect(segs.map((s) => [s.side, s.start - S0, s.end - S0])).toEqual([
      ['left', 0, 5 * MIN],
      ['right', 5 * MIN, 11 * MIN],
      ['left', 11 * MIN, 15 * MIN],
    ]);
  });
  test('F-01.11 the location and a normalised comment ride along', () => {
    const input = buildPastFeedInput(rows, { ...at(S0), comment: ' hungry ' }, PARK);
    expect(input).toMatchObject({ location: PARK, comment: 'hungry' });
  });
  test('F-01.11 saved through the repository: ONE entry, start T, end T+22, left 12 min and right 10 min', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(buildPastFeedInput(rows, at(S0), HOME));
    expect(entry).toMatchObject({ kind: 'feed', start: S0, end: S0 + 22 * MIN, startZone: NY, endZone: NY, running: 0 });
    expect(validateEntry(entry, { now: NOW, mode: 'user' })).toEqual([]);
    expect(await h.db.entries.count()).toBe(1);
  });
  test('F-01.11 addSide adds a row for the other side than the last row', () => {
    expect(addSide([{ side: 'left', minutes: 10 }]).map((r) => r.side)).toEqual(['left', 'right']);
    expect(addSide([{ side: 'right', minutes: 10 }]).map((r) => r.side)).toEqual(['right', 'left']);
    expect(addSide(addSide([{ side: 'left', minutes: 10 }])).map((r) => r.side)).toEqual(['left', 'right', 'left']);
  });
});

describe('F-01.11 checkPastFeed', () => {
  const ok: PastRow[] = [
    { side: 'left', minutes: 12 },
    { side: 'right', minutes: 10 },
  ];
  const start1hAgo = at(NOW - HOUR);

  test('F-01.11 a feed that started 1 h ago with Left 12 and Right 10 is clean', () => {
    expect(checkPastFeed(ok, start1hAgo, NOW)).toEqual([]);
  });
  test('F-01.11 rows of 1 and 120 minutes are accepted', () => {
    expect(checkPastFeed([{ side: 'left', minutes: 1 }], start1hAgo, NOW)).toEqual([]);
    expect(checkPastFeed([{ side: 'left', minutes: 120 }], at(NOW - 3 * HOUR), NOW)).toEqual([]);
  });
  test.each([0, -5, 121, 2.5, Number.NaN])('F-01.11 a row of %s minutes is refused', (minutes) => {
    expect(checkPastFeed([{ side: 'left', minutes }], start1hAgo, NOW).length).toBeGreaterThan(0);
  });
  test('F-01.11 no rows is refused', () => {
    expect(checkPastFeed([], start1hAgo, NOW).length).toBeGreaterThan(0);
  });
  test('F-01.11 the start is required: "now" is not a past feed start', () => {
    expect(checkPastFeed(ok, form(), NOW).length).toBeGreaterThan(0);
  });
  test('F-01.11 a feed that ends more than 5 min in the future is refused (start 10 min ago, 22 min of feeding)', () => {
    expect(checkPastFeed(ok, at(NOW - 10 * MIN), NOW).length).toBeGreaterThan(0);
  });
  test('F-01.11 a start in the future is refused', () => {
    expect(checkPastFeed(ok, at(NOW + 10 * MIN), NOW).length).toBeGreaterThan(0);
  });
  test('F-01.11 a whole feed over 24 h is refused (13 rows of 120 min = 26 h)', () => {
    const rows: PastRow[] = Array.from({ length: 13 }, (_, i) => ({ side: i % 2 === 0 ? 'left' : 'right', minutes: 120 }) as PastRow);
    expect(checkPastFeed(rows, at(NOW - 30 * HOUR), NOW).length).toBeGreaterThan(0);
  });
});
