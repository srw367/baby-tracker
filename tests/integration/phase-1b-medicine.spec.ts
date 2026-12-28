import { expect, test, type Locator, type Page } from '@playwright/test';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { eid, stored } from '../fixtures/export-builders';
import { medicine, phase1bFile, product, PRODUCT_LABEL, READING_ID, temperature } from '../fixtures/phase-1b';
import {
  HOUR, MIN, T, allEntries, btn, fixClock, getAll, goTo, inOneTask, main, ofKind,
  open, patchRaw, putRaw, setNow, setTime,
} from './support';
import { asFile, importButton, openImport, pickFile } from './transfer-support';

// Accessible selector assumptions for the new UI: selectable products, units and methods are buttons;
// numeric fields have a dose/reading label, and the link picker lists readings by displayed value.
test.use({ timezoneId: 'America/New_York' });

const dose = (page: Page) => main(page).getByRole('textbox', { name: /dose|amount/i })
  .or(main(page).getByRole('spinbutton', { name: /dose|amount/i }));
const saveDose = (page: Page) => btn(page, 'Save dose given');
const saveEdit = (page: Page) => saveDose(page).or(btn(page, 'Save'));
const copiedDose = (page: Page) => main(page).getByText(/last recorded dose/i);
const historyUnavailable = (page: Page) => main(page).getByText(/history.*(unavailable|could not|couldn.t|can.t)|last recorded dose.*unavailable/i);
const staleMessage = (page: Page) => page.getByText(/changed|review.*again|reselect/i);
const typedTime = (page: Page) => main(page).getByRole('group', { name: 'Time', exact: true }).locator('input[inputmode="numeric"]');

async function atHome(page: Page) {
  await goTo(page, '#/');
  await expect(btn(page, 'Meds')).toBeVisible();
}

async function openMedicine(page: Page) {
  await atHome(page);
  await btn(page, 'Meds').click();
  await page.clock.runFor(BURST_WAIT_MS); // Home is longer than the screen: the next tap can land where this one was, and at once that is a double tap (ADR 0050).
  await expect(dose(page)).toBeVisible();
}

async function selectProduct(page: Page, label: string) {
  await btn(page, label).click();
}

async function addFormulation(page: Page, preset?: 'Tylenol' | 'Motrin', label = PRODUCT_LABEL) {
  if (preset) await selectProduct(page, preset);
  await expect(btn(page, 'Add named formulation')).toHaveCount(0);
  await btn(page, 'Add medicine').click();
  await main(page).getByRole('textbox', { name: /name|label/i }).fill(label);
  await main(page).getByRole('checkbox', { name: /product|formulation|strength|label/i }).check();
  await btn(page, /^(add|save)( (medicine|formulation|product))?$/i).click();
}

async function writeNamedDose(page: Page, value = '1.375', unit: 'mL' | 'mg' = 'mL') {
  await btn(page, unit).click();
  await dose(page).fill(value);
  await saveDose(page).click();
  await atHome(page);
}

async function importFromPicker(page: Page, baseURL: string | undefined, file: object) {
  await openImport(page, baseURL);
  await pickFile(page, asFile(file));
  await importButton(page).click();
  await expect(main(page).getByText(/^Imported:/)).toBeVisible();
}

async function openEdit(page: Page, id: string) {
  await goTo(page, `#/log/medicine/${id}`);
  await expect(dose(page)).toBeVisible();
}

const expectNoAdvice = (page: Page) => expect(main(page).getByText(
  /recommended dose|suggested dose|dose calculator|next dose|dose due|give again|dose reminder|countdown/i,
)).toHaveCount(0);

