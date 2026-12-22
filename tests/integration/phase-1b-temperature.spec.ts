import { expect, test, type Locator, type Page } from '@playwright/test';
import { eid, stored } from '../fixtures/export-builders';
import { medicine, PRODUCT_LABEL, product, READING_ID, temperature } from '../fixtures/phase-1b';
import {
  HOUR, MIN, T, btn, entryOf, fixClock, goTo, inOneTask, main, ofKind, open,
  openComment, patchRaw, putRaw, setNow, undoBtn, setTime,
} from './support';

test.use({ timezoneId: 'America/New_York' });

// Accessible selector assumptions for the new forms and Home tiles.
const reading = (page: Page) => main(page).getByRole('textbox', { name: /reading|temperature/i })
  .or(main(page).getByRole('spinbutton', { name: /reading|temperature/i }));
const dose = (page: Page) => main(page).getByRole('textbox', { name: /dose|amount/i })
  .or(main(page).getByRole('spinbutton', { name: /dose|amount/i }));
const saveReading = (page: Page) => btn(page, 'Save reading taken');
const saveDose = (page: Page) => btn(page, 'Save dose given');
const saveEdit = (page: Page) => saveDose(page).or(btn(page, 'Save'));
const unavailable = (page: Page) => main(page).getByText('Linked reading unavailable');
const changed = (page: Page) => page.getByText(/changed|reselect|review.*again/i);
const pickReading = (page: Page) => btn(page, /link (a |to a )?(temperature|reading)/i);
const lastMedicine = (page: Page) => main(page).getByText('Last medicine', { exact: true });
const lastTemperature = (page: Page) => main(page).getByText('Last temperature', { exact: true });
const temperaturePicker = (page: Page) => main(page).getByRole('region', { name: 'Choose a temperature' });

async function bounds(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('Expected a visible element');
  return box;
}

async function temperatureForm(page: Page) {
  await goTo(page, '#/');
  await expect(btn(page, 'Temp')).toBeVisible();
  await btn(page, 'Temp').click();
  await expect(reading(page)).toBeVisible();
}

async function edit(page: Page, kind: 'medicine' | 'temperature', id: string) {
  await goTo(page, `#/log/${kind}/${id}`);
  await expect(kind === 'temperature' ? reading(page) : dose(page)).toBeVisible();
}

test('F-21 N-02 Meds highlights the filled medicine and unit and follows a new selection', async ({ page, context, baseURL }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'entries', stored(medicine(711, {}, { doseHistoryConfirmed: 1 })));
  await btn(page, 'Meds').click();
  await expect(dose(page)).toBeVisible();
  const selectedColor = await saveDose(page).evaluate((button) => getComputedStyle(button).backgroundColor);

  for (const name of [PRODUCT_LABEL, 'mL']) {
    await expect(btn(page, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(btn(page, name)).toHaveCSS('background-color', selectedColor);
  }

  await btn(page, 'Motrin').click();
  await btn(page, 'mg').click();
  for (const name of ['Motrin', 'mg']) {
    await expect(btn(page, name)).toHaveAttribute('aria-pressed', 'true');
    await expect(btn(page, name)).toHaveCSS('background-color', selectedColor);
  }
  for (const name of [PRODUCT_LABEL, 'mL']) {
    await expect(btn(page, name)).toHaveAttribute('aria-pressed', 'false');
    await expect(btn(page, name)).not.toHaveCSS('background-color', selectedColor);
  }
});

test('F-20 N-02 Temp highlights the filled method and follows a new selection in dark mode', async ({ page, context, baseURL }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(temperature()));
  await temperatureForm(page);
  const selectedColor = await saveReading(page).evaluate((button) => getComputedStyle(button).backgroundColor);
  await expect(btn(page, 'Ear')).toHaveAttribute('aria-pressed', 'true');
  await expect(btn(page, 'Ear')).toHaveCSS('background-color', selectedColor);

  await btn(page, 'Forehead').press('Space');
  await expect(btn(page, 'Forehead')).toHaveAttribute('aria-pressed', 'true');
  await expect(btn(page, 'Forehead')).toHaveCSS('background-color', selectedColor);
  await expect(btn(page, 'Forehead')).toBeFocused();
  await expect(btn(page, 'Ear')).toHaveAttribute('aria-pressed', 'false');
  await expect(btn(page, 'Ear')).not.toHaveCSS('background-color', selectedColor);

  await expect(btn(page, 'Unspecified')).toHaveCount(0);
  await btn(page, 'Forehead').click();
  await expect(btn(page, 'Forehead')).toHaveAttribute('aria-pressed', 'false');
  await expect(btn(page, 'Forehead')).not.toHaveCSS('background-color', selectedColor);
  await expect(main(page).getByRole('group', { name: 'Method (optional)' }).getByRole('button', { pressed: true })).toHaveCount(0);
  await saveReading(page).click();
  await expect.poll(async () => (await ofKind(page, 'temperature')).find((row) => row.id !== READING_ID)?.details).toMatchObject({ method: null });
});

