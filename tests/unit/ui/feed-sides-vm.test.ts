// #57, design outings-and-growth.md 8.3 and 9.6: which instants a typed switch time can mean. Nothing is chosen for the
// parent when two fit. Expected instants are written by hand (tests/fixtures/feed-sides.ts).
import { describe, expect, test } from 'vitest';
import { totalsText } from '../../../src/ui/view/feed-sides-vm';
import { addSwitch, moveSwitch } from '../../../src/domain/feed-sides';
import { fittingTimes, readAdd, readMove } from '../../../src/ui/view/feed-sides-vm';
import { issueText } from '../../../src/ui/view/issue-text';
import { clockLabel } from '../../../src/ui/view/timeline-vm';
import { CHI, NY, d, feedA, sd, z } from '../../fixtures/feed-sides';

/** A 12-hour typed form ("915") and a 24-hour one ("2115"). */
const h12 = (hour: number, minute: number) => ({ hour, minute, h24: false });
const h24 = (hour: number, minute: number) => ({ hour, minute, h24: true });

// Feed C: 9:00 PM EST 14 Jan (02:00Z) to 9:30 AM 15 Jan (14:30Z)
const C_START = z('02:00');
const C_END = z('14:30');
const onC = (typed: ReturnType<typeof h12>, half: 'AM' | 'PM' | null, current?: number) =>
  fittingTimes(typed, half, C_START, C_END, NY, current);

describe('F-07.49 a typed time in a long feed', () => {
  test('F-07.49 9:15 on C gives 9:15 PM and 9:15 AM, earliest first', () => {
    expect(onC(h12(9, 15), null)).toEqual([z('02:15'), z('14:15')]);
  });

  test('F-07.49 with AM or PM tapped there is one', () => {
    expect(onC(h12(9, 15), 'PM')).toEqual([z('02:15')]);
    expect(onC(h12(9, 15), 'AM')).toEqual([z('14:15')]);
  });

  test('F-07.49 21:15 gives one, whatever the toggle says', () => {
    for (const half of [null, 'AM', 'PM'] as const) expect(onC(h24(21, 15), half)).toEqual([z('02:15')]);
  });

  test('F-07.49 the limits are excluded: 9:00 is only the morning, 9:30 only the evening', () => {
    expect(onC(h12(9, 0), null)).toEqual([z('14:00')]);
    expect(onC(h12(9, 30), null)).toEqual([z('02:30')]);
    expect(onC(h12(9, 0), 'PM')).toEqual([]);
  });

  test('F-07.49 midnight: 12:00 and 12:15 are just after midnight, not noon', () => {
    expect(onC(h12(12, 0), null)).toEqual([z('05:00')]);
    expect(onC(h12(12, 15), null)).toEqual([z('05:15')]);
    expect(onC(h12(12, 15), 'PM')).toEqual([]);
  });

  test('F-07.49 a short feed over midnight (11:50 PM to 12:10 AM)', () => {
    const fit = (typed: ReturnType<typeof h12>) => fittingTimes(typed, null, z('04:50'), z('05:10'), NY);
    expect(fit(h12(11, 55))).toEqual([z('04:55')]);
    expect(fit(h12(12, 5))).toEqual([z('05:05')]);
    expect(fit(h12(11, 45))).toEqual([]);
  });

  test('F-07.49 the time is read in the given zone: 8:15 in Chicago is 9:15 in New York', () => {
    expect(fittingTimes(h12(8, 15), null, C_START, C_END, CHI)).toEqual([z('02:15'), z('14:15')]);
    expect(fittingTimes(h12(9, 15), null, C_START, C_END, CHI)).toEqual([z('03:15')]);
  });

  test('F-07.49 a candidate in the same UTC minute as the current time comes back as it, to the millisecond', () => {
    expect(onC(h12(9, 15), null, z('02:15:42.123'))).toEqual([z('02:15:42.123'), z('14:15')]);
    expect(onC(h12(9, 15), 'PM', z('02:15:42.123'))).toEqual([z('02:15:42.123')]);
    expect(onC(h12(9, 15), null, z('14:15:59.999'))).toEqual([z('02:15'), z('14:15:59.999')]);
  });

  test('F-07.49 a current time in another minute replaces nothing and is not added', () => {
    expect(onC(h12(9, 15), null, z('02:16'))).toEqual([z('02:15'), z('14:15')]);
    expect(onC(h12(9, 15), null, z('02:14:59.999'))).toEqual([z('02:15'), z('14:15')]);
  });

  test('F-07.49 the current time replaces the candidate before the limits are applied', () => {
    // 9:00 PM itself is on the start, but the stored switch is 30.5 s after it
    expect(onC(h12(9, 0), null, z('02:00:30.500'))).toEqual([z('02:00:30.500'), z('14:00')]);
    // 9:15 AM is inside a limit of 9:15:10 AM, but the stored 9:15:30 that replaces it is not
    expect(fittingTimes(h12(9, 15), null, C_START, z('14:15:10'), NY, z('14:15:30'))).toEqual([z('02:15')]);
  });
});

