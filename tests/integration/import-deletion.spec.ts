import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fHome, fHomeZone, fSetting, stored, tomb, type Rec } from '../fixtures/export-builders';
import { medicine, product, stampV3 } from '../fixtures/phase-1b';
import {
  HOUR,
  IMG,
  MIN,
  T,
  asFile,
  boxOf,
  cspViolations,
  deletionBlock,
  dumpAll,
  envelope,
  expectTouchTarget,
  fileDiaper,
  fixClock,
  main,
  open,
  openImport,
  pickFile,
  putRaw,
  recordCsp,
  watchPage,
} from './transfer-support';

// #202 (D-09, D-05, F-21; docs/design/export-import.md 8.2): the import screen names the medicine entries a file
// deletes, in the deletion warning and again in the last confirmation. WebKit, iPhone profile. Synthetic data only.
// The clock is fixed at T = 2027-01-16T03:00Z (10:00 PM EST, 15 Jan 2027).
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DIAPER = '00000001-0000-4000-8000-000000000001';

/** With nothing new the button reads "Import delete N". */
const importButton = (page: Page) => main(page).getByRole('button', { name: /^Import .*delete \d/ });

const confirmButton = (page: Page) => main(page).getByRole('button', { name: 'Delete and import' });
const lines = (page: Page) => main(page).locator('.deleted-medicine li');
const fileOf = (entries: Rec[]) => asFile(envelope({ entries, places: [stampV3(fHome())], sharedSettings: [stampV3(fHomeZone())] }));

async function seed(page: Page, ...entries: Rec[]) {
  await putRaw(page, 'sharedSettings', stored(product()));
  for (const e of entries) await putRaw(page, 'entries', stored(e));
}
async function start(page: Page, context: Parameters<typeof fixClock>[0], baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
}

