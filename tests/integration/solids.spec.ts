import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { test, expect, devices, type Locator, type Page } from '@playwright/test';
import {
  CHIP_15, COULDNT_LOAD, HOUR, MIN, NY, T, allEntries, backBtn, boxOf, btn, darkScan, entryOf, expectNewToast, fixClock, getAll, goTo, group, main, ofKind,
  open, openComment, putRaw, saveBtn, seedDiaper, toast, type Stored,
} from './support';

// #33 log solids (F-01 solids part, F-18; docs/design/solids.md 6, 13). WebKit, iPhone profile, `vite preview` of the production build.
// Synthetic data only. Stored data is read and seeded with the raw IndexedDB API (no test hooks in the app).
//
// SELECTOR ASSUMPTIONS (solids.md gives wording, not markup); the sw-engineer should match them or tell the PM:
//  - Home: button "Solids" (exact) -> #/log/solids; Edit screen title "Edit solids"; toasts "Solids logged · <food> · h:mm" and "Solids updated".
//  - Food: textbox named /food/i. Recent-food chips: buttons in a group named /recent foods/i, each with a <bdi>; pressed = aria-pressed.
//  - Liking: group named /like/i (question "How much did baby like it?"), buttons "1".."5".
//  - Amount: group named /eat/i (question "How much did baby eat?") with buttons "1".."5"; type toggle = buttons "1–5" and "oz" (or "ml")
//    in the same screen; the volume box is a textbox named /amount/i.
//  - Reaction: group named "Reaction" with buttons "None", "S", "M", "L" (aria-pressed). Mixed with: group named /mixed with/i with
//    buttons "Nothing", "Formula", "Breast milk", "Other" (aria-pressed). Time: group "Time" with the same offset chips as the other forms.
//  - Errors read exactly: "Enter the food.", "Choose how much baby liked it.", "Enter the amount.".
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const likingBtn = (page: Page, n: number) => group(page, /like/i).getByRole('button', { name: String(n), exact: true });
const scaleBtn = (page: Page, n: number) => group(page, /eat/i).getByRole('button', { name: String(n), exact: true });
const reactionBtn = (page: Page, name: string) => group(page, 'Reaction').getByRole('button', { name, exact: true });
const mixedBtn = (page: Page, name: string) => group(page, /mixed with/i).getByRole('button', { name, exact: true });
const foodBox = (page: Page) => main(page).getByRole('textbox', { name: /food/i });
const volumeBox = (page: Page) => main(page).getByRole('textbox', { name: /amount/i });
const chips = (page: Page) => group(page, /recent foods/i).getByRole('button');
const solidsOf = (page: Page) => ofKind(page, 'solids');
type SolidsDetails = { food: string; liking: number | null; reaction: string; amount: { value: number; unit: string } | null; mixedWith: string | null };
const dOf = (e: Stored) => e.details as unknown as SolidsDetails;

/** Fills the three required fields (food, liking, scale amount) of an open solids form. */
async function fillRequired(page: Page, food = 'Banana', liking = 4, scale = 3) {
  await foodBox(page).fill(food);
  await likingBtn(page, liking).click();
  await scaleBtn(page, scale).click();
}
async function seedSolidsRaw(page: Page, id: string, details: unknown, over: Record<string, unknown> = {}) {
  const meta = (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((x) => x.key === 'deviceId');
  await putRaw(page, 'entries', {
    id, kind: 'solids', schemaVersion: SCHEMA_VERSION, createdBy: meta!.value, createdAt: T - HOUR, updatedAt: T - HOUR, rev: null, deleted: 0,
    start: T - HOUR, startZone: NY, end: null, endZone: null, running: 0, location: { placeId: 'home', name: 'Home' }, comment: '',
    details, dirty: 1, localSeq: 1, ...over,
  });
}
const ID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const ID_B = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';

test('F-18.20 Home shows a Solids button at least 72 px tall; it opens #/log/solids with Time on top and Location and Comment below the solids fields', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const b = await boxOf(page.getByRole('button', { name: 'Solids', exact: true }), 'Solids button');
  expect(b.height).toBeGreaterThanOrEqual(72);
  await page.getByRole('button', { name: 'Solids', exact: true }).click();
  expect(new URL(page.url()).hash).toBe('#/log/solids');
  const time = await boxOf(group(page, 'Time'), 'Time');
  const food = await boxOf(foodBox(page), 'Food');
  const mixed = await boxOf(group(page, /mixed with/i), 'Mixed with');
  const comment = await boxOf(page.getByRole('button', { name: 'Add a comment' }), 'Add a comment');
  expect(time.y).toBeLessThan(food.y);
  expect(comment.y).toBeGreaterThan(mixed.y);
});

