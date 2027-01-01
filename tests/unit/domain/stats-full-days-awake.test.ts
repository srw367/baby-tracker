// #328: full days of feeds and diapers when the baby slept (S-19; design stats-and-charts.md 3.2; ADR 0080,
// amendment). A part of the day (6 AM to noon, noon to 6 PM, 6 PM to midnight, by the home clock) also counts as
// complete when the baby was awake for less than 2 hours of it, by logged naps and nights.
// Made-up entries; every awake time is worked out by hand.
import { describe, expect, test } from 'vitest';
import { dayStates, statsDays } from '../../../src/domain/stats/days';
import type { DayState } from '../../../src/domain/stats/days';
import { diaperFigures } from '../../../src/domain/stats/diapers';
import { feedFigures } from '../../../src/domain/stats/feeds';
import type { Entry, IanaZone } from '../../../src/domain/types';
import { diapersVm } from '../../../src/ui/view/stats/diapers-vm';
import { MIN, NOW, NY } from '../../fixtures/builders';
import { bottle, diaper, edt, est, night, sleep, statsData } from '../../fixtures/stats';

type Group = 'feeds' | 'diapers';
const GROUPS: Group[] = ['feeds', 'diapers'];
const make = (group: Group, n: number, at: number): Entry => (group === 'feeds' ? bottle(n, at) : diaper(n, at));

const LONG_AGO = est('2026-12-01 12:00');
const DAY = '2027-01-12';
const AFTER = est('2027-01-13 09:00');
const jan = (wall: string) => est(`2027-01-${wall}`);

const stateOf = (
  group: Group | 'sleep',
  entries: Entry[],
  { day = DAY, now = AFTER, zone = NY as IanaZone, first = LONG_AGO } = {},
): DayState => dayStates(statsDays(day, day, zone), statsData(entries, { now, first: { [group]: first } }), group)[0]!;

/** A feed or diaper at each time of the day. */
const logged = (group: Group, ...times: string[]) => times.map((t, i) => make(group, 100 + i, est(`${DAY} ${t}`)));

/** The two other parts have an entry, so the state is decided by this part alone. */
const OTHERS = { morning: ['13:00', '19:00'], afternoon: ['07:00', '19:00'], evening: ['07:00', '13:00'] } as const;