test('N-01 F-11 Meds and Temp share a Home row and label the Timeline filters and entries', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await fixClock(context);
  await open(page, baseURL);
  const quick = main(page).getByRole('region', { name: 'Quick log' });
  const [feed, solids, meds, temp] = await Promise.all(['Feed', 'Solids', 'Meds', 'Temp'].map((name) =>
    quick.getByRole('button', { name, exact: true }).boundingBox()));
  expect(meds!.y).toBe(temp!.y);
  expect(meds!.x).toBe(feed!.x);
  expect(temp!.x).toBe(solids!.x);
  expect(meds!.width).toBeCloseTo(feed!.width);
  expect(temp!.width).toBeCloseTo(solids!.width);
  expect(meds!.height).toBeGreaterThanOrEqual(72);
  expect(temp!.height).toBeGreaterThanOrEqual(72);

  await putRaw(page, 'entries', stored(medicine()));
  await putRaw(page, 'entries', stored(temperature()));
  await goTo(page, '#/timeline');
  await btn(page, 'Meds').click();
  await expect(main(page).getByRole('button', { name: /Meds · Sample infant/ })).toBeVisible();
  await expect(main(page).getByRole('button', { name: /Temp ·/ })).toHaveCount(0);
  await btn(page, 'Temp').click();
  await expect(main(page).getByRole('button', { name: /Temp · / })).toBeVisible();
  await expect(main(page).getByRole('button', { name: /Meds ·/ })).toHaveCount(0);
});

test('F-10 F-13 F-20 N-03 two-tap temperature repeat displays metric and saves the exact recorded US pair', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await temperatureForm(page);
  await expect(reading(page)).toHaveValue('');
  await expect(main(page).getByText(/°F/).first()).toBeVisible();
  await reading(page).fill('98.625');
  await btn(page, 'Ear').click();
  expect(await ofKind(page, 'temperature')).toEqual([]);
  await saveReading(page).click();
  await expect.poll(() => ofKind(page, 'temperature')).toHaveLength(1);
  const [first] = await ofKind(page, 'temperature');
  expect(first).toMatchObject({ start: T, end: null, endZone: null, running: 0, details: { reading: { value: 98.625, unit: 'f' }, method: 'ear' } });
  await expect(main(page).getByText(/98\.6\d*\s*°F/).first()).toBeVisible();

  await goTo(page, '#/settings');
  const metric = main(page).getByRole('radio', { name: /metric/i });
  await metric.click();
  await expect(metric).toBeChecked();
  await goTo(page, '#/');
  await expect(main(page).getByText(/37(?:\.0\d*)?\s*°C/).first()).toBeVisible();

  await setNow(context, T + 20 * MIN);
  await btn(page, 'Temp').click();
  await expect(main(page).getByText(/last recorded reading.*10:00\s*PM/i)).toBeVisible();
  await expect(main(page).getByText(/98\.625\s*°F/).first()).toBeVisible();
  expect(await ofKind(page, 'temperature')).toHaveLength(1);
  await saveReading(page).click();
  await expect.poll(() => ofKind(page, 'temperature')).toHaveLength(2);
  const repeat = (await ofKind(page, 'temperature')).find((row) => row.id !== first!.id);
  expect(repeat).toMatchObject({ start: T + 20 * MIN, details: first!.details });

  await goTo(page, '#/timeline');
  await btn(page, 'Temp').click(); // Timeline filter
  await expect(main(page).getByText(/37(?:\.0\d*)?\s*°C/).first()).toBeVisible();
  await edit(page, 'temperature', first!.id);
  await expect(reading(page)).toHaveValue('98.625');
  await expect(main(page).getByText(/°F/).first()).toBeVisible();
});

