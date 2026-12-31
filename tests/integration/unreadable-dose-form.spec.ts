// #294, second part: while a medicine record that can't be read may be a later dose, the medicine form says so and fills in
// no earlier dose. Records are written raw, as in unreadable-dose.spec.ts. Synthetic data only.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { eid, stored } from '../fixtures/export-builders';
import { medicine, product, PRODUCT_LABEL, temperature } from '../fixtures/phase-1b';
import { HOUR, MIN, T, btn, fixClock, getAll, goTo, main, open, putRaw, setTime } from './support';

test.use({ timezoneId: 'America/New_York' });

const LINE = "A medicine entry can't be read. A later dose may be missing.";
const CLEARED = 'The dose history changed, so the dose was cleared. Enter the dose and unit.';
const COMMENT = 'Made-up comment';
const OTHER = eid(720);
const OTHER_LABEL = 'Sample other 100 mg/5 mL';
type Rec = Record<string, unknown>;

const dose = (start: number, over: Rec = {}) => medicine(711, {}, { start, doseHistoryConfirmed: 1, ...over });
const otherDose = (start: number) => medicine(714,
  { medicineProductId: OTHER, medicineName: OTHER_LABEL, dose: { value: 2.5, unit: 'ml' } }, { start, doseHistoryConfirmed: 1 });
const damaged = (start: number, over: Rec = {}) => medicine(713, {}, { start, details: null, comment: COMMENT, ...over });
const badAmount = (start: number) => medicine(713, { dose: { value: 'made-up', unit: 'ml' } }, { start, comment: COMMENT });

const line = (page: Page) => main(page).getByText(LINE, { exact: true }).filter({ visible: true });
const field = (page: Page) => main(page).getByRole('textbox', { name: 'Dose' });
const saveDose = (page: Page) => btn(page, 'Save dose given');
const doses = async (page: Page) => (await getAll(page, 'entries')).filter((r) => r.kind === 'medicine');

async function seed(page: Page, context: BrowserContext, baseURL: string | undefined, ...records: Rec[]) {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'sharedSettings', stored(product(OTHER, OTHER_LABEL)));
  for (const rec of records) await putRaw(page, 'entries', stored(rec));
  await page.reload();
}

async function openMedicine(page: Page) {
  await goTo(page, '#/');
  await btn(page, 'Meds').click();
  await page.clock.runFor(BURST_WAIT_MS); // the next tap can land where this one was (ADR 0050)
  await expect(field(page)).toBeVisible();
}

/** Taps a medicine and waits until the form has read its history (the lines are `list-pending` until then, #189). */
async function choose(page: Page, label: string) {
  await btn(page, label).click();
  await expect(main(page).locator('.list-pending')).toHaveCount(0);
}

/** The line, above Save, with no dose and no unit filled in and nothing of the record on screen. */
async function expectHeldBack(page: Page) {
  await expect(line(page)).toHaveCount(1);
  await expect(field(page)).toHaveValue('');
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'false');
  await expect(btn(page, 'mg')).toHaveAttribute('aria-pressed', 'false');
  await expect(main(page).getByText(COMMENT)).toHaveCount(0);
  const [at, save] = [await line(page).boundingBox(), await saveDose(page).boundingBox()];
  expect(at!.y + at!.height).toBeLessThanOrEqual(save!.y + 0.5);
}

async function expectFilled(page: Page, value: string) {
  await expect(field(page)).toHaveValue(value);
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'true');
  await expect(line(page)).toHaveCount(0);
}

/** Types a dose by hand, saves it, and checks that one row of the chosen medicine was added. */
async function typeAndSave(page: Page) {
  const before = await doses(page);
  await btn(page, 'mg').click();
  await field(page).fill('7.125');
  await saveDose(page).click();
  await expect.poll(async () => (await doses(page)).length).toBe(before.length + 1);
  const added = (await doses(page)).find((r) => !before.some((b) => b.id === r.id));
  expect(added?.details).toMatchObject({ medicineName: PRODUCT_LABEL, dose: { value: 7.125, unit: 'mg' } });
}

for (const [name, bad] of [['no details', damaged], ['a damaged amount', badAmount]] as const) {
  test(`S-18 F-20 F-21 #294 form, a later record with ${name}: the line, no dose filled in, and a typed dose saves`, async ({ page, context, baseURL }) => {
    await seed(page, context, baseURL, dose(T - 5 * HOUR), bad(T - HOUR));
    await openMedicine(page);
    await choose(page, PRODUCT_LABEL);
    await expectHeldBack(page);

    await choose(page, 'Tylenol'); // never given: there is no dose to show
    await expectHeldBack(page);
    await choose(page, PRODUCT_LABEL);
    await expectHeldBack(page);
    await saveDose(page).click();
    await expect(main(page).getByRole('alert').filter({ hasText: 'Choose the medicine and enter the dose given and its unit.' })).toBeVisible();
    expect(await doses(page)).toHaveLength(2);

    await typeAndSave(page);
    expect((await doses(page)).find((r) => r.id === eid(713))).toEqual(stored(bad(T - HOUR)));
  });
}

