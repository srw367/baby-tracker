// Made-up sleeps for the Stats screen specs (#288, S-01.12 to S-01.16), with their hand calculation. Not a spec file.
// Now is Wed 30 December 2026, 12:00 in New York (EST). The 7 days are Thu 24 to Wed 30.
//
// A day is in the average when a sleep is logged between 00:00 and 06:00 and between 18:00 and 24:00 (ADR 0080).
//
//   day     night before 12 h | night after 12 h | naps                     total    longest that ended that day
//   Thu 24  00:00-06:00  6 h  | 20:00-24:00 4 h  | 13:00-16:00  3 h         13 h 0   10 h (23 20:00 to 24 06:00)
//   Fri 25  00:00-06:00  6 h  | 20:00-24:00 4 h  | 13:00-15:00  2 h         12 h 0   10 h (24 20:00 to 25 06:00)
//   Sat 26  nothing                                                         gap      none
//   Sun 27  00:00-07:00  7 h  | 19:00-24:00 5 h  | 12:00-13:00  1 h         13 h 0    7 h
//   Mon 28  00:00-05:00  5 h  | 21:00-24:00 3 h  | 12:00-16:00  4 h         12 h 0   10 h (27 19:00 to 28 05:00)
//   Tue 29  00:00-07:00  7 h  | 20:00-24:00 4 h  | 09:00-11:00, 14:00-15:20 14 h 20  10 h (28 21:00 to 29 07:00)
//   Wed 30  00:00-06:00  6 h  | to come          | 09:00-10:30  1 h 30       7 h 30  10 h (today, so far)
//
// The night of Fri 25 ends at 00:00 on Sat 26 (4 h), so nothing touches Saturday. Its stretch belongs to Friday.
// 7 days: full days Thu, Fri, Sun, Mon, Tue. Totals 780 + 720 + 780 + 720 + 860 = 3860 min, mean 772 = 12 h 52 min.
// Longest: 600 + 600 + 420 + 600 + 600 = 2820 min, mean 564 = 9 h 24 min.
//
// 30 days (Dec 1 to 30) adds: a nap on Dec 1 (the first day), Dec 10 00:00-06:00 and 18:00-24:00 (a full day of
// 12 h, longest 6 h), and the evening of Dec 23 (partly logged). Full days 6: (3860 + 720) / 6 = 763.3 = 12 h 43 min;
// longest (2820 + 360) / 6 = 530 = 8 h 50 min.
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
  { day: 'Thu, Dec 24', line: '13 h 0 min: night 10 h 0 min, nap 3 h 0 min', cells: ['13 h 0 min', '10 h 0 min', '3 h 0 min'], longest: '10 h 0 min' },
  { day: 'Fri, Dec 25', line: '12 h 0 min: night 10 h 0 min, nap 2 h 0 min', cells: ['12 h 0 min', '10 h 0 min', '2 h 0 min'], longest: '10 h 0 min' },
  { day: 'Sat, Dec 26', line: 'nothing logged', cells: ['nothing logged', 'nothing logged', 'nothing logged'], longest: 'nothing logged' },
  { day: 'Sun, Dec 27', line: '13 h 0 min: night 12 h 0 min, nap 1 h 0 min', cells: ['13 h 0 min', '12 h 0 min', '1 h 0 min'], longest: '7 h 0 min' },
  { day: 'Mon, Dec 28', line: '12 h 0 min: night 8 h 0 min, nap 4 h 0 min', cells: ['12 h 0 min', '8 h 0 min', '4 h 0 min'], longest: '10 h 0 min' },
  { day: 'Tue, Dec 29', line: '14 h 20 min: night 11 h 0 min, nap 3 h 20 min', cells: ['14 h 20 min', '11 h 0 min', '3 h 20 min'], longest: '10 h 0 min' },
  { day: 'Wed, Dec 30', line: '7 h 30 min: night 6 h 0 min, nap 1 h 30 min, so far', cells: ['7 h 30 min', '6 h 0 min', '1 h 30 min'], longest: '10 h 0 min' },
];
export const AVERAGE_7 = 'Average 12 h 52 min · 5 full days';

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

export async function openStats(page: Page, baseURL: string | undefined, hash = '#/stats') {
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
