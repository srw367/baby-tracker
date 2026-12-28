// Time text of the medicine and temperature form (issue #116, design medicine-and-temperature.md 5.1).
// Synthetic entries only. The home zone is Eastern unless a test says otherwise.
import { describe, expect, test } from 'vitest';
import type { Entry } from '../../../src/domain/types';
import { careAgedTimeText, careDayTitle, careLastReadingText, careRowTimeText, careRefusedText, careSourceLines, isNewerCare, withoutAges } from '../../../src/ui/view/care-time-vm';

const NY = 'America/New_York';
const LA = 'America/Los_Angeles';
const MIN = 60_000;
const HOUR = 60 * MIN;

const at = (iso: string, startZone: string = NY) =>
  ({ start: Date.parse(iso), startZone, end: null, endZone: null, running: 0 }) as Entry;

describe('F-21 / D-11 last recorded time on the care form', () => {
  test('F-21.1 same zone: home time and age, no second time', () => {
    const e = at('2027-01-16T03:00:00Z');
    expect(careAgedTimeText(e, NY, e.start + 65 * MIN)).toBe('Jan 15, 10:00 PM · 1 h 5 min ago');
  });

  test('D-11.15 a Pacific dose read in Eastern shows Eastern time and its labelled Pacific time', () => {
    const e = at('2027-01-15T23:00:00Z', LA); // 3:00 PM PST
    expect(careAgedTimeText(e, NY, Date.parse('2027-01-16T00:00:00Z'))).toBe('Jan 15, 6:00 PM (3:00 PM PST) · 1 h 0 min ago');
  });

  test('D-11.16 across midnight: the date is the home date', () => {
    const e = at('2027-01-15T07:30:00Z', LA); // 11:30 PM PST on the 14th
    expect(careAgedTimeText(e, NY, e.start + 30 * MIN)).toBe('Jan 15, 2:30 AM (11:30 PM PST) · 30 min ago');
  });

  test('D-11.17 spring forward: the age is elapsed time, not the difference of the clock faces', () => {
    const e = at('2027-03-14T06:30:00Z'); // 1:30 AM EST; one hour later the clock says 3:30 AM EDT
    expect(careAgedTimeText(e, NY, e.start + HOUR)).toBe('Mar 14, 1:30 AM · 1 h 0 min ago');
  });

  test('D-11.18 fall back: a clock time that occurs twice carries its zone, as on the Timeline', () => {
    const first = at('2027-11-07T05:30:00Z');
    expect(careAgedTimeText(first, NY, first.start + HOUR)).toBe('Nov 7, 1:30 AM EDT · 1 h 0 min ago');
    const second = at('2027-11-07T06:30:00Z');
    expect(careAgedTimeText(second, NY, second.start)).toBe('Nov 7, 1:30 AM EST · 0 min ago');
  });

  test('F-21.2 a dose from last year shows its year', () => {
    const e = at('2026-01-05T20:00:00Z');
    expect(careAgedTimeText(e, NY, Date.parse('2027-01-05T20:00:00Z'))).toBe('Jan 5, 2026, 3:00 PM · 365 days ago');
  });

  test('F-21.3 the year is judged in the home zone, just after New Year', () => {
    const e = at('2027-01-01T04:00:00Z'); // 11:00 PM on 31 Dec 2026 in New York, already 2027 in UTC
    expect(careAgedTimeText(e, NY, e.start + 2 * HOUR)).toBe('Dec 31, 2026, 11:00 PM · 2 h 0 min ago');
    expect(careAgedTimeText(e, NY, e.start + 30 * MIN)).toBe('Dec 31, 11:00 PM · 30 min ago');
  });

  test('F-21.4 just now', () => {
    const e = at('2027-01-16T03:00:00Z');
    expect(careAgedTimeText(e, NY, e.start + 30_000)).toBe('Jan 15, 10:00 PM · 0 min ago');
  });

  test('F-21.9 under 48 h the age is in hours and minutes', () => {
    const e = at('2027-01-13T17:00:00Z');
    expect(careAgedTimeText(e, NY, e.start + 47 * HOUR + 59 * MIN)).toBe('Jan 13, 12:00 PM · 47 h 59 min ago');
  });

  test('F-21.10 from 48 h the age is whole days, rounded down', () => {
    const e = at('2027-01-13T17:00:00Z');
    expect(careAgedTimeText(e, NY, e.start + 48 * HOUR)).toBe('Jan 13, 12:00 PM · 2 days ago');
    expect(careAgedTimeText(e, NY, e.start + 72 * HOUR - MIN)).toBe('Jan 13, 12:00 PM · 2 days ago');
    expect(careAgedTimeText(e, NY, e.start + 72 * HOUR)).toBe('Jan 13, 12:00 PM · 3 days ago');
  });

  test('D-11.23 days are elapsed time, not calendar days, over a daylight saving change', () => {
    // 1 PM to 1 PM two days later is only 47 h in spring.
    const spring = at('2027-03-13T18:00:00Z');
    expect(careAgedTimeText(spring, NY, Date.parse('2027-03-15T17:00:00Z'))).toBe('Mar 13, 1:00 PM · 47 h 0 min ago');
    // 1 PM to noon two days later is already 48 h in autumn.
    const autumn = at('2027-11-06T17:00:00Z');
    expect(careAgedTimeText(autumn, NY, Date.parse('2027-11-08T17:00:00Z'))).toBe('Nov 6, 1:00 PM · 2 days ago');
  });

  test('D-11.19 a picker row shows the home clock and the labelled local time', () => {
    expect(careRowTimeText(at('2027-01-15T23:00:00Z', LA), NY)).toBe('6:00 PM (3:00 PM PST)');
    expect(careRowTimeText(at('2027-01-15T23:00:00Z'), NY)).toBe('6:00 PM');
  });

  test('F-21.5 the picker day title names the year when it is not the current one', () => {
    expect(careDayTitle('2027-01-15', '2027-01-15')).toBe('Today');
    expect(careDayTitle('2026-12-31', '2027-01-01')).toBe('Yesterday');
    expect(careDayTitle('2027-01-04', '2027-01-15')).toBe('Mon, Jan 4');
    expect(careDayTitle('2026-01-05', '2027-01-15')).toBe('Mon, Jan 5, 2026');
  });
});