test.describe('D-09.95 F-21 the medicine entries a file deletes are named', () => {
  test('D-09.95 two medicines and a diaper: both medicines are named with dose and time in both steps, and keep this phone\'s values', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    const older = medicine(711, { medicineName: 'Tylenol', medicineProductId: null, dose: { value: 2.5, unit: 'ml' } }, { start: T - 3 * HOUR });
    const newer = medicine(712, { medicineName: 'Motrin', medicineProductId: null, dose: { value: 40, unit: 'mg' } }, { start: T - HOUR, createdBy: OTHER });
    const diaper = fileDiaper(DIAPER, T - 2 * HOUR);
    await seed(page, older, newer, diaper);
    const before = await dumpAll(page);
    await openImport(page, baseURL);
    // The file has the values from before this phone's correction.
    const inFile = medicine(711, { medicineName: 'Tylenol', medicineProductId: null, dose: { value: 5, unit: 'ml' } }, { start: T - 4 * HOUR });
    await pickFile(page, fileOf([tomb(inFile), tomb(newer), tomb(diaper)]));

    const expected = ['Motrin · 40 mg · Jan 15, 9:00 PM · Other phone', 'Tylenol · 2.5 mL · Jan 15, 7:00 PM · Other phone'];
    await expect(deletionBlock(page)).toContainText('Diapers 1 · Medicine 2');
    await expect(lines(page)).toHaveText(expected);
    await expect(deletionBlock(page).locator('li')).toHaveText(expected);
    expect(await dumpAll(page)).toEqual(before);

    await importButton(page).click();
    await expect(main(page).getByText('Delete 3 entries on this phone?')).toBeVisible();
    await expect(lines(page)).toHaveText(expected);
    expect(await dumpAll(page)).toEqual(before);

    await confirmButton(page).click();
    await expect(main(page).getByText(/Imported: 0 new, 3 deleted/)).toBeVisible();
    const after = new Map((await dumpAll(page)).entries.map((e) => [e.id as string, e]));
    expect(after.get(older.id as string)).toEqual({ ...older, deleted: 1, dirty: 1, localSeq: 2 });
    expect(after.get(newer.id as string)!.deleted).toBe(1);
  });

  test('D-09.95 F-09 D-11 parent names, the home time zone, and an entry logged in another zone', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    const dose = medicine(711, {}, { start: T - HOUR, startZone: 'America/Los_Angeles', createdBy: OTHER });
    await seed(page, dose);
    const home = (await dumpAll(page)).sharedSettings.find((s) => s.key === 'homeZone')!;
    await putRaw(page, 'sharedSettings', { ...home, value: 'America/Chicago', localSeq: 2 });
    await putRaw(page, 'sharedSettings', stored(stampV3(fSetting(`parentName:${OTHER}`, IMG))));
    await openImport(page, baseURL);
    await pickFile(page, fileOf([tomb(dose)]));
    await expect(lines(page)).toHaveText([`Sample infant 160 mg/5 mL · 1.375 mL · Jan 15, 8:00 PM (6:00 PM PST) · ${IMG}`]);
    await expect(lines(page).locator('bdi', { hasText: IMG })).toHaveCount(1);
  });

  test('D-09.95 P-09 a name with HTML shows as text, and a damaged medicine entry is named with the file\'s values', async ({ page, context, baseURL }) => {
    await fixClock(context);
    const watch = watchPage(page);
    await recordCsp(page);
    await open(page, baseURL, '#/settings');
    const hostile = medicine(711, { medicineName: IMG, medicineProductId: null }, { start: T - HOUR });
    const damaged = medicine(712, { medicineName: 'From the file', medicineProductId: null }, { start: T - 2 * HOUR });
    await seed(page, hostile, { ...damaged, details: null });
    await openImport(page, baseURL);
    await pickFile(page, fileOf([tomb(hostile), tomb(damaged)]));
    for (const step of ['warning', 'confirmation']) {
      if (step === 'confirmation') await importButton(page).click();
      await expect(lines(page), step).toHaveText([
        `${IMG} · 1.375 mL · Jan 15, 9:00 PM · Other phone`,
        'From the file · 1.375 mL · Jan 15, 8:00 PM · Other phone',
      ]);
      await expect(lines(page).first().locator('bdi', { hasText: IMG }), step).toHaveCount(1);
      expect(await page.locator('#app img').count(), step).toBe(0);
    }
    expect(watch.dialogs).toEqual([]);
    expect(await cspViolations(page)).toEqual([]);
  });

  test('D-09.95 N-01 51 medicines on a small screen: 50 named and one more, the confirmation is reached and pressed, and nothing moves under a finger', async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await start(page, context, baseURL);
    const doses = Array.from({ length: 51 }, (_, i) =>
      medicine(800 + i, { medicineName: `A very long synthetic medicine name number ${i + 1} 160 mg/5 mL`, medicineProductId: null }, { start: T - (i + 1) * MIN }));
    await seed(page, ...doses);
    const before = await dumpAll(page);
    await openImport(page, baseURL);
    await pickFile(page, fileOf(doses.map((d) => tomb(d))));
    await expect(lines(page)).toHaveCount(50);
    await expect(lines(page).first()).toContainText('number 1 ');
    await expect(deletionBlock(page)).toContainText('and 1 more medicine entry');

    // A double tap on "Import ..." never reaches the confirmation's button.
    const go = importButton(page);
    await go.scrollIntoViewIfNeeded();
    const at = await boxOf(go, 'Import');
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
    // The confirmation opens at its question, with the newest entry below it.
    await expect(main(page).getByText('Delete 51 entries on this phone?')).toBeInViewport();
    await expect(lines(page).first()).toBeInViewport();
    await expect(lines(page)).toHaveCount(50);
    await expect(main(page).getByText('and 1 more medicine entry')).toBeAttached();
    expect(await dumpAll(page)).toEqual(before);

    const where = () => confirmButton(page).evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const first = await where();
    await page.waitForTimeout(1000);
    expect(await where()).toBe(first);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

    // Scrolled to the end, both buttons are clear of the nav and big enough.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expectTouchTarget(confirmButton(page), 'Delete and import');
    await expectTouchTarget(main(page).getByRole('button', { name: 'Back', exact: true }), 'Back');
    const box = await boxOf(confirmButton(page), 'Delete and import');
    const nav = await page.locator('nav.nav').boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(nav ? nav.y : 568);
    await confirmButton(page).click();
    await expect(main(page).getByText(/Imported: 0 new, 51 deleted/)).toBeVisible();
  });
});