for (const method of ['Rectal', 'Forehead', 'Ear', 'Armpit', null] as const) {
  test(`F-20 F-11 a first temperature with method ${method ?? 'unspecified'} is saved and appears in Timeline`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await temperatureForm(page);
    await reading(page).fill('98.5');
    if (method) await btn(page, method).click();
    await saveReading(page).click();
    await expect.poll(async () => (await ofKind(page, 'temperature'))[0]?.details).toEqual({
      reading: { value: 98.5, unit: 'f' }, method: method?.toLowerCase() ?? null,
    });
    await goTo(page, '#/timeline');
    await expect(main(page).getByText(/98\.5\s*°F/i).first()).toBeVisible();
    if (method) await expect(main(page).getByText(new RegExp(`\\b${method}\\b`, 'i')).first()).toBeVisible();
    else await expect(main(page).getByText(/\b(rectal|forehead|ear|armpit)\b/i)).toHaveCount(0);
  });
}

test('F-06 F-13 F-20 late temperature history preserves manual reading and clears only the stale method on save', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 98.625, unit: 'f' } })));
  await temperatureForm(page);
  await expect(reading(page)).toHaveValue('98.625');
  await inOneTask(page, [
    { act: 'type', el: main(page).getByRole('group', { name: 'Time', exact: true }).locator('input[inputmode="numeric"]'), value: '9:55' },
    { act: 'change', el: main(page).getByRole('group', { name: 'Time', exact: true }).locator('input[inputmode="numeric"]') },
    { act: 'type', el: reading(page), value: '97.75' },
  ]);
  await expect(reading(page)).toHaveValue('97.75');
  await inOneTask(page, [{ act: 'click', el: saveReading(page) }], {
    id: READING_ID, set: { localSeq: 2 }, details: { method: 'armpit', reading: { value: 96.125, unit: 'f' } },
  });
  await expect(main(page).getByRole('alert').filter({ hasText: 'The reading history changed, so the method was cleared. Your reading is kept.' })).toBeVisible();
  await expect(reading(page)).toHaveValue('97.75');
  await expect(btn(page, 'Ear')).toHaveAttribute('aria-pressed', 'false');
  await expect(btn(page, 'Armpit')).toHaveAttribute('aria-pressed', 'false');
  expect(await ofKind(page, 'temperature')).toHaveLength(1);
  await btn(page, 'Armpit').click();
  await saveReading(page).click();
  await expect.poll(async () => (await ofKind(page, 'temperature')).find((row) => row.id !== READING_ID)?.details).toMatchObject({
    reading: { value: 97.75, unit: 'f' }, method: 'armpit',
  });
});