describe('F-21 the "last recorded" line never calls an older entry the last one (#116)', () => {
  const row = (iso: string, id = 'a', createdAt = 0) => ({ ...at(iso), id, createdAt }) as Entry;
  const source = row('2027-01-15T22:00:00Z'); // 5:00 PM Eastern
  const later = row('2027-01-16T02:30:00Z', 'b'); // 9:30 PM
  const now = Date.parse('2027-01-16T03:00:00Z'); // 10:00 PM
  const lines = (newest: Entry | undefined, formAt: number) => careSourceLines({ source, newest, at: formAt, homeZone: NY, now });

  test('F-21.11 no newer entry: the source is the last one, and there is no second line', () => {
    const expected = { source: 'Last recorded dose · Jan 15, 5:00 PM · 5 h 0 min ago', newest: '' };
    expect(lines(source, now)).toEqual(expected);
    expect(lines(undefined, now)).toEqual(expected);
    expect(lines(row('2027-01-15T12:00:00Z'), now)).toEqual(expected); // the source was deleted: an older one is not newer
  });

  test('F-21.12 a newer entry after the form time: last before this time, and the newest as a fact', () => {
    expect(lines(later, Date.parse('2027-01-16T02:00:00Z'))).toEqual({
      source: 'Last recorded dose before this time · Jan 15, 5:00 PM · 5 h 0 min ago',
      newest: 'Newest recorded dose · Jan 15, 9:30 PM · 30 min ago',
    });
  });

  test('F-21.13 a newer entry at or before the form time: the shown one is only an earlier one', () => {
    expect(lines(later, now)).toEqual({
      source: 'Earlier recorded dose · Jan 15, 5:00 PM · 5 h 0 min ago',
      newest: 'Newest recorded dose · Jan 15, 9:30 PM · 30 min ago',
    });
  });

  test('F-21.15 newer follows the lookup order: event time, then creation time, then ID', () => {
    const base = row('2027-01-15T22:00:00Z', 'b', 5);
    expect(isNewerCare(row('2027-01-15T22:00:01Z', 'a', 0), base)).toBe(true);
    expect(isNewerCare(row('2027-01-15T21:59:00Z', 'z', 9), base)).toBe(false);
    expect(isNewerCare(row('2027-01-15T22:00:00Z', 'a', 6), base)).toBe(true);
    expect(isNewerCare(row('2027-01-15T22:00:00Z', 'z', 4), base)).toBe(false);
    expect(isNewerCare(row('2027-01-15T22:00:00Z', 'c', 5), base)).toBe(true);
    expect(isNewerCare(row('2027-01-15T22:00:00Z', 'a', 5), base)).toBe(false);
    expect(isNewerCare(base, base)).toBe(false);
  });
});