test('F-18.21 each reaction None, S, M, L stores none, s, m, l; all other fields as entered', async ({ page, context, baseURL }) => {
  await fixClock(context);
  const pairs: Array<[string, string]> = [['None', 'none'], ['S', 's'], ['M', 'm'], ['L', 'l']];
  for (const [i, [label]] of pairs.entries()) {
    await open(page, baseURL, '#/log/solids');
    await fillRequired(page, `Food ${i}`, 2, 5);
    await reactionBtn(page, label).click();
    await saveBtn(page).click();
    await expect(toast(page)).toContainText('Solids logged');
  }
  const stored = (await solidsOf(page)).sort((a, b) => dOf(a).food.localeCompare(dOf(b).food));
  expect(stored.map((e) => dOf(e).reaction)).toEqual(pairs.map((p) => p[1]));
  for (const [i, e] of stored.entries()) expect(dOf(e)).toMatchObject({ food: `Food ${i}`, liking: 2, amount: { value: 5, unit: 'scale' }, mixedWith: null });
});

test('F-18.22 None is pressed when the form opens; saving without touching Reaction stores "none"', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await expect(reactionBtn(page, 'None')).toHaveAttribute('aria-pressed', 'true');
  await fillRequired(page);
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect(dOf((await solidsOf(page))[0]!).reaction).toBe('none');
});

test('F-18.23 scale 3 and oz 1.5 store as entered; typing 2 oz then choosing 4 on the scale stores only the scale', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page, 'Pear', 3, 3);
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  await open(page, baseURL, '#/log/solids');
  await foodBox(page).fill('Peas');
  await likingBtn(page, 5).click();
  await btn(page, 'oz').click();
  await volumeBox(page).fill('1.5');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  await open(page, baseURL, '#/log/solids');
  await foodBox(page).fill('Rice');
  await likingBtn(page, 1).click();
  await btn(page, 'oz').click();
  await volumeBox(page).fill('2');
  await btn(page, '1–5').click();
  await scaleBtn(page, 4).click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  const by = Object.fromEntries((await solidsOf(page)).map((e) => [dOf(e).food, dOf(e).amount]));
  expect(by).toEqual({ Pear: { value: 3, unit: 'scale' }, Peas: { value: 1.5, unit: 'oz' }, Rice: { value: 4, unit: 'scale' } });
});

test('F-18.23 with the metric setting (deviceMeta units, raw) the volume is ml and 30 ml stores { value: 30, unit: ml }', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'deviceMeta', { key: 'units', value: 'metric' });
  await open(page, baseURL, '#/log/solids');
  await foodBox(page).fill('Oats');
  await likingBtn(page, 3).click();
  await btn(page, 'ml').click();
  await volumeBox(page).fill('30');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect(dOf((await solidsOf(page))[0]!).amount).toEqual({ value: 30, unit: 'ml' });
});

test('F-18.24a mixed-with Nothing saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page, 'Food');
  await mixedBtn(page, 'Nothing').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect((await solidsOf(page)).map((e) => dOf(e).mixedWith)).toEqual(['nothing']);
});

test('F-18.24b mixed-with Formula saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page, 'Food');
  await mixedBtn(page, 'Formula').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect((await solidsOf(page)).map((e) => dOf(e).mixedWith)).toEqual(['formula']);
});

test('F-18.24c mixed-with Breast milk saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page, 'Food');
  await mixedBtn(page, 'Breast milk').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect((await solidsOf(page)).map((e) => dOf(e).mixedWith)).toEqual(['breast_milk']);
});

test('F-18.24d mixed-with Other saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page, 'Food');
  await mixedBtn(page, 'Other').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect((await solidsOf(page)).map((e) => dOf(e).mixedWith)).toEqual(['other']);
});

test('F-18.24e mixed-with untouched stores null', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page, 'Food');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect((await solidsOf(page)).map((e) => dOf(e).mixedWith)).toEqual([null]);
});