// Feed D: 04:50Z (12:50 AM EDT) to 07:10Z (2:10 AM EST) on 2026-11-01
const onD = (typed: ReturnType<typeof h12>, half: 'AM' | 'PM' | null) => fittingTimes(typed, half, d('04:50'), d('07:10'), NY);

describe('F-07.50 the repeated autumn hour', () => {
  test('F-07.50 1:30 on D gives 05:30Z (EDT) and 06:30Z (EST)', () => {
    const both = onD(h12(1, 30), null);
    expect(both).toEqual([d('05:30'), d('06:30')]);
    expect(both.map((t: number) => clockLabel(t, NY))).toEqual(['1:30 AM EDT', '1:30 AM EST']);
  });

  test('F-07.50 AM still gives both; PM gives none', () => {
    expect(onD(h12(1, 30), 'AM')).toEqual([d('05:30'), d('06:30')]);
    expect(onD(h12(1, 30), 'PM')).toEqual([]);
  });

  test('F-07.50 times outside the repeated hour fit once', () => {
    expect(onD(h12(12, 55), null)).toEqual([d('04:55')]);
    expect(onD(h12(2, 5), null)).toEqual([d('07:05')]);
  });

  test('F-07.50 the current instant of a repeated time stays to the millisecond', () => {
    expect(fittingTimes(h12(1, 30), null, d('04:50'), d('07:10'), NY, d('06:30:12.345'))).toEqual([d('05:30'), d('06:30:12.345')]);
  });

  test('F-07.50 a time the spring change skipped fits nothing, so it is never moved on silently', () => {
    // 2027-03-14: 2:00 AM EST -> 3:00 AM EDT at 07:00Z. Limits 1:00 AM EST (06:00Z) to 5:00 AM EDT (09:00Z).
    const s = (hms: string) => Date.parse(`2027-03-14T${hms}Z`);
    const fit = (typed: ReturnType<typeof h12>) => fittingTimes(typed, null, s('06:00'), s('09:00'), NY);
    expect(fit(h12(2, 30))).toEqual([]);
    expect(fit(h12(1, 30))).toEqual([s('06:30')]);
    expect(fit(h12(3, 30))).toEqual([s('07:30')]);
  });
});

describe('F-07.51 the limits given are the edited ones', () => {
  // 9:40 PM = 02:40Z. A's stored end is 02:31Z; with End moved to 9:50 PM the limit is 02:50Z.
  test('F-07.51 9:40 fits nothing before the End change and one instant after it', () => {
    expect(fittingTimes(h12(9, 40), null, z('02:00'), z('02:31'), NY)).toEqual([]);
    expect(fittingTimes(h12(9, 40), null, z('02:00'), z('02:50'), NY)).toEqual([z('02:40')]);
  });

  test('F-07.51 9:02 fits before the Start moves to 9:05 and not after', () => {
    expect(fittingTimes(h12(9, 2), null, z('02:00'), z('02:31'), NY)).toEqual([z('02:02')]);
    expect(fittingTimes(h12(9, 2), null, z('02:05'), z('02:31'), NY)).toEqual([]);
  });
});

describe('F-07.41 a switch added in the minute of an existing one', () => {
  // Real switches have seconds: 9:10:42 PM is 02:10:42Z
  const touching = () => [sd('left', z('02:00'), z('02:10:42')), sd('right', z('02:10:42'), z('02:20'))];
  /** A break from 9:10:42 to 9:30:20 PM. */
  const broken = () => [sd('left', z('02:00'), z('02:10:42')), sd('right', z('02:30:20'), z('02:40'))];

  test('F-07.41 the minute of a switch is on-switch, with or without PM; the minute after it fits', () => {
    for (const half of [null, 'PM'] as const) expect(readAdd(touching(), h12(9, 10), half)).toEqual({ reason: 'on-switch' });
    expect(readAdd(touching(), h12(9, 11), null)).toEqual({ times: [z('02:11')] });
  });

  test.each([
    ['the minute a break begins in', 10],
    ['the minute a break ends in', 30],
  ])('F-07.41 %s is on-switch', (_name, minute) => {
    expect(readAdd(broken(), h12(9, minute), null)).toEqual({ reason: 'on-switch' });
  });

  test('F-07.41 between those minutes it is in-break, and addSwitch itself stays exact', () => {
    expect(readAdd(broken(), h12(9, 20), null)).toEqual({ reason: 'in-break' });
    expect(addSwitch(touching(), z('02:10')).ok).toBe(true);
  });

  test('F-07.41 a time beyond the end of the feed is outside, with its start and end', () => {
    expect(readAdd(feedA(), h12(9, 45), null)).toEqual({ reason: 'outside', after: z('02:00'), before: z('02:31') });
  });
});