test('F-10 F-21 P-10 presets log manual doses and generic history never supplies a pair', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await openMedicine(page);
  await expect(btn(page, 'Tylenol')).toBeVisible();
  await expect(btn(page, 'Motrin')).toBeVisible();
  await selectProduct(page, 'Tylenol');
  await expect(dose(page)).toHaveValue('');
  await expectNoAdvice(page);
  expect(await allEntries(page)).toEqual([]);
  await writeNamedDose(page, '2.125', 'mg');
  expect(await ofKind(page, 'medicine')).toEqual([expect.objectContaining({
    start: T, end: null, endZone: null, running: 0, location: { placeId: 'home', name: 'Home' },
    details: { medicineName: 'Tylenol', medicineProductId: null, dose: { value: 2.125, unit: 'mg' }, temperatureEntryId: null },
  })]);
  await openMedicine(page);
  await selectProduct(page, 'Tylenol');
  await expect(dose(page)).toHaveValue('');
  await expectNoAdvice(page);
  expect(await ofKind(page, 'medicine')).toHaveLength(1);
});

test('F-06 F-21 N-03 P-10 named formulation requires manual first dose and explicit two-tap exact repeat', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await openMedicine(page);
  await addFormulation(page, 'Tylenol');
  await selectProduct(page, PRODUCT_LABEL);
  await expect(dose(page)).toHaveValue('');
  await expectNoAdvice(page);
  expect(await ofKind(page, 'medicine')).toEqual([]);
  await writeNamedDose(page);
  const [first] = await ofKind(page, 'medicine');
  expect(first!.details).toMatchObject({ medicineName: PRODUCT_LABEL, medicineProductId: expect.stringMatching(/^[\da-f-]{36}$/i), dose: { value: 1.375, unit: 'ml' } });

  await setNow(context, T + 15 * MIN);
  await btn(page, 'Meds').click();
  await expect(dose(page)).toHaveValue('1.375');
  await expect(copiedDose(page)).toContainText(/10:00\s*PM/i);
  await expect(main(page).getByText(PRODUCT_LABEL, { exact: true }).first()).toBeVisible();
  await expectNoAdvice(page);
  expect(await ofKind(page, 'medicine')).toHaveLength(1);
  await saveDose(page).click();
  await expect.poll(() => ofKind(page, 'medicine')).toHaveLength(2);
  const repeated = (await ofKind(page, 'medicine')).find((row) => row.id !== first!.id);
  expect(repeated).toMatchObject({ start: T + 15 * MIN, comment: '', details: first!.details });
});

test('F-06 F-21 P-10 exact product and backdated event choose history and a unit change clears the copied amount', async ({ page, context, baseURL }) => {
  const other = 'Sample different strength label';
  await fixClock(context);
  await open(page, baseURL);
  await openMedicine(page);
  await addFormulation(page);
  await selectProduct(page, PRODUCT_LABEL);
  await writeNamedDose(page);
  await setNow(context, T + 30 * MIN);
  await openMedicine(page);
  await expect(dose(page)).toHaveValue('1.375');
  await writeNamedDose(page, '4.125', 'mg');
  await setNow(context, T + HOUR);
  await openMedicine(page);
  await addFormulation(page, undefined, other);
  await selectProduct(page, other);
  await expect(dose(page)).toHaveValue('');
  await writeNamedDose(page, '8.125', 'mg');

  await openMedicine(page);
  await expect(dose(page)).toHaveValue('8.125');
  await selectProduct(page, PRODUCT_LABEL);
  await expect(dose(page)).toHaveValue('4.125');
  await setTime(page, 'Time', '2027-01-15T22:15');
  await expect(dose(page)).toHaveValue('1.375');
  await btn(page, 'mg').click();
  await expect(dose(page)).toHaveValue('');
  await expectNoAdvice(page);
  await writeNamedDose(page, '6.125', 'mg');
  expect((await ofKind(page, 'medicine')).find((row) => row.start === T + 15 * MIN)?.details)
    .toMatchObject({ medicineName: PRODUCT_LABEL, dose: { value: 6.125, unit: 'mg' } });
});