test('F-18.24f tapping the selected mixed-with chip again clears it and stores null', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page, 'Food');
  await mixedBtn(page, 'Formula').click();
  await expect(mixedBtn(page, 'Formula')).toHaveAttribute('aria-pressed', 'true');
  await mixedBtn(page, 'Formula').click();
  await expect(mixedBtn(page, 'Formula')).toHaveAttribute('aria-pressed', 'false');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect((await solidsOf(page)).map((e) => dOf(e).mixedWith)).toEqual([null]);
});

test('F-18.25 Save with no food, liking or amount shows the three messages, focuses Food, writes nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await saveBtn(page).click();
  for (const m of ['Enter the food.', 'Choose how much baby liked it.', 'Enter the amount.']) await expect(main(page).getByText(m)).toBeVisible();
  await expect(foodBox(page)).toBeFocused();
  expect(await solidsOf(page)).toHaveLength(0);
});

test('F-18.26 after logging Banana then Oatmeal the chips are Oatmeal, Banana; tapping Banana fills the input and marks it pressed; Save stores Banana', async ({ page, context, baseURL }) => {
  await fixClock(context);
  for (const [food, mins] of [['Banana', 30], ['Oatmeal', 15]] as const) {
    await open(page, baseURL, '#/log/solids');
    await fillRequired(page, food);
    await group(page, 'Time').getByRole('button', { name: new RegExp(`^[-−]${mins} min`) }).click();
    await saveBtn(page).click();
    await expect(toast(page)).toContainText('Solids logged');
  }
  await open(page, baseURL, '#/log/solids');
  await expect(chips(page)).toHaveText(['Oatmeal', 'Banana']);
  await chips(page).nth(1).click();
  await expect(foodBox(page)).toHaveValue('Banana');
  await expect(chips(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
  await likingBtn(page, 2).click();
  await scaleBtn(page, 1).click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect((await solidsOf(page)).filter((e) => dOf(e).food === 'Banana')).toHaveLength(2);
});

// F-18.35 (#72): the recent-food chips show at most 8 foods AND at most 2 rows; chips that would wrap to a 3rd row are hidden (oldest first).
const LONG_FOODS = Array.from({ length: 8 }, (_, i) => `Roasted butternut squash mash ${i + 1}`); // index 0 = newest
const MEDIUM_FOODS = Array.from({ length: 8 }, (_, i) => `Pear ${i + 1}`); // short, equal-length names; index 0 = newest
async function seedLongFoods(page: Page, baseURL: string | undefined, foods: string[] = LONG_FOODS) {
  await open(page, baseURL);
  for (let i = 0; i < foods.length; i++) {
    await seedSolidsRaw(page, `aaaaaaaa-aaaa-4aaa-8aaa-bbbbbbbbbb0${i}`, { food: foods[i], liking: 3, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: null }, { start: T - (i + 1) * HOUR, createdAt: T - (i + 1) * HOUR, updatedAt: T - (i + 1) * HOUR, localSeq: i + 1 });
  }
  await goTo(page, '#/log/solids');
  await expect(group(page, /recent foods/i)).toBeVisible();
}
/** Visible chips' texts and the number of distinct rows (offsetTop values) they sit on. */
async function chipRows(page: Page) {
  return group(page, /recent foods/i).evaluate((g) => {
    const vis = [...g.querySelectorAll('button')].filter((b) => (b as HTMLElement).offsetParent !== null && !b.hidden);
    return { texts: vis.map((b) => b.textContent!.trim()), rows: new Set(vis.map((b) => (b as HTMLElement).offsetTop)).size };
  });
}

test('F-18.35 recent-food chips stop at 2 rows: long food names that would wrap to a 3rd row are not shown, newest kept', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seedLongFoods(page, baseURL);
  const { texts, rows } = await chipRows(page);
  expect(rows).toBeLessThanOrEqual(2);
  expect(texts.length).toBeGreaterThanOrEqual(1);
  expect(texts.length).toBeLessThan(8); // 8 of these names cannot fit in 2 rows at 393 px
  expect(texts).toEqual(LONG_FOODS.slice(0, texts.length)); // the newest N, in order; the oldest dropped
  await expect(chips(page)).toHaveCount(texts.length); // hidden chips are skipped by the accessibility tree
});

test('F-18.35 the chip rows are re-measured on resize: a narrower viewport shows fewer chips, a wider one more, never more than 8 or 2 rows', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seedLongFoods(page, baseURL, MEDIUM_FOODS);
  const base = await chipRows(page);
  expect(base.texts.length, 'precondition: the base viewport shows more than 2 chips (names are short enough)').toBeGreaterThan(2);
  // Font-independent narrow width: the container just fits the widest visible chip, so every row holds exactly one chip.
  const m = await group(page, /recent foods/i).evaluate((g) => ({
    container: g.clientWidth,
    widest: Math.max(...[...g.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.getBoundingClientRect().width)),
  }));
  const vw = page.viewportSize()!.width;
  const narrowVw = Math.ceil(vw - m.container + m.widest + 1);
  expect(narrowVw).toBeLessThan(vw);
  await page.setViewportSize({ width: narrowVw, height: 700 });
  await expect.poll(async () => (await chipRows(page)).texts.length).toBe(2);
  const narrow = await chipRows(page);
  expect(narrow.rows).toBe(2);
  expect(narrow.texts).toEqual(MEDIUM_FOODS.slice(0, 2));
  await page.setViewportSize({ width: 900, height: 700 });
  await expect.poll(async () => (await chipRows(page)).texts.length).toBeGreaterThan(narrow.texts.length);
  const wide = await chipRows(page);
  expect(wide.rows).toBeLessThanOrEqual(2);
  expect(wide.texts.length).toBeLessThanOrEqual(8);
  expect(wide.texts).toEqual(MEDIUM_FOODS.slice(0, wide.texts.length));
});

