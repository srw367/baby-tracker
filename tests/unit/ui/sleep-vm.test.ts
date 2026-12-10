// #8 sleep view model (design entry-logging-ui 4.5, 6.4, 10; decision 100): F-15.3, F-15.4, F-15.7, F-17.2,
// F-02.3, F-04.16, plus the TZ-04 / midnight cases through the past-sleep form values.
//
// API ASSUMPTIONS (the design names the behaviour, not the signatures). New module src/ui/view/sleep-vm.ts:
//   type Rating = 1 | 2 | 3 | 4 | 5
//   ratingLabel(r: Rating): string | null            1 "Went down easily", 5 "Very hard", 2-4 no label (null or '')
//   ratingView(i: { type: 'nap' | 'night'; rating: Rating | null; skipped: boolean }): 'prompt' | 'collapsed' | 'selected'
//       night + null + not skipped -> 'prompt'; nap, or night skipped, with null -> 'collapsed'; rated -> 'selected'
//   tapRating(current: Rating | null, tapped: Rating): Rating | null      tapping the selected number clears it
//   askRatingAtStop(d: { type: 'nap' | 'night'; rating: Rating | null }): boolean
//       decision 100: a night sleep with no rating when it is stopped is asked once more; naps never. Pure function of the
//       stored data, so it still holds after the app was closed between start and stop.
//   parseSettle(text: string): { minutes: number | null } | { issue: Issue }
//       blank -> null; digits only, 0..240; the issue field is 'details.settleMinutes'; never echoes the text
//   stepSettle(text: string, dir: 1 | -1): string      blank + -> '5'; steps of 5; clamped to 0..240
//   checkSleepStart(at: UtcMs | undefined, now: UtcMs): Issue[]
//       older than 24 h -> one issue whose issueText is "Use Past sleep for older sleeps." (code not fixed by the design)
//   checkSleepEnd(end: UtcMs | undefined, start: UtcMs, now: UtcMs): Issue[]      end undefined = the stop tap (now)
//       end/before-start, end/too-long (> 24 h after start), end/future (> now + 5 min)
//   checkPastSleep(i: { type: 'nap' | 'night' | null; start: UtcMs | undefined; end: UtcMs | undefined }, now: UtcMs): Issue[]
//       details.type/bad-value, start/required, start/future, end/before-start, end/too-long, end/future; end undefined = now
//   buildPastSleepInput(d: { type; rating; settleMinutes }, state: FormState, end: TimeChoice, now: UtcMs, location): NewEntryInput
//       { kind: 'sleep', details, start: resolveTime(state.time), end: resolveTime(end) ?? now, location, comment: normalised }
//       state.time must be an 'at' choice (start is required)
//
// Hand-calculated fixtures (EST = UTC-5, EDT = UTC-4):
//   NOW = 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan.
//   Spring forward 2027-03-14: 02:00 EST -> 03:00 EDT at 07:00Z. Night 10 PM 13 Mar EST = 03:00Z, 6 AM 14 Mar EDT = 10:00Z: 7 h.
//   Fall back      2027-11-07: 02:00 EDT -> 01:00 EST at 06:00Z. Night 10 PM 6 Nov EDT = 02:00Z, 6 AM 7 Nov EST = 11:00Z: 9 h.
import { describe, expect, test } from 'vitest';
import { durationMs } from '../../../src/domain/time-rules';
import { validateEntry } from '../../../src/domain/validate';
import { initialFormState } from '../../../src/ui/view/entry-form-vm';
import { issueText } from '../../../src/ui/view/issue-text';
import {
  askRatingAtStop,
  buildPastSleepInput,
  checkPastSleep,
  checkSleepEnd,
  checkSleepStart,
  parseSettle,
  ratingLabel,
  ratingView,
  stepSettle,
  tapRating,
} from '../../../src/ui/view/sleep-vm';
import { chooseOffset, fromPickerValue } from '../../../src/ui/view/time-vm';
import { HOME_LOCATION, HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { listDay, openHarness } from '../../fixtures/harness';

const HOME = HOME_LOCATION;
const FALLBACK = 'Please check this field.';
const form = () => initialFormState(HOME);
const at = (t: number) => ({ ...form(), time: { mode: 'at' as const, at: t, via: 'picker' as const } });
const codes = (issues: Array<{ field: string; code: string }>) => issues.map((i) => `${i.field}/${i.code}`);

describe('F-15.3 rating prompt rule (decision 100: night prompts, nap is optional and never prompted)', () => {
  test.each([
    ['night, not rated, not skipped', 'night', null, false, 'prompt'],
    ['night, not rated, skipped', 'night', null, true, 'collapsed'],
    ['nap, not rated', 'nap', null, false, 'collapsed'],
    ['nap, not rated, skipped', 'nap', null, true, 'collapsed'],
    ['night rated 3', 'night', 3, false, 'selected'],
    ['night rated 3 (skip flag left over)', 'night', 3, true, 'selected'],
    ['nap rated 5', 'nap', 5, false, 'selected'],
  ] as const)('F-15.3 %s -> %s', (_label, type, rating, skipped, want) => {
    expect(ratingView({ type, rating, skipped })).toBe(want);
  });

  test.each([1, 2, 3, 4, 5] as const)('F-15.3 tapping %s on an unrated sleep selects it; tapping it again clears it to null', (n) => {
    expect(tapRating(null, n)).toBe(n);
    expect(tapRating(n, n)).toBeNull();
  });

  test('F-15.3 tapping another number changes the rating (3 -> 4, 1 -> 5)', () => {
    expect(tapRating(3, 4)).toBe(4);
    expect(tapRating(1, 5)).toBe(5);
  });
});

describe('F-15.4 rating labels', () => {
  test('F-15.4 1 is "Went down easily" and 5 is "Very hard"', () => {
    expect(ratingLabel(1)).toBe('Went down easily');
    expect(ratingLabel(5)).toBe('Very hard');
  });
  test.each([2, 3, 4] as const)('F-15.4 %s shows its number only (no label text)', (n) => {
    expect(ratingLabel(n) ?? '').toBe('');
  });
});

describe('F-15.7 decision 100: a night sleep whose rating was skipped is asked once more when it is stopped', () => {
  test.each([
    ['night, no rating (skipped at the start, or never answered)', 'night', null, true],
    ['night, rated at the start', 'night', 4, false],
    ['nap, no rating (naps are never prompted)', 'nap', null, false],
    ['nap, rated', 'nap', 2, false],
  ] as const)('F-15.7 %s -> ask at stop: %s', (_label, type, rating, want) => {
    expect(askRatingAtStop({ type, rating })).toBe(want);
  });
});

describe('F-17.2 settle minutes: blank is null; whole minutes 0 to 240, digits only', () => {
  test('F-17.2 blank and whitespace only give null (no value)', () => {
    expect(parseSettle('')).toEqual({ minutes: null });
    expect(parseSettle('   ')).toEqual({ minutes: null });
  });
  test.each([
    ['20', 20],
    ['0', 0],
    ['240', 240],
    ['5', 5],
    [' 20 ', 20],
  ])('F-17.2 typed %j is %s minutes', (text, want) => {
    expect(parseSettle(text)).toEqual({ minutes: want });
  });
  test.each([
    ['2.5', 'a decimal'],
    ['abc', 'letters'],
    ['241', 'over the 240 limit'],
    ['-1', 'a minus sign'],
    ['+5', 'a plus sign'],
    ['1e1', 'exponent notation (Number() would read 10)'],
    ['0x10', 'hex notation (Number() would read 16)'],
    ['20 min', 'a unit typed in'],
    ['1,5', 'a comma'],
    ['\u0662\u0660', 'Arabic-Indic digits'],
    ['\uff12\uff10', 'fullwidth digits'],
  ])('F-17.2 typed %j (%s) is an issue on details.settleMinutes', (text) => {
    const r = parseSettle(text);
    expect('issue' in r).toBe(true);
    if ('issue' in r) {
      expect(r.issue.field).toBe('details.settleMinutes');
      const msg = issueText(r.issue);
      expect(msg).not.toBe(FALLBACK);
      expect(msg.length).toBeGreaterThan(0);
      expect(msg).not.toContain(text.trim()); // never echoes the typed text
    }
  });

  test.each([
    ['', 1, '5'],
    ['5', 1, '10'],
    ['20', 1, '25'],
    ['20', -1, '15'],
    ['5', -1, '0'],
    ['0', -1, '0'],
    ['240', 1, '240'],
    ['238', 1, '240'],
  ] as const)('F-17.2 stepper from %j, direction %s gives %j (blank + gives 5; steps of 5; clamped 0..240)', (text, dir, want) => {
    expect(stepSettle(text, dir)).toBe(want);
  });
});

describe('F-04.11 / F-02.3 checkSleepStart: a timer start older than 24 h is sent to "Past sleep"', () => {
  test('F-02.3 no start (now), 1 h ago and exactly 24 h ago are accepted', () => {
    expect(checkSleepStart(undefined, NOW)).toEqual([]);
    expect(checkSleepStart(NOW - HOUR, NOW)).toEqual([]);
    expect(checkSleepStart(NOW - 24 * HOUR, NOW)).toEqual([]);
  });
  test('F-02.3 24 h + 1 ms ago gives one issue that reads "Use Past sleep for older sleeps."', () => {
    const issues = checkSleepStart(NOW - 24 * HOUR - 1, NOW);
    expect(issues).toHaveLength(1);
    expect(issueText(issues[0]!)).toBe('Use Past sleep for older sleeps.');
  });
});

describe('F-04.16 checkSleepEnd: the Ended field on the running screen', () => {
  const start = NOW - 2 * HOUR; // 8:00 PM EST
  test('F-04.16 "now" (undefined) is fine, and the -15 min chip tapped at NOW gives end = NOW - 15 min', () => {
    expect(checkSleepEnd(undefined, start, NOW)).toEqual([]);
    const chip = chooseOffset(15, NOW);
    expect(chip.mode === 'at' && chip.at).toBe(NOW - 15 * MIN);
    expect(checkSleepEnd(NOW - 15 * MIN, start, NOW)).toEqual([]);
  });
  test('F-04.16 an end before the start is end/before-start; an end equal to the start is allowed (zero-length sleep)', () => {
    expect(codes(checkSleepEnd(start - 1, start, NOW))).toEqual(['end/before-start']);
    expect(checkSleepEnd(start, start, NOW)).toEqual([]);
  });
  test('F-04.16 an end more than 24 h after the start is end/too-long; exactly 24 h is allowed', () => {
    const old = NOW - 30 * HOUR;
    expect(codes(checkSleepEnd(old + 24 * HOUR + 1, old, NOW))).toEqual(['end/too-long']);
    expect(checkSleepEnd(old + 24 * HOUR, old, NOW)).toEqual([]);
  });
  test('F-04.16 stopping "now" on a timer older than 24 h is end/too-long (the Home card sends it to the running screen instead)', () => {
    expect(codes(checkSleepEnd(undefined, NOW - 25 * HOUR, NOW))).toEqual(['end/too-long']);
    expect(checkSleepEnd(undefined, NOW - 24 * HOUR, NOW)).toEqual([]);
  });
  test('F-04.16 an end more than 5 min ahead is end/future; exactly 5 min ahead is accepted', () => {
    expect(codes(checkSleepEnd(NOW + 5 * MIN + 1, start, NOW))).toEqual(['end/future']);
    expect(checkSleepEnd(NOW + 5 * MIN, start, NOW)).toEqual([]);
  });
});

describe('F-02.3 checkPastSleep: type and start are required, the end defaults to now', () => {
  const ok = { type: 'night' as const, start: NOW - 8 * HOUR, end: NOW - HOUR };
  test('F-02.3 a night 8 h ago to 1 h ago is valid; so is a nap with the end left at now (undefined)', () => {
    expect(checkPastSleep(ok, NOW)).toEqual([]);
    expect(checkPastSleep({ type: 'nap', start: NOW - HOUR, end: undefined }, NOW)).toEqual([]);
  });
  test('F-02.3 no type -> details.type/bad-value, shown as "Choose nap or night."', () => {
    const issues = checkPastSleep({ ...ok, type: null }, NOW);
    expect(codes(issues)).toEqual(['details.type/bad-value']);
    expect(issueText(issues[0]!)).toBe('Choose nap or night.');
  });
  test('F-02.3 no start -> start/required, shown as "Set when the sleep started."', () => {
    const issues = checkPastSleep({ ...ok, start: undefined }, NOW);
    expect(codes(issues)).toContain('start/required');
    expect(issueText({ field: 'start', code: 'required' })).toBe('Set when the sleep started.');
  });
  test('F-02.3 end before start -> end/before-start', () => {
    expect(codes(checkPastSleep({ ...ok, end: ok.start - MIN }, NOW))).toEqual(['end/before-start']);
  });
  test('F-02.3 end more than 24 h after the start -> end/too-long; exactly 24 h is valid', () => {
    const start = NOW - 30 * HOUR;
    expect(codes(checkPastSleep({ type: 'nap', start, end: start + 24 * HOUR + 1 }, NOW))).toEqual(['end/too-long']);
    expect(checkPastSleep({ type: 'nap', start, end: start + 24 * HOUR }, NOW)).toEqual([]);
  });
  test('F-02.3 an end more than 5 min ahead is end/future, and a start more than 5 min ahead is start/future', () => {
    expect(codes(checkPastSleep({ ...ok, end: NOW + 6 * MIN }, NOW))).toContain('end/future');
    expect(codes(checkPastSleep({ ...ok, start: NOW + 6 * MIN, end: NOW + 7 * MIN }, NOW))).toContain('start/future');
  });
  test('F-02.3 a missing type and a missing start are both reported', () => {
    expect(codes(checkPastSleep({ type: null, start: undefined, end: undefined }, NOW)).sort()).toEqual(
      ['details.type/bad-value', 'start/required'].sort(),
    );
  });
});

describe('F-02.6 buildPastSleepInput builds what create() takes', () => {
  const details = { type: 'night' as const, rating: 4 as const, settleMinutes: 20 };

  test('F-02.6 start from the form, end "now" is the passed now, details and the normalised comment are carried', () => {
    const input = buildPastSleepInput(details, { ...at(NOW - 3 * HOUR), comment: '  slept well \r\n' }, { mode: 'now' }, NOW, HOME);
    expect(input).toEqual({
      kind: 'sleep',
      details: { type: 'night', rating: 4, settleMinutes: 20 },
      start: NOW - 3 * HOUR,
      end: NOW,
      location: HOME,
      comment: 'slept well',
    });
  });
  test('F-02.6 an end chosen with the -30 min chip tapped at NOW is NOW - 30 min', () => {
    const input = buildPastSleepInput({ type: 'nap', rating: null, settleMinutes: null }, at(NOW - 2 * HOUR), chooseOffset(30, NOW), NOW, HOME);
    expect(input.end).toBe(NOW - 30 * MIN);
    expect(input.details).toEqual({ type: 'nap', rating: null, settleMinutes: null });
  });
  test('F-02.6 the input is accepted by create(): a valid, stopped sleep in the phone zone on both ends', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(buildPastSleepInput(details, at(NOW - 3 * HOUR), { mode: 'now' }, NOW, HOME));
    expect(validateEntry(entry, { now: NOW, mode: 'user' })).toEqual([]);
    expect(entry).toMatchObject({ kind: 'sleep', running: 0, start: NOW - 3 * HOUR, end: NOW, startZone: NY, endZone: NY });
    expect(durationMs(entry, NOW)).toBe(3 * HOUR);
  });
});

