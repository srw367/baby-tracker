import { test, expect, devices, type Page } from '@playwright/test';
import { btn, fixClock, goTo, HOUR, MIN, open, saveBtn, seedBottle, seedDiaper, seedSleep, setNow, sleepType, stopBtn, T, toast } from './support';

// #10 / #23 Home: time since last (F-05), today's totals (S-13), home-zone day (D-11).
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
//
// SELECTOR ASSUMPTIONS (the wireframe lists the cards, not the markup); adapt with the PM if needed:
//  - Home has <section aria-label="Time since last"> with one element per kind: [data-since="feed"], [data-since="sleep"],
//    [data-since="diaper"]. Each shows a label and a value. Value text: "<n> h <m> min ago" (hours part only when >= 1 h,
//    e.g. "10 min ago", "1 h 5 min ago"), "Running" text for a running sleep, and "None yet" when no entry of the kind.
//  - Home has <section aria-label="Today's totals"> with [data-stat="sleep"], [data-stat="feeds"], [data-stat="bottle"],
//    [data-stat="diapers"]. Values: sleep "<h> h <m> min" ("30 min" under an hour), feeds and diapers a bare count
//    inside the text, bottle "<n> oz" / "<n> ml" (at most 2 decimals, no trailing zeros).
//  - There is no element [data-stat="outside"] and no text "Time outside" on Home (Phase 3).
//  - A nap is started by Home > Sleep > Nap and stopped with the /^Stop/ button; a bottle is logged on #/log/feed/bottle
//    with "Amount (oz)", a milk button and Save; a diaper by Home > Diaper > Wet.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const since = (page: Page, k: 'feed' | 'sleep' | 'diaper') => page.locator(`section[aria-label="Time since last"] [data-since="${k}"]`);
const stat = (page: Page, k: 'sleep' | 'feeds' | 'bottle' | 'diapers') => page.locator(`section[aria-label="Today's totals"] [data-stat="${k}"]`);

test('F-05.7 fixture: bottle 65 min ago, diaper 10 min ago, sleep ended 30 min ago show 1 h 5 min, 10 min and 30 min', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBottle(page, { start: T - 65 * MIN });
  await seedDiaper(page, { start: T - 10 * MIN });
  await seedSleep(page, { start: T - 3 * HOUR, end: T - 30 * MIN, type: 'nap' });
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(since(page, 'feed')).toContainText(/1 h\s*5 min/);
  await expect(since(page, 'diaper')).toContainText(/10 min/);
  await expect(since(page, 'sleep')).toContainText(/30 min/);
});

test('F-05.8 nothing logged: each time-since card says None yet; a running sleep says Running, not a time ago', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  for (const k of ['feed', 'sleep', 'diaper'] as const) await expect(since(page, k)).toContainText(/none yet/i);
  await seedSleep(page, { start: T - HOUR }); // running night
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(since(page, 'sleep')).toContainText(/running/i);
  await expect(since(page, 'sleep')).not.toContainText(/ago/);
});

test('S-13.7 logging a diaper, a bottle and a nap updates the cards at once, without a reload, and they match the stored day', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await expect(stat(page, 'diapers')).toContainText('0');
  await expect(stat(page, 'feeds')).toContainText('0');
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true)); // lost on a reload

  await btn(page, 'Diaper').click();
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  await goTo(page, '#/');
  await expect(stat(page, 'diapers')).toContainText('1');

  await goTo(page, '#/log/feed/bottle');
  await page.getByRole('textbox', { name: /amount/i }).fill('4');
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  await goTo(page, '#/');
  await expect(stat(page, 'feeds')).toContainText('1');
  await expect(stat(page, 'bottle')).toContainText('4 oz');

  await btn(page, 'Sleep').click();
  await sleepType(page, 'Nap').click();
  await setNow(context, T + 30 * MIN);
  await stopBtn(page).click();
  await goTo(page, '#/');
  await expect(stat(page, 'sleep')).toContainText(/30 min/);
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
});

test('S-13.8 a second bottle adds to the card while Home stays open: 4 oz + 3 oz = 7 oz; the diaper card does not change', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBottle(page, { start: T - 2 * HOUR, oz: 4 });
  await seedDiaper(page, { start: T - 10 * MIN, type: 'both' });
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(stat(page, 'bottle')).toContainText('4 oz');
  await expect(stat(page, 'diapers')).toContainText('1');
  await goTo(page, '#/log/feed/bottle');
  await page.getByRole('textbox', { name: /amount/i }).fill('3');
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await goTo(page, '#/');
  await expect(stat(page, 'bottle')).toContainText('7 oz');
  await expect(stat(page, 'feeds')).toContainText('2');
  await expect(stat(page, 'diapers')).toContainText('1');
});

test('S-13.9 the time-outside card is absent in Phase 1; the four other cards are shown', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  for (const k of ['sleep', 'feeds', 'bottle', 'diapers'] as const) await expect(stat(page, k)).toBeVisible();
  await expect(page.locator('[data-stat="outside"]')).toHaveCount(0);
  await expect(page.getByText(/time outside/i)).toHaveCount(0);
});

test.describe('D-11.6 / #23 the phone is in Tokyo, the home zone is Eastern', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });
  // Now = 2027-01-16T04:30Z = 23:30 EST on 15 Jan = 13:30 JST on 16 Jan. The Eastern day is [01-15T05:00Z, 01-16T05:00Z).
  test('D-11.6 at 23:30 Eastern, today counts the Eastern day: a diaper at 01:00Z on the 16th counts, one at 04:00Z on the 15th (Eastern 14th) does not', async ({ page, context, baseURL }) => {
    const now = Date.parse('2027-01-16T04:30:00Z');
    await fixClock(context, now);
    await open(page, baseURL);
    await seedDiaper(page, { id: '44444444-4444-4444-8444-444444444441', start: Date.parse('2027-01-16T01:00:00Z') });
    await seedDiaper(page, { id: '44444444-4444-4444-8444-444444444442', start: Date.parse('2027-01-15T04:00:00Z') });
    await seedBottle(page, { start: Date.parse('2027-01-15T06:00:00Z'), oz: 5 }); // 01:00 EST on the 15th: in today
    await page.reload();
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    await expect(stat(page, 'diapers')).toContainText('1');
    await expect(stat(page, 'bottle')).toContainText('5 oz');
    // The Tokyo day would be [01-15T15:00Z, ...): it would show 0 diapers and 0 oz.
  });
});