// #98: the trim after a font swap, a re-render, a rotation; pressed state and tap-to-fill around hidden chips.
/** Widens every chip to a full row without changing the container width (as a font swap would reflow them). */
const widenChips = (page: Page) =>
  group(page, /recent foods/i).evaluate((g) => g.querySelectorAll('button').forEach((b) => ((b as HTMLElement).style.minWidth = '100%')));
/** A stand-in for document.fonts that stays "loading" until finishFonts. */
const holdFonts = (page: Page) =>
  page.addInitScript(() => {
    const fonts = { status: 'loading', ready: Promise.resolve() as Promise<unknown> };
    fonts.ready = new Promise<void>((resolve) => {
      (window as unknown as { finishFonts: () => void }).finishFonts = () => {
        fonts.status = 'loaded';
        resolve();
      };
    });
    Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
  });
const finishFonts = (page: Page) =>
  page.evaluate(async () => {
    (window as unknown as { finishFonts: () => void }).finishFonts();
    await document.fonts.ready;
  });
const pointer = (target: Locator, type: string) => target.dispatchEvent(type, { bubbles: true, pointerId: 1, isPrimary: true, pointerType: 'touch' });

test('F-18.35 the chips are trimmed again when fonts that were still loading are ready', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await holdFonts(page);
  await seedLongFoods(page, baseURL, MEDIUM_FOODS);
  await expect.poll(async () => (await chipRows(page)).texts.length).toBeGreaterThan(2);
  await widenChips(page);
  await finishFonts(page);
  expect(await chipRows(page)).toEqual({ texts: MEDIUM_FOODS.slice(0, 2), rows: 2 });
});

test('F-18.35 N-01 a font re-trim waits while a finger is down on a chip, and the tap still fills the food', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await holdFonts(page);
  await seedLongFoods(page, baseURL, MEDIUM_FOODS);
  await expect.poll(async () => (await chipRows(page)).texts.length).toBeGreaterThan(2);
  const before = await chipRows(page);
  const target = chips(page).nth(1);
  await pointer(target, 'pointerdown');
  await widenChips(page);
  await finishFonts(page);
  expect((await chipRows(page)).texts, 'no chip hidden under the finger').toEqual(before.texts);
  await pointer(target, 'pointerup');
  await target.dispatchEvent('click');
  await expect(foodBox(page)).toHaveValue(MEDIUM_FOODS[1]!);
  await expect.poll(async () => (await chipRows(page)).texts).toEqual(MEDIUM_FOODS.slice(0, 2));
});

test('F-18.35 a food logged elsewhere while the form is open appears as the first chip, still within 2 rows', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seedLongFoods(page, baseURL);
  const before = await chipRows(page);
  const other = await context.newPage();
  await open(other, baseURL, '#/log/solids');
  await fillRequired(other, 'Kiwi');
  await expectNewToast(other, () => saveBtn(other).click(), 'Solids logged');
  await expect.poll(async () => (await chipRows(page)).texts[0]).toBe('Kiwi');
  const after = await chipRows(page);
  expect(after.rows).toBeLessThanOrEqual(2);
  expect(after.texts.length).toBeLessThan(8);
  expect(after.texts).toEqual(['Kiwi', ...LONG_FOODS].slice(0, after.texts.length));
  expect(after.texts.length).toBeLessThanOrEqual(before.texts.length + 1);
});

