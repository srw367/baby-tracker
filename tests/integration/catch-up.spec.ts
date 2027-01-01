import { test, expect, devices, type Locator, type Page } from '@playwright/test';
import { HOUR, ID_SLEEP, NY, T, allEntries, darkScan, entryOf, fixClock, goTo, main, ofKind, open, seedDiaper, seedSleep, segsOf, toast, undoBtn } from './support';

// #87 part B / F-22 catch-up screen (docs/design/catch-up.md 10.4, ADR 0044): F-22.40 to F-22.49 and F-22.61.
// iPhone, WebKit, fixed clock, synthetic data only. Clock: T = 2027-01-16T03:00Z = 10:00 PM EST on Fri 15 Jan 2027. Yesterday = 14 Jan.
// Hand-calculated instants on 14 Jan EST (UTC-5): 6:10 PM = 23:10Z, 6:22 PM = 23:22Z, 6:25 PM = 23:25Z, 6:35 PM = 23:35Z,
// 6:40 PM = 23:40Z, 7:30 PM = 00:30Z 15 Jan, 6:10 AM 15 Jan = 11:10Z, 9:05 PM = 02:05Z 15 Jan.
//
// SELECTOR ASSUMPTIONS (the design gives behaviour and text, not markup; the sw-engineer adjusts the helpers below once if needed):
//  - Home has a button named "Catch up" (direct, no menu; #104).
//  - The screen: Cancel button, heading "Catch up", a group named "Day" with buttons "Today" and "Yesterday" (aria-pressed),
//    add chips named "+ Diaper", "+ Bottle", "+ Breast", "+ Sleep", and a button "Save all (N)" / "Save anyway (N)".
//  - Rows are the <li> elements of <main>; each row has input[inputmode="numeric"] boxes (Start first, End second for sleep and breast)
//    and one AM/PM toggle button per box (named exactly "AM" or "PM", aria-pressed), a remove button named /^(Remove|×)/,
//    and detail chips named "Wet", "Dirty", "Both", "Left", "Right", "Nap", "Night", "Breast milk", "Formula".
//  - The bottle amount is a textbox named /amount/i. A new row is expanded and its Start box is focused.
//  - The discard bar says "Discard these entries?" with buttons "Discard" and "Keep editing".
test.use({ ...devices['iPhone 13'], timezoneId: NY });

const CATCH_UP = '#/catch-up';
const rows = (page: Page) => main(page).getByRole('listitem');
const boxes = (row: Locator) => row.locator('input[inputmode="numeric"]');
const toggles = (row: Locator) => row.getByRole('button', { name: /^(AM|PM)$/ });
const saveAll = (page: Page) => main(page).getByRole('button', { name: /^Save (all|anyway) \(\d+\)$/ });
const dayBtn = (page: Page, name: 'Today' | 'Yesterday') => main(page).getByRole('group', { name: 'Day' }).getByRole('button', { name, exact: true });
const add = (page: Page, kind: 'Diaper' | 'Bottle' | 'Breast' | 'Sleep') => main(page).getByRole('button', { name: new RegExp(`^\\+\\s*${kind}$`) }).click();
const chip = (row: Locator, name: string) => row.getByRole('button', { name, exact: true });

/** Types digits key by key (the number pad does) and commits with blur, as leaving the box does. */
async function typeTime(box: Locator, digits: string) {
  await box.click();
  await box.fill('');
  await box.pressSequentially(digits);
  await box.blur();
}
async function openCatchUp(page: Page, context: Parameters<typeof fixClock>[0], baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL, CATCH_UP);
  await expect(page.getByRole('heading', { name: 'Catch up' })).toBeVisible();
}
const diaperRow = async (page: Page, i: number, time: string, type: string | null = 'Wet') => {
  await add(page, 'Diaper');
  const row = rows(page).nth(i);
  await typeTime(boxes(row).first(), time);
  if (type) await chip(row, type).click();
  return row;
};

