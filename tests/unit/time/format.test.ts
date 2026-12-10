// Display helpers (design 3.1 rule 7, 3.2; D-10, D-11).
// D-11: times show in the home zone; an endpoint logged in a zone whose UTC offset
// (at that instant) differs from the home zone's also shows its own local time.
// Expected strings are hand-calculated from the UTC instants in each comment.
import { describe, expect, test } from 'vitest';
import { formatClock, needsLocalTime, zoneAbbrev } from '../../../src/time/format';

const at = (iso: string): number => Date.parse(iso);
const NY = 'America/New_York';
const CHI = 'America/Chicago';
const LA = 'America/Los_Angeles';
const IST = 'Asia/Kolkata';

// ICU may put a narrow no-break space (U+202F) before AM/PM. The tests accept
// either that or a plain space, so they pin the clock face, not the ICU version.
const norm = (s: string): string => s.replace(/[\u202f\u00a0]/g, ' ');

describe('D-10 formatClock', () => {
  test.each([
    // [label, instant, zone, expected clock face]
    ['02:00Z in New York (EST, -5) is 9:00 PM', '2027-01-15T02:00:00Z', NY, '9:00 PM'],
    ['04:00Z in Chicago (CST, -6) is 10:00 PM', '2027-01-15T04:00:00Z', CHI, '10:00 PM'],
    ['04:00Z in New York is 11:00 PM', '2027-01-15T04:00:00Z', NY, '11:00 PM'],
    ['05:00Z in New York is 12:00 AM (midnight)', '2027-01-15T05:00:00Z', NY, '12:00 AM'],
    ['17:00Z in New York is 12:00 PM (noon)', '2027-01-15T17:00:00Z', NY, '12:00 PM'],
    ['14:05Z in New York is 9:05 AM (minutes padded, hour not)', '2027-01-15T14:05:00Z', NY, '9:05 AM'],
    ['10:00Z in New York is 5:00 AM', '2027-01-15T10:00:00Z', NY, '5:00 AM'],
    ['02:00Z in Kolkata (+5:30) is 7:30 AM', '2027-01-15T02:00:00Z', IST, '7:30 AM'],
    ['02:00Z in UTC is 2:00 AM', '2027-01-15T02:00:00Z', 'UTC', '2:00 AM'],
    ['06:30Z in New York is 1:30 AM (EST)', '2027-01-15T06:30:00Z', NY, '1:30 AM'],
    ['05:30Z on 15 Jan in Chicago is 11:30 PM (the TZ-02 point variant)', '2027-01-15T05:30:00Z', CHI, '11:30 PM'],
  ])('D-10 formatClock: %s', (_label, iso, zone, expected) => {
    expect(norm(formatClock(at(iso), zone))).toBe(expected);
  });

  test('D-10 formatClock ignores seconds and milliseconds (02:00:59.999Z is still 9:00 PM)', () => {
    expect(norm(formatClock(at('2027-01-15T02:00:59.999Z'), NY))).toBe('9:00 PM');
  });

  test('D-10 formatClock across a DST switch: 06:59Z is 1:59 AM EST, 07:00Z is 3:00 AM EDT on 2027-03-14', () => {
    expect(norm(formatClock(at('2027-03-14T06:59:00Z'), NY))).toBe('1:59 AM');
    expect(norm(formatClock(at('2027-03-14T07:00:00Z'), NY))).toBe('3:00 AM');
  });

  test('D-10 formatClock shows the repeated hour twice: 05:30Z and 06:30Z on 2027-11-07 are both 1:30 AM', () => {
    expect(norm(formatClock(at('2027-11-07T05:30:00Z'), NY))).toBe('1:30 AM');
    expect(norm(formatClock(at('2027-11-07T06:30:00Z'), NY))).toBe('1:30 AM');
  });

  test('D-10 TZ-04 night 10:00 PM to 6:00 AM shows the same wall times on both sides of the switch', () => {
    // Spring: 03:00Z (22:00 EST) and 10:00Z (06:00 EDT). Fall: 02:00Z (22:00 EDT) and 11:00Z (06:00 EST).
    expect(norm(formatClock(at('2027-03-14T03:00:00Z'), NY))).toBe('10:00 PM');
    expect(norm(formatClock(at('2027-03-14T10:00:00Z'), NY))).toBe('6:00 AM');
    expect(norm(formatClock(at('2027-11-07T02:00:00Z'), NY))).toBe('10:00 PM');
    expect(norm(formatClock(at('2027-11-07T11:00:00Z'), NY))).toBe('6:00 AM');
  });
});

