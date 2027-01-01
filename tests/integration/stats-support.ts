// Made-up sleeps for the Stats screen specs (#288, S-01.12 to S-01.16), with their hand calculation. Not a spec file.
// Now is Wed 30 December 2026, 12:00 in New York (EST). The 7 days are Thu 24 to Wed 30.
//
// Sleep per day (#312, design whole-nights-and-nap-warning.md 1 to 3): the bar of a day is the night sleeps that start
// from noon the day before to noon, plus the naps of the day. It is in the average when it has night sleep, sleep is
// logged the evening before (4 PM to midnight) and that morning (midnight to 6 AM), and something in its own evening.
// The longest stretch keeps its rule (ADR 0080): sleep between 00:00 and 06:00 and between 16:00 and 24:00.
//
//   day     night before                    | naps                          bar total   longest that ended that day
//   Thu 24  23 20:00-24 06:00  10 h         | 13:00-16:00  3 h              13 h 0      10 h (23 20:00 to 24 06:00)
//   Fri 25  24 20:00-25 06:00  10 h         | 13:00-15:00  2 h              12 h 0      10 h (24 20:00 to 25 06:00)
//   Sat 26  25 20:00-26 00:00   4 h         | none                           4 h 0      none
//   Sun 27  27 00:00-07:00      7 h         | 12:00-13:00  1 h               8 h 0       7 h
//   Mon 28  27 19:00-28 05:00  10 h         | 12:00-16:00  4 h              14 h 0      10 h (27 19:00 to 28 05:00)
//   Tue 29  28 21:00-29 07:00  10 h         | 09:00-11:00, 14:00-15:20      13 h 20     10 h (28 21:00 to 29 07:00)
//   Wed 30  29 20:00-30 06:00  10 h         | 09:00-10:30  1 h 30           11 h 30     10 h (today, so far)
//
// Sat 26 is partly logged: nothing from midnight to 6 AM, nor in its evening. So is Sun 27: nothing the evening before.
// Sleep per day, 7 days: full days Thu, Fri, Mon, Tue. Totals 780 + 720 + 840 + 800 = 3140 min, mean 785 = 13 h 5 min.
// Longest stretch, 7 days: full days Thu, Fri, Sun, Mon, Tue: 600 + 600 + 420 + 600 + 600 = 2820, mean 564 = 9 h 24 min.
//
// 30 days (Dec 1 to 30) adds: a nap on Dec 1 (the first day), Dec 10 00:00-06:00 and 18:00-24:00, and the evening of
// Dec 23. Their bars: Dec 10 6 h (no sleep the evening before), Dec 11 6 h (nothing after midnight), Dec 23 none.
// Sleep per day: still 4 full days, 13 h 5 min. Longest, full days 6: (2820 + 360) / 6 = 530 = 8 h 50 min.
import { expect } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { eid } from '../fixtures/export-builders';
import { fixClock, main, open, seedSleep } from './support';

/** New York standard time. */
export const est = (wall: string): number => Date.parse(`${wall.replace(' ', 'T')}:00-05:00`);
export const NOW = est('2026-12-30 12:00');

export const NAP_THU = eid(101);
export const NAP_FRI = eid(102);
export const NAP_MON = eid(104);

type Row = [id: string, type: 'nap' | 'night', start: string, end: string];
const night = (n: number, start: string, end: string): Row => [eid(n), 'night', `2026-12-${start}`, `2026-12-${end}`];
const nap = (id: string, day: number, from: string, to: string): Row => {
  const date = `2026-12-${String(day).padStart(2, '0')}`; // Date.parse needs two digits
  return [id, 'nap', `${date} ${from}`, `${date} ${to}`];
};

export const SLEEPS: Row[] = [
  nap(eid(100), 1, '13:00', '14:00'),
  night(10, '10 00:00', '10 06:00'),
  night(11, '10 18:00', '11 00:00'),
  night(23, '23 20:00', '24 06:00'),
  night(24, '24 20:00', '25 06:00'),
  night(25, '25 20:00', '26 00:00'),
  night(26, '27 00:00', '27 07:00'),
  night(27, '27 19:00', '28 05:00'),
  night(28, '28 21:00', '29 07:00'),
  night(29, '29 20:00', '30 06:00'),
  nap(NAP_THU, 24, '13:00', '16:00'),
  nap(NAP_FRI, 25, '13:00', '15:00'),
  nap(eid(103), 27, '12:00', '13:00'),
  nap(NAP_MON, 28, '12:00', '16:00'),
  nap(eid(105), 29, '09:00', '11:00'),
  nap(eid(106), 29, '14:00', '15:20'),
  nap(eid(107), 30, '09:00', '10:30'),
];

