// #293 piece 8a: the Health figures (S-11, S-12, D-05, D-10, D-11, F-13; design stats-and-charts.md 3, 4.9, 4.10; ADR 0032).
//
//   careFigures(data, days, unit, feverLine) = {   unit: the phone's ('us' | 'metric'); feverLine: { value, unit }
//     medicines: { key,                            `id:` and the product id, or `name:` and the name of a dose without one
//                  label,                          the name on the newest dose, as Home shows it
//                  lastStart,                      the start of the newest dose up to now
//                  days: { day, state, doses }[] }[],  doses that start on the day
//                                                  only medicines with a dose from the start of the range up to now
//     temperature: { day, state,
//                    readings: { start, reading, method, atOrAbove }[] }[],  reading: in the phone's unit
//     ahead,                                       doses left out only because their time is ahead of the clock
//   }
//
// The state is that of the group (dayStates), so `counted` with no dose is "none logged" and `none` is a day on which
// nothing was logged. No amount, total, average, limit or next time is offered (decision 219). Medicines come newest
// dose first, at the same moment by label, then key (decision 434).
import { describe, expect, test } from 'vitest';
import { careFigures } from '../../../src/domain/stats/care';
import { statsDays } from '../../../src/domain/stats/days';
import type { DayState } from '../../../src/domain/stats/days';
import type { DayKey, Entry, IanaZone, TemperatureDetails, TemperatureReading, UtcMs } from '../../../src/domain/types';
import { DAY, MIN, NOW, NY } from '../../fixtures/builders';
import { medicine, PRODUCT, PRODUCT_LABEL, temperature } from '../../fixtures/phase-1b';
import { diaper, edt, est, sleep, statsData, uid, type Group } from '../../fixtures/stats';

interface MedicineDay {
  day: DayKey;
  state: DayState;
  doses: number;
}
interface Medicine {
  key: string;
  label: string;
  lastStart: UtcMs;
  days: MedicineDay[];
}
interface Reading {
  start: UtcMs;
  reading: TemperatureReading;
  method: TemperatureDetails['method'];
  atOrAbove: boolean;
}
interface TemperatureDay {
  day: DayKey;
  state: DayState;
  readings: Reading[];
}
interface CareFigures {
  medicines: Medicine[];
  temperature: TemperatureDay[];
  ahead: number;
}
type Unit = 'us' | 'metric';
type Over = Record<string, unknown>;
type Opts = { now?: number; zone?: IanaZone; unit?: Unit; line?: TemperatureReading; first?: Partial<Record<Group, number | null>> };

const f = (value: number): TemperatureReading => ({ value, unit: 'f' });
const c = (value: number): TemperatureReading => ({ value, unit: 'c' });
const LINE = f(100.4);

/** The figures of `from` to `to`. By default NOW (Fri 15 January 2027, 10 PM) in New York, US units, the line at 100.4 °F. */
const figures = (entries: Entry[], from = '2027-01-09', to = '2027-01-15', opts: Opts = {}): CareFigures => {
  const zone = opts.zone ?? NY;
  const data = statsData(entries, { now: opts.now ?? NOW, ...(opts.first ? { first: opts.first } : {}) });
  return careFigures(data, statsDays(from, to, zone), opts.unit ?? 'us', opts.line ?? LINE);
};

/** A medicine: its product id (null for a built-in name) and the name on the dose. */
interface Med {
  id: string | null;
  label: string;
}
const TYLENOL: Med = { id: null, label: 'Tylenol' };
const MOTRIN: Med = { id: null, label: 'Motrin' };
const SAMPLE: Med = { id: PRODUCT, label: PRODUCT_LABEL };
const OTHER_ID = uid(900);

/** A dose, created when it was given unless `over` says otherwise. */
const give = (n: number, start: number, who: Med = TYLENOL, over: Over = {}): Entry =>
  ({
    ...medicine(n, { medicineName: who.label, medicineProductId: who.id }, { start, createdAt: start, updatedAt: start, ...over }),
    id: uid(n),
  }) as unknown as Entry;

/** A temperature reading. */
const take = (n: number, start: number, value: TemperatureReading, method: TemperatureDetails['method'] = 'ear', over: Over = {}): Entry =>
  ({ ...temperature(n, { reading: value, method }, { start, createdAt: start, updatedAt: start, ...over }), id: uid(n) }) as unknown as Entry;

/** `tyo('2027-01-13 00:00')`: Tokyo (+09:00). */
const tyo = (wall: string): number => Date.parse(`${wall.replace(' ', 'T')}:00+09:00`);