for (const [variant, collision] of [
  ['zero-width joiner', 'Sample\u200D infant 160 mg/5 mL'],
  ['compatibility character', 'Ｓample infant 160 mg/5 mL'],
  ['variation selector', 'Sample\uFE0F infant 160 mg/5 mL'],
] as const) {
  test(`F-21 D-09 P-10 an imported label collision via ${variant} blocks previously confirmed local history`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await openMedicine(page);
    await addFormulation(page);
    await selectProduct(page, PRODUCT_LABEL);
    await writeNamedDose(page);
    await openMedicine(page);
    await expect(dose(page)).toHaveValue('1.375'); // locally confirmed before catalog collision
    await importFromPicker(page, baseURL, phase1bFile({ sharedSettings: [product(eid(715), collision)] }));
    await openMedicine(page);
    await expect(dose(page)).toHaveValue('');
    await expect(historyUnavailable(page)).toBeVisible();
    const choices = (await dumpProducts(page)).map((row) => row.value);
    expect(choices).toEqual(expect.arrayContaining([PRODUCT_LABEL, collision]));
    await expectNoAdvice(page);
  });
}

const dumpProducts = async (page: Page) =>
  (await getAll<{ key: string; value: string }>(page, 'sharedSettings')).filter((row) => row.key.startsWith('medicineProduct:'));

for (const [variant, label] of [
  ['Tylenol with a joiner', 'Tylenol\u200D'],
  ['blank braille with a joiner', '\u2800\u200D'],
  ['Motrin with a variation selector', 'Motrin\uFE0F'],
] as const) {
  test(`F-21 P-10 rejects local product label ${variant}`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await openMedicine(page);
    await btn(page, 'Add medicine').click();
    await main(page).getByRole('textbox', { name: /name|label/i }).fill(label);
    await main(page).getByRole('checkbox', { name: /product|formulation|strength|label/i }).check();
    const add = btn(page, /^(add|save)( (medicine|formulation|product))?$/i);
    if (await add.isEnabled()) await add.click();
    await expect(main(page).getByText(/valid|visible|already|reserved|distinguishable/i).first()).toBeVisible();
    expect(await dumpProducts(page)).toEqual([]);
  });
}

test('F-21 D-09 P-10 an unconfirmed imported winner blocks older history until explicitly reviewed and saved', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await openMedicine(page);
  await addFormulation(page);
  await selectProduct(page, PRODUCT_LABEL);
  await writeNamedDose(page);
  const [local] = await ofKind(page, 'medicine');
  const id = String(local!.details.medicineProductId);
  await setNow(context, T + HOUR);
  const incoming = medicine(711, { medicineProductId: id, dose: { value: 5.375, unit: 'mg' } }, { start: T + MIN });
  await importFromPicker(page, baseURL, phase1bFile({ exportedAt: T + HOUR, entries: [incoming], sharedSettings: [product(id)] }));
  await openMedicine(page);
  await expect(dose(page)).toHaveValue('');
  await selectProduct(page, PRODUCT_LABEL);
  await expect(historyUnavailable(page)).toBeVisible();
  await expect(dose(page)).toHaveValue('');
  await openEdit(page, eid(711));
  await expect(dose(page)).toHaveValue('5.375');
  await saveEdit(page).click();
  await openMedicine(page);
  await expect(dose(page)).toHaveValue('5.375');
  await expect(copiedDose(page)).toBeVisible();
});

test('F-06 F-21 P-10 a pending medicine history lookup cannot replace a manually typed pair', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await openMedicine(page);
  await addFormulation(page);
  await selectProduct(page, PRODUCT_LABEL);
  await writeNamedDose(page);
  await setNow(context, T + HOUR);
  await openMedicine(page);
  await expect(dose(page)).toHaveValue('1.375');
  // Both inputs dispatch in one task, before the earlier time change's IndexedDB result can arrive.
  await inOneTask(page, [
    { act: 'type', el: typedTime(page), value: '10:15' },
    { act: 'change', el: typedTime(page) },
    { act: 'type', el: dose(page), value: '7.125' },
  ]);
  await expect(dose(page)).toHaveValue('7.125');
  await saveDose(page).click();
  await expect.poll(async () => (await ofKind(page, 'medicine')).find((row) => row.start === T + 15 * MIN)?.details)
    .toMatchObject({ dose: { value: 7.125, unit: 'ml' } });
});