describe.each(GROUPS)('S-19.3 a part the baby slept through needs no entry: %s (#328)', (group) => {
  test('S-19.3 asleep from 5 PM to past midnight, logged before that: the day is full', () => {
    const entries = logged(group, '07:00', '13:00', '16:30');
    expect(stateOf(group, [...entries, night(1, jan('12 17:00'), jan('13 01:30'))])).toBe('counted');
    expect(stateOf(group, entries.slice(0, 2))).toBe('partial'); // the same without the sleep
  });

  test.each([
    ['morning', '1 h 59', '11 20:00', '12 10:01', 'counted'],
    ['morning', '2 h 00', '11 20:00', '12 10:00', 'partial'],
    ['afternoon', '1 h 59', '12 12:00', '12 16:01', 'counted'],
    ['afternoon', '2 h 00', '12 12:00', '12 16:00', 'partial'],
    ['evening', '1 h 59', '12 19:59', '13 01:00', 'counted'],
    ['evening', '2 h 00', '12 20:00', '13 01:00', 'partial'],
  ] as const)('S-19.3 %s with %s awake (asleep Jan %s to %s): %s', (part, _awake, from, to, state) => {
    expect(stateOf(group, [...logged(group, ...OTHERS[part]), night(1, jan(from), jan(to))])).toBe(state);
  });

  test.each(['nap', 'night'])('S-19.3 a %s counts as sleep', (type) => {
    expect(stateOf(group, [...logged(group, ...OTHERS.afternoon), sleep(1, jan('12 12:30'), jan('12 17:00'), type)])).toBe('counted');
  });

  test('S-19.3 awake before and after a sleep is added up: 59 min and 1 h is enough, 1 h and 1 h is not', () => {
    const asleep = (from: string) => [...logged(group, ...OTHERS.morning), sleep(1, jan(from), jan('12 11:00'))];
    expect(stateOf(group, asleep('12 06:59'))).toBe('counted');
    expect(stateOf(group, asleep('12 07:00'))).toBe('partial');
  });

  test('S-19.3 two naps add up: 2 h 30 and 2 h leave 1 h 30 awake; either alone is not enough', () => {
    const entries = logged(group, ...OTHERS.morning);
    const first = sleep(1, jan('12 06:30'), jan('12 09:00'));
    const second = sleep(2, jan('12 09:30'), jan('12 11:30'));
    expect(stateOf(group, [...entries, first, second])).toBe('counted');
    expect(stateOf(group, [...entries, first])).toBe('partial');
    expect(stateOf(group, [...entries, second])).toBe('partial');
  });

  test('S-19.3 two naps of 2 h each leave exactly 2 h awake: not enough', () => {
    const naps = [sleep(1, jan('12 06:00'), jan('12 08:00')), sleep(2, jan('12 09:00'), jan('12 11:00'))];
    expect(stateOf(group, [...logged(group, ...OTHERS.morning), ...naps])).toBe('partial');
  });

  test('S-19.3 overlapping sleeps count once: 6 to 9 and 7 to 10 are 4 h asleep, not 6', () => {
    const asleep = (end: string) => [
      ...logged(group, ...OTHERS.morning),
      night(1, jan('12 06:00'), jan('12 09:00')),
      sleep(2, jan('12 07:00'), jan(end)),
    ];
    expect(stateOf(group, asleep('12 10:00'))).toBe('partial');
    expect(stateOf(group, asleep('12 10:01'))).toBe('counted');
  });

  test('S-19.3 one sleep logged on both phones counts once', () => {
    const twice = [1, 2].map((n) => sleep(n, jan('12 06:30'), jan('12 09:00')));
    expect(stateOf(group, [...logged(group, ...OTHERS.morning), ...twice])).toBe('partial');
  });

  test('S-19.3 D-05 a deleted sleep does not count', () => {
    const gone = night(1, jan('12 17:00'), jan('13 01:00'), { deleted: 1 });
    expect(stateOf(group, [...logged(group, ...OTHERS.evening), gone])).toBe('partial');
  });

  test('S-19.3 a sleep that is neither nap nor night does not count, as in the sleep figures', () => {
    const other = sleep(1, jan('12 17:00'), jan('13 01:00'), 'unknown');
    expect(stateOf(group, [...logged(group, ...OTHERS.evening), other])).toBe('partial');
  });

  test('S-19.3 a running sleep counts up to now', () => {
    const running = night(1, jan('12 17:00'), null);
    expect(stateOf(group, [...logged(group, ...OTHERS.evening), running])).toBe('counted');
  });

  test('S-19.3 a sleep timer still counts at 24 h; over 24 h it is left out', () => {
    const entries = [...logged(group, ...OTHERS.evening), night(1, jan('12 17:00'), null)];
    expect(stateOf(group, entries, { now: jan('13 17:00') })).toBe('counted');
    expect(stateOf(group, entries, { now: jan('13 17:01') })).toBe('partial');
  });

  test('S-19.3 one entry at 3 AM and asleep from 6 AM to midnight: all three parts are complete', () => {
    const asleep = [night(1, jan('12 06:00'), jan('12 18:00')), night(2, jan('12 18:00'), jan('13 00:00'))];
    expect(stateOf(group, [...logged(group, '03:00'), ...asleep])).toBe('counted');
  });

  test('S-19.3 a day with none logged stays "nothing logged", however long the baby slept', () => {
    const asleep = [night(1, jan('12 00:00'), jan('12 12:00')), night(2, jan('12 12:00'), jan('13 00:00'))];
    expect(stateOf(group, asleep)).toBe('none');
  });

  test('S-19.3 today stays today until midnight; at 00:00 the day is full', () => {
    const entries = [...logged(group, ...OTHERS.evening), night(1, jan('12 17:00'), null)];
    expect(stateOf(group, entries, { now: jan('12 23:59') })).toBe('today');
    expect(stateOf(group, entries, { now: jan('13 00:00') })).toBe('counted');
  });

  test('S-19.3 the first day and the days before it stay as they are', () => {
    const entries = [...logged(group, ...OTHERS.evening), night(1, jan('12 17:00'), jan('13 01:00'))];
    expect(stateOf(group, entries, { first: jan('12 07:00') })).toBe('first');
    expect(stateOf(group, entries, { first: jan('13 07:00') })).toBe('before');
  });

  // D-11: the parts are clock times in the home zone. Counted in hours from midnight they would be an hour off
  // from 6 AM on these days.
  test.each([
    ['spring forward, morning, 1 h 59 awake', '2027-03-14', edt, ['13:00', '19:00'], est('2027-03-13 20:00'), edt('2027-03-14 10:01'), 'counted'],
    ['spring forward, morning, 2 h awake', '2027-03-14', edt, ['13:00', '19:00'], est('2027-03-13 20:00'), edt('2027-03-14 10:00'), 'partial'],
    ['spring forward, evening, 1 h 59 awake', '2027-03-14', edt, ['07:00', '13:00'], edt('2027-03-14 19:59'), edt('2027-03-15 01:00'), 'counted'],
    ['spring forward, evening, 2 h awake', '2027-03-14', edt, ['07:00', '13:00'], edt('2027-03-14 20:00'), edt('2027-03-15 01:00'), 'partial'],
    ['fall back, morning, 1 h 59 awake', '2027-11-07', est, ['13:00', '19:00'], edt('2027-11-06 20:00'), est('2027-11-07 10:01'), 'counted'],
    ['fall back, morning, 2 h awake', '2027-11-07', est, ['13:00', '19:00'], edt('2027-11-06 20:00'), est('2027-11-07 10:00'), 'partial'],
    ['fall back, evening, 1 h 59 awake', '2027-11-07', est, ['07:00', '13:00'], est('2027-11-07 19:59'), est('2027-11-08 01:00'), 'counted'],
    ['fall back, evening, 2 h awake', '2027-11-07', est, ['07:00', '13:00'], est('2027-11-07 20:00'), est('2027-11-08 01:00'), 'partial'],
  ] as const)('S-19.3 TZ-04 %s', (_label, day, at, times, from, to, state) => {
    const entries = [...times.map((t, i) => make(group, i + 1, at(`${day} ${t}`))), night(3, from, to)];
    expect(stateOf(group, entries, { day, now: Date.parse('2027-12-01T12:00:00Z') })).toBe(state);
  });

  test('S-19.3 D-11 the parts are those of the home zone, not of the zone the entries were logged in', () => {
    // 7 AM, 1 PM and asleep from 5 PM to 1 AM in Los Angeles. In New York that is asleep from 8 PM: 2 h awake.
    const pst = (wall: string) => Date.parse(`2027-01-${wall}:00-08:00`);
    const la = { startZone: 'America/Los_Angeles', endZone: 'America/Los_Angeles' };
    const entries = [make(group, 1, pst('12T07:00')), make(group, 2, pst('12T13:00')), night(3, pst('12T17:00'), pst('13T01:00'), la)];
    const now = jan('14 12:00');
    expect(stateOf(group, entries, { zone: 'America/Los_Angeles', now })).toBe('counted');
    expect(stateOf(group, entries, { zone: NY, now })).toBe('partial');
  });
});

