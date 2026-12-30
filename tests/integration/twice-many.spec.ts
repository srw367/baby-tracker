import { test, expect, devices } from '@playwright/test';
import { main, open, toast } from './transfer-support';
import { MIN, T0, counter, diaper, keepBoth, liveIds, pairsNow, start, tap, btn } from './twice-support';

// D-12 many pairs (docs/design/same-event.md 8, D-12.9, D-12.M2): 200 questions among two years of entries. The limit
// of section 8 is 2 s; it is a target for a phone, so a desktop WebKit has to be inside it. WebKit, iPhone profile.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const LIMIT_MS = 2000;
const STEP = 70 * MIN; // no two of the single entries look alike
const SINGLES = 14_800;
const PAIRS = 200;
// One diaper each 70 minutes (about two years) and a twin of the other phone 2 minutes after every 74th: 200 pairs,
// about 3.6 days apart. The newest pair is number 0, at T0; pair i is 86.3 h older than pair i-1.
const rows = () => [
  ...Array.from({ length: SINGLES }, (_, i) => diaper(i + 1, 'me', T0 - i * STEP)),
  ...Array.from({ length: PAIRS }, (_, i) => diaper(100_000 + i, 'other', T0 - i * 74 * STEP + 2 * MIN)),
];

test('D-12.9 N-10 200 pairs: the first question and each next one show within 2 s, and the place in the list is kept', async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await start(page, context, baseURL, rows(), '#/settings');
  let from = Date.now();
  await page.evaluate(() => (location.hash = '#/twice'));
  await expect(counter(page, '1 of 200')).toBeVisible({ timeout: 15_000 });
  expect(Date.now() - from, 'first question').toBeLessThan(LIMIT_MS);
  await expect(main(page)).toContainText('2:20 AM');

  await keepBoth(page).click({ trial: true });
  from = Date.now();
  await keepBoth(page).click();
  await expect(counter(page, '2 of 200')).toBeVisible({ timeout: 15_000 });
  expect(Date.now() - from, 'next question').toBeLessThan(LIMIT_MS);
  // The next newest pair: 86 h 20 min before 2:20 AM on 15 Jan is 12:00 PM on 11 Jan.
  await expect(main(page)).toContainText('12:00 PM');
  await expect(main(page)).toContainText('Jan 11');

  await tap(page, btn(page, /^Keep only 1/));
  await expect(counter(page, '3 of 200')).toBeVisible({ timeout: 15_000 });
  await expect(toast(page)).toContainText('1 entry removed.');
  expect(Object.keys(await pairsNow(page))).toHaveLength(2);
  expect(await liveIds(page)).toHaveLength(SINGLES + PAIRS - 1);
});

test('D-12.9 S-13 Home opens within 2 s with two years of entries, and then counts the recent pairs', async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await start(page, context, baseURL, rows(), '#/settings');
  const from = Date.now();
  await open(page, baseURL, '#/');
  // Pair 0 is today and pair 1 is 3.6 days old: both are inside 7 days; pair 2 is 7.9 days old.
  await expect(main(page).getByRole('button', { name: /^2 events may be logged twice/ })).toBeVisible({ timeout: 15_000 });
  expect(Date.now() - from).toBeLessThan(LIMIT_MS);
});

test('D-12.9 after the screen is closed Home counts every open question', async ({ page, context, baseURL }) => {
  test.setTimeout(120_000);
  await start(page, context, baseURL, rows(), '#/twice');
  await expect(counter(page, '1 of 200')).toBeVisible({ timeout: 15_000 });
  await keepBoth(page).click();
  await expect(counter(page, '2 of 200')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => (location.hash = '#/'));
  await expect(main(page).getByRole('button', { name: /^199 (events may be logged twice|events to check)/ })).toBeVisible({ timeout: 15_000 });
});