test('F-18.35 after a trim a tap fills the food and presses only that chip; a typed hidden food is pressed once its chip shows', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seedLongFoods(page, baseURL);
  const { texts } = await chipRows(page);
  const pressed = group(page, /recent foods/i).locator('button[aria-pressed="true"]');
  const last = texts.length - 1;
  await chips(page).nth(last).click();
  await expect(foodBox(page)).toHaveValue(LONG_FOODS[last]!);
  await expect(pressed).toHaveText([LONG_FOODS[last]!]);
  await expect(chips(page).nth(last)).toHaveAttribute('aria-pressed', 'true');
  const hidden = LONG_FOODS[7]!;
  await foodBox(page).fill(hidden.toUpperCase());
  await expect(chips(page).and(pressed)).toHaveCount(0); // role queries skip the hidden chip
  await page.setViewportSize({ width: 2400, height: 700 });
  await expect(chips(page)).toHaveCount(8);
  await expect(chips(page).and(pressed)).toHaveText([hidden]);
  await expect(foodBox(page)).toHaveValue(hidden.toUpperCase());
});

test('F-18.35 the chips are trimmed again on an orientation change', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seedLongFoods(page, baseURL, MEDIUM_FOODS);
  const portrait = await chipRows(page);
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: size.height, height: size.width });
  await expect.poll(async () => (await chipRows(page)).texts.length).toBeGreaterThan(portrait.texts.length);
  expect((await chipRows(page)).rows).toBeLessThanOrEqual(2);
  await page.setViewportSize(size);
  await expect.poll(async () => (await chipRows(page)).texts).toEqual(portrait.texts);
  // The event alone, with the container width unchanged, re-trims too.
  await widenChips(page);
  await page.evaluate(() => window.dispatchEvent(new Event('orientationchange')));
  expect(await chipRows(page)).toEqual({ texts: MEDIUM_FOODS.slice(0, 2), rows: 2 });
});

test('F-18.27 "-15 min" stores start = now - 15 min; "Now" stores the current time', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page, 'Past');
  await group(page, 'Time').getByRole('button', { name: CHIP_15 }).click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page, 'Now');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  const by = Object.fromEntries((await solidsOf(page)).map((e) => [dOf(e).food, e]));
  expect(by.Past!.start).toBe(T - 15 * MIN);
  expect(by.Past!.startZone).toBe(NY);
  expect(Math.abs(by.Now!.start - T)).toBeLessThanOrEqual(1000);
});

test('F-18.28 location defaults to Home and a comment saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page);
  await (await openComment(page)).fill('Made a mess');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged');
  expect(await solidsOf(page)).toMatchObject([{ location: { placeId: 'home', name: 'Home' }, comment: 'Made a mess' }]);
});

test('F-18.29 toast "Solids logged · Banana · 10:00 PM"; Edit opens "Edit solids" prefilled; liking 2 and Save updates the same id', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillRequired(page);
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids logged · Banana · 10:00 PM');
  const [first] = await solidsOf(page);
  await toast(page).getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByText('Edit solids')).toBeVisible();
  expect(new URL(page.url()).hash).toBe(`#/log/solids/${first!.id}`);
  await expect(foodBox(page)).toHaveValue('Banana');
  await expect(likingBtn(page, 4)).toHaveAttribute('aria-pressed', 'true');
  await context.clock.setFixedTime(new Date(T + MIN));
  await likingBtn(page, 2).click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Solids updated');
  const all = await solidsOf(page);
  expect(all).toHaveLength(1);
  expect(all[0]).toMatchObject({ id: first!.id, updatedAt: T + MIN });
  expect(dOf(all[0]!).liking).toBe(2);
});

test('F-18.30 a dirty solids form asks "Discard this entry?" on Back; Keep editing keeps the values; Discard leaves with nothing written', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await foodBox(page).fill('Banana');
  await backBtn(page).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(foodBox(page)).toHaveValue('Banana');
  await backBtn(page).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('button', { name: 'Solids', exact: true })).toBeVisible();
  expect(await solidsOf(page)).toHaveLength(0);
});

