import { test, expect, devices, type Page } from '@playwright/test';
import { HOUR, MIN, NY, T, btn, changeBtn, entryOf, entryPutLog, fixClock, goTo, group, main, ofKind, open, saveBtn, seedBreast, seedSleep, startEntryPutLog, toast } from './support';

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
  await expect(page.getByRole('alert').filter({ hasText: 'Type a time like 7:45' })).toBeVisible();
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

// ---- #87 Amendment 1 (verifier FAIL): apply on change, day follows the last chip. Always key by key.
const typeKeys = async (page: Page, g: string, text: string) => {
  const box = typedBox(page, g);
  await box.click();
  await box.pressSequentially(text);
};
const RUN_SLEEP = '88888888-8888-4888-8888-888888888888';
const RUN_FEED = '77777777-7777-4777-8777-777777777777';
const START_3H = T - 3 * HOUR; // 7:00 PM EST, running
const TEN_THIRTY_AM = Date.parse('2027-01-15T15:30:00Z'); // 10:30 AM EST; 10:30 PM (22:30) is past now + 5 min, so the AM default

for (const kind of ['sleep', 'feed'] as const) {
  test(`F-02.10 / D-04 running ${kind}: typing 1030 key by key writes nothing until blur/Enter, then exactly one start`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    const id = kind === 'sleep' ? RUN_SLEEP : RUN_FEED;
    if (kind === 'sleep') await seedSleep(page, { id, start: START_3H, type: 'night', rating: 3 });
    else await seedBreast(page, { id, start: START_3H });
    await goTo(page, `#/log/${kind}/${id}`);
    await changeBtn(page).click();
    await startEntryPutLog(page);
    const box = typedBox(page, 'Started');
    await box.click();
    for (const ch of '1030') {
      await box.pressSequentially(ch);
      expect((await entryPutLog(page)).length, `no write after typing "${ch}"`).toBe(0);
      expect((await entryOf(page, id)).start).toBe(START_3H);
    }
    if (kind === 'sleep') await box.blur();
    else await box.press('Enter');
    await expect.poll(async () => (await entryOf(page, id)).start).toBe(TEN_THIRTY_AM);
    expect(await entryPutLog(page)).toHaveLength(1);
  });

  test(`F-02.10 / D-04 running ${kind}: typing 1, clearing the box and blurring keeps the stored start and shows the error`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    const id = kind === 'sleep' ? RUN_SLEEP : RUN_FEED;
    if (kind === 'sleep') await seedSleep(page, { id, start: START_3H, type: 'night', rating: 3 });
    else await seedBreast(page, { id, start: START_3H });
    await goTo(page, `#/log/${kind}/${id}`);
    await changeBtn(page).click();
    await startEntryPutLog(page);
    const box = typedBox(page, 'Started');
    await box.click();
    await box.pressSequentially('1');
    await box.press('Backspace');
    await box.blur();
    await expect(group(page, 'Started')).toContainText('Type a time like 7:45');
    expect((await entryOf(page, id)).start).toBe(START_3H);
    expect(await entryPutLog(page)).toHaveLength(0);
  });
}

test('F-06.33 Edit of a stopped sleep from 4 days ago: tap -10m (today), type 9:30 key by key, blur -> today in the result line and the saved Start', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const ID = '66666666-6666-4666-8666-666666666666';
  await seedSleep(page, { id: ID, start: Date.parse('2027-01-11T01:00:00Z'), end: Date.parse('2027-01-11T03:00:00Z'), type: 'nap' }); // 8-10 PM EST 10 Jan
  await goTo(page, `#/log/sleep/${ID}`);
  await expect(page.getByText('Edit sleep')).toBeVisible();
  await group(page, 'Start').getByRole('button', { name: /^[-−]10 min/ }).click();
  await group(page, 'End').getByRole('button', { name: /^Now|^[-−]5 min/ }).first().click(); // keep End after Start (24 h limit)
  await typeKeys(page, 'Start', '9:30');
  await typedBox(page, 'Start').blur();
  await expect(group(page, 'Start').locator('.field-hint')).toContainText(/9:30\s*PM/);
  await expect(group(page, 'Start').locator('.field-hint')).not.toContainText(/Jan|10/);
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Sleep updated');
  const [e] = await ofKind(page, 'sleep');
  expect(e!.start).toBe(Date.parse('2027-01-16T02:30:00Z')); // 9:30 PM EST on 15 Jan (today), not 10 Jan
});

test('F-06.34 a new entry: tap Yesterday, type 9:30 key by key (no AM/PM tap) -> yesterday, PM by default', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/diaper');
  await timeGroup(page).getByRole('button', { name: 'Yesterday', exact: true }).click();
  await typeKeys(page, 'Time', '9:30');
  await typedBox(page, 'Time').blur();
  await expect(timeGroup(page)).toContainText(/Yesterday\s+9:30\s*PM/);
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await ofKind(page, 'diaper'))[0]!.start).toBe(Date.parse('2027-01-15T02:30:00Z')); // 9:30 PM EST 14 Jan
});

test('F-06.35 a new entry: Today with the AM/PM default, typed key by key: 9:30 -> 9:30 PM today; 1130 -> 11:30 AM today', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/diaper');
  await timeGroup(page).getByRole('button', { name: 'Today', exact: true }).click();
  await typeKeys(page, 'Time', '930');
  await typedBox(page, 'Time').blur();
  await expect(timeGroup(page)).toContainText(/9:30\s*PM/);
  await typedBox(page, 'Time').fill('');
  await typeKeys(page, 'Time', '1130'); // 11:30 PM is after now + 5 min, so AM
  await typedBox(page, 'Time').blur();
  await expect(timeGroup(page)).toContainText(/11:30\s*AM/);
  await btn(page, 'Dirty').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await ofKind(page, 'diaper'))[0]!.start).toBe(Date.parse('2027-01-15T16:30:00Z'));
});

