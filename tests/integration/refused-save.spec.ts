// #116: a refused Save clears the copied dose and never refills it (ADR 0033), so quick repeated taps store nothing.
// A temperature copies nothing (PO decision 315), so it has no such refusal: see the F-10 tests at the end.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { stored } from '../fixtures/export-builders';
import { medicine, PRODUCT_LABEL, product, temperature } from '../fixtures/phase-1b';
import { HOUR, MIN, T, btn, fixClock, main, ofKind, open, openComment, putRaw } from './support';

test.use({ timezoneId: 'America/New_York' });

const MEDICINE_REFUSED = 'A newer dose was recorded, so the dose was cleared. Enter the dose and unit, or tap the medicine again to fill in its last recorded dose.';

const alertText = (page: Page) => main(page).getByRole('alert').filter({ hasText: /was recorded|history changed/ });

/** Taps the same Save button `times` times, `gap` ms apart, without waiting for it to be enabled. */
async function tapSave(page: Page, save: Locator, times: number, gap: number) {
  const button = (await save.elementHandle())!;
  for (let i = 0; i < times; i += 1) {
    if (i > 0) await page.waitForTimeout(gap);
    await button.evaluate((el) => (el as HTMLButtonElement).click());
  }
  await page.waitForTimeout(600); // long enough for a write to land
}

const f = {
  save: 'Save dose given', refused: MEDICINE_REFUSED,
  seed: async (page: Page) => {
    await putRaw(page, 'sharedSettings', stored(product()));
    await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - 5 * HOUR, doseHistoryConfirmed: 1 })));
  },
  newer: (page: Page) => putRaw(page, 'entries', stored(medicine(713, { dose: { value: 6.125, unit: 'mg' } }, { start: T - MIN, doseHistoryConfirmed: 1 }))),
  newest: `Newest recorded dose · ${PRODUCT_LABEL} · Jan 15, 9:59 PM · 1 min ago`,
  copied: '1.375',
  enter: async (page: Page) => {
    await main(page).getByRole('textbox', { name: 'Dose' }).fill('2.25');
    await btn(page, 'mL').click();
  },
  entered: { dose: { value: 2.25, unit: 'ml' } },
};

const field = (page: Page) => main(page).getByRole('textbox', { name: 'Dose' });
const count = async (page: Page) => (await ofKind(page, 'medicine')).length;
const newestLine = (page: Page) => main(page).getByText(/^Newest recorded/);

/** The form with the 5:00 PM value copied in. */
async function openCopied(page: Page, baseURL: string | undefined) {
  await open(page, baseURL);
  await f.seed(page);
  await btn(page, 'Meds').click();
  await expect(field(page)).toHaveValue(f.copied);
}

/** The same after another tab has saved a newer value and the form has said so. */
async function openStale(page: Page, baseURL: string | undefined, other: Page) {
  await openCopied(page, baseURL);
  await open(other, baseURL);
  await f.newer(other);
  await expect(newestLine(page)).toHaveText(f.newest);
  await expect(field(page)).toHaveValue(f.copied);
  // #208: the news holds Save for 800 ms. What follows is the check at save time, so it is let through first.
  await expect(btn(page, f.save)).not.toHaveAttribute('aria-disabled', 'true');
}

for (const times of [2, 5]) {
  for (const gap of [60, 200]) {
    test(`F-21.28 medicine: ${times} taps ${gap} ms apart on a stale copy store nothing; an entered value then saves once`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await openStale(page, baseURL, await context.newPage());
      await tapSave(page, btn(page, f.save), times, gap);
      expect(await count(page)).toBe(2);
      await expect(field(page)).toHaveValue('');
      await expect(alertText(page)).toHaveText(f.refused);
      for (const name of ['mL', 'mg']) {
        await expect(btn(page, name)).toHaveAttribute('aria-pressed', 'false');
      }
      await expect(main(page).getByText(/history unavailable/i)).toHaveCount(0);

      await f.enter(page);
      await btn(page, f.save).click();
      await expect.poll(() => count(page)).toBe(3);
      await page.waitForTimeout(600);
      const added = (await ofKind(page, 'medicine')).filter((row) => row.start === T);
      expect(added).toHaveLength(1);
      expect(added[0]!.details).toMatchObject(f.entered);
    });
  }
}

// A finger stays where it is while the form moves under it: nothing that lands there may refill or store.
for (const typed of [false, true]) {
  test(`F-21.37 medicine: five taps on one spot of the screen ${typed ? 'after typing a value' : 'on a copied value'} store no unseen value`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await openStale(page, baseURL, await context.newPage());
    if (typed) await field(page).fill('3.5');
    const save = btn(page, f.save);
    await save.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await save.boundingBox())!;
    for (let i = 0; i < 5; i += 1) {
      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(600);
    // A typed dose was never copied, so it is stored once, as shown. A copied one stores nothing.
    const stored = typed ? 3 : 2;
    expect(await count(page)).toBe(stored);
    if (stored === 2) await expect(field(page)).toHaveValue(typed ? '3.5' : '');
    else expect((await ofKind(page, 'medicine')).find((row) => row.start === T)!.details).toMatchObject({ dose: { value: 3.5, unit: 'ml' } });
  });
}