test('F-18.31 an HTML-looking food and a right-to-left name show as text in the chip, toast and edit form (no img element, each in a bdi)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  const html = '<img src=x onerror=alert(1)>';
  const rtl = '\u05D1\u05E0\u05E0\u05D4';
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const food of [html, rtl]) {
    await open(page, baseURL, '#/log/solids');
    await fillRequired(page, food);
    await saveBtn(page).click();
    await expect(toast(page)).toContainText('Solids logged');
    await expect(toast(page).locator('bdi', { hasText: food })).toBeVisible();
  }
  await open(page, baseURL, '#/log/solids');
  await expect(chips(page).filter({ hasText: html }).locator('bdi')).toHaveCount(1);
  await expect(chips(page).filter({ hasText: rtl }).locator('bdi')).toHaveCount(1);
  await chips(page).filter({ hasText: html }).click();
  await expect(foodBox(page)).toHaveValue(html);
  expect(await page.locator('img').count()).toBe(0);
  expect(errors).toEqual([]);
});

test('F-18.32 every control is at least 60 px tall; the five 1-5 buttons share one row at 393 px; dark mode passes', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, baseURL, '#/log/solids');
  const controls = main(page).locator('button, input, textarea, select');
  const n = await controls.count();
  expect(n).toBeGreaterThan(15);
  for (let i = 0; i < n; i += 1) {
    const c = controls.nth(i);
    if (!(await c.isVisible())) continue;
    const b = (await c.boundingBox())!;
    expect(b.height, `control ${i} ${await c.innerText().catch(() => '')}`).toBeGreaterThanOrEqual(60);
  }
  for (const g of [/like/i, /eat/i]) {
    const ys = new Set<number>();
    for (let k = 1; k <= 5; k += 1) ys.add(Math.round((await group(page, g).getByRole('button', { name: String(k), exact: true }).boundingBox())!.y));
    expect(ys.size).toBe(1);
  }
  await darkScan(page);
});

test('F-18.33 the edit route of a deleted entry says "This entry was deleted."; of a diaper id, "This entry can\'t be edited on this screen."', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSolidsRaw(page, ID_A, { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: null }, { deleted: 1 });
  await seedDiaper(page, { start: T - HOUR });
  await goTo(page, `#/log/solids/${ID_A}`);
  await expect(main(page).getByText('This entry was deleted.')).toBeVisible();
  const diaper = (await allEntries(page)).find((e) => e.kind === 'diaper')!;
  await goTo(page, `#/log/solids/${diaper.id}`);
  await expect(main(page).getByText("This entry can't be edited on this screen.")).toBeVisible();
  expect((await entryOf(page, ID_A)).deleted).toBe(1);
});

test('P-09.S17 tampered solids records show the load error (not the form), the chips skip them, a valid HTML-text food shows as text, and nothing throws', async ({ page, context, baseURL }) => {
  await fixClock(context);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, baseURL);
  const ok = { liking: 3, reaction: 'none', amount: null, mixedWith: null };
  const bad: Array<[string, unknown]> = [
    ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab1', null],
    ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab2', { ...ok, food: 'Banana', amount: 'x' }],
    ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab3', { ...ok, food: 'Banana', liking: '<img src=x onerror=alert(1)>' }],
    ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaab4', { ...ok, food: 'Ba\u202Enana' }],
  ];
  for (const [i, [id, d]] of bad.entries()) await seedSolidsRaw(page, id, d, { start: T - (i + 2) * HOUR, localSeq: i + 2 });
  const htmlFood = '<b>x</b><img src=x onerror=alert(1)>';
  await seedSolidsRaw(page, ID_B, { ...ok, food: htmlFood });
  for (const [id] of bad) {
    await goTo(page, `#/log/solids/${id}`);
    await expect(main(page).getByText(COULDNT_LOAD)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Home' })).toBeVisible();
    await expect(foodBox(page)).toHaveCount(0);
  }
  await goTo(page, '#/log/solids');
  await expect(chips(page)).toHaveCount(1);
  await expect(chips(page).first().locator('bdi')).toHaveText(htmlFood);
  await goTo(page, `#/log/solids/${ID_B}`);
  await expect(foodBox(page)).toHaveValue(htmlFood);
  expect(await page.locator('img, b').count()).toBe(0);
  expect(errors).toEqual([]);
});
