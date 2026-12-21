import { test, expect, devices, type Page } from '@playwright/test';
import { MIN, NY, T, btn, fixClock, group, main, ofKind, open, saveBtn, seedSleep, toast, goTo } from './support';

// #87 (part A) / #73 typed time entry in the shared time field (ADR 0043): F-06.28 to F-06.31. iPhone, WebKit, fixed clock.
//
// SELECTOR ASSUMPTIONS (ADR 0043 gives behaviour, not markup):
//  - The diaper chooser's time field is the group "Time"; the edit sleep screen's End field is the group "End".
//  - Day chips are buttons named exactly "Today", "Yesterday" and "Other day…"; the date picker is input[type="date"] in the group.
//  - The typed time is input[inputmode="numeric"] in the group; AM/PM are buttons named exactly "AM" and "PM".
//  - The -10 min chip reads /^[-−]10 min/ like the others; the error text is "Type a time like 7:45".
// Clock: T = 2027-01-16T03:00Z = 10:00 PM EST on Fri 15 Jan 2027. Yesterday = 14 Jan. 7:45 PM EST 14 Jan = 00:45Z 15 Jan.
test.use({ ...devices['iPhone 13'], timezoneId: NY });

const timeGroup = (page: Page) => group(page, 'Time');
const typedBox = (page: Page, g: string) => group(page, g).locator('input[inputmode="numeric"]');

test('F-06.28 Yesterday + type 745 + PM logs a diaper at 7:45 PM yesterday; the Timeline for yesterday shows 7:45 PM', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/diaper');
  await timeGroup(page).getByRole('button', { name: 'Yesterday', exact: true }).click();
  await typedBox(page, 'Time').fill('745');
  await timeGroup(page).getByRole('button', { name: 'PM', exact: true }).click();
  await expect(timeGroup(page)).toContainText(/Yesterday\s+7:45\s*PM/); // the resolved result line
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  const [e] = await ofKind(page, 'diaper');
  expect(e!.start).toBe(Date.parse('2027-01-15T00:45:00Z'));
  expect(e!.startZone).toBe(NY);
  await goTo(page, '#/timeline/2027-01-14');
  await expect(main(page).locator('li', { hasText: /Wet/ })).toContainText(/7:45\s*PM/);
});

test('F-06.29 the -10 min chip exists and stores start = the tap time - 10 min', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/diaper');
  await expect(timeGroup(page).getByRole('button', { name: /^[-−]10 min/ })).toHaveCount(1);
  await timeGroup(page).getByRole('button', { name: /^[-−]10 min/ }).click();
  await btn(page, 'Dirty').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await ofKind(page, 'diaper'))[0]!.start).toBe(T - 10 * MIN);
});

test('F-06.30 typed text that is not a time shows "Type a time like 7:45" and Save stores nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/diaper');
  await typedBox(page, 'Time').fill('7:60');
  await btn(page, 'Wet').click();
  await expect(page.getByText('Type a time like 7:45')).toBeVisible();
  expect(await ofKind(page, 'diaper')).toHaveLength(0);
  expect(new URL(page.url()).hash).toBe('#/log/diaper');
  // fixing the text lets the next tap save: 9:30 PM today (PM is the later not-future choice) = 21:30 EST = 02:30Z 16 Jan
  await typedBox(page, 'Time').fill('930');
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await ofKind(page, 'diaper'))[0]!.start).toBe(Date.parse('2027-01-16T02:30:00Z'));
});

test('F-06.31 "Other day…" is a date-only picker (max today) and a typed time logs on that date', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/diaper');
  await expect(timeGroup(page).getByRole('button', { name: 'Other day…', exact: true })).toHaveCount(1);
  await expect(timeGroup(page).locator('input[type="datetime-local"]')).toHaveCount(0); // the wheel is gone
  await timeGroup(page).getByRole('button', { name: 'Other day…', exact: true }).click();
  const date = timeGroup(page).locator('input[type="date"]');
  await expect(date).toHaveAttribute('max', '2027-01-15');
  await date.fill('2027-01-10');
  await typedBox(page, 'Time').fill('9:15');
  await timeGroup(page).getByRole('button', { name: 'AM', exact: true }).click();
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  // 9:15 AM EST on 10 Jan = 14:15Z
  expect((await ofKind(page, 'diaper'))[0]!.start).toBe(Date.parse('2027-01-10T14:15:00Z'));
});

test('F-06.32 the Edit screen End field of a stopped sleep accepts a typed time and saves it in the entry zone', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const ID = '66666666-6666-4666-8666-666666666666';
  const start = Date.parse('2027-01-16T01:00:00Z'); // 8:00 PM EST 15 Jan
  await seedSleep(page, { id: ID, start, end: Date.parse('2027-01-16T02:45:00Z'), type: 'nap' }); // ended 9:45 PM
  await goTo(page, `#/log/sleep/${ID}`);
  await expect(page.getByText('Edit sleep')).toBeVisible();
  await typedBox(page, 'End').fill('830'); // Today (15 Jan), 8:30 PM is the later not-future choice
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Sleep updated');
  const [e] = await ofKind(page, 'sleep');
  expect(e).toMatchObject({ start, end: Date.parse('2027-01-16T01:30:00Z'), endZone: NY, running: 0 });
});