for (const lookup of ['initial', 'selected'] as const) {
  test(`F-21 P-10 save rechecks the ${lookup} medicine lookup when a different product becomes most recent`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await openMedicine(page);
    await addFormulation(page);
    await selectProduct(page, PRODUCT_LABEL);
    await writeNamedDose(page);
    await setNow(context, T + HOUR);
    await openMedicine(page);
    await expect(dose(page)).toHaveValue('1.375');
    if (lookup === 'selected') {
      await setTime(page, 'Time', '2027-01-15T22:45'); // deliberate time change switches to selected-product mode
      await expect(copiedDose(page)).toBeVisible();
    }
    await putRaw(page, 'entries', stored(medicine(713, {
      medicineProductId: null, medicineName: 'Motrin', dose: { value: 9.125, unit: 'mg' },
    }, { start: T + 30 * MIN })));
    await saveDose(page).click();
    if (lookup === 'initial') {
      await expect(main(page).getByRole('alert').filter({ hasText: 'A newer dose of Motrin was recorded, so the dose was cleared.' })).toBeVisible();
      await expect(dose(page)).toHaveValue('');
      expect(await ofKind(page, 'medicine')).toHaveLength(2);
      await expectNoAdvice(page);
    } else {
      await expect.poll(() => ofKind(page, 'medicine')).toHaveLength(3);
      expect((await ofKind(page, 'medicine')).find((row) => row.start === T + 45 * MIN)?.details)
        .toMatchObject({ medicineName: PRODUCT_LABEL, dose: { value: 1.375, unit: 'ml' } });
    }
  });
}

test('F-21 P-10 save rechecks an unchanged visible medicine pair after a concurrent catalog collision', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await openMedicine(page);
  await addFormulation(page);
  await selectProduct(page, PRODUCT_LABEL);
  await writeNamedDose(page);
  await setNow(context, T + HOUR);
  await openMedicine(page);
  await expect(dose(page)).toHaveValue('1.375');
  await putRaw(page, 'sharedSettings', stored(product(eid(716), 'Sample\u200D infant 160 mg/5 mL')));
  await saveDose(page).click();
  await expect(dose(page)).toHaveValue('');
  expect(await ofKind(page, 'medicine')).toHaveLength(1);
  await expectNoAdvice(page);
});

test('F-21 P-10 a stale copied dose is cleared; tapping the medicine fills the earlier same-product pair, which needs another save', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await openMedicine(page);
  await addFormulation(page);
  await selectProduct(page, PRODUCT_LABEL);
  await writeNamedDose(page);
  await setNow(context, T + 15 * MIN);
  await openMedicine(page);
  await expect(dose(page)).toHaveValue('1.375');
  await writeNamedDose(page, '6.125', 'mg');
  const newer = (await ofKind(page, 'medicine')).find((row) => row.start === T + 15 * MIN)!;

  await setNow(context, T + 30 * MIN);
  await openMedicine(page);
  await expect(dose(page)).toHaveValue('6.125');
  await patchRaw(page, newer.id, { deleted: 1, localSeq: newer.localSeq + 1 });
  await saveDose(page).click();
  await expect(main(page).getByRole('alert').filter({ hasText: 'The dose history changed, so the dose was cleared.' })).toBeVisible();
  await expect(dose(page)).toHaveValue('');
  expect(await ofKind(page, 'medicine')).toHaveLength(1);
  await selectProduct(page, PRODUCT_LABEL);
  await expect(dose(page)).toHaveValue('1.375');
  await expect(copiedDose(page)).toContainText(/10:00\s*PM/i);
  await saveDose(page).click();
  await expect.poll(async () => (await ofKind(page, 'medicine')).find((row) => row.start === T + 30 * MIN)?.details)
    .toMatchObject({ medicineName: PRODUCT_LABEL, dose: { value: 1.375, unit: 'ml' } });
});