test('S-18 F-20 F-21 #294 form with no readable dose: the line, and nothing filled in', async ({ page, context, baseURL }) => {
  await seed(page, context, baseURL, damaged(T - HOUR));
  await openMedicine(page);
  await expectHeldBack(page);
  await choose(page, PRODUCT_LABEL);
  await expectHeldBack(page);
  await typeAndSave(page);
});

test('S-18 F-20 F-21 #294 form, a record with the same start as the dose shown: the line, and no dose filled in', async ({ page, context, baseURL }) => {
  await seed(page, context, baseURL, dose(T - HOUR), damaged(T - HOUR));
  await openMedicine(page);
  await choose(page, PRODUCT_LABEL);
  await expectHeldBack(page);
});

test('S-18 F-20 F-21 #294 form, the chosen medicine: the record counts although another medicine has a newer dose', async ({ page, context, baseURL }) => {
  await seed(page, context, baseURL, dose(T - 5 * HOUR), damaged(T - 3 * HOUR), otherDose(T - HOUR));
  await openMedicine(page);
  await expectFilled(page, '2.5'); // the newest dose of all is newer than the unreadable record
  await choose(page, PRODUCT_LABEL);
  await expectHeldBack(page);
  await choose(page, OTHER_LABEL);
  await expectFilled(page, '2.5');
});

test('S-18 F-20 F-21 #294 form, a time set back before the unreadable record still holds the dose back', async ({ page, context, baseURL }) => {
  await seed(page, context, baseURL, dose(T - 5 * HOUR), damaged(T - 30 * MIN));
  await openMedicine(page);
  await choose(page, PRODUCT_LABEL);
  await setTime(page, 'Time', '2027-01-15T21:00');
  await expect(main(page).locator('.list-pending')).toHaveCount(0);
  await expectHeldBack(page);
});

test('S-18 F-20 F-21 #294 form, a backdated time: the record counts against the dose shown, not against a later one', async ({ page, context, baseURL }) => {
  await seed(page, context, baseURL, dose(T - 8 * HOUR), damaged(T - 5 * HOUR),
    medicine(715, {}, { start: T - HOUR, doseHistoryConfirmed: 1 }));
  await openMedicine(page);
  await choose(page, PRODUCT_LABEL);
  await expectFilled(page, '1.375'); // the 9 PM dose is newer than the record
  await setTime(page, 'Time', '2027-01-15T19:00'); // now the dose to show is the one from 2 PM
  await expect(main(page).locator('.list-pending')).toHaveCount(0);
  await expectHeldBack(page);
});

test('S-18 F-20 F-21 #294 form, older and deleted unreadable records: the dose fills in, with no line, and saves', async ({ page, context, baseURL }) => {
  await seed(page, context, baseURL, dose(T - 5 * HOUR), damaged(T - 6 * HOUR),
    medicine(715, {}, { start: T - HOUR, details: null, deleted: 1 }), temperature(712, {}, { start: T - HOUR, details: null }));
  await openMedicine(page);
  await choose(page, PRODUCT_LABEL);
  await expectFilled(page, '1.375');
  await saveDose(page).click();
  await expect.poll(async () => (await doses(page)).find((r) => r.start === T)?.details)
    .toMatchObject({ medicineName: PRODUCT_LABEL, dose: { value: 1.375, unit: 'ml' } });
});

for (const lookup of ['as opened', 'after choosing the medicine'] as const) {
  test(`S-18 F-20 F-21 #294 form ${lookup}: a record that appears is not saved over, and the parent is told`, async ({ page, context, baseURL }) => {
    await seed(page, context, baseURL, dose(T - 5 * HOUR));
    await openMedicine(page);
    if (lookup === 'after choosing the medicine') await choose(page, PRODUCT_LABEL);
    await expectFilled(page, '1.375');
    await putRaw(page, 'entries', stored(damaged(T - HOUR)));
    await saveDose(page).click();

    await expect(main(page).getByRole('alert').filter({ hasText: CLEARED })).toBeVisible();
    await expectHeldBack(page);
    expect(await doses(page)).toHaveLength(2);

    await saveDose(page).click(); // a second tap has nothing unseen to store
    await expect(main(page).getByRole('alert').filter({ hasText: CLEARED })).toBeVisible();
    expect(await doses(page)).toHaveLength(2);
    await choose(page, PRODUCT_LABEL); // and the medicine no longer fills it in
    await expectHeldBack(page);
    await typeAndSave(page);
  });
}

test('S-18 F-20 F-21 #294 Home, a record with the same start as the dose on the tile: the line', async ({ page, context, baseURL }) => {
  await seed(page, context, baseURL, dose(T - HOUR), damaged(T - HOUR));
  await expect(main(page).getByText('Last medicine', { exact: true })).toBeVisible();
  await expect(line(page)).toBeVisible();
});