describe('F-02.7 / D-10 night sleeps through the past-sleep form values (hand-calculated)', () => {
  async function save(startWall: string, endWall: string, savedAt: number) {
    const h = await openHarness({ now: savedAt, zone: NY });
    const start = fromPickerValue(startWall, NY)!;
    const end = fromPickerValue(endWall, NY)!;
    const input = buildPastSleepInput(
      { type: 'night', rating: null, settleMinutes: null },
      at(start),
      { mode: 'at', at: end, via: 'picker' },
      savedAt,
      HOME,
    );
    expect(checkPastSleep({ type: 'night', start, end }, savedAt)).toEqual([]);
    const { entry } = await h.entries.create(input);
    return { h, entry, start, end };
  }

  test('F-02.7 a night 10 PM to 6 AM spanning midnight: 03:00Z to 11:00Z is 8 h, listed on 15 and 16 Jan', async () => {
    const { h, entry, start, end } = await save('2027-01-15T22:00', '2027-01-16T06:00', Date.parse('2027-01-16T13:00:00Z'));
    expect(start).toBe(Date.parse('2027-01-16T03:00:00Z'));
    expect(end).toBe(Date.parse('2027-01-16T11:00:00Z'));
    expect(durationMs(entry, end)).toBe(8 * HOUR);
    expect((await listDay(h, '2027-01-15')).map((e) => e.id)).toEqual([entry.id]);
    expect((await listDay(h, '2027-01-16')).map((e) => e.id)).toEqual([entry.id]);
  });
  test('TZ-04 / D-10 spring forward: 10 PM 13 Mar to 6 AM 14 Mar is 7 h (03:00Z to 10:00Z), not the 8 h of the wall clock', async () => {
    const { entry, start, end } = await save('2027-03-13T22:00', '2027-03-14T06:00', Date.parse('2027-03-14T15:00:00Z'));
    expect(start).toBe(Date.parse('2027-03-14T03:00:00Z'));
    expect(end).toBe(Date.parse('2027-03-14T10:00:00Z'));
    expect(durationMs(entry, end)).toBe(7 * HOUR);
  });
  test('TZ-04 / D-10 fall back: 10 PM 6 Nov to 6 AM 7 Nov is 9 h (02:00Z to 11:00Z), not the 8 h of the wall clock', async () => {
    const { entry, start, end } = await save('2027-11-06T22:00', '2027-11-07T06:00', Date.parse('2027-11-07T15:00:00Z'));
    expect(start).toBe(Date.parse('2027-11-07T02:00:00Z'));
    expect(end).toBe(Date.parse('2027-11-07T11:00:00Z'));
    expect(durationMs(entry, end)).toBe(9 * HOUR);
  });
});