// #116: the times on the form are home-zone time, with the labelled local time and the age.
const LA = 'America/Los_Angeles';

test('D-11.20 F-21.6 a Pacific dose read in Eastern shows both times and an age that moves on', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - 4 * HOUR, startZone: LA, doseHistoryConfirmed: 1 })));
  await openMedicine(page);
  await expect(copiedDose(page)).toHaveText('Last recorded dose · Jan 15, 6:00 PM (3:00 PM PST) · 4 h 0 min ago');
  await setNow(context, T + HOUR);
  await expect(copiedDose(page)).toHaveText('Last recorded dose · Jan 15, 6:00 PM (3:00 PM PST) · 5 h 0 min ago');
  await expectNoAdvice(page);
});

test('D-11.21 F-21.7 the linked reading and the picker row show the labelled local time', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, {}, { start: T - 4 * HOUR, startZone: LA })));
  await openMedicine(page);
  await btn(page, 'Link a temperature').click();
  const row = main(page).locator('.temperature-picker-reading');
  await expect(row.locator('span')).toHaveText('6:00 PM (3:00 PM PST) · ear');
  await row.click();
  await expect(main(page).getByText(/^Linked:/)).toHaveText('Linked: 98.71 °F · Jan 15, 6:00 PM (3:00 PM PST) · 4 h 0 min ago · ear');
  await setNow(context, T + HOUR);
  await expect(main(page).getByText(/^Linked:/)).toHaveText('Linked: 98.71 °F · Jan 15, 6:00 PM (3:00 PM PST) · 5 h 0 min ago · ear');
});

// #116: the form never calls a dose "last" when a newer recorded one is already in the past.
const newestDose = (page: Page) => main(page).getByText(/^Newest recorded dose/);
const seedDose = (page: Page, n: number, value: number, start: number, unit: 'ml' | 'mg' = 'ml') =>
  putRaw(page, 'entries', stored(medicine(n, { dose: { value, unit } }, { start, doseHistoryConfirmed: 1 })));
/** The product and one confirmed dose from 5:00 PM; the clock is at 10:00 PM. */
async function formWithOldDose(page: Page, baseURL: string | undefined) {
  await open(page, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  await seedDose(page, 711, 1.375, T - 5 * HOUR);
}

test('F-21.16 a backdated form says the dose is the last one before its time and states the newest', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await formWithOldDose(page, baseURL);
  await seedDose(page, 713, 2.5, T - 30 * MIN);
  await openMedicine(page);
  await expect(copiedDose(page)).toHaveText('Last recorded dose · Jan 15, 9:30 PM · 30 min ago');
  await expect(newestDose(page)).toBeHidden();

  await setTime(page, 'Time', '2027-01-15T21:00');
  await expect(dose(page)).toHaveValue('1.375');
  await expect(copiedDose(page)).toHaveText('Last recorded dose before this time · Jan 15, 5:00 PM · 5 h 0 min ago');
  await expect(newestDose(page)).toHaveText(`Newest recorded dose · ${PRODUCT_LABEL} · Jan 15, 9:30 PM · 30 min ago`);
  await expectNoAdvice(page);

  await setTime(page, 'Time', '2027-01-15T21:45');
  await expect(copiedDose(page)).toHaveText('Last recorded dose · Jan 15, 9:30 PM · 30 min ago');
  await expect(newestDose(page)).toBeHidden();
});

