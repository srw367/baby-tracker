import { devices, expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  HOUR, MIN, NY, SAVE_FAILED, T, backBtn, boxOf, btn, darkScan, fixClock, getAll, goTo, group, main, ofKind,
  open, openComment, saveBtn, seedSolids, setNow, setTime, toast, undoBtn, type Stored,
  aimedTap } from './support';
import { hold } from './second-tab-support';

// #323 "Save and add another food" (F-18; docs/design/solids.md 17, ADR 0089, docs/wireframes/solids-another-food-dark.html).
// Made-up data, fixed clock: T = 10:00 PM EST on 15 Jan 2027.
//
// SELECTOR ASSUMPTIONS: button "Save and add another food" (exact); the next form has a heading "Another food" and a line
// whose whole text is "Saved: Avocado[, Applesauce]" that takes focus; the Time, Location and solids fields are as on #33.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const AGAIN = 'Save and add another food';
const againBtn = (page: Page) => btn(page, AGAIN);
const heading = (page: Page, name: 'Solids' | 'Another food') => page.getByRole('heading', { name, exact: true });
const savedLine = (page: Page, foods: string) => main(page).getByText(`Saved: ${foods}`, { exact: true });
const anySavedLine = (page: Page) => main(page).getByText(/^Saved: /);
const foodBox = (page: Page) => main(page).getByRole('textbox', { name: /food/i });
const volumeBox = (page: Page) => main(page).getByRole('textbox', { name: /amount/i });
const pick = (page: Page, g: RegExp | string, name: string) => group(page, g).getByRole('button', { name, exact: true });
const chips = (page: Page) => group(page, /recent foods/i).getByRole('button');
/**
 * In the order these tests save them, by name: the store keeps no order of saving (ids are random, localSeq counts the
 * writes of one row, and with a fixed clock createdAt can be equal).
 */
type Row = Stored & { createdAt: number };
const SAVE_ORDER = ['Avocado', 'Applesauce', 'Pear'];
const place = (e: Stored) => SAVE_ORDER.indexOf((e.details as { food: string }).food);
const solidsOf = async (page: Page) => ((await ofKind(page, 'solids')) as Row[]).sort((a, b) => place(a) - place(b));
type Details = { food: string; liking: number; reaction: string; amount: { value: number; unit: string }; mixedWith: string | null };
const dOf = (e: Stored) => e.details as unknown as Details;
const foodsOf = async (page: Page) => (await solidsOf(page)).map((e) => dOf(e).food);

async function fill(page: Page, food: string) {
  await foodBox(page).fill(food);
  await pick(page, /like/i, '4').click();
  await pick(page, /eat/i, '3').click();
}
async function start(page: Page, context: BrowserContext, baseURL: string | undefined, t = T) {
  await fixClock(context, t);
  await open(page, baseURL);
  await goTo(page, '#/log/solids');
  await expect(heading(page, 'Solids')).toBeVisible();
}
/** Saves the filled form with "Save and add another food" and waits for the next form. */
async function addAnother(page: Page, saved: string) {
  await aimedTap(againBtn(page));
  await expect(heading(page, 'Another food')).toBeVisible();
  await expect(savedLine(page, saved)).toBeVisible();
}
/** What a new form holds besides time and place: nothing. */
async function expectEmpty(page: Page) {
  await expect(foodBox(page)).toHaveValue('');
  for (const g of [/like/i, /eat/i, /mixed with/i]) await expect(group(page, g).locator('[aria-pressed="true"]:visible').filter({ hasNotText: /^(1–5|oz|ml)$/ })).toHaveCount(0);
  await expect(pick(page, 'Reaction', 'None')).toHaveAttribute('aria-pressed', 'true');
  await expect(main(page).getByRole('textbox', { name: /comment/i })).toHaveCount(0);
}

test('F-18.47 N-01 N-02 a new entry has the button under Save: not filled, as wide, 60 px tall, 8 to 12 px apart', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  const save = await boxOf(saveBtn(page), 'Save');
  const again = await boxOf(againBtn(page), AGAIN);
  expect(again.height).toBeGreaterThanOrEqual(60);
  expect(Math.abs(again.width - save.width)).toBeLessThanOrEqual(1);
  expect(again.y - (save.y + save.height)).toBeGreaterThanOrEqual(8);
  expect(again.y - (save.y + save.height)).toBeLessThanOrEqual(12);
  await expect(againBtn(page)).not.toHaveClass(/btn-primary/);
  await expect(saveBtn(page)).toHaveClass(/btn-primary/);
});

test('F-18.47 the edit screen has Save and no "Save and add another food"', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await fill(page, 'Avocado');
  await aimedTap(saveBtn(page));
  await expect(toast(page)).toContainText('Solids logged');
  const [e] = await solidsOf(page);
  await goTo(page, `#/log/solids/${e!.id}`);
  await expect(foodBox(page)).toHaveValue('Avocado');
  await expect(saveBtn(page)).toBeVisible();
  await expect(againBtn(page)).toHaveCount(0);
});