test('S-18 D-11 Home independently expires UTC event-time tiles across midnight and spring DST', async ({ page, context, baseURL }) => {
  // 04:30 EDT after the spring jump. Medicine was 03:30 EST the prior day, 24 elapsed hours less 200 ms.
  const now = Date.UTC(2027, 2, 14, 8, 30);
  const day = 24 * HOUR;
  // Let Dexie's initial live query finish before freezing time at the expiry boundary.
  await context.clock.install({ time: now - MIN });
  await open(page, baseURL);
  const med = (n: number, name: string, over: Record<string, unknown>) => stored(medicine(n, {
    medicineName: name, medicineProductId: null,
  }, { createdAt: now, updatedAt: now, ...over }));
  for (const row of [
    med(710, 'Backdated', { start: now - day - 1 }),
    med(711, 'Winner', { start: now - day + 200 }),
    med(712, 'Future', { start: now + HOUR }),
    med(713, 'Deleted', { start: now - MIN, deleted: 1 }),
    med(714, 'Malformed', { start: now - MIN, details: null }),
    stored(temperature(715, { reading: { value: 98.5, unit: 'f' } }, { start: now - 2 * HOUR, createdAt: now, updatedAt: now })),
  ]) await putRaw(page, 'entries', row);
  await page.reload();
  await expect(lastMedicine(page)).toBeVisible();
  await expect(lastTemperature(page)).toBeVisible();
  await context.clock.pauseAt(now);
  await expect(main(page).getByText('Winner', { exact: true })).toBeVisible();
  await expect(main(page).getByText(/23 h\s*59 min ago/)).toBeVisible();
  await expect(main(page).getByText(/2 h 0 min ago/)).toBeVisible();
  await context.clock.runFor(199);
  expect(await page.evaluate(() => Date.now())).toBe(now + 199);
  await expect(lastMedicine(page)).toBeVisible();
  await context.clock.runFor(1);
  expect(await page.evaluate(() => Date.now())).toBe(now + 200);
  await expect(lastMedicine(page).filter({ visible: true })).toHaveCount(0);
  await expect(lastTemperature(page)).toBeVisible();
  await context.clock.fastForward(22 * HOUR);
  await expect(lastTemperature(page).filter({ visible: true })).toHaveCount(0);
  await expect(btn(page, 'Meds')).toBeVisible();
  await expect(btn(page, 'Temp')).toBeVisible();
});

test('F-21 N-01 P-10 the temperature picker stacks readings beneath date controls on a narrow phone', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 98.5, unit: 'f' } })));
  await putRaw(page, 'entries', stored(temperature(713, { reading: { value: 99.5, unit: 'f' }, method: null })));
  await putRaw(page, 'entries', stored(temperature(714, { reading: { value: 97.5, unit: 'f' } }, { start: T - 24 * HOUR })));
  await btn(page, 'Meds').click();
  await btn(page, 'Tylenol').click();
  await btn(page, 'mL').click();
  await dose(page).fill('2.125');
  await pickReading(page).click();
  const picker = temperaturePicker(page);
  const prev = picker.getByRole('button', { name: 'Previous day' });
  const next = picker.getByRole('button', { name: 'Next day' });
  const first = picker.getByRole('button', { name: /98\.5\s*°F.*ear/i });
  const second = picker.getByRole('button', { name: /99\.5\s*°F/i });
  await expect(next).toBeDisabled();
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  const [panel, dateControl, firstReading, secondReading, value, metadata] = await Promise.all([
    bounds(picker), bounds(prev), bounds(first), bounds(second),
    bounds(first.getByText('98.5 °F', { exact: true })), bounds(first.getByText(/ear/i)),
  ]);
  const [top, bottom] = firstReading.y < secondReading.y ? [firstReading, secondReading] : [secondReading, firstReading];
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(320);
  expect(top.y).toBeGreaterThanOrEqual(dateControl.y + dateControl.height);
  expect(bottom.y).toBeGreaterThanOrEqual(top.y + top.height);
  expect(metadata.y).toBeGreaterThanOrEqual(value.y + value.height);
  expect(top.width).toBeGreaterThan(240);
  expect(bottom.width).toBeCloseTo(top.width);
  expect(await picker.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);

  await prev.click();
  const priorReading = picker.getByRole('button', { name: /97\.5\s*°F/i });
  await expect(priorReading).toBeVisible();
  await next.click();
  await expect(first).toBeVisible();
  await prev.click();
  await priorReading.click();
  await expect(picker).toBeHidden();
  await expect(btn(page, 'Clear linked reading')).toBeVisible();
  await pickReading(page).click();
  await picker.getByRole('button', { name: 'Cancel' }).click();
  await expect(picker).toBeHidden();
  await saveDose(page).click();
  await expect.poll(async () => (await ofKind(page, 'medicine'))[0]?.details).toEqual({
    medicineName: 'Tylenol', medicineProductId: null, dose: { value: 2.125, unit: 'ml' }, temperatureEntryId: eid(714),
  });
});