/** The message and the dose field are both on screen, clear of the fixed nav. */
async function expectOnScreen(page: Page, ...shown: Locator[]) {
  const navTop = (await page.locator('.nav').boundingBox())!.y;
  for (const el of shown) {
    await expect.poll(async () => { const b = (await el.boundingBox())!; return b.y >= 0 && b.y + b.height <= navTop; }).toBe(true);
  }
}
const refused = (page: Page) => main(page).getByRole('alert').filter({ hasText: 'A newer dose was recorded, so the dose was cleared.' });
const earlierDose = (page: Page) => main(page).getByText(/^Earlier recorded dose/);
const medicineRows = async (page: Page) => (await ofKind(page, 'medicine')).length;

/** Taps the button where it is hardest to see what follows: just above the fixed nav, with no scrolling by the test. */
async function tapAtBottom(page: Page, button: Locator) {
  const navTop = (await page.locator('.nav').boundingBox())!.y;
  await button.evaluate((el, edge) => {
    window.scrollBy(0, el.getBoundingClientRect().bottom - edge);
    (el as HTMLButtonElement).click();
  }, navTop);
}

/** The first Save after a newer dose is refused and clears the pair; only the parent can fill it again. */
async function refusedThenSaved(page: Page, at: number) {
  await tapAtBottom(page, saveDose(page));
  await expect(refused(page)).toBeVisible();
  await expect(dose(page)).toHaveValue('');
  await expect(btn(page, 'mg')).toHaveAttribute('aria-pressed', 'false');
  await expectOnScreen(page, refused(page), dose(page));
  expect(await medicineRows(page)).toBe(2);
  await selectProduct(page, PRODUCT_LABEL);
  await expect(dose(page)).toHaveValue('6.125');
  await saveDose(page).click();
  await expect.poll(async () => (await ofKind(page, 'medicine')).find((row) => row.start === at)?.details)
    .toMatchObject({ dose: { value: 6.125, unit: 'mg' } });
  expect(await medicineRows(page)).toBe(3);
}

test('F-21.17 a dose whose time passes changes the text only, and the old amount is not saved unseen', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await formWithOldDose(page, baseURL);
  await seedDose(page, 713, 6.125, T + 5 * MIN, 'mg');
  await openMedicine(page);
  await expect(copiedDose(page)).toHaveText('Last recorded dose · Jan 15, 5:00 PM · 5 h 0 min ago');
  await setNow(context, T + 10 * MIN);
  await expect(newestDose(page)).toHaveText(`Newest recorded dose · ${PRODUCT_LABEL} · Jan 15, 10:05 PM · 5 min ago`);
  await expect(earlierDose(page)).toHaveText(`Earlier recorded dose · ${PRODUCT_LABEL} · Jan 15, 5:00 PM · 5 h 10 min ago`);
  await expect(dose(page)).toHaveValue('1.375');
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'true');
  await expectNoAdvice(page);
  await refusedThenSaved(page, T + 10 * MIN);
});

test('F-21.18 a dose logged in another tab changes the text only, and the old amount is not saved unseen', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await formWithOldDose(page, baseURL);
  await openMedicine(page);
  await expect(dose(page)).toHaveValue('1.375');
  const other = await context.newPage();
  await open(other, baseURL);
  await seedDose(other, 713, 6.125, T - MIN, 'mg');
  await expect(newestDose(page)).toHaveText(`Newest recorded dose · ${PRODUCT_LABEL} · Jan 15, 9:59 PM · 1 min ago`);
  await expect(earlierDose(page)).toBeVisible();
  await expect(dose(page)).toHaveValue('1.375');
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'true');
  await refusedThenSaved(page, T);
});

test('F-21.19 a newer dose never overwrites a typed amount', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await formWithOldDose(page, baseURL);
  await openMedicine(page);
  await dose(page).fill('3.25');
  await seedDose(page, 713, 6.125, T - MIN, 'mg');
  await page.waitForTimeout(2_500); // two ticks of the form
  await expect(dose(page)).toHaveValue('3.25');
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'true');
  await expect(copiedDose(page)).toBeHidden();
  await expect(newestDose(page)).toHaveText(`Newest recorded dose · ${PRODUCT_LABEL} · Jan 15, 9:59 PM · 1 min ago`);
});