describe('D-10 zoneAbbrev', () => {
  test.each([
    ['New York in winter', '2027-01-15T12:00:00Z', NY, 'EST'],
    ['New York in summer', '2027-07-15T12:00:00Z', NY, 'EDT'],
    ['Chicago in winter', '2027-01-15T12:00:00Z', CHI, 'CST'],
    ['Chicago in summer', '2027-07-15T12:00:00Z', CHI, 'CDT'],
    ['Los Angeles in winter', '2027-01-15T12:00:00Z', LA, 'PST'],
    ['UTC', '2027-01-15T12:00:00Z', 'UTC', 'UTC'],
  ])('D-10 zoneAbbrev: %s is %s', (_label, iso, zone, expected) => {
    expect(zoneAbbrev(at(iso), zone)).toBe(expected);
  });

  test('D-10 zoneAbbrev follows the instant, not the zone name: New York is EST at 06:59Z and EDT at 07:00Z on 2027-03-14', () => {
    expect(zoneAbbrev(at('2027-03-14T06:59:00Z'), NY)).toBe('EST');
    expect(zoneAbbrev(at('2027-03-14T07:00:00Z'), NY)).toBe('EDT');
  });

  test('D-10 zoneAbbrev on the fall-back night: the two 1:30 AM instants are EDT (05:30Z) and EST (06:30Z)', () => {
    expect(zoneAbbrev(at('2027-11-07T05:30:00Z'), NY)).toBe('EDT');
    expect(zoneAbbrev(at('2027-11-07T06:30:00Z'), NY)).toBe('EST');
  });
});

describe('D-11 needsLocalTime(instant, zone, homeZone)', () => {
  test('D-11.3 true for Chicago vs New York (offsets -360 vs -300)', () => {
    expect(needsLocalTime(at('2027-01-15T04:00:00Z'), CHI, NY)).toBe(true);
  });

  test('D-11.3 false for Detroit vs New York (same offset all year)', () => {
    expect(needsLocalTime(at('2027-01-15T04:00:00Z'), 'America/Detroit', NY)).toBe(false);
    expect(needsLocalTime(at('2027-07-15T04:00:00Z'), 'America/Detroit', NY)).toBe(false);
  });

  test('D-11 false when the entry zone is the home zone', () => {
    expect(needsLocalTime(at('2027-01-15T04:00:00Z'), NY, NY)).toBe(false);
  });

  test('D-11 true for a far zone: Kolkata (+330) vs New York (-300)', () => {
    expect(needsLocalTime(at('2027-01-15T04:00:00Z'), IST, NY)).toBe(true);
  });

  test('D-11 TZ-01 shape: a Pacific entry (-480) with an Eastern home (-300) needs its local time', () => {
    expect(needsLocalTime(at('2027-01-15T04:00:00Z'), LA, NY)).toBe(true);
  });

  test('D-11 compares the offsets AT THAT INSTANT: Phoenix (no DST) vs Los Angeles differs in January (-420 vs -480) but not in July (-420 vs -420)', () => {
    expect(needsLocalTime(at('2027-01-15T12:00:00Z'), 'America/Phoenix', LA)).toBe(true);
    expect(needsLocalTime(at('2027-07-15T12:00:00Z'), 'America/Phoenix', LA)).toBe(false);
  });

  test('D-11 compares the offsets AT THAT INSTANT: UTC vs London is the same in January (0 vs 0) and differs in July (0 vs +60)', () => {
    expect(needsLocalTime(at('2027-01-15T12:00:00Z'), 'UTC', 'Europe/London')).toBe(false);
    expect(needsLocalTime(at('2027-07-15T12:00:00Z'), 'UTC', 'Europe/London')).toBe(true);
  });

  test('D-11 a zone that matches the home zone by name never needs a second time, even in the DST hour between zones', () => {
    // 2027-03-14T07:30Z: New York is already EDT, Chicago still CST, but a New York entry vs a New York home is the same zone.
    expect(needsLocalTime(at('2027-03-14T07:30:00Z'), NY, NY)).toBe(false);
    expect(needsLocalTime(at('2027-03-14T07:30:00Z'), CHI, NY)).toBe(true);
  });

  test('D-11 does not depend on the host zone: the answer is the same for the Kolkata home zone with a Kolkata entry', () => {
    expect(needsLocalTime(at('2027-01-15T04:00:00Z'), IST, IST)).toBe(false);
  });
});