test('F-21 the temperature picker opens on the backdated dose day and excludes a reading moved to another day', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 98.5, unit: 'f' } }, { start: T - 24 * HOUR })));
  await putRaw(page, 'entries', stored(temperature(713, { reading: { value: 99.5, unit: 'f' } }, { start: T - 24 * HOUR })));
  await btn(page, 'Meds').click();
  await dose(page).waitFor();
  await setTime(page, 'Time', '2027-01-14T21:55');
  // Simulate the newer version observed by the picker when it resolves the selected day's IDs.
  await page.evaluate(({ id, newStart }) => {
    const get = IDBObjectStore.prototype.get;
    const readResult = Object.getOwnPropertyDescriptor(IDBRequest.prototype, 'result')!.get!;
    IDBObjectStore.prototype.get = function (key) {
      const result = get.call(this, key);
      if (this.name === 'entries' && key === id) {
        Object.defineProperty(result, 'result', { get() {
          const row = readResult.call(result);
          return row && { ...row, start: newStart, localSeq: row.localSeq + 1 };
        } });
      }
      return result;
    };
  }, { id: READING_ID, newStart: T - MIN });
  await pickReading(page).click();
  const picker = temperaturePicker(page);
  await expect(picker.getByText('Yesterday', { exact: true })).toBeVisible();
  await expect(picker.getByRole('button', { name: /99\.5\s*°F/ })).toBeVisible();
  await expect(picker.getByRole('button', { name: /98\.5\s*°F/ })).toHaveCount(0);
});

test('F-21 F-07 a changed link target requires reselecting the displayed reading before the dose saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 98.5, unit: 'f' } })));
  await expect(btn(page, 'Meds')).toBeVisible();
  await btn(page, 'Meds').click();
  await btn(page, 'Tylenol').click();
  await btn(page, 'mL').click();
  await dose(page).fill('2.125');
  await pickReading(page).click();
  await btn(page, /98\.5\s*°F/).click();
  await inOneTask(page, [{ act: 'click', el: saveDose(page) }], {
    id: READING_ID, set: { localSeq: 2 }, details: { reading: { value: 99.5, unit: 'f' } },
  });
  await expect(changed(page).first()).toBeVisible();
  expect(await ofKind(page, 'medicine')).toEqual([]);
  await pickReading(page).click();
  await btn(page, /99\.5\s*°F/).click();
  await saveDose(page).click();
  await expect.poll(async () => (await ofKind(page, 'medicine'))[0]?.details).toEqual({
    medicineName: 'Tylenol', medicineProductId: null, dose: { value: 2.125, unit: 'ml' }, temperatureEntryId: READING_ID,
  });
});