describe('F-21 names and the refused save (#116)', () => {
  const row = (iso: string, id: string) => ({ ...at(iso), id, createdAt: 0 }) as Entry;
  const source = row('2027-01-15T22:00:00Z', 'a');
  const later = row('2027-01-16T02:30:00Z', 'b');
  const now = Date.parse('2027-01-16T03:00:00Z');
  const lines = (formAt: number) => careSourceLines({ name: 'Motrin', source, newest: later, at: formAt, homeZone: NY, now });

  test('F-21.34 the Earlier and Newest lines name the medicine', () => {
    expect(lines(now)).toEqual({
      source: 'Earlier recorded dose · Motrin · Jan 15, 5:00 PM · 5 h 0 min ago',
      newest: 'Newest recorded dose · Motrin · Jan 15, 9:30 PM · 30 min ago',
    });
    expect(lines(now - 2 * HOUR).source).toBe('Last recorded dose before this time · Jan 15, 5:00 PM · 5 h 0 min ago');
  });

  const dose = { newer: true, cleared: true, held: false, fill: true };

  test('F-21.35 a refused dose says what was cleared and how to go on', () => {
    expect(careRefusedText(dose)).toBe('A newer dose was recorded, so the dose was cleared. Enter the dose and unit, or tap the medicine again to fill in its last recorded dose.');
    expect(careRefusedText({ ...dose, other: 'Motrin' })).toBe('A newer dose of Motrin was recorded, so the dose was cleared. Enter the dose and unit, or tap the medicine again to fill in its last recorded dose.');
    expect(careRefusedText({ ...dose, newer: false, fill: false })).toBe('The dose history changed, so the dose was cleared. Enter the dose and unit.');
  });

});

// PO decision 315: the temperature form states the last reading and copies nothing.
describe('F-10 F-20 the last reading as text on the temperature form (#149)', () => {
  const e = at('2027-01-15T22:00:00Z'); // 5:00 PM Eastern
  const now = Date.parse('2027-01-16T03:00:00Z');
  const row = (reading: { value: number; unit: 'f' | 'c' }, method: 'ear' | null) => ({ ...e, details: { reading, method } });

  test('F-10.1 F-20 time, age, value, unit and method, worded as for reference', () => {
    expect(careLastReadingText(row({ value: 98.625, unit: 'f' }, 'ear'), 'f', NY, now))
      .toBe('Previous reading, for reference · Jan 15, 5:00 PM · 5 h 0 min ago · 98.625 °F · ear');
  });

  test('F-10.2 in the same unit the value is as recorded, and no method is named when none was recorded', () => {
    expect(careLastReadingText(row({ value: 37.5, unit: 'c' }, null), 'c', NY, now, 'America/Los_Angeles'))
      .toBe('Previous reading, for reference · Jan 15, 5:00 PM ET · 5 h 0 min ago · 37.5 °C');
  });

  test('F-10.3 F-13 after a unit switch the form unit comes first and the recorded value after it', () => {
    const text = (value: number, recorded: 'f' | 'c', form: 'f' | 'c') => careLastReadingText(row({ value, unit: recorded }, 'ear'), form, NY, now);
    const lead = 'Previous reading, for reference · Jan 15, 5:00 PM · 5 h 0 min ago · ';
    expect(text(98.5, 'f', 'c')).toBe(`${lead}36.94 °C (recorded as 98.5 °F) · ear`);
    expect(text(37.5, 'c', 'f')).toBe(`${lead}99.5 °F (recorded as 37.5 °C) · ear`);
    expect(text(98.5, 'f', 'f')).toBe(`${lead}98.5 °F · ear`);
  });
});

// #121: the phone in another zone than home: a home time says which zone it is.
describe('D-11 home times are labelled when the phone is in another zone (#121)', () => {
  const e = { start: Date.parse('2027-01-15T23:00:00Z'), startZone: NY, end: null, endZone: null, running: 0 as const };

  test('D-11.24 the home time carries the home zone; the logged-elsewhere time follows', () => {
    expect(careRowTimeText(e, NY, 'America/Los_Angeles')).toBe('6:00 PM ET');
    expect(careRowTimeText({ ...e, startZone: 'America/Los_Angeles' }, NY, 'America/Los_Angeles')).toBe('6:00 PM ET (3:00 PM PST)');
    expect(careAgedTimeText(e, NY, e.start + HOUR, 'Asia/Kolkata')).toBe('Jan 15, 6:00 PM ET · 1 h 0 min ago');
  });

  test('D-11.25 nothing changes when the phone and home zones agree', () => {
    expect(careRowTimeText(e, NY, NY)).toBe('6:00 PM');
    expect(careRowTimeText(e, NY, 'America/Detroit')).toBe('6:00 PM');
  });

  test('D-11.26 a time that already names its zone is not labelled twice', () => {
    const fallBack = { ...e, start: Date.parse('2027-11-07T05:30:00Z') };
    expect(careRowTimeText(fallBack, NY, 'America/Los_Angeles')).toBe('1:30 AM EDT');
  });
});

test('F-21.66 a line without its age changes only when what it states does (#208)', () => {
  const base: Entry = { start: Date.parse('2027-01-15T23:00:00Z'), startZone: 'America/New_York', end: null, endZone: null, running: 0 } as Entry;
  const line = (start: number, age: number) => withoutAges(careAgedTimeText({ ...base, start }, 'America/New_York', start + age));
  const minute = 60_000;
  for (const age of [0, 9 * minute, 69 * minute, 70 * minute, 47 * 60 * minute, 49 * 60 * minute]) {
    expect(line(base.start, age)).toBe('Jan 15, 6:00 PM · ');
  }
  expect(line(base.start + minute, 0)).toBe('Jan 15, 6:01 PM · ');
});