const keys = (got: CareFigures): string[] => got.medicines.map((m) => m.key).sort();
/** The key of a product, and that of a name without a product id. */
const byId = (id: string): string => `id:${id}`;
const byName = (name: string): string => `name:${name}`;
const med = (got: CareFigures, key: string): Medicine => {
  const found = got.medicines.filter((m) => m.key === key);
  expect(found).toHaveLength(1);
  return found[0]!;
};
const doses = (m: Medicine): number[] => m.days.map((d) => d.doses);
const states = (rows: readonly { state: DayState }[]): DayState[] => rows.map((d) => d.state);
const dayNames = (rows: readonly { day: DayKey }[]): string[] => rows.map((d) => d.day.slice(8));
const allReadings = (got: CareFigures): Reading[] => got.temperature.flatMap((d) => d.readings);
const starts = (got: CareFigures): UtcMs[] => allReadings(got).map((r) => r.start);
const flags = (got: CareFigures): boolean[] => allReadings(got).map((r) => r.atOrAbove);
const shown = (got: CareFigures): TemperatureReading[] => allReadings(got).map((r) => r.reading);
/** [day of the month, number of readings] of the days that have one. */
const readingDays = (got: CareFigures) => got.temperature.filter((d) => d.readings.length > 0).map((d) => [d.day.slice(8), d.readings.length]);

const WEEK_DAYS = ['09', '10', '11', '12', '13', '14', '15'];

// The week of 9 to 15 January. Tylenol: 3 doses on the 13th, 2 on the 14th. Motrin: 1 each on the 13th, 14th and 15th.
// Diapers make the 9th, 10th and 12th logged days; nothing at all is logged on the 11th. The first dose ever is older.
const WEEK: Entry[] = [
  diaper(1, est('2027-01-09 12:00')),
  diaper(2, est('2027-01-10 12:00')),
  diaper(3, est('2027-01-12 12:00')),
  give(10, est('2027-01-13 02:00')),
  give(11, est('2027-01-13 10:00')),
  give(12, est('2027-01-13 12:00'), MOTRIN),
  give(13, est('2027-01-13 18:00')),
  give(14, est('2027-01-14 09:00')),
  give(15, est('2027-01-14 09:30'), MOTRIN),
  give(16, est('2027-01-14 15:10')),
  give(17, est('2027-01-15 21:00'), MOTRIN),
];
const weekFigures = () => figures(WEEK, '2027-01-09', '2027-01-15', { first: { medicine: est('2027-01-02 10:00') } });