test('F-21 F-07 an existing link can be cleared after a changed target prevents replacement', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const id = eid(711);
  await putRaw(page, 'entries', stored(medicine(711, { temperatureEntryId: READING_ID })));
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 98.5, unit: 'f' } })));
  await putRaw(page, 'entries', stored(temperature(713, { reading: { value: 99.5, unit: 'f' } })));
  await edit(page, 'medicine', id);
  await pickReading(page).click();
  await temperaturePicker(page).getByRole('button', { name: /99\.5\s*°F/ }).click();
  await inOneTask(page, [{ act: 'click', el: saveEdit(page) }], {
    id: eid(713), set: { localSeq: 2 }, details: { reading: { value: 99.75, unit: 'f' } },
  });
  await expect(changed(page).first()).toBeVisible();
  expect((await entryOf(page, id))?.details).toMatchObject({ temperatureEntryId: READING_ID });
  await btn(page, 'Clear linked reading').click();
  await saveEdit(page).click();
  await expect.poll(async () => (await entryOf(page, id))?.details.temperatureEntryId).toBeNull();
});

for (const action of ['edit', 'delete'] as const) {
  test(`F-07 D-05 N-09 a stale ${action} preserves the corrected row; undo restores the actual pre-write record`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    const id = eid(711);
    await putRaw(page, 'entries', stored(medicine(711, { temperatureEntryId: READING_ID })));
    await edit(page, 'medicine', id);
    await expect(unavailable(page)).toBeVisible();
    if (action === 'edit') await (await openComment(page)).fill('New comment');
    const op = action === 'edit' ? saveEdit(page) : btn(page, 'Delete');
    await inOneTask(page, [{ act: 'click', el: op }], {
      id, set: { localSeq: 2, comment: 'Concurrent correction' }, details: { dose: { value: 3.125, unit: 'mg' } },
    });
    await expect(changed(page).first()).toBeVisible();
    const corrected = await entryOf(page, id);
    expect(corrected).toMatchObject({ localSeq: 2, deleted: 0, comment: 'Concurrent correction', details: {
      dose: { value: 3.125, unit: 'mg' }, temperatureEntryId: READING_ID,
    } });
    await goTo(page, '#/');
    await edit(page, 'medicine', id);
    await expect(dose(page)).toHaveValue('3.125');
    if (action === 'edit') await (await openComment(page)).fill('Reviewed comment');
    await op.click();
    await expect(undoBtn(page)).toBeVisible();
    await undoBtn(page).click();
    const { localSeq: _seq, updatedAt: _updated, ...before } = corrected;
    await expect.poll(async () => await entryOf(page, id)).toMatchObject(before);
    await edit(page, 'medicine', id);
    await expect(unavailable(page)).toBeVisible();
  });
}

test('F-07 N-09 a medicine edit patches the transaction row and undo restores that exact pre-write snapshot', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const id = eid(711);
  await putRaw(page, 'entries', stored(medicine(711, { temperatureEntryId: READING_ID }, { comment: 'Before edit' })));
  await edit(page, 'medicine', id);
  await expect(unavailable(page)).toBeVisible();
  await (await openComment(page)).fill('After edit');

  // Deliberately retain localSeq so the stale guard lets the surgical edit run. This distinguishes
  // the actual pre-write row from a snapshot copied when the form opened.
  const location = { placeId: null, name: 'Synthetic correction' };
  await patchRaw(page, id, { location });
  const preWrite = await entryOf(page, id);
  await saveEdit(page).click();
  await expect.poll(() => entryOf(page, id)).toMatchObject({ comment: 'After edit', location });
  await undoBtn(page).click();
  await expect.poll(() => entryOf(page, id)).toMatchObject({
    comment: preWrite.comment, start: preWrite.start, startZone: preWrite.startZone, details: preWrite.details, location,
  });
});