// #121: the refusal changes the form's height; Save stays where the finger is, so nothing else comes under it.
for (const height of [664, 520]) {
  test(`F-21.38 medicine: after a refused save the Save button has not moved (viewport ${height} px high)`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 390, height });
    await fixClock(context);
    await openStale(page, baseURL, await context.newPage());
    const save = btn(page, f.save);
    await save.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const before = (await save.boundingBox())!;
    const [x, y] = [before.x + before.width / 2, before.y + before.height / 2];
    await page.touchscreen.tap(x, y);
    await expect(alertText(page)).toHaveText(f.refused);
    // Within 2 px: scrolling lands on whole pixels.
    expect(Math.abs((await save.boundingBox())!.y - before.y)).toBeLessThanOrEqual(2);
    await expect(alertText(page)).toBeInViewport();
    for (let i = 0; i < 4; i += 1) await page.touchscreen.tap(x, y);
    await page.waitForTimeout(600);
    expect(await count(page)).toBe(2);
    await expect(btn(page, 'Link a temperature')).toHaveAttribute('aria-expanded', 'false');
  });
}

for (const gap of [60, 200]) {
  test(`F-21.29 medicine: a double tap ${gap} ms apart on a normal save stores exactly one entry`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await openCopied(page, baseURL);
    const save = btn(page, f.save);
    await save.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await save.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(gap);
    await page.touchscreen.tap(x, y);
    await expect.poll(() => count(page)).toBe(2);
    await page.waitForTimeout(600);
    expect(await count(page)).toBe(2);
  });
}

test('F-21.30 medicine: tapping the medicine again after a refusal fills its last dose, which then saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await f.seed(page);
  await btn(page, 'Meds').click();
  const dose = main(page).getByRole('textbox', { name: 'Dose' });
  await expect(dose).toHaveValue('1.375');
  await f.newer(page);
  await btn(page, f.save).click();
  await expect(alertText(page)).toHaveText(f.refused);
  await btn(page, PRODUCT_LABEL).click();
  await expect(dose).toHaveValue('6.125');
  await expect(btn(page, 'mg')).toHaveAttribute('aria-pressed', 'true');
  await expect(alertText(page)).toBeHidden();
  await expect(main(page).getByText(/^Last recorded dose/)).toHaveText('Last recorded dose · Jan 15, 9:59 PM · 1 min ago');
  await btn(page, f.save).click();
  await expect.poll(async () => (await ofKind(page, 'medicine')).find((row) => row.start === T)?.details)
    .toMatchObject({ dose: { value: 6.125, unit: 'mg' } });
});

test('F-21.33 medicine: the Newest and Earlier lines name the medicine', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await f.seed(page);
  await btn(page, 'Meds').click();
  await expect(main(page).getByRole('textbox', { name: 'Dose' })).toHaveValue('1.375');
  await f.newer(page);
  await expect(main(page).getByText(/^Newest recorded dose/)).toHaveText(f.newest);
  await expect(main(page).getByText(/^Earlier recorded dose/)).toHaveText(`Earlier recorded dose · ${PRODUCT_LABEL} · Jan 15, 5:00 PM · 5 h 0 min ago`);
});

test('N-01 medicine: the Dose given label is on its own line above its box', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await btn(page, 'Meds').click();
  const label = (await main(page).getByText('Dose given', { exact: true }).boundingBox())!;
  const box = (await main(page).getByRole('textbox', { name: 'Dose' }).boundingBox())!;
  const add = (await btn(page, 'Add medicine').boundingBox())!;
  expect(label.y, 'below the Add medicine button').toBeGreaterThanOrEqual(add.y + add.height);
  expect(label.y + label.height, 'above the dose box').toBeLessThanOrEqual(box.y);
});

for (const gap of [60, 200]) {
  test(`F-10 temperature: five taps ${gap} ms apart on a new form store nothing; an entered reading then saves once on a double tap`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 98.5, unit: 'f' } }, { start: T - 5 * HOUR })));
    await btn(page, 'Temp').click();
    const reading = main(page).getByRole('textbox', { name: 'Reading' });
    const save = btn(page, 'Save reading taken');
    await expect(reading).toHaveValue('');
    await tapSave(page, save, 5, gap);
    expect(await ofKind(page, 'temperature')).toHaveLength(1);
    await expect(reading).toHaveValue('');
    await expect(main(page).getByRole('alert').filter({ hasText: 'Enter the temperature reading taken.' })).toBeVisible();

    await reading.fill('100.25');
    await save.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await save.boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(gap);
    await page.touchscreen.tap(x, y);
    await expect.poll(async () => (await ofKind(page, 'temperature')).length).toBe(2);
    await page.waitForTimeout(600);
    expect(await ofKind(page, 'temperature')).toHaveLength(2);
    expect((await ofKind(page, 'temperature')).find((row) => row.start === T)!.details)
      .toEqual({ reading: { value: 100.25, unit: 'f' }, method: null });
  });
}
