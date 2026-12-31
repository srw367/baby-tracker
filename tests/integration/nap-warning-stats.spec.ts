// #313 piece B4: the line on the Sleep tab (F-23.8, S-22; design whole-nights-and-nap-warning.md 5). Made-up sleeps.
// Now is Wed 30 December 2026 in New York; the 7 days are Thu 24 to Wed 30.
import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NOW, card, est, openStats, perDay, rangeButton } from './stats-support';
import { btn, fixClock, goTo, main, open, patchRaw, saveBtn, seedSleep, setNow, sleepType } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const ID = '00000000-0000-4000-8000-000000000921';
const ID2 = '00000000-0000-4000-8000-000000000922';
const ONE = (day: string) => `Logged as night, but looks like a nap: ${day}. It counts for the next morning. Open the day to change it.`;
const line = (page: Page) => perDay(page).getByText(/looks like a nap/);
const afternoon = (page: Page, id: string, day: string, clock = '13:00') =>
  seedSleep(page, { id, type: 'night', start: est(`${day} ${clock}`), end: est(`${day} ${clock}`) + 3_600_000 });

test('F-23.8 S-22 the Sleep tab names the start day, and the line goes after the change', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await afternoon(page, ID, '2026-12-28');
  await openStats(page, baseURL);
  await expect(line(page)).toHaveText(ONE('Mon, Dec 28'));
  await expect(card(page, 'Longest stretch').getByText(/looks like a nap/)).toHaveCount(0);
  await goTo(page, `#/log/sleep/${ID}`);
  await btn(page, 'Change to nap').click();
  await expect(sleepType(page, 'Nap')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500); // Save moved up to where the button was: not the same burst of taps (ADR 0050)
  await saveBtn(page).click();
  await expect(page.getByRole('status').filter({ hasText: 'Sleep updated' })).toBeVisible();
  await openStats(page, baseURL);
  await expect(line(page)).toHaveCount(0);
});

test('F-23.8 S-22 an entry that came from the other phone is named while the tab is open', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seedSleep(page, { id: ID2, type: 'night', start: est('2026-12-27 20:00'), end: est('2026-12-28 06:00') });
  await openStats(page, baseURL);
  await expect(line(page)).toHaveCount(0);
  await afternoon(page, ID, '2026-12-28');
  await patchRaw(page, ID, { createdBy: '00000000-0000-4000-8000-00000000aaaa', rev: 7, dirty: 0 });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // a raw write: make the page read again
  await expect(line(page)).toHaveText(ONE('Mon, Dec 28'));
});

test('F-23.8 two entries on one day name it once', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await afternoon(page, ID, '2026-12-28', '12:00');
  await afternoon(page, ID2, '2026-12-28', '15:00');
  await openStats(page, baseURL);
  await expect(line(page)).toHaveText(ONE('Mon, Dec 28'));
});

test('F-23.8 at the edges of the range: the day before it and, this evening, the last day are named', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await afternoon(page, ID, '2026-12-23'); // its bar is Thu 24, the first day
  await openStats(page, baseURL);
  await expect(line(page)).toHaveText(ONE('Wed, Dec 23'));
  await setNow(context, est('2026-12-30 18:00'));
  await afternoon(page, ID2, '2026-12-30'); // its bar is Thu 31, after the range
  await openStats(page, baseURL);
  await expect(line(page)).toHaveText(/: Wed, Dec 23; Wed, Dec 30\. They count for the next morning\. Open a day to change them\.$/);
  await expect(main(page).getByText(/looks like a nap/)).toHaveCount(1);
});

test('F-23.8 the line follows the range: 7 days and 30 days', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seedSleep(page, { id: ID2, type: 'night', start: est('2026-12-27 20:00'), end: est('2026-12-28 06:00') });
  await afternoon(page, ID, '2026-12-15');
  await openStats(page, baseURL);
  await expect(line(page)).toHaveCount(0);
  await rangeButton(page, 30).click();
  await expect(line(page)).toHaveText(ONE('Tue, Dec 15'));
});
