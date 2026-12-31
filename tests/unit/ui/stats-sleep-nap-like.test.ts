// #313 piece B4: the line below "Sleep per day" that names nights that look like naps (F-23, S-22; design
// whole-nights-and-nap-warning.md 5). The words are the product owner's; keep them exact.
//
// INTERFACE: the line is one of `sleepVm(...).perDay.notes`, built from napLike and napLikeNextMorning of sleepFigures
// (tests/unit/domain/stats-nap-like.test.ts). Days are written as in the table ("Mon, Jan 11"). The design gives no
// separator between several days: ", ", "; " or " and " pass.
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { sleepFigures } from '../../../src/domain/stats/sleep';
import type { Entry } from '../../../src/domain/types';
import { sleepVm } from '../../../src/ui/view/stats/sleep-vm';
import { MIN, NY } from '../../fixtures/builders';
import { est, night, statsData } from '../../fixtures/stats';

// Thu 24 to Wed 30 December 2026; now is Wed 30, noon.
const vm = (entries: Entry[]) => {
  const data = statsData(entries, { now: est('2026-12-30 12:00') });
  return sleepVm(sleepFigures(data, statsDays('2026-12-24', '2026-12-30', NY), NY), data.unreadable);
};
const hour = (n: number, wall: string): Entry => night(n, est(wall), est(wall) + 60 * MIN);
const paris = (n: number, iso: string): Entry =>
  night(n, Date.parse(iso), Date.parse(iso) + 60 * MIN, { startZone: 'Europe/Paris', endZone: 'Europe/Paris' });
const lines = (entries: Entry[]) => vm(entries).perDay.notes.filter((n) => n.includes('looks like a nap'));
const AND = '(, |; | and )';

describe('F-23.8 the line', () => {
  test('F-23.8 S-22 one day: the words', () => {
    expect(lines([hour(1, '2026-12-28 13:00')])).toEqual([
      'Logged as night, but looks like a nap: Mon, Dec 28. It counts for the next morning. Open the day to change it.',
    ]);
  });

  test('F-23.8 two entries on one day are still the singular', () => {
    expect(lines([hour(1, '2026-12-28 12:00'), hour(2, '2026-12-28 15:00')])).toEqual([
      'Logged as night, but looks like a nap: Mon, Dec 28. It counts for the next morning. Open the day to change it.',
    ]);
  });

  test('F-23.8 two days: oldest first, in one line, with the plural sentences', () => {
    const got = lines([hour(1, '2026-12-29 13:00'), hour(2, '2026-12-28 13:00')]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatch(
      new RegExp(`^Logged as night, but looks like a nap: Mon, Dec 28${AND}Tue, Dec 29\\. They count for the next morning\\. Open a day to change them\\.$`),
    );
  });

  test('F-23.8 D-11 an entry that is not in the next bar leaves the sentence about the next morning out: one day', () => {
    expect(lines([paris(1, '2026-12-28T12:00:00Z')])).toEqual(['Logged as night, but looks like a nap: Mon, Dec 28. Open the day to change it.']);
  });

  test('F-23.8 D-11 and for several days, when any one of them is so', () => {
    const got = lines([paris(1, '2026-12-28T12:00:00Z'), hour(2, '2026-12-29 13:00')]);
    expect(got).toHaveLength(1);
    expect(got[0]).toMatch(new RegExp(`^Logged as night, but looks like a nap: Mon, Dec 28${AND}Tue, Dec 29\\. Open a day to change them\\.$`));
  });

  test('F-23.8 S-22 the line is under sleep per day only', () => {
    expect(vm([hour(1, '2026-12-28 13:00')]).longest.notes.join(' ')).not.toContain('looks like a nap');
  });

  test.each([
    ['an empty log', []],
    ['only nights from 8 PM', [hour(1, '2026-12-28 20:00')]],
    ['a deleted afternoon night', [night(1, est('2026-12-28 13:00'), est('2026-12-28 14:00'), { deleted: 1 })]],
  ])('F-23.8 nothing to name means no line: %s', (_label, entries) => {
    expect(lines(entries as Entry[])).toEqual([]);
  });
});