test('F-21.20 a newer dose never overwrites a picked unit, and the copy is then called an earlier one', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await formWithOldDose(page, baseURL);
  await openMedicine(page);
  await btn(page, 'mL').click();
  await seedDose(page, 713, 6.125, T - MIN, 'mg');
  await expect(newestDose(page)).toHaveText(`Newest recorded dose · ${PRODUCT_LABEL} · Jan 15, 9:59 PM · 1 min ago`);
  await expect(main(page).getByText(/^Earlier recorded dose/)).toHaveText(`Earlier recorded dose · ${PRODUCT_LABEL} · Jan 15, 5:00 PM · 5 h 0 min ago`);
  await expect(copiedDose(page)).toBeHidden();
  await expect(dose(page)).toHaveValue('1.375');
  await expect(btn(page, 'mL')).toHaveAttribute('aria-pressed', 'true');
  // The save-time check is unchanged: the stale copy is refused and the form refreshes for another look.
  await saveDose(page).click();
  await expect(refused(page)).toBeVisible();
  await expect(dose(page)).toHaveValue('');
  expect(await ofKind(page, 'medicine')).toHaveLength(2);
});

test('F-21.21 the temperature picker left open past midnight stops saying Today', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, {}, { start: T - HOUR })));
  await openMedicine(page);
  await btn(page, 'Link a temperature').click();
  const label = main(page).locator('.temperature-picker .day-label');
  const next = main(page).getByRole('button', { name: 'Next day' });
  await expect(label).toHaveText('Today');
  await expect(next).toBeDisabled();
  await setNow(context, T + 3 * HOUR);
  await expect(label).toHaveText('Yesterday');
  await expect(next).toBeEnabled();
  await expect(main(page).locator('.temperature-picker-reading')).toHaveCount(1);
});

test('F-21.24 a form opened with no dose to copy stays empty when one appears, and only says so', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await openMedicine(page);
  await expect(dose(page)).toHaveValue('');
  await expect(newestDose(page)).toBeHidden();
  await putRaw(page, 'sharedSettings', stored(product()));
  await seedDose(page, 713, 6.125, T - MIN, 'mg');
  await expect(newestDose(page)).toHaveText(`Newest recorded dose · ${PRODUCT_LABEL} · Jan 15, 9:59 PM · 1 min ago`);
  await expect(dose(page)).toHaveValue('');
  for (const name of ['mL', 'mg', 'Tylenol', 'Motrin']) await expect(btn(page, name)).toHaveAttribute('aria-pressed', 'false');
  await expect(copiedDose(page)).toBeHidden();
  await saveDose(page).click();
  expect(await medicineRows(page)).toBe(1);
  await expectNoAdvice(page);
});

test.describe('#121 the phone in another zone than home', () => {
  test.use({ timezoneId: LA });

  test('D-11.27 the source line, the picker row and the linked reading name the home zone', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await putRaw(page, 'sharedSettings', stored(product()));
    await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - 4 * HOUR, doseHistoryConfirmed: 1 })));
    await putRaw(page, 'entries', stored(temperature(712, {}, { start: T - 4 * HOUR })));
    await openMedicine(page);
    await expect(copiedDose(page)).toHaveText('Last recorded dose · Jan 15, 6:00 PM ET · 4 h 0 min ago');
    await btn(page, 'Link a temperature').click();
    const row = main(page).locator('.temperature-picker-reading');
    await expect(row.locator('span')).toHaveText('6:00 PM ET · ear');
    await row.click();
    await expect(main(page).getByText(/^Linked:/)).toHaveText('Linked: 98.71 °F · Jan 15, 6:00 PM ET · 4 h 0 min ago · ear');
  });
});