test('F-06.36 a typed 7 after an invalid entry resolves on the current day (7:00 PM today), not years ahead', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/diaper');
  await typeKeys(page, 'Time', '7:60');
  await typedBox(page, 'Time').blur();
  await expect(timeGroup(page)).toContainText('Type a time like 7:45');
  await typedBox(page, 'Time').fill('');
  await typeKeys(page, 'Time', '7');
  await typedBox(page, 'Time').blur();
  await expect(timeGroup(page)).not.toContainText('Type a time like 7:45');
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await ofKind(page, 'diaper'))[0]!.start).toBe(Date.parse('2027-01-16T00:00:00Z')); // 7:00 PM EST 15 Jan
});

test('F-06.37 Edit of a stopped sleep: typing "9:" in End, blur, Save stores nothing, shows the error and focuses the box', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const ID = '66666666-6666-4666-8666-666666666666';
  const start = Date.parse('2027-01-16T01:00:00Z');
  const end = Date.parse('2027-01-16T02:45:00Z');
  await seedSleep(page, { id: ID, start, end, type: 'nap' });
  await goTo(page, `#/log/sleep/${ID}`);
  await typeKeys(page, 'End', '9:');
  await typedBox(page, 'End').blur();
  await saveBtn(page).click();
  await expect(group(page, 'End')).toContainText('Type a time like 7:45');
  await expect(typedBox(page, 'End')).toBeFocused();
  await expect(page.getByText('Edit sleep')).toBeVisible();
  expect(await ofKind(page, 'sleep')).toMatchObject([{ start, end }]);
});

test('F-06.38 Past sleep form: unreadable text in Start refuses Save, nothing is stored, the error shows', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await btn(page, /^Past sleep/).click();
  await typeKeys(page, 'Start', '7:60');
  await typedBox(page, 'Start').blur();
  await btn(page, 'Nap').click();
  await saveBtn(page).click();
  await expect(group(page, 'Start')).toContainText('Type a time like 7:45');
  await expect(typedBox(page, 'Start')).toBeFocused();
  expect(await ofKind(page, 'sleep')).toHaveLength(0);
});

// ---- #91: every Save/Stop refuses while a typed time box is invalid (ADR 0043 amendment 1). Fixed clock: now 10:00 PM EST, start 7:00 PM.
// Fixing the text to "930" resolves to 9:30 PM today (later not-future choice) = 2027-01-16T02:30:00Z.
const NINE_THIRTY_PM = Date.parse('2027-01-16T02:30:00Z');
for (const kind of ['sleep', 'feed'] as const) {
  test(`F-06.39 running ${kind} screen: an invalid Ended box refuses Stop, nothing is written, the error shows; fixed, Stop saves`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    const id = kind === 'sleep' ? RUN_SLEEP : RUN_FEED;
    if (kind === 'sleep') await seedSleep(page, { id, start: START_3H, type: 'night', rating: 3 });
    else await seedBreast(page, { id, start: START_3H });
    await goTo(page, `#/log/${kind}/${id}`);
    await typeKeys(page, 'Ended', '7:60');
    await main(page).getByRole('button', { name: /^Stop/ }).click();
    await expect(group(page, 'Ended')).toContainText('Type a time like 7:45');
    const e = await entryOf(page, id);
    expect(e.running).toBe(1);
    expect(e.end ?? null).toBeNull();
    await typedBox(page, 'Ended').fill('930');
    await main(page).getByRole('button', { name: /^Stop/ }).click();
    await expect.poll(async () => (await entryOf(page, id)).running).toBe(0);
    expect((await entryOf(page, id)).end).toBe(NINE_THIRTY_PM);
  });
}

test('F-06.40 Past feed form: an invalid Time box refuses Save, nothing is stored, the error shows; fixed, Save stores it', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/past');
  await typeKeys(page, 'Time', '7:60');
  const row1 = main(page).getByRole('group', { name: 'Side 1' });
  await row1.getByRole('button', { name: 'Left', exact: true }).click();
  await row1.getByRole('textbox', { name: /minutes/i }).fill('10');
  await saveBtn(page).click();
  await expect(timeGroup(page)).toContainText('Type a time like 7:45');
  expect(await ofKind(page, 'feed')).toHaveLength(0);
  await typedBox(page, 'Time').fill('800'); // 8:00 PM EST = 01:00Z, ends 8:10 PM
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  expect(await ofKind(page, 'feed')).toMatchObject([{ start: Date.parse('2027-01-16T01:00:00Z'), end: Date.parse('2027-01-16T01:10:00Z') }]);
});

test('F-06.41 new diaper form: an invalid Time box refuses Wet, nothing is stored, the error shows; fixed, the next tap logs', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/diaper');
  await typeKeys(page, 'Time', '7:60'); // no blur: the tap itself must refuse
  await btn(page, 'Wet').click();
  await expect(timeGroup(page)).toContainText('Type a time like 7:45');
  expect(await ofKind(page, 'diaper')).toHaveLength(0);
  await typedBox(page, 'Time').fill('930');
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await ofKind(page, 'diaper'))[0]!.start).toBe(NINE_THIRTY_PM);
});