describe('S-11.1 doses of two medicines: the newest dose and the doses per day of each', () => {
  test('S-11.1 the fixture week has one row per medicine, Tylenol and Motrin, each with its name', () => {
    const got = weekFigures();
    expect(keys(got)).toEqual([byName('Motrin'), byName('Tylenol')]);
    expect(med(got, byName('Tylenol')).label).toBe('Tylenol');
    expect(med(got, byName('Motrin')).label).toBe('Motrin');
  });

  test('S-11.1 the time since the last dose is counted from the newest dose of each medicine', () => {
    const got = weekFigures();
    // Tylenol: Thu 14th 3:10 PM to Fri 15th 10 PM = 24 h + 6 h 50 min = 1850 min. Motrin: 9 PM to 10 PM = 60 min.
    expect(med(got, byName('Tylenol')).lastStart).toBe(est('2027-01-14 15:10'));
    expect((NOW - med(got, byName('Tylenol')).lastStart) / MIN).toBe(1850);
    expect(med(got, byName('Motrin')).lastStart).toBe(est('2027-01-15 21:00'));
    expect((NOW - med(got, byName('Motrin')).lastStart) / MIN).toBe(60);
  });

  test('S-11.1 doses per day of each medicine, for the days of the range in order', () => {
    const got = weekFigures();
    for (const m of got.medicines) expect(dayNames(m.days)).toEqual(WEEK_DAYS);
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 0, 3, 2, 0]);
    expect(doses(med(got, byName('Motrin')))).toEqual([0, 0, 0, 0, 1, 1, 1]);
  });

  test('S-11.1 the figures hold the names, the newest start and the counts and nothing else: no amount, total or average', () => {
    const got = figures(
      [give(1, est('2027-01-14 08:00'), SAMPLE), take(2, est('2027-01-14 09:00'), f(99), 'forehead')],
      '2027-01-14',
      '2027-01-15',
    );
    expect(got).toStrictEqual({
      medicines: [
        {
          key: byId(PRODUCT),
          label: PRODUCT_LABEL,
          lastStart: est('2027-01-14 08:00'),
          days: [
            { day: '2027-01-14', state: 'counted', doses: 1 },
            { day: '2027-01-15', state: 'today', doses: 0 },
          ],
        },
      ],
      temperature: [
        {
          day: '2027-01-14',
          state: 'counted',
          readings: [{ start: est('2027-01-14 09:00'), reading: f(99), method: 'forehead', atOrAbove: false }],
        },
        { day: '2027-01-15', state: 'today', readings: [] },
      ],
      ahead: 0,
    });
  });

  test('S-11.1 the dose given changes no figure: amounts are never added up', () => {
    const at = (dose: { value: number; unit: 'ml' | 'mg' }) =>
      figures([1, 2].map((n) => give(n, est(`2027-01-14 0${n}:00`), SAMPLE, { details: { medicineName: PRODUCT_LABEL, medicineProductId: PRODUCT, dose, temperatureEntryId: null } })));
    expect(at({ value: 500, unit: 'mg' })).toStrictEqual(at({ value: 1.25, unit: 'ml' }));
  });

  test('S-11.1 two doses at the same moment are two doses', () => {
    const got = figures([give(1, est('2027-01-14 08:00')), give(2, est('2027-01-14 08:00'))]);
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 0, 0, 2, 0]);
    expect(med(got, byName('Tylenol')).lastStart).toBe(est('2027-01-14 08:00'));
  });

  test('S-11.1 a dose entered later for an earlier time is counted on its day and does not become the newest', () => {
    const got = figures([
      give(1, est('2027-01-15 18:00')),
      // Typed in at 9 PM for 8 AM, and one typed in tonight for yesterday.
      give(2, est('2027-01-15 08:00'), TYLENOL, { createdAt: est('2027-01-15 21:00'), updatedAt: est('2027-01-15 21:00') }),
      give(3, est('2027-01-14 23:00'), TYLENOL, { createdAt: est('2027-01-15 21:30'), updatedAt: est('2027-01-15 21:30') }),
    ]);
    expect(med(got, byName('Tylenol')).lastStart).toBe(est('2027-01-15 18:00'));
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 0, 0, 1, 2]);
  });

  // statsData sorts by start, so the entries are put in another order after it.
  test('S-11.1 entries handed over in no order of time: the newest dose, its name and the counts are still right', () => {
    const entries = [
      give(1, est('2027-01-14 09:00'), { id: PRODUCT, label: 'Sample' }),
      give(2, est('2027-01-15 18:00'), { id: PRODUCT, label: 'Sample drops' }),
      give(3, est('2027-01-13 08:00'), { id: PRODUCT, label: 'Sample other' }),
    ];
    const got = careFigures({ ...statsData(entries), entries }, statsDays('2027-01-09', '2027-01-15', NY), 'us', LINE);
    expect(got.medicines.map((m) => [m.label, m.lastStart, doses(m)])).toEqual([
      ['Sample drops', est('2027-01-15 18:00'), [0, 0, 0, 0, 1, 1, 1]],
    ]);
  });

  test('S-11.1 D-05 a deleted dose is not the newest and is not counted', () => {
    const got = figures([
      give(1, est('2027-01-14 08:00')),
      give(2, est('2027-01-15 20:00'), TYLENOL, { deleted: 1 }),
      give(3, est('2027-01-14 09:00'), MOTRIN, { deleted: 1 }),
    ]);
    expect(keys(got)).toEqual([byName('Tylenol')]);
    expect(med(got, byName('Tylenol')).lastStart).toBe(est('2027-01-14 08:00'));
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 0, 0, 1, 0]);
  });

  // Design 3.3: an entry that starts after now (saving allows 5 minutes ahead) is left out until its time comes.
  test('S-11.1 a dose ahead of the clock is not the newest and is not counted until its time comes', () => {
    const entries = [give(1, est('2027-01-15 18:00')), give(2, NOW + 1), give(3, NOW + 3 * MIN), give(4, NOW + DAY, MOTRIN)];
    const before = figures(entries);
    expect(keys(before)).toEqual([byName('Tylenol')]);
    expect(med(before, byName('Tylenol')).lastStart).toBe(est('2027-01-15 18:00'));
    expect(doses(med(before, byName('Tylenol')))).toEqual([0, 0, 0, 0, 0, 0, 1]);

    const later = figures(entries, '2027-01-09', '2027-01-15', { now: NOW + 3 * MIN });
    expect(med(later, byName('Tylenol')).lastStart).toBe(NOW + 3 * MIN);
    expect(doses(med(later, byName('Tylenol')))).toEqual([0, 0, 0, 0, 0, 0, 3]);
  });

  test('S-11.1 a dose that starts exactly now is the newest', () => {
    const got = figures([give(1, est('2027-01-15 18:00')), give(2, NOW)]);
    expect(med(got, byName('Tylenol')).lastStart).toBe(NOW);
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 0, 0, 0, 2]);
  });

  // The screen says so (design 4.9): a dose that is not shown must not pass for one that was not given.
  test('S-11.1 a dose ahead of the clock is counted as left out; one that starts exactly now is not', () => {
    expect(figures([give(1, NOW)]).ahead).toBe(0);
    expect(figures([give(1, NOW + 1)]).ahead).toBe(1);
    // Every such dose counts, also one of a medicine that has no card.
    const got = figures([give(1, est('2027-01-15 18:00')), give(2, NOW + 1), give(3, NOW + 3 * MIN, MOTRIN)]);
    expect(got.ahead).toBe(2);
    expect(keys(got)).toEqual([byName('Tylenol')]);
  });

  test('S-11.1 D-05 a deleted dose ahead of the clock and a temperature ahead of it are not counted as left out', () => {
    const got = figures([give(1, NOW + MIN, TYLENOL, { deleted: 1 }), take(2, NOW + MIN, f(99)), diaper(3, NOW + MIN)]);
    expect(got.ahead).toBe(0);
  });

  test('S-11.1 just after midnight the newest dose is still the one of the evening before', () => {
    const got = figures([give(1, est('2027-01-15 23:50'))], '2027-01-10', '2027-01-16', { now: est('2027-01-16 00:05') });
    expect(med(got, byName('Tylenol')).lastStart).toBe(est('2027-01-15 23:50'));
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 0, 0, 1, 0]);
  });
});