test('F-21 D-05 N-09 deleting and undoing a temperature changes link resolution without rewriting the medicine', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const id = eid(711);
  await putRaw(page, 'entries', stored(medicine(711, { temperatureEntryId: READING_ID })));
  await putRaw(page, 'entries', stored(temperature(712, { reading: { value: 98.5, unit: 'f' } })));
  const original = await entryOf(page, id);
  await edit(page, 'medicine', id);
  await expect(main(page).getByText(/98\.5\s*°F/).first()).toBeVisible();
  await edit(page, 'temperature', READING_ID);
  await btn(page, 'Delete').click();
  await expect(undoBtn(page)).toBeVisible();
  await expect.poll(async () => (await entryOf(page, READING_ID)).deleted).toBe(1);
  await edit(page, 'medicine', id);
  await expect(unavailable(page)).toBeVisible();
  await undoBtn(page).click();
  await expect.poll(async () => (await entryOf(page, READING_ID)).deleted).toBe(0);
  await goTo(page, '#/');
  await edit(page, 'medicine', id);
  await expect(main(page).getByText(/98\.5\s*°F/).first()).toBeVisible();
  expect(await entryOf(page, id)).toEqual(original);
});

// #116: the times on the form are home-zone time, with the labelled local time and the age.
test('D-11.22 F-21.8 a Pacific reading read in Eastern shows both times and an age that moves on', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(temperature(712, {}, { start: T - 4 * HOUR, startZone: 'America/Los_Angeles' })));
  await temperatureForm(page);
  const source = main(page).getByText(/^Last recorded/);
  await expect(source).toHaveText('Last recorded reading and method · Jan 15, 6:00 PM (3:00 PM PST) · 4 h 0 min ago · 37.0625 °C');
  await setNow(context, T + HOUR);
  await expect(source).toHaveText('Last recorded reading and method · Jan 15, 6:00 PM (3:00 PM PST) · 5 h 0 min ago · 37.0625 °C');
});

// #116: the form never calls a reading "last" when a newer recorded one is already in the past.
const sourceLine = (page: Page) => main(page).getByText(/^(Last|Earlier) recorded/);
const newestReading = (page: Page) => main(page).getByText(/^Newest recorded reading/);
const seedReading = (page: Page, n: number, value: number, start: number) =>
  putRaw(page, 'entries', stored(temperature(n, { reading: { value, unit: 'f' } }, { start })));

test('F-21.22 a backdated temperature form says before this time and states the newest reading time', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedReading(page, 712, 98.5, T - 5 * HOUR);
  await seedReading(page, 713, 99.5, T - 30 * MIN);
  await temperatureForm(page);
  await expect(newestReading(page)).toBeHidden();
  await setTime(page, 'Time', '2027-01-15T21:00');
  await expect(reading(page)).toHaveValue('98.5');
  await expect(sourceLine(page)).toHaveText('Last recorded reading and method before this time · Jan 15, 5:00 PM · 5 h 0 min ago · 98.5 °F');
  await expect(newestReading(page)).toHaveText('Newest recorded reading · Jan 15, 9:30 PM · 30 min ago');
});

const refused = (page: Page) => main(page).getByRole('alert').filter({ hasText: 'A newer reading was recorded, so the reading and method were cleared.' });
const temperatureRows = async (page: Page) => (await ofKind(page, 'temperature')).length;

/** The message and the reading are both on screen, clear of the fixed nav. */
async function expectOnScreen(page: Page, ...shown: Locator[]) {
  const navTop = (await page.locator('.nav').boundingBox())!.y;
  for (const el of shown) {
    await expect.poll(async () => { const b = (await el.boundingBox())!; return b.y >= 0 && b.y + b.height <= navTop; }).toBe(true);
  }
}

/** Taps the button where it is hardest to see what follows: just above the fixed nav, with no scrolling by the test. */
async function tapAtBottom(page: Page, button: Locator) {
  const navTop = (await page.locator('.nav').boundingBox())!.y;
  await button.evaluate((el, edge) => {
    window.scrollBy(0, el.getBoundingClientRect().bottom - edge);
    (el as HTMLButtonElement).click();
  }, navTop);
}