/** The 7 days as the screen says them: day, the line of the chosen day, the table cells, the longest stretch. */
export const WEEK = [
  { day: 'Thu, Dec 24', line: '13 h 0 min: night before 10 h 0 min, naps 3 h 0 min', cells: ['13 h 0 min', '10 h 0 min', '3 h 0 min'], longest: '10 h 0 min' },
  { day: 'Fri, Dec 25', line: '12 h 0 min: night before 10 h 0 min, naps 2 h 0 min', cells: ['12 h 0 min', '10 h 0 min', '2 h 0 min'], longest: '10 h 0 min' },
  { day: 'Sat, Dec 26', line: '4 h 0 min: night before 4 h 0 min, naps 0 min, partly logged', cells: ['4 h 0 min', '4 h 0 min', '0 min'], longest: 'no sleep ended' },
  { day: 'Sun, Dec 27', line: '8 h 0 min: night before 7 h 0 min, naps 1 h 0 min, partly logged', cells: ['8 h 0 min', '7 h 0 min', '1 h 0 min'], longest: '7 h 0 min' },
  { day: 'Mon, Dec 28', line: '14 h 0 min: night before 10 h 0 min, naps 4 h 0 min', cells: ['14 h 0 min', '10 h 0 min', '4 h 0 min'], longest: '10 h 0 min' },
  { day: 'Tue, Dec 29', line: '13 h 20 min: night before 10 h 0 min, naps 3 h 20 min', cells: ['13 h 20 min', '10 h 0 min', '3 h 20 min'], longest: '10 h 0 min' },
  { day: 'Wed, Dec 30', line: '11 h 30 min: night before 10 h 0 min, naps 1 h 30 min, so far', cells: ['11 h 30 min', '10 h 0 min', '1 h 30 min'], longest: '10 h 0 min' },
];
export const AVERAGE_7 = 'Average 13 h 5 min · 4 full days';

export async function seedAll(page: Page) {
  for (const [id, type, start, end] of SLEEPS) await seedSleep(page, { id, type, start: est(start), end: est(end) });
}

/** The app with the made-up sleeps in its store, on Home. The clock stands at NOW unless `running`. */
export async function seeded(page: Page, context: BrowserContext, baseURL: string | undefined, { running = false } = {}) {
  if (running) await context.clock.install({ time: new Date(NOW) });
  else await fixClock(context, NOW);
  await open(page, baseURL);
  await seedAll(page);
}

export const card = (page: Page, title: 'Sleep per day' | 'Longest stretch') =>
  main(page).locator('section').filter({ has: page.getByRole('heading', { name: title }) });
export const perDay = (page: Page) => card(page, 'Sleep per day');
export const chart = (page: Page, title: 'Sleep per day' | 'Longest stretch' = 'Sleep per day') =>
  card(page, title).getByRole('img', { name: new RegExp(`^${title}`) });
export const rows = (page: Page, title: 'Sleep per day' | 'Longest stretch' = 'Sleep per day') => card(page, title).locator('tbody tr');
/** Text that can be seen: the table repeats the day names while it is closed. */
export const seen = (page: Page, text: string) => perDay(page).getByText(text, { exact: true }).locator('visible=true');
export const rangeButton = (page: Page, days: 7 | 30) => main(page).getByRole('button', { name: `${days} days`, exact: true });
export const navLink = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });

export async function openStats(page: Page, baseURL: string | undefined, hash = '#/stats/sleep') {
  await open(page, baseURL, hash);
  await expect(chart(page)).toBeVisible();
}

/** The number of columns drawn solid in the night colour: the days that are in the average. */
export const solidNights = (page: Page) =>
  chart(page).evaluate((svg) => {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.color = 'var(--chart-night)';
    const night = getComputedStyle(probe).color;
    probe.remove();
    return [...svg.querySelectorAll('path')].filter((p) => getComputedStyle(p).fill === night).length;
  });