describe('S-11.1 which medicines are listed: those with a dose since the start of the range', () => {
  test('S-11.1 a dose just before the range does not list its medicine; one at its first midnight does', () => {
    // statsRange also hands over the 2 days before the range.
    const got = figures([give(1, est('2027-01-08 23:59'), MOTRIN), give(2, est('2027-01-09 00:00'))]);
    expect(keys(got)).toEqual([byName('Tylenol')]);
    expect(med(got, byName('Tylenol')).lastStart).toBe(est('2027-01-09 00:00'));
    expect(doses(med(got, byName('Tylenol')))).toEqual([1, 0, 0, 0, 0, 0, 0]);
  });

  test('S-11.1 a dose before the range is in no day of a listed medicine', () => {
    const got = figures([give(1, est('2027-01-08 23:59')), give(2, est('2027-01-10 07:00'))]);
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 1, 0, 0, 0, 0, 0]);
  });

  test('S-11.1 in a past range the time since is still from the newest dose, also one after the range', () => {
    const got = figures(
      [
        give(1, est('2026-12-31 09:00'), SAMPLE), // before the range
        give(2, est('2027-01-05 09:00')),
        give(3, est('2027-01-12 09:00')), // after the range
        give(4, est('2027-01-13 09:00'), MOTRIN), // only after the range
      ],
      '2027-01-01',
      '2027-01-07',
    );
    expect(keys(got)).toEqual([byName('Motrin'), byName('Tylenol')]);
    expect(med(got, byName('Tylenol')).lastStart).toBe(est('2027-01-12 09:00'));
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 0, 1, 0, 0]);
    expect(med(got, byName('Motrin')).lastStart).toBe(est('2027-01-13 09:00'));
    expect(doses(med(got, byName('Motrin')))).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});