describe('F-07.50 a time the clocks skipped', () => {
  // 2027-03-14: 1:00 AM EST = 06:00Z, 1:30 = 06:30Z, 2:00 is skipped, 5:00 AM EDT = 09:00Z
  const s = (hms: string) => Date.parse(`2027-03-14T${hms}Z`);
  const night = () => [sd('left', s('06:00'), s('06:30')), sd('right', s('06:30'), s('09:00'))];

  test('F-07.50 2:30 is refused as skipped, moved or added', () => {
    expect(readMove(night(), 1, h12(2, 30), null)).toEqual({ reason: 'skipped' });
    expect(readAdd(night(), h12(2, 30), null)).toEqual({ reason: 'skipped' });
  });

  test('F-07.50 with PM tapped nothing was skipped: 2:30 PM is outside', () => {
    expect(readAdd(night(), h12(2, 30), 'PM')).toEqual({ reason: 'outside', after: s('06:00'), before: s('09:00') });
  });
});

describe('F-07.42 the time a switch already has', () => {
  // Side 2 is a stored 0-second side: the limits of both switches exclude 9:10 itself
  const zeroed = () => [sd('left', z('02:00'), z('02:10')), sd('right', z('02:10'), z('02:10')), sd('left', z('02:10'), z('02:20'))];

  test.each([1, 2])('F-07.42 readMove of switch %i accepts its own time, which moveSwitch leaves unchanged', (i) => {
    expect(readMove(zeroed(), i, h12(9, 10), null)).toEqual({ times: [z('02:10')] });
    expect(moveSwitch(zeroed(), i, z('02:10'))).toEqual({ ok: true, sides: zeroed() });
  });

  test('F-07.42 with the other half tapped it is not its own time', () => {
    expect(readMove(zeroed(), 1, h12(9, 10), 'AM')).toMatchObject({ reason: 'outside' });
  });
});

describe('F-07.49 an added time with one reading on a switch', () => {
  const long = () => [sd('left', z('02:00'), z('02:15')), sd('right', z('02:15'), z('14:30'))];
  const autumn = () => [sd('left', d('04:50'), d('05:30')), sd('right', d('05:30'), d('07:10'))];

  test('F-07.49 the other reading is offered, never taken', () => {
    expect(readAdd(long(), h12(9, 15), null)).toEqual({ times: [z('14:15')], onSwitch: true });
    expect(readAdd(autumn(), h12(1, 30), null)).toEqual({ times: [d('06:30')], onSwitch: true });
  });

  test('F-07.49 once a half is tapped only its readings count', () => {
    expect(readAdd(long(), h12(9, 15), 'AM')).toEqual({ times: [z('14:15')] });
    expect(readAdd(long(), h12(9, 15), 'PM')).toEqual({ reason: 'on-switch' });
  });
});

describe('F-07.51 Start and End more than 24 hours apart', () => {
  const yearEarly = () => [sd('left', z('02:00') - 365 * 86_400_000, z('02:10')), sd('right', z('02:10'), z('02:20'))];
  /** Start and End both a year early: close to each other, far from the switches. */
  const bothEarly = () => [sd('left', z('02:00') - 365 * 86_400_000, z('02:10')), sd('right', z('02:10'), z('02:20') - 365 * 86_400_000)];

  test.each([
    ['Start in another year', yearEarly],
    ['Start and End in another year', bothEarly],
  ])('F-07.51 %s: no times are listed, moved or added', (_name, sides) => {
    expect(readAdd(sides(), h12(9, 15), null)).toEqual({ reason: 'too-long' });
    expect(readMove(sides(), 1, h12(9, 15), null)).toEqual({ reason: 'too-long' });
  });
});

describe('F-07.43 the text of a side with no length', () => {
  test('F-07.43 details.segments/zero-length has its own sentence', () => {
    expect(issueText({ field: 'details.segments', code: 'zero-length' })).toBe('Each side must end after it starts.');
  });
});

describe('F-03 / F-07 the totals line of a feed with no length logged (#318)', () => {
  const at = Date.parse('2027-01-15T02:00:00Z');
  const side = (s: 'left' | 'right') => ({ side: s, start: at, startZone: 'America/New_York', end: at, endZone: 'America/New_York' });
  test.each<[string, Array<'left' | 'right'>, string]>([
    ['left', ['left'], 'Left, no length logged'],
    ['right', ['right'], 'Right, no length logged'],
    ['both', ['right', 'left'], 'Left and right, no length logged'],
  ])('F-07 %s: no "0:00", with the side list shut or open', (_n, sides, expected) => {
    expect(totalsText(sides.map(side), false)).toBe(expected);
    expect(totalsText(sides.map(side), true)).toBe(expected);
  });
});
