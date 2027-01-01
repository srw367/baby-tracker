// Made-up feeds and diapers for the Feeds and Diapers tab specs (S-02.6, S-03.2, S-20), with their hand calculation.
// Not a spec file.
import type { BrowserContext, Page } from '@playwright/test';
import { eid } from '../fixtures/export-builders';
import { NOW, est } from './stats-support';
import { fixClock, open, seedBottle, seedBreast, seedDiaper, seedSolids } from './support';

// Now is Wed 30 December 2026, 12:00 in New York. The 7 days are Thu 24 to Wed 30. Wed 23 is the first day.
// Full days: Thu 24, Fri 25, Sun 27, Mon 28, Tue 29 (5). Nothing on Sat 26.
//
// Feeds    bottles (oz)            nursing (min)                    solids  feeds  time between, mean of the day's pairs
//   23     19:00 4                                                             1
//   24     07:00 4, 19:00 4        13:00 L20                                   3    12 h, 6 h, 6 h          = 8 h
//   25     07:00 5, 19:00 5        13:00 R30                                   3    12 h, 6 h, 6 h          = 8 h
//   27     07:00 6, 19:00 6        13:00 L40                                   3    6 h, 6 h (26 is a gap)  = 6 h
//   28     07:00 4, 19:00 4        13:00 L30                        10:00      4    12 h, 3 h, 3 h, 6 h     = 6 h
//   29     07:00 4, 19:00 4        10:00 L30, 16:00 R30                        4    12 h, 3 h, 6 h, 3 h     = 6 h
//   30     07:00 3                                                             1    12 h
// Feeds 17 / 5 = 3.4. Bottle 46 / 5 = 9.2 oz = 272 ml. Nursing 180 / 5 = 36 min.
// Between, over the 16 pairs of the full days: 108 h / 16 = 6 h 45 min.
//
// Diapers (b = both)                                wet dirty
//   23  wet 19:00                                    1    0
//   24  wet 07, b 13, wet 19                         3    1
//   25  wet 07, 13, 19                               3    0
//   27  b 07, b 13, wet 19                           3    2
//   28  wet 07, 10, dirty 13, wet 16, 19             4    1
//   29  b 07, 13, 19, wet 20, 21, 22                 6    3
//   30  wet 07                                       1    0
// Total 20 / 5 = 4.0 (b once). Wet 19 / 5 = 3.8. Dirty 7 / 5 = 1.4.

export const BOTTLES: [day: number, time: string, oz: number][] = [
  [23, '19:00', 4],
  [24, '07:00', 4], [24, '19:00', 4],
  [25, '07:00', 5], [25, '19:00', 5],
  [27, '07:00', 6], [27, '19:00', 6],
  [28, '07:00', 4], [28, '19:00', 4],
  [29, '07:00', 4], [29, '19:00', 4],
  [30, '07:00', 3],
];
export const NURSING: [day: number, side: 'left' | 'right', from: string, to: string][] = [
  [24, 'left', '13:00', '13:20'],
  [25, 'right', '13:00', '13:30'],
  [27, 'left', '13:00', '13:40'],
  [28, 'left', '13:00', '13:30'],
  [29, 'left', '10:00', '10:30'],
  [29, 'right', '16:00', '16:30'],
];
export const DIAPERS: [day: number, times: string, type: 'wet' | 'dirty' | 'both'][] = [
  [23, '19:00', 'wet'],
  [24, '07:00 19:00', 'wet'], [24, '13:00', 'both'],
  [25, '07:00 13:00 19:00', 'wet'],
  [27, '07:00 13:00', 'both'], [27, '19:00', 'wet'],
  [28, '07:00 10:00 16:00 19:00', 'wet'], [28, '13:00', 'dirty'],
  [29, '07:00 13:00 19:00', 'both'], [29, '20:00 21:00 22:00', 'wet'],
  [30, '07:00', 'wet'],
];
export const at = (day: number, time: string) => est(`2026-12-${day} ${time}`);
export const TUE_MORNING_NURSING = eid(254); // Tue 29 10:00
export const TUE_LAST_WET = eid(399); // Tue 29 22:00

export async function seed(page: Page) {
  for (const [i, [day, time, oz]] of BOTTLES.entries()) await seedBottle(page, { id: eid(200 + i), start: at(day, time), oz });
  for (const [i, [day, side, from, to]] of NURSING.entries()) {
    await seedBreast(page, { id: eid(250 + i), start: at(day, from), end: at(day, to), side });
  }
  await seedSolids(page, { id: eid(270), start: at(28, '10:00'), food: 'Zzfood' });
  let n = 300;
  for (const [day, times, type] of DIAPERS) {
    for (const time of times.split(' ')) {
      await seedDiaper(page, { id: time === '22:00' ? TUE_LAST_WET : eid(n++), start: at(day, time), type });
    }
  }
}

export async function seeded(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seed(page);
}