describe('S-11.2 medicines stay apart, and a logged day without a dose is "none logged"', () => {
  test('S-11.2 equal labels with different product ids stay apart', () => {
    const got = figures([
      give(1, est('2027-01-13 08:00'), SAMPLE),
      give(2, est('2027-01-14 09:00'), { id: OTHER_ID, label: PRODUCT_LABEL }),
      give(3, est('2027-01-14 11:00'), SAMPLE),
    ]);
    expect(keys(got)).toEqual([byId(PRODUCT), byId(OTHER_ID)].sort());
    expect(med(got, byId(PRODUCT)).label).toBe(PRODUCT_LABEL);
    expect(med(got, byId(OTHER_ID)).label).toBe(PRODUCT_LABEL);
    expect(med(got, byId(PRODUCT)).lastStart).toBe(est('2027-01-14 11:00'));
    expect(med(got, byId(OTHER_ID)).lastStart).toBe(est('2027-01-14 09:00'));
    expect(doses(med(got, byId(PRODUCT)))).toEqual([0, 0, 0, 0, 1, 1, 0]);
    expect(doses(med(got, byId(OTHER_ID)))).toEqual([0, 0, 0, 0, 0, 1, 0]);
  });

  test('S-11.2 similar names are never merged', () => {
    const got = figures([
      give(1, est('2027-01-14 08:00')),
      give(2, est('2027-01-14 09:00'), { id: PRODUCT, label: 'Infant Tylenol' }),
      give(3, est('2027-01-14 10:00'), { id: OTHER_ID, label: 'Sample drops' }),
      give(4, est('2027-01-14 11:00'), { id: uid(901), label: 'Sample drops 100 mg/5 mL' }),
    ]);
    expect(keys(got)).toEqual([byName('Tylenol'), byId(PRODUCT), byId(OTHER_ID), byId(uid(901))].sort());
    for (const m of got.medicines) expect(doses(m)).toEqual([0, 0, 0, 0, 0, 1, 0]);
  });

  test('S-11.2 the two built-in names are one medicine each, apart from a product with the same name', () => {
    const got = figures([
      give(1, est('2027-01-13 08:00')),
      give(2, est('2027-01-14 08:00'), TYLENOL, { createdBy: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' }),
      give(3, est('2027-01-14 09:00'), MOTRIN),
      // A backup can carry a product that has a built-in name (ADR 0032).
      give(4, est('2027-01-14 10:00'), { id: PRODUCT, label: 'Tylenol' }),
    ]);
    expect(keys(got)).toEqual([byName('Motrin'), byName('Tylenol'), byId(PRODUCT)].sort());
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 0, 1, 1, 0]);
    expect(med(got, byName('Tylenol')).lastStart).toBe(est('2027-01-14 08:00'));
    expect(doses(med(got, byId(PRODUCT)))).toEqual([0, 0, 0, 0, 0, 1, 0]);
    expect(med(got, byId(PRODUCT)).label).toBe('Tylenol');
  });

  test('S-11.2 a dose with another name and no product id is not lost, nor merged with a product of that name', () => {
    const got = figures([
      give(1, est('2027-01-13 08:00'), { id: PRODUCT, label: 'Sample' }),
      give(2, est('2027-01-14 08:00'), { id: null, label: 'Sample' }),
    ]);
    expect(got.medicines.map((m) => m.label)).toEqual(['Sample', 'Sample']);
    expect(got.medicines.map((m) => m.lastStart).sort()).toEqual([est('2027-01-13 08:00'), est('2027-01-14 08:00')]);
  });

  // An import or another phone can bring a name that is the text of a product id.
  test('S-11.2 a dose without a product id whose name is another product’s id stays apart from that product', () => {
    const got = figures([
      give(1, est('2027-01-13 08:00'), SAMPLE),
      give(2, est('2027-01-14 09:00'), { id: null, label: PRODUCT }),
    ]);
    expect(got.medicines.map((m) => [m.label, m.lastStart, doses(m)])).toEqual([
      [PRODUCT, est('2027-01-14 09:00'), [0, 0, 0, 0, 0, 1, 0]],
      [PRODUCT_LABEL, est('2027-01-13 08:00'), [0, 0, 0, 0, 1, 0, 0]],
    ]);
  });

  test('S-11.2 a product whose name differs between doses is one medicine, named as on its newest dose', () => {
    const got = figures([
      give(1, est('2027-01-14 08:00'), { id: PRODUCT, label: 'Sample drops' }),
      give(2, est('2027-01-13 08:00'), { id: PRODUCT, label: 'Sample' }, { createdAt: est('2027-01-15 20:00'), updatedAt: est('2027-01-15 20:00') }),
      // Neither a deleted dose nor one still ahead of the clock names it.
      give(3, est('2027-01-15 08:00'), { id: PRODUCT, label: 'Sample other' }, { deleted: 1 }),
      give(4, NOW + MIN, { id: PRODUCT, label: 'Sample other' }),
    ]);
    expect(keys(got)).toEqual([byId(PRODUCT)]);
    expect(med(got, byId(PRODUCT)).label).toBe('Sample drops');
    expect(med(got, byId(PRODUCT)).lastStart).toBe(est('2027-01-14 08:00'));
    expect(doses(med(got, byId(PRODUCT)))).toEqual([0, 0, 0, 0, 1, 1, 0]);
  });

  // As latestCare, and so Home: at one start, the later createdAt, then the greater id.
  test('S-11.2 two doses of one product at one moment: the name is that of the one Home shows', () => {
    const at = est('2027-01-14 08:00');
    const early = give(2, at, { id: PRODUCT, label: 'Sample' });
    const late = give(1, at, { id: PRODUCT, label: 'Sample drops' }, { createdAt: at + MIN, updatedAt: at + MIN });
    expect(med(figures([early, late]), byId(PRODUCT)).label).toBe('Sample drops');
    expect(med(figures([late, early]), byId(PRODUCT)).label).toBe('Sample drops');
    const lowId = give(3, at, { id: PRODUCT, label: 'Sample' });
    const highId = give(4, at, { id: PRODUCT, label: 'Sample other' });
    expect(med(figures([lowId, highId]), byId(PRODUCT)).label).toBe('Sample other');
    expect(med(figures([highId, lowId]), byId(PRODUCT)).label).toBe('Sample other');
  });

  test('S-11.2 a logged day without a dose is counted with 0; a day with nothing logged is not', () => {
    const got = weekFigures();
    const want: DayState[] = ['counted', 'counted', 'none', 'counted', 'counted', 'counted', 'today'];
    expect(states(med(got, byName('Tylenol')).days)).toEqual(want);
    expect(states(med(got, byName('Motrin')).days)).toEqual(want);
  });

  test('S-11.2 days before the first dose of any medicine are "before"; after it, a medicine not yet given has 0', () => {
    const got = figures([
      diaper(1, est('2027-01-09 12:00')),
      give(2, est('2027-01-11 08:00')),
      diaper(3, est('2027-01-12 12:00')),
      give(4, est('2027-01-14 08:00'), MOTRIN),
    ]);
    const want: DayState[] = ['before', 'before', 'counted', 'counted', 'none', 'counted', 'today'];
    expect(states(med(got, byName('Tylenol')).days)).toEqual(want);
    expect(states(med(got, byName('Motrin')).days)).toEqual(want);
    expect(doses(med(got, byName('Motrin')))).toEqual([0, 0, 0, 0, 0, 1, 0]);
  });

  test('S-11.2 with no medicine logged the list is empty', () => {
    expect(figures([]).medicines).toEqual([]);
    expect(figures([diaper(1, est('2027-01-14 12:00')), take(2, est('2027-01-14 13:00'), f(99))]).medicines).toEqual([]);
  });
});