test('F-18.47 N-02 at 320 px with large text, in dark mode: the words wrap, nothing scrolls sideways', async ({ page, context, baseURL }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 320, height: 700 });
  await start(page, context, baseURL);
  await page.evaluate(() => (document.documentElement.style.fontSize = document.body.style.fontSize = '24px'));
  await fill(page, 'Avocado');
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  const b = await boxOf(againBtn(page), AGAIN);
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(320);
  expect(b.height).toBeGreaterThanOrEqual(60);
  expect(await againBtn(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await fits()).toBe(true);
  await addAnother(page, 'Avocado');
  expect(await fits()).toBe(true);
  await darkScan(page);
});

test('F-18.48 F-06 after "Now", both foods store one start, though the second is saved 5 minutes later', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  await expect(group(page, 'Time')).toContainText('Today 10:00 PM');
  await setNow(context, T + 5 * MIN);
  await fill(page, 'Applesauce');
  await aimedTap(saveBtn(page));
  await expect(toast(page)).toContainText('Solids logged · Applesauce');
  const [a, b] = await solidsOf(page);
  expect([a!.start, b!.start]).toEqual([T, T]);
  expect([a!.startZone, b!.startZone]).toEqual([NY, NY]);
  expect([a!.createdAt, b!.createdAt]).toEqual([T, T + 5 * MIN]);
});

test('F-18.48 F-06 F-16 F-19 time and a just-typed place are carried, "until I clear it" is off, the rest is empty', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await group(page, 'Time').getByRole('button', { name: /^[-−]15 min/ }).click();
  await group(page, 'Location').getByRole('button', { name: /New$/ }).click();
  await main(page).getByRole('textbox', { name: 'New place' }).fill('Test park');
  await group(page, 'Location').getByRole('button', { name: 'Use', exact: true }).click();
  await fill(page, 'Avocado');
  await pick(page, 'Reaction', 'S').click();
  await pick(page, /mixed with/i, 'Formula').click();
  await (await openComment(page)).fill('Made a mess');
  await addAnother(page, 'Avocado');

  await expect(group(page, 'Time')).toContainText('Today 9:45 PM');
  await expect(group(page, 'Time')).toContainText('15 min ago');
  await expect(pick(page, 'Location', 'Test park')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('checkbox', { name: /until I clear it/i })).not.toBeChecked();
  await expectEmpty(page);

  await fill(page, 'Applesauce');
  await aimedTap(saveBtn(page));
  await expect(toast(page)).toContainText('Solids logged · Applesauce');
  const [a, b] = await solidsOf(page);
  expect([a!.start, b!.start]).toEqual([T - 15 * MIN, T - 15 * MIN]);
  expect(b!.location).toEqual(a!.location);
  expect(b!.location.name).toBe('Test park');
  expect(b!.comment).toBe('');
  expect(dOf(b!)).toEqual({ food: 'Applesauce', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: null });
});

test('F-18.48 the amount type is kept and its value is not; a third food follows the last one saved', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await foodBox(page).fill('Avocado');
  await pick(page, /like/i, '4').click();
  await btn(page, 'oz').click();
  await volumeBox(page).fill('1.5');
  await addAnother(page, 'Avocado');
  await expect(btn(page, 'oz')).toHaveAttribute('aria-pressed', 'true');
  await expect(volumeBox(page)).toHaveValue('');

  await group(page, 'Time').getByRole('button', { name: /^[-−]30 min/ }).click(); // a change on the second food carries on
  await foodBox(page).fill('Applesauce');
  await pick(page, /like/i, '2').click();
  await btn(page, '1–5').click();
  await pick(page, /eat/i, '5').click();
  await addAnother(page, 'Avocado, Applesauce');
  await expect(btn(page, '1–5')).toHaveAttribute('aria-pressed', 'true');
  await expectEmpty(page);

  await fill(page, 'Pear');
  await addAnother(page, 'Avocado, Applesauce, Pear');
  const all = await solidsOf(page);
  expect(all.map((e) => e.start)).toEqual([T, T - 30 * MIN, T - 30 * MIN]);
});