/** The first Save after a newer reading is refused and clears the copy; only an entered reading saves. */
async function refusedThenSaved(page: Page, at: number) {
  await tapAtBottom(page, saveReading(page));
  await expect(refused(page)).toBeVisible();
  await expect(reading(page)).toHaveValue('');
  await expect(btn(page, 'Ear')).toHaveAttribute('aria-pressed', 'false');
  await expectOnScreen(page, refused(page), reading(page));
  expect(await temperatureRows(page)).toBe(2);
  await reading(page).fill('100.25');
  await saveReading(page).click();
  await expect.poll(async () => (await ofKind(page, 'temperature')).find((row) => row.start === at)?.details)
    .toEqual({ reading: { value: 100.25, unit: 'f' }, method: null });
  expect(await temperatureRows(page)).toBe(3);
}

/** The copy from 5:00 PM is still what the form shows. */
async function expectOldCopy(page: Page) {
  await expect(reading(page)).toHaveValue('98.5');
  await expect(btn(page, 'Ear')).toHaveAttribute('aria-pressed', 'true');
  await expect(btn(page, 'Rectal')).toHaveAttribute('aria-pressed', 'false');
}

const seedNewer = (page: Page, start: number) =>
  putRaw(page, 'entries', stored(temperature(713, { reading: { value: 99.5, unit: 'f' }, method: 'rectal' }, { start })));

test('F-21.23 a reading whose time passes changes the text only, and the old one is not saved unseen', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedReading(page, 712, 98.5, T - 5 * HOUR);
  await seedNewer(page, T + 5 * MIN);
  await temperatureForm(page);
  await expectOldCopy(page);
  await setNow(context, T + 10 * MIN);
  await expect(newestReading(page)).toHaveText('Newest recorded reading · Jan 15, 10:05 PM · 5 min ago');
  await expect(sourceLine(page)).toHaveText('Earlier recorded reading and method · Jan 15, 5:00 PM · 5 h 10 min ago · 98.5 °F');
  await expectOldCopy(page);
  await refusedThenSaved(page, T + 10 * MIN);
});

test('F-21.25 a reading saved in another tab changes the text only, and the old one is not saved unseen', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedReading(page, 712, 98.5, T - 5 * HOUR);
  await temperatureForm(page);
  await expectOldCopy(page);
  const other = await context.newPage();
  await open(other, baseURL);
  await seedNewer(other, T - MIN);
  await expect(newestReading(page)).toHaveText('Newest recorded reading · Jan 15, 9:59 PM · 1 min ago');
  await expect(sourceLine(page)).toHaveText(/^Earlier recorded reading and method/);
  await expectOldCopy(page);
  await refusedThenSaved(page, T);
});

test('F-21.26 a typed reading and method stay, and the newest reading is still stated', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedReading(page, 712, 98.5, T - 5 * HOUR);
  await temperatureForm(page);
  await reading(page).fill('97.25');
  await btn(page, 'Armpit').click();
  await seedReading(page, 714, 101.5, T - MIN);
  await expect(newestReading(page)).toHaveText('Newest recorded reading · Jan 15, 9:59 PM · 1 min ago');
  await expect(sourceLine(page)).toBeHidden();
  await expect(reading(page)).toHaveValue('97.25');
  await expect(btn(page, 'Armpit')).toHaveAttribute('aria-pressed', 'true');
});

test('F-21.27 a temperature form opened empty stays empty when a reading appears', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await temperatureForm(page);
  await expect(reading(page)).toHaveValue('');
  await seedNewer(page, T - MIN);
  await expect(newestReading(page)).toHaveText('Newest recorded reading · Jan 15, 9:59 PM · 1 min ago');
  await expect(reading(page)).toHaveValue('');
  await expect(btn(page, 'Rectal')).toHaveAttribute('aria-pressed', 'false');
  await expect(sourceLine(page)).toBeHidden();
  await saveReading(page).click();
  expect(await temperatureRows(page)).toBe(1);
});