describe('S-11.1 D-10 D-11 the day of a dose is that of the home zone', () => {
  test('S-11.1 D-10 a dose at midnight belongs to the day that begins', () => {
    const got = figures([give(1, est('2027-01-13 00:00') - 1), give(2, est('2027-01-13 00:00'))]);
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 1, 1, 0, 0]);
  });

  test('S-11.1 D-10 TZ-04 spring forward: each dose is counted on its day of 23 hours or 24', () => {
    const got = figures(
      [
        give(1, est('2027-03-13 23:59')),
        give(2, est('2027-03-14 00:00')),
        give(3, est('2027-03-14 01:59')),
        give(4, edt('2027-03-14 03:00')),
        give(5, edt('2027-03-14 23:59')),
        give(6, edt('2027-03-15 00:00')),
      ],
      '2027-03-10',
      '2027-03-16',
      { now: edt('2027-03-16 12:00') },
    );
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 1, 4, 1, 0]);
    expect(med(got, byName('Tylenol')).lastStart).toBe(edt('2027-03-15 00:00'));
  });

  test('S-11.1 D-10 TZ-04 fall back: both 1:30s and 11:30 PM are on the day of 25 hours', () => {
    const got = figures(
      [
        give(1, edt('2027-11-06 23:59')),
        give(2, edt('2027-11-07 00:00')),
        give(3, edt('2027-11-07 01:30')),
        give(4, est('2027-11-07 01:30')),
        give(5, est('2027-11-07 23:30')),
        give(6, est('2027-11-08 00:00')),
      ],
      '2027-11-03',
      '2027-11-09',
      { now: est('2027-11-09 12:00') },
    );
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 1, 4, 1, 0]);
    // The time since is a difference of instants: 1:30 EDT to 1:30 EST is one hour.
    const twice = figures([give(3, edt('2027-11-07 01:30'))], '2027-11-01', '2027-11-07', { now: est('2027-11-07 01:30') });
    expect((est('2027-11-07 01:30') - med(twice, byName('Tylenol')).lastStart) / MIN).toBe(60);
  });

  test('S-11.1 D-11 days and midnight are those of the home zone, not of New York or the computer', () => {
    const got = figures(
      [
        give(1, tyo('2027-01-12 23:59')),
        give(2, tyo('2027-01-13 00:00')),
        give(3, tyo('2027-01-15 07:00')), // still the 14th in New York
      ],
      '2027-01-09',
      '2027-01-15',
      { now: tyo('2027-01-15 22:00'), zone: 'Asia/Tokyo' },
    );
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 1, 1, 0, 1]);
    expect(med(got, byName('Tylenol')).lastStart).toBe(tyo('2027-01-15 07:00'));
  });

  test('S-11.1 D-11 a dose logged in another zone goes by the home zone', () => {
    // 11:30 PM on the 13th at home is the 14th in Tokyo.
    const got = figures([give(1, est('2027-01-13 23:30'), TYLENOL, { startZone: 'Asia/Tokyo' })]);
    expect(doses(med(got, byName('Tylenol')))).toEqual([0, 0, 0, 0, 1, 0, 0]);
  });
});

describe('S-12.1 temperature readings against the fever line', () => {
  // Three in °F and three in °C, an hour apart on the 14th: below, on and above 100.4 °F.
  const SIX: Entry[] = [f(100.3), f(100.4), f(100.5), c(37.9), c(38), c(38.1)].map((value, i) =>
    take(i + 1, est(`2027-01-14 0${i + 1}:00`), value),
  );
  const SIX_FLAGS = [false, true, true, false, true, true];

  test('S-12.1 100.3, 100.4 and 38.0 °C: at or above the line in °F, shown in the phone’s unit, US', () => {
    const got = figures(SIX);
    expect(flags(got)).toEqual(SIX_FLAGS);
    // 37.9 °C = 100.22 °F, 38 °C = 100.4 °F, 38.1 °C = 100.58 °F.
    expect(shown(got)).toEqual([f(100.3), f(100.4), f(100.5), f(100.22), f(100.4), f(100.58)]);
  });

  test('S-12.1 F-13 on a metric phone the values are in °C and the same readings are at or above the line', () => {
    const got = figures(SIX, '2027-01-09', '2027-01-15', { unit: 'metric' });
    expect(flags(got)).toEqual(SIX_FLAGS);
    // 100.3 °F = 37.94 °C, 100.4 °F = 38 °C, 100.5 °F = 38.06 °C.
    expect(shown(got)).toEqual([c(37.94), c(38), c(38.06), c(37.9), c(38), c(38.1)]);
  });

  test('S-12.1 the comparison is in °F rounded to 2 decimals, whatever the unit stored or shown', () => {
    // °F: 100.394 → 100.39, 100.396 → 100.40. °C: 37.997 → 100.39 °F (38.00 if compared in °C), 37.999 → 100.40 °F.
    // 100.39 °F is shown as 37.99 °C.
    const entries = [f(100.394), f(100.396), c(37.997), c(37.999), f(100.39)].map((value, i) =>
      take(i + 1, est(`2027-01-14 0${i + 1}:00`), value),
    );
    const want = [false, true, false, true, false];
    expect(flags(figures(entries))).toEqual(want);
    expect(flags(figures(entries, '2027-01-09', '2027-01-15', { unit: 'metric' }))).toEqual(want);
  });

  test('S-12.1 a line set as 38.0 °C is the line at 100.4 °F, on both phones', () => {
    expect(flags(figures(SIX, '2027-01-09', '2027-01-15', { line: c(38) }))).toEqual(SIX_FLAGS);
    expect(flags(figures(SIX, '2027-01-09', '2027-01-15', { line: c(38), unit: 'metric' }))).toEqual(SIX_FLAGS);
  });

  test('S-12.1 a line set in °C is converted: 37.5 °C is 99.5 °F', () => {
    // 37.4 °C = 99.32 °F.
    const entries = [f(99.4), f(99.5), c(37.4), c(37.5)].map((value, i) => take(i + 1, est(`2027-01-14 0${i + 1}:00`), value));
    expect(flags(figures(entries, '2027-01-09', '2027-01-15', { line: c(37.5) }))).toEqual([false, true, false, true]);
  });

  test('S-12.1 the given line is used, not 100.4', () => {
    // 38.3 °C = 100.94 °F, 38.4 °C = 101.12 °F.
    const entries = [f(100.9), f(101), c(38.3), c(38.4)].map((value, i) => take(i + 1, est(`2027-01-14 0${i + 1}:00`), value));
    expect(flags(figures(entries, '2027-01-09', '2027-01-15', { line: f(101) }))).toEqual([false, true, false, true]);
  });

  test('S-12.1 a value stored in the phone’s unit is not rounded, as on Home', () => {
    const entries = [take(1, est('2027-01-14 08:00'), c(37.0625))];
    expect(shown(figures(entries, '2027-01-09', '2027-01-15', { unit: 'metric' }))).toEqual([c(37.0625)]);
    // 37.0625 × 1.8 + 32 = 98.7125.
    expect(shown(figures(entries))).toEqual([f(98.71)]);
  });
});