test('F-18.49 the next form is titled "Another food", its line stands above Time and has the focus, and the meal is not offered as a recent food', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSolids(page, { start: T - 5 * HOUR, food: 'avocado' });
  await seedSolids(page, { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', start: T - 6 * HOUR, food: 'Oatmeal' });
  await goTo(page, '#/log/solids');
  await expect(chips(page)).toHaveText(['avocado', 'Oatmeal']);
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  await expect(heading(page, 'Solids')).toHaveCount(0);
  await expect(savedLine(page, 'Avocado')).toBeFocused();
  const line = await boxOf(savedLine(page, 'Avocado'), 'Saved line');
  expect(line.y).toBeLessThan((await boxOf(group(page, 'Time'), 'Time')).y);
  await expect(chips(page)).toHaveText(['Oatmeal']);
  await fill(page, 'Applesauce');
  await addAnother(page, 'Avocado, Applesauce');
  await expect(chips(page)).toHaveText(['Oatmeal']);
});

test('F-18.50 N-03 Back on an untouched next form asks nothing and goes Home', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  await backBtn(page).click();
  await expect(page.getByRole('button', { name: 'Solids', exact: true })).toBeVisible();
  await expect(page.getByText('Discard this entry?')).toHaveCount(0);
  expect(await foodsOf(page)).toEqual(['Avocado']);
  await goTo(page, '#/log/solids'); // the meal is not handed over a second time
  await expect(heading(page, 'Solids')).toBeVisible();
  await expect(anySavedLine(page)).toHaveCount(0);
});

test('F-18.50 N-03 typed text on the next form asks; Discard drops only that food', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  await foodBox(page).fill('Applesauce');
  await backBtn(page).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('button', { name: 'Solids', exact: true })).toBeVisible();
  expect(await foodsOf(page)).toEqual(['Avocado']);
});

test('F-18.51 N-09 the toast has Undo and no Edit; Undo deletes the food, the line and title go, typed values and time stay', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await group(page, 'Time').getByRole('button', { name: /^[-−]15 min/ }).click();
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  await expect(toast(page)).toContainText('Solids logged · Avocado · 9:45 PM');
  await expect(toast(page).getByRole('button', { name: 'Edit' })).toHaveCount(0);
  await foodBox(page).fill('Applesauce');
  await undoBtn(page).click();
  await expect(toast(page)).toContainText('Undone.');
  await expect(heading(page, 'Solids')).toBeVisible();
  await expect(anySavedLine(page)).toHaveCount(0);
  await expect(foodBox(page)).toHaveValue('Applesauce');
  await expect(group(page, 'Time')).toContainText('Today 9:45 PM');
  const all = (await getAll<Stored>(page, 'entries')).filter((e) => e.kind === 'solids');
  expect(all.map((e) => e.deleted)).toEqual([1]); // soft delete
});

test('F-18.51 N-09 Undo of the second food leaves the first in the line', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  await fill(page, 'Applesauce');
  await addAnother(page, 'Avocado, Applesauce');
  await undoBtn(page).click();
  await expect(savedLine(page, 'Avocado')).toBeVisible();
  await expect(heading(page, 'Another food')).toBeVisible();
  expect(await foodsOf(page)).toEqual(['Avocado']);
});

test('F-18.52 a refused save writes nothing and opens no next form; both buttons stay usable', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await againBtn(page).click();
  // The message is under its field and repeated by the buttons.
  for (const text of ['Enter the food.', 'Choose how much baby liked it.', 'Enter the amount.']) await expect(main(page).getByText(text).first()).toBeVisible();
  await expect(heading(page, 'Solids')).toBeVisible();
  await expect(anySavedLine(page)).toHaveCount(0);
  await expect(againBtn(page)).toBeEnabled();
  await expect(saveBtn(page)).toBeEnabled();
  expect(await solidsOf(page)).toHaveLength(0);
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
});

test('F-18.52 a failed write keeps the form as typed; the same button then saves once', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await fill(page, 'Avocado');
  // A new entry is written with `add`; failNextEntryWrites refuses `put` only.
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['add']>) {
      IDBObjectStore.prototype.add = add; // once
      throw new DOMException('injected write failure', 'DataError');
    };
  });
  await againBtn(page).click();
  await expect(main(page).getByRole('alert').filter({ hasText: SAVE_FAILED })).toBeVisible();
  await expect(heading(page, 'Solids')).toBeVisible();
  await expect(foodBox(page)).toHaveValue('Avocado');
  await expect(saveBtn(page)).toBeEnabled();
  await expect(againBtn(page)).toBeEnabled();
  expect(await solidsOf(page)).toHaveLength(0);
  await addAnother(page, 'Avocado');
  expect(await foodsOf(page)).toEqual(['Avocado']);
});

test('F-18.53 two quick taps during the write save one food, and a third tap picks nothing on the next form', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await fill(page, 'Avocado');
  await againBtn(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = await boxOf(againBtn(page), AGAIN);
  const tap = () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  const held = await hold(page, ['entries'], 'readwrite');
  await tap();
  await expect(saveBtn(page)).toBeDisabled();
  await expect(againBtn(page)).toBeDisabled();
  await tap();
  await held.release();
  await expect(savedLine(page, 'Avocado')).toBeVisible();
  await tap(); // the rest of the burst, on whatever is now under the finger
  await expectEmpty(page);
  await expect(heading(page, 'Another food')).toBeVisible();
  expect(await foodsOf(page)).toEqual(['Avocado']);
});