test('F-22.40 Home Catch up button -> Catch up opens #/catch-up: Cancel, title, Today pressed, Save all (0) disabled, nav bar shown', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await page.getByRole('button', { name: 'Catch up', exact: true }).click();
  await expect(page).toHaveURL(/#\/catch-up$/);
  await expect(page.getByRole('heading', { name: 'Catch up' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await expect(dayBtn(page, 'Today')).toHaveAttribute('aria-pressed', 'true');
  await expect(dayBtn(page, 'Yesterday')).toHaveAttribute('aria-pressed', 'false');
  await expect(saveAll(page)).toHaveText('Save all (0)');
  await expect(saveAll(page)).toBeDisabled();
  await expect(main(page)).toContainText('Add what you missed with the buttons below.');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});

test('F-22.41 Yesterday: two breast sides, a wet diaper, a night sleep 730-610 and a bottle save as 4 entries; Undo toast; the timeline shows them', async ({ page, context, baseURL }) => {
  await openCatchUp(page, context, baseURL);
  await dayBtn(page, 'Yesterday').click();
  // added in start order, so row index = add order (sorting on commit then changes nothing)
  await add(page, 'Breast');
  let r = rows(page).nth(0);
  await typeTime(boxes(r).nth(0), '610');
  await typeTime(boxes(r).nth(1), '622');
  await chip(r, 'Left').click();
  await add(page, 'Breast');
  r = rows(page).nth(1);
  await typeTime(boxes(r).nth(0), '625');
  await typeTime(boxes(r).nth(1), '635');
  await chip(r, 'Right').click();
  await expect(rows(page).nth(1)).toContainText('same feed');
  await diaperRow(page, 2, '640');
  await add(page, 'Sleep');
  r = rows(page).nth(3);
  await typeTime(boxes(r).nth(0), '730'); // toggles stay on their PM default; the end toggle stays auto
  await typeTime(boxes(r).nth(1), '610');
  await chip(r, 'Night').click();
  await expect(rows(page).nth(3)).toContainText('(next day)');
  await add(page, 'Bottle');
  r = rows(page).nth(4);
  await typeTime(boxes(r).nth(0), '905');
  await r.getByRole('textbox', { name: /amount/i }).fill('4');
  await chip(r, 'Formula').click();
  await expect(rows(page)).toHaveCount(5);
  await expect(saveAll(page)).toHaveText('Save all (4)'); // the joined feed counts once
  await saveAll(page).click();
  await expect(toast(page)).toContainText('4 entries logged');
  await expect(undoBtn(page)).toBeVisible();
  await expect(page).toHaveURL(/#\/timeline\/2027-01-14$/);
  const live = (await allEntries(page)).filter((e) => e.deleted === 0);
  expect(live).toHaveLength(4);
  const feeds = await ofKind(page, 'feed');
  const breast = feeds.find((e) => (e.details as { method: string }).method === 'breast')!;
  expect(segsOf(breast).map((s) => [s.side, s.start, s.end])).toEqual([
    ['left', Date.parse('2027-01-14T23:10:00Z'), Date.parse('2027-01-14T23:22:00Z')],
    ['right', Date.parse('2027-01-14T23:25:00Z'), Date.parse('2027-01-14T23:35:00Z')],
  ]);
  expect(breast.startZone).toBe(NY);
  expect(feeds.find((e) => (e.details as { method: string }).method === 'bottle')).toMatchObject({ start: Date.parse('2027-01-15T02:05:00Z'), details: { milk: 'formula', amount: { value: 4, unit: 'oz' } } });
  expect((await ofKind(page, 'diaper'))[0]).toMatchObject({ start: Date.parse('2027-01-14T23:40:00Z'), details: { type: 'wet' } });
  expect((await ofKind(page, 'sleep'))[0]).toMatchObject({ start: Date.parse('2027-01-15T00:30:00Z'), end: Date.parse('2027-01-15T11:10:00Z'), details: { type: 'night' } });
  await expect(main(page)).toContainText(/Wet/);
  await expect(main(page)).toContainText(/L 12m/); // the timeline shows a finished feed as 'L 12m · R 10m'
  await expect(main(page)).toContainText(/R 10m/);
  await expect(main(page)).toContainText(/Night/);
});

test('F-22.42 the toast Undo removes all four entries; the Home tiles are as before', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const tiles = page.locator('[data-now]');
  const homeBefore = await tiles.allInnerTexts();
  await goTo(page, CATCH_UP);
  await expect(page.getByRole('heading', { name: 'Catch up' })).toBeVisible();
  await dayBtn(page, 'Yesterday').click();
  await diaperRow(page, 0, '600');
  await diaperRow(page, 1, '700', 'Dirty');
  await add(page, 'Bottle');
  const r = rows(page).nth(2);
  await typeTime(boxes(r).first(), '800');
  await r.getByRole('textbox', { name: /amount/i }).fill('3');
  await chip(r, 'Breast milk').click();
  await add(page, 'Sleep');
  const s = rows(page).nth(3);
  await typeTime(boxes(s).nth(0), '900');
  await typeTime(boxes(s).nth(1), '1000');
  await chip(s, 'Nap').click();
  await saveAll(page).click();
  await expect(toast(page)).toContainText('4 entries logged');
  await expect.poll(async () => (await allEntries(page)).filter((e) => e.deleted === 0).length).toBe(4);
  await undoBtn(page).click();
  await expect.poll(async () => (await allEntries(page)).filter((e) => e.deleted === 0).length).toBe(0);
  expect((await allEntries(page)).filter((e) => e.deleted === 1)).toHaveLength(4); // soft deletes, never removed (D-05)
  await goTo(page, '#/');
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect.poll(async () => tiles.allInnerTexts()).toEqual(homeBefore);
});

test('F-22.43 block: a box with 7:6x stops the save with the time message; fixing it shows the missing diaper type; fixing that saves', async ({ page, context, baseURL }) => {
  await openCatchUp(page, context, baseURL);
  await dayBtn(page, 'Yesterday').click();
  await diaperRow(page, 0, '640', null); // no type chosen
  await add(page, 'Diaper');
  await boxes(rows(page).nth(1)).first().click();
  await boxes(rows(page).nth(1)).first().pressSequentially('7:6x');
  await chip(rows(page).nth(1), 'Wet').click();
  await saveAll(page).click();
  await expect(main(page)).toContainText('Type a time like 7:45');
  await expect(main(page)).toContainText('Choose wet, dirty or both.'); // both row messages after the same single tap
  await expect(rows(page).first().locator(':focus')).toHaveCount(1); // focus goes to the first row with a problem (row 0, no type)
  expect(await ofKind(page, 'diaper')).toHaveLength(0);
  await expect(page).toHaveURL(/#\/catch-up$/);
  await typeTime(boxes(rows(page).nth(1)).first(), '745');
  await saveAll(page).click();
  await expect(main(page)).toContainText('Choose wet, dirty or both.');
  expect(await ofKind(page, 'diaper')).toHaveLength(0);
  await chip(rows(page).first(), 'Wet').click();
  await saveAll(page).click();
  await expect(toast(page)).toContainText('2 entries logged');
  expect(await ofKind(page, 'diaper')).toHaveLength(2);
});

test('F-22.44 warn: a diaper at 6:12 PM already exists, a row at 6:10 shows the warning and Save anyway; the second tap saves it', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { start: Date.parse('2027-01-14T23:12:00Z') }); // 6:12 PM EST 14 Jan
  await goTo(page, CATCH_UP);
  await expect(page.getByRole('heading', { name: 'Catch up' })).toBeVisible();
  await dayBtn(page, 'Yesterday').click();
  await diaperRow(page, 0, '610');
  await saveAll(page).click();
  await expect(main(page)).toContainText("There's already a diaper at 6:12 PM");
  await expect(saveAll(page)).toHaveText('Save anyway (1)');
  expect(await ofKind(page, 'diaper')).toHaveLength(1); // nothing written by the first tap
  await saveAll(page).click();
  await expect(toast(page)).toContainText('1 entry logged');
  expect(await ofKind(page, 'diaper')).toHaveLength(2);
});

test('F-22.45 x removes a row and N drops; Cancel with rows asks "Discard these entries?"; Keep editing keeps them; Discard goes Home and saves nothing', async ({ page, context, baseURL }) => {
  await openCatchUp(page, context, baseURL);
  await dayBtn(page, 'Yesterday').click();
  await diaperRow(page, 0, '600');
  await diaperRow(page, 1, '700');
  await expect(saveAll(page)).toHaveText('Save all (2)');
  await rows(page).nth(1).getByRole('button', { name: /^(Remove|×)/ }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(saveAll(page)).toHaveText('Save all (1)');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Discard these entries?')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(page).toHaveURL(/#\/catch-up$/);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.getByRole('button', { name: 'Discard', exact: true }).click();
  await expect(page).not.toHaveURL(/#\/catch-up/);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  expect((await allEntries(page)).length).toBe(0);
});

test('F-22.46 a running sleep timer started before stays running and unchanged after Save all and after Undo', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 3 * HOUR, type: 'night' });
  const before = await entryOf(page, ID_SLEEP);
  await goTo(page, CATCH_UP);
  await expect(page.getByRole('heading', { name: 'Catch up' })).toBeVisible();
  await dayBtn(page, 'Yesterday').click();
  await diaperRow(page, 0, '600');
  await diaperRow(page, 1, '700');
  await saveAll(page).click();
  await expect(toast(page)).toContainText('2 entries logged');
  expect(await entryOf(page, ID_SLEEP)).toEqual(before);
  await undoBtn(page).click();
  await expect.poll(async () => (await ofKind(page, 'diaper')).length).toBe(0);
  expect(await entryOf(page, ID_SLEEP)).toEqual(before);
  expect((await entryOf(page, ID_SLEEP)).running).toBe(1);
});

test('F-22.47 touch targets: + chips and Save all >= 60 px; time boxes, AM/PM toggles, chips, x and the Home Catch up button >= 44 px (N-01)', async ({ page, context, baseURL }) => {
  await openCatchUp(page, context, baseURL);
  const h = async (l: Locator) => (await l.boundingBox())!.height;
  for (const k of ['Diaper', 'Bottle', 'Breast', 'Sleep'] as const) expect(await h(main(page).getByRole('button', { name: new RegExp(`^\\+\\s*${k}$`) })), `+ ${k}`).toBeGreaterThanOrEqual(60);
  expect(await h(saveAll(page))).toBeGreaterThanOrEqual(60);
  await add(page, 'Sleep');
  const row = rows(page).first();
  for (const b of await boxes(row).all()) expect(await h(b), 'time box').toBeGreaterThanOrEqual(44);
  for (const t of await toggles(row).all()) expect(await h(t), 'AM/PM toggle').toBeGreaterThanOrEqual(44);
  for (const name of ['Nap', 'Night']) expect(await h(chip(row, name)), name).toBeGreaterThanOrEqual(44);
  expect(await h(row.getByRole('button', { name: /^(Remove|×)/ })), 'remove').toBeGreaterThanOrEqual(44);
  await goTo(page, '#/');
  const item = page.getByRole('button', { name: 'Catch up', exact: true });
  expect(await h(item)).toBeGreaterThanOrEqual(44);
});

test.describe('F-22.48 / D-11 a phone in Chicago, home zone Eastern', () => {
  test.use({ timezoneId: 'America/Chicago' });
  test('F-22.48 the zone note shows; a saved row is stored in Chicago and the timeline shows its local time (CST)', async ({ page, context, baseURL }) => {
    await openCatchUp(page, context, baseURL); // 9:00 PM CST Fri 15 Jan; Yesterday = 14 Jan
    await expect(main(page)).toContainText(/Times are this phone's time/);
    await dayBtn(page, 'Yesterday').click();
    await diaperRow(page, 0, '1130'); // 11:30 PM CST 14 Jan = 05:30Z 15 Jan = 12:30 AM EST 15 Jan, the next Eastern day
    await saveAll(page).click();
    await expect(toast(page)).toContainText('1 entry logged');
    const [e] = await ofKind(page, 'diaper');
    expect(e).toMatchObject({ start: Date.parse('2027-01-15T05:30:00Z'), startZone: 'America/Chicago' });
    await expect(page).toHaveURL(/#\/timeline\/2027-01-15$/); // the Eastern day of the first row
    const li = main(page).getByRole('listitem').filter({ hasText: /Wet/ });
    await expect(li).toContainText(/12:30\s*AM/);
    await expect(li).toContainText(/11:30\s*PM/);
    await expect(li).toContainText(/CST/);
  });
});

test('F-22.49 offline: the screen opens and saves with the network blocked (P-01)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await context.setOffline(true);
  await goTo(page, CATCH_UP);
  await expect(page.getByRole('heading', { name: 'Catch up' })).toBeVisible();
  await dayBtn(page, 'Yesterday').click();
  await diaperRow(page, 0, '600');
  await saveAll(page).click();
  await expect(toast(page)).toContainText('1 entry logged');
  expect(await ofKind(page, 'diaper')).toHaveLength(1);
});

test('F-22.61 time box: numeric keypad; typing 1230 then tapping the toggle flips AM/PM at once; a 7:30 PM sleep ending 610 shows (next day) and an AM end toggle; end toggle to PM gives the long-time warning', async ({ page, context, baseURL }) => {
  await openCatchUp(page, context, baseURL);
  await add(page, 'Diaper');
  const d = rows(page).first();
  await expect(boxes(d).first()).toHaveAttribute('inputmode', 'numeric');
  await typeTime(boxes(d).first(), '1230'); // Today at 10 PM: the default half is PM (12:30 PM, noon, is past)
  await expect(toggles(d).first()).toHaveText('PM');
  await expect(boxes(d).first()).toHaveValue('12:30');
  await toggles(d).first().click();
  await expect(toggles(d).first()).toHaveText('AM'); // 12:30 AM, midnight: re-resolved by the tap, no blur needed
  await expect(toggles(d).first()).toHaveAttribute('aria-pressed', 'true');
  await d.getByRole('button', { name: /^(Remove|×)/ }).click();
  await dayBtn(page, 'Yesterday').click();
  await add(page, 'Sleep');
  const s = rows(page).first();
  await typeTime(boxes(s).nth(0), '730');
  await typeTime(boxes(s).nth(1), '610');
  await chip(s, 'Nap').click();
  await expect(s).toContainText('(next day)');
  await expect(toggles(s).nth(1)).toHaveText('AM');
  await toggles(s).nth(1).click(); // the end toggle is now explicit PM: 6:10 PM the next day, 22 h 40 min
  await expect(toggles(s).nth(1)).toHaveText('PM');
  await saveAll(page).click();
  await expect(main(page)).toContainText("That's a long time");
  await expect(saveAll(page)).toHaveText('Save anyway (1)');
  expect(await ofKind(page, 'sleep')).toHaveLength(0);
});

test('F-22.62 an added but untouched row leaves the screen with no discard question (decision 266)', async ({ page, context, baseURL }) => {
  await openCatchUp(page, context, baseURL);
  await add(page, 'Diaper');
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByText('Discard these entries?')).toBeHidden();
  await expect(page).not.toHaveURL(/#\/catch-up/);
  expect((await allEntries(page)).length).toBe(0);
});

test.describe('F-22.63 dark mode scan (N-02.3 luminance checks) of the catch-up screen', () => {
  test.use({ colorScheme: 'dark' });
  test('F-22.63 the catch-up screen with rows passes the dark luminance checks', async ({ page, context, baseURL }) => {
    await openCatchUp(page, context, baseURL);
    await diaperRow(page, 0, '600');
    await add(page, 'Sleep');
    await darkScan(page);
  });
});

test('F-22.67 Home shows a direct "Catch up" button; one tap opens #/catch-up; no ⋯ menu (#104)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await expect(page.getByRole('button', { name: /^More/ })).toHaveCount(0);
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  const btn = page.getByRole('button', { name: 'Catch up', exact: true });
  await expect(btn).toBeVisible();
  const box = (await btn.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeLessThan(72);
  await btn.click();
  await expect(page).toHaveURL(/#\/catch-up$/);
});

for (const font of ['', '26px']) {
  test(`N-02 F-22.47 at 320 px${font ? ' with 26 px text' : ''} the five rating buttons of a row are inside it and at least 44 px (#316)`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await openCatchUp(page, context, baseURL);
    await add(page, 'Sleep');
    const row = rows(page).first();
    await chip(row, 'Night').click();
    await page.evaluate((f) => (document.documentElement.style.fontSize = document.body.style.fontSize = f), font);
    const group = row.getByRole('group', { name: 'Put-down rating' });
    if (!(await group.isVisible())) await row.getByRole('button', { name: /^Rate put-down/ }).click();
    const outer = (await group.boundingBox())!;
    const tops = await group.getByRole('button').evaluateAll((all) => new Set(all.map((b) => Math.round(b.getBoundingClientRect().top))).size);
    expect(tops, 'one row').toBe(1);
    for (const b of await group.getByRole('button').all()) {
      const r = (await b.boundingBox())!;
      expect(r.width).toBeGreaterThanOrEqual(44);
      expect(r.height).toBeGreaterThanOrEqual(44);
      expect(r.x).toBeGreaterThanOrEqual(outer.x);
      expect(r.x + r.width).toBeLessThanOrEqual(outer.x + outer.width + 0.5);
    }
    await expect(group.getByRole('button')).toHaveCount(5);
  });
}