describe('S-12.1 the readings of the range, by day, in order of time', () => {
  test('S-12.1 each reading has its time, value and method, on its day', () => {
    const got = figures([
      take(1, est('2027-01-09 08:00'), f(98.4), 'rectal'),
      take(2, est('2027-01-14 08:00'), f(100.9), 'forehead'),
      take(3, est('2027-01-14 20:00'), f(99.4), 'armpit'),
      take(4, est('2027-01-15 07:00'), f(98.6), null),
    ]);
    expect(dayNames(got.temperature)).toEqual(WEEK_DAYS);
    expect(readingDays(got)).toEqual([['09', 1], ['14', 2], ['15', 1]]);
    expect(allReadings(got)).toStrictEqual([
      { start: est('2027-01-09 08:00'), reading: f(98.4), method: 'rectal', atOrAbove: false },
      { start: est('2027-01-14 08:00'), reading: f(100.9), method: 'forehead', atOrAbove: true },
      { start: est('2027-01-14 20:00'), reading: f(99.4), method: 'armpit', atOrAbove: false },
      { start: est('2027-01-15 07:00'), reading: f(98.6), method: null, atOrAbove: false },
    ]);
  });

  test('S-12.1 two readings at the same moment are both there', () => {
    const got = figures([take(1, est('2027-01-14 08:00'), f(99)), take(2, est('2027-01-14 08:00'), f(101))]);
    expect(shown(got).map((r) => r.value).sort((a, b) => a - b)).toEqual([99, 101]);
    expect(readingDays(got)).toEqual([['14', 2]]);
  });

  test('S-12.1 readings before the range or ahead of the clock are not in it', () => {
    const got = figures([
      take(1, est('2027-01-09 00:00') - 1, f(99)),
      take(2, est('2027-01-09 00:00'), f(99)),
      take(3, NOW, f(99)),
      take(4, NOW + 1, f(99)),
    ]);
    expect(starts(got)).toEqual([est('2027-01-09 00:00'), NOW]);
    expect(readingDays(got)).toEqual([['09', 1], ['15', 1]]);
  });

  test('S-12.1 a past range holds no reading after its last day', () => {
    const got = figures(
      [take(1, est('2027-01-07 23:59'), f(99)), take(2, est('2027-01-08 00:00'), f(101))],
      '2027-01-01',
      '2027-01-07',
    );
    expect(starts(got)).toEqual([est('2027-01-07 23:59')]);
  });

  test('S-12.1 D-05 a deleted reading is left out, also from the state of its day', () => {
    const got = figures(
      [take(1, est('2027-01-13 08:00'), f(99)), take(2, est('2027-01-14 08:00'), f(101), 'ear', { deleted: 1 })],
    );
    expect(starts(got)).toEqual([est('2027-01-13 08:00')]);
    expect(got.temperature.find((d) => d.day === '2027-01-14')!.state).toBe('none');
  });

  test('S-12.1 the states of the days go by the first reading, not by the first dose', () => {
    const got = figures([
      give(1, est('2027-01-09 12:00')),
      diaper(2, est('2027-01-10 12:00')),
      take(3, est('2027-01-11 08:00'), f(99)),
      diaper(4, est('2027-01-12 12:00')),
      sleep(5, est('2027-01-14 10:00'), est('2027-01-14 11:00')),
    ]);
    expect(states(got.temperature)).toEqual(['before', 'before', 'counted', 'counted', 'none', 'counted', 'today']);
    expect(readingDays(got)).toEqual([['11', 1]]);
  });

  test('S-12.1 with no reading every day of the range is there, empty', () => {
    const got = figures([]);
    expect(dayNames(got.temperature)).toEqual(WEEK_DAYS);
    expect(states(got.temperature)).toEqual(['before', 'before', 'before', 'before', 'before', 'before', 'today']);
    expect(allReadings(got)).toEqual([]);
  });

  test('S-12.1 D-10 a reading at midnight belongs to the day that begins', () => {
    const got = figures([take(1, est('2027-01-13 00:00') - 1, f(99)), take(2, est('2027-01-13 00:00'), f(99))]);
    expect(readingDays(got)).toEqual([['12', 1], ['13', 1]]);
  });

  test('S-12.1 D-10 TZ-04 spring forward: readings stay on their day of 23 hours', () => {
    const got = figures(
      [
        take(1, est('2027-03-14 00:00'), f(99)),
        take(2, edt('2027-03-14 23:59'), f(99)),
        take(3, edt('2027-03-15 00:00'), f(99)),
      ],
      '2027-03-10',
      '2027-03-16',
      { now: edt('2027-03-16 12:00') },
    );
    expect(readingDays(got)).toEqual([['14', 2], ['15', 1]]);
  });

  test('S-12.1 D-10 TZ-04 fall back: the two 1:30s are in true order on one day', () => {
    const got = figures(
      [
        take(1, est('2027-11-07 01:30'), f(99)),
        take(2, edt('2027-11-07 01:30'), f(101)),
        take(3, est('2027-11-07 23:30'), f(99)),
      ],
      '2027-11-03',
      '2027-11-09',
      { now: est('2027-11-09 12:00') },
    );
    expect(starts(got)).toEqual([edt('2027-11-07 01:30'), est('2027-11-07 01:30'), est('2027-11-07 23:30')]);
    expect(readingDays(got)).toEqual([['07', 3]]);
  });

  test('S-12.1 D-11 the day of a reading is that of the home zone, wherever it was logged', () => {
    const got = figures(
      [take(1, tyo('2027-01-12 23:59'), f(99), 'ear', { startZone: NY }), take(2, tyo('2027-01-13 00:00'), f(99), 'ear', { startZone: NY })],
      '2027-01-09',
      '2027-01-15',
      { now: tyo('2027-01-15 22:00'), zone: 'Asia/Tokyo' },
    );
    expect(readingDays(got)).toEqual([['12', 1], ['13', 1]]);
  });
});