test('F-18.54 midnight: a food of 11:40 PM saved at 12:10 AM stays yesterday for the second food', async ({ page, context, baseURL }) => {
  const at = Date.parse('2027-01-16T05:10:00Z'); // 12:10 AM EST on 16 Jan
  await start(page, context, baseURL, at);
  await setTime(page, 'Time', '2027-01-15T23:40');
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  await expect(group(page, 'Time')).toContainText('Yesterday 11:40 PM');
  await setNow(context, at + HOUR);
  await fill(page, 'Applesauce');
  await aimedTap(saveBtn(page));
  await expect(toast(page)).toContainText('Solids logged · Applesauce');
  expect((await solidsOf(page)).map((e) => e.start)).toEqual([at - 30 * MIN, at - 30 * MIN]);
});

test('F-18.54 D-10 a zone change before the second Save: the same instant, with the zone of the phone at that save', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  await page.evaluate(() => {
    const real = Intl.DateTimeFormat.prototype.resolvedOptions;
    Intl.DateTimeFormat.prototype.resolvedOptions = function () {
      return { ...real.call(this), timeZone: 'America/Los_Angeles' };
    };
  });
  await fill(page, 'Applesauce');
  await aimedTap(saveBtn(page));
  await expect(toast(page)).toContainText('Solids logged · Applesauce');
  const [a, b] = await solidsOf(page);
  expect([a!.start, b!.start]).toEqual([T, T]);
  expect([a!.startZone, b!.startZone]).toEqual([NY, 'America/Los_Angeles']);
});

test('F-18.54 a reload opens a plain form: the food is stored, no line, the time is now', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await group(page, 'Time').getByRole('button', { name: /^[-−]15 min/ }).click();
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  await page.reload();
  await expect(heading(page, 'Solids')).toBeVisible();
  await expect(anySavedLine(page)).toHaveCount(0);
  await expectEmpty(page);
  await fill(page, 'Applesauce');
  await aimedTap(saveBtn(page));
  await expect(toast(page)).toContainText('Solids logged · Applesauce');
  expect((await solidsOf(page)).map((e) => e.start)).toEqual([T - 15 * MIN, T]);
});

test('F-18.56 a form left while its write is still running hands nothing to a later Solids form', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await group(page, 'Time').getByRole('button', { name: /^[-−]15 min/ }).click();
  await fill(page, 'Avocado');
  const held = await hold(page, ['entries'], 'readwrite');
  await aimedTap(againBtn(page));
  await expect(againBtn(page)).toBeDisabled();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Timeline' }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(againBtn(page)).toHaveCount(0); // the form is gone while the write is still held
  await held.release();
  await expect(toast(page)).toContainText('Solids logged · Avocado');
  await goTo(page, '#/log/solids'); // same page: what is held in memory is still there
  await expect(heading(page, 'Solids')).toBeVisible();
  await expect(anySavedLine(page)).toHaveCount(0);
  await expect(group(page, 'Time')).toContainText('Now · 10:00 PM');
  expect(await foodsOf(page)).toEqual(['Avocado']);
});

test('F-18.47 a second tap on "Save and add another food" does not take the focus from "Saved: ..." (#316)', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await fill(page, 'Avocado');
  await addAnother(page, 'Avocado');
  const food = (await foodBox(page).boundingBox())!;
  await fill(page, 'Applesauce');
  // Scrolled so that the button is where the next form has its Food field.
  const y = food.y + food.height / 2;
  await againBtn(page).evaluate((el, y) => {
    document.body.style.paddingBottom = '1000px';
    const r = el.getBoundingClientRect();
    window.scrollBy(0, r.top + r.height / 2 - y);
  }, y);
  const at = (await againBtn(page).boundingBox())!;
  const x = at.x + at.width / 2;
  await page.touchscreen.tap(x, at.y + at.height / 2);
  await page.waitForTimeout(150);
  await expect(heading(page, 'Another food')).toBeVisible();
  const under = await page.evaluate(([x, y]) => (document.elementFromPoint(x!, y!) as HTMLElement).tagName, [x, at.y + at.height / 2]);
  expect(under, 'the second tap lands on the Food field').toBe('INPUT');
  await page.touchscreen.tap(x, at.y + at.height / 2);
  await expect(foodBox(page)).not.toBeFocused();
  await expect(savedLine(page, 'Avocado, Applesauce')).toBeFocused();
  // A tap meant for the field, later, works as ever.
  await page.waitForTimeout(900);
  await page.touchscreen.tap(x, at.y + at.height / 2);
  await expect(foodBox(page)).toBeFocused();
});