describe('S-19.3 the Sleep tab keeps its own rule', () => {
  test('S-19.3 asleep from 5 PM to past midnight is still partly logged for sleep without sleep before 6 AM', () => {
    expect(stateOf('sleep', [night(1, jan('12 17:00'), jan('13 01:30'))])).toBe('partial');
  });
});

// Sat 9 (first day) to Tue 12. The 10th: asleep from 5 PM to 1:30 AM. The 12th: nothing after 1 PM, and awake.
const SLEPT = night(1, jan('10 17:00'), jan('11 01:30'));

describe('S-19.4 the averages take in such a day (#328)', () => {
  const days = () => statsDays('2027-01-09', '2027-01-12', NY);

  test('S-19.4 S-03 wet and dirty per day', () => {
    const type = (t: 'wet' | 'dirty' | 'both') => ({ details: { type: t } });
    const entries = [
      diaper(2, jan('09 08:00')),
      diaper(3, jan('10 07:00'), type('wet')),
      diaper(4, jan('10 13:00'), type('dirty')),
      diaper(5, jan('11 07:00'), type('wet')),
      diaper(6, jan('11 13:00'), type('wet')),
      diaper(7, jan('11 19:00'), type('both')),
      diaper(8, jan('12 07:00')),
      diaper(9, jan('12 13:00')),
      SLEPT,
    ];
    const got = diaperFigures(statsData(entries, { now: NOW }), days());
    expect(got.days.map((d) => d.state)).toEqual(['first', 'counted', 'counted', 'partial']);
    expect(got.averages.wet).toMatchObject({ mean: 2, days: 2 }); // (1 + 3) / 2
    expect(got.averages.dirty).toMatchObject({ mean: 1, days: 2 }); // (1 + 1) / 2
  });

  test('S-19.4 S-02 feeds per day, and the time between feeds with the pairs of that day and the next', () => {
    const entries = [
      ...['09 08:00', '10 07:00', '10 13:00', '11 07:00', '11 13:00', '11 19:00', '12 07:00', '12 13:00'].map((t, i) => bottle(i + 2, jan(t))),
      SLEPT,
    ];
    const got = feedFigures(statsData(entries, { now: NOW }), days(), NY, 'us');
    expect(got.days.map((d) => d.state)).toEqual(['first', 'counted', 'counted', 'partial']);
    expect(got.averages.feeds).toMatchObject({ mean: 2.5, days: 2 }); // (2 + 3) / 2
    // 23 h and 6 h on the 10th; 18 h, 6 h and 6 h on the 11th: 59 h over 5 pairs.
    expect(got.between.pairs).toBe(5);
    expect(got.between.meanMs).toBeCloseTo((59 * 60 * MIN) / 5, 3);
    expect(got.days[1]!.betweenMs).toBe(14.5 * 60 * MIN);
  });

  test('S-19.4 S-03 the Diapers cards: the day is not marked "partly logged" and is in the average', () => {
    // Fri 13 has one dirty diaper at 9 AM; asleep from 1 PM: 1 h awake in the afternoon, none in the evening.
    const both = { details: { type: 'both' } };
    const entries = [
      diaper(1, jan('09 19:00'), { details: { type: 'wet' } }),
      ...['10 07:00', '10 13:00', '10 19:00'].map((t, i) => diaper(2 + i, jan(t), both)),
      diaper(5, jan('13 09:00'), { details: { type: 'dirty' } }),
      night(6, jan('13 13:00'), jan('14 06:00')),
    ];
    const data = statsData(entries, { now: jan('14 22:00') });
    const vm = diapersVm(diaperFigures(data, statsDays('2027-01-09', '2027-01-14', NY)), 0);
    expect(vm.dirty.columns[4]).toMatchObject({ state: 'counted', text: '1 dirty' });
    expect(vm.dirty.average).toEqual({ value: 2, text: 'Average 2.0 · 2 full days' }); // (3 + 1) / 2
  });
});