describe('S-11.1 the medicine with the newest dose comes first (decision 434)', () => {
  const labelsAndKeys = (got: CareFigures): [string, string][] => got.medicines.map((m) => [m.label, m.key]);

  // Neither the order in which the medicines were first given nor the order of their names is the expected one.
  test('S-11.1 three medicines, entered in another order, come newest dose first', () => {
    const entries = [
      give(1, est('2027-01-13 08:00'), MOTRIN),
      give(2, est('2027-01-13 09:00')),
      give(3, est('2027-01-14 10:00'), SAMPLE),
      give(4, est('2027-01-14 12:00'), MOTRIN),
      give(5, est('2027-01-14 20:00')),
    ];
    const want = [byName('Tylenol'), byName('Motrin'), byId(PRODUCT)];
    expect(figures(entries).medicines.map((m) => m.key)).toEqual(want);
    expect(figures([...entries].reverse()).medicines.map((m) => m.key)).toEqual(want);
  });

  test('S-11.1 an older dose entered last does not move its medicine up', () => {
    const late = { createdAt: est('2027-01-15 21:00'), updatedAt: est('2027-01-15 21:00') };
    const got = figures([
      give(1, est('2027-01-14 12:00'), MOTRIN),
      give(2, est('2027-01-14 18:00')),
      give(3, est('2027-01-13 09:00'), MOTRIN, late),
      give(4, est('2027-01-12 09:00'), SAMPLE, late),
      // Nor does a deleted dose, or one still ahead of the clock.
      give(5, est('2027-01-15 20:00'), MOTRIN, { deleted: 1 }),
      give(6, NOW + MIN, SAMPLE),
    ]);
    expect(got.medicines.map((m) => m.key)).toEqual([byName('Tylenol'), byName('Motrin'), byId(PRODUCT)]);
  });

  test('S-11.1 newest doses at the same moment go by name, then key, whenever they were entered', () => {
    const at = est('2027-01-14 08:00');
    const later = (min: number) => ({ createdAt: at + min * MIN, updatedAt: at + min * MIN });
    const entries = [
      give(1, at, TYLENOL, later(5)),
      give(2, at, { id: null, label: 'Sample' }, later(4)),
      give(3, at, { id: PRODUCT, label: 'Sample' }, later(3)),
      give(4, at, { id: OTHER_ID, label: 'Sample' }, later(2)),
      give(5, at, MOTRIN, later(1)),
    ];
    const sample = [byId(PRODUCT), byId(OTHER_ID), byName('Sample')].sort().map((key): [string, string] => ['Sample', key]);
    const want: [string, string][] = [['Motrin', byName('Motrin')], ...sample, ['Tylenol', byName('Tylenol')]];
    expect(labelsAndKeys(figures(entries))).toEqual(want);
    expect(labelsAndKeys(figures([...entries].reverse()))).toEqual(want);
  });

  test('S-11.1 a medicine with no product id and no built-in name goes by its name, apart from a product of that name', () => {
    const named = { id: null, label: 'Sample' };
    const got = figures([
      give(1, est('2027-01-13 08:00'), named),
      give(2, est('2027-01-14 08:00'), { id: PRODUCT, label: 'Sample' }),
      give(3, est('2027-01-14 09:00'), named),
    ]);
    expect(labelsAndKeys(got)).toEqual([['Sample', byName('Sample')], ['Sample', byId(PRODUCT)]]);
    expect(got.medicines.map(doses)).toEqual([[0, 0, 0, 0, 1, 1, 0], [0, 0, 0, 0, 0, 1, 0]]);
  });
});
