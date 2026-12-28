// #208: a copied dose is never saved unless it was on the screen long enough to read (F-21). The history read is held
// from outside the app and released after a set time on the stopped page clock. Real taps. Made-up data only.
import { test, expect, devices, type Page } from '@playwright/test';
import { btn, fixClock, goTo, HOUR, main, MIN, ofKind, open, putRaw, T } from './support';
import { eid, stored } from '../fixtures/export-builders';
import { medicine, product } from '../fixtures/phase-1b';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const SECOND = eid(720);
const SECOND_LABEL = 'Sample syrup';
type How = 'hold' | 'never' | 'fail';
type Gate = { held: number; release?: boolean };

/** Every history read from now on is held until released, never answers, or fails once released. */
async function lateRead(page: Page, how: How = 'hold') {
  await page.evaluate((how) => {
    const gate: Gate = { held: 0 };
    (window as unknown as { gate: Gate }).gate = gate;
    const orig = IDBIndex.prototype.openCursor;
    IDBIndex.prototype.openCursor = function (this: IDBIndex, ...args: Parameters<typeof orig>) {
      const request = orig.apply(this, args);
      if (this.name !== '[kind+start]') return request;
      gate.held++;
      const store = this.objectStore;
      let handler: ((e: Event) => void) | null = null;
      Object.defineProperty(request, 'onsuccess', { configurable: true, get: () => handler, set: (f) => (handler = f) });
      if (how === 'never') return request;
      let first = true;
      request.addEventListener('success', (ev) => {
        if (!first) return void handler?.call(request, ev);
        first = false;
        const spin = () => {
          store.count().onsuccess = () => {
            if (!gate.release) return spin();
            if (how === 'hold') return void handler?.call(request, ev);
            Object.defineProperty(request, 'result', { configurable: true, get: () => { throw new DOMException('test', 'UnknownError'); } });
            handler?.call(request, ev);
          };
        };
        spin();
      });
      return request;
    };
  }, how);
}
const held = (page: Page) => page.evaluate(() => (window as unknown as { gate: Gate }).gate.held);
/** The held read lands. The page clock stays stopped, so no wait runs out by itself. */
async function land(page: Page) {
  await page.evaluate(() => void ((window as unknown as { gate: Gate }).gate.release = true));
  await page.waitForTimeout(300);
}

const save = (page: Page) => main(page).getByRole('button', { name: 'Save dose given', exact: true, includeHidden: true });
const dose = (page: Page) => main(page).getByRole('textbox', { name: 'Dose' });
const note = (page: Page) => main(page).getByText(/^Not filled in/);
const count = async (page: Page) => (await ofKind(page, 'medicine')).length;
const added = async (page: Page) => (await ofKind(page, 'medicine')).filter((r) => r.start >= T);
/** A press from code: no finger, no scrolling, so the positions taken before it stand. */
const press = (page: Page, name: string) => btn(page, name).evaluate((el) => (el as HTMLElement).click());
const boxOf = async (page: Page) => (await save(page).boundingBox())!;
type Box = Awaited<ReturnType<typeof boxOf>>;
const tapAt = (page: Page, box: Box, spot: 'centre' | 'bottom') =>
  page.touchscreen.tap(box.x + box.width / 2, spot === 'centre' ? box.y + box.height / 2 : box.y + box.height - 2);

async function seed(page: Page, baseURL: string | undefined) {
  await open(page, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'sharedSettings', stored(product(SECOND, SECOND_LABEL)));
  await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - HOUR, doseHistoryConfirmed: 1 })));
  const second = { medicineName: SECOND_LABEL, medicineProductId: SECOND, dose: { value: 2.5, unit: 'ml' } };
  await putRaw(page, 'entries', stored(medicine(721, second, { start: T - 5 * HOUR, doseHistoryConfirmed: 1 })));
}
/** A new form with the first medicine's dose copied, Save in the middle of the screen. */
async function copiedForm(page: Page, baseURL: string | undefined) {
  await seed(page, baseURL);
  await btn(page, 'Meds').click();
  await expect(dose(page)).toHaveValue('1.375');
  await save(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await expect(save(page)).not.toHaveAttribute('aria-disabled', 'true');
}
/** The second medicine chosen; its read is out for `delay` ms. */
async function chooseSecond(page: Page, delay: number, how: How = 'hold') {
  await lateRead(page, how);
  await page.clock.pauseAt(T + MIN);
  await press(page, SECOND_LABEL);
  await expect.poll(() => held(page)).toBeGreaterThan(0);
  if (delay) await page.clock.runFor(delay);
}

const SIZES = [{ width: 320, height: 568 }, { width: 390, height: 664 }];
for (const size of SIZES) {
  for (const delay of [0, 400, 990, 1010, 3000]) {
    for (const where of ['old', 'new'] as const) {
      for (const spot of ['centre', 'bottom'] as const) {
        test(`F-21.42 medicine ${size.width}x${size.height}, read ${delay} ms late: a tap on the ${spot} of Save's ${where} place saves nothing unseen`, async ({ page, context, baseURL }) => {
          await page.setViewportSize(size);
          await fixClock(context);
          await copiedForm(page, baseURL);
          const before = await boxOf(page);
          await chooseSecond(page, delay);
          // Past the limit Save is back before the read lands: the parent aims at it there.
          const offered = delay > 1000 ? await boxOf(page) : before;
          await land(page);
          const after = await boxOf(page);
          await tapAt(page, where === 'old' ? offered : after, spot);
          await page.waitForTimeout(500);

          if (delay > 1000) {
            expect(after, 'Save moved when the slow read landed').toEqual(offered);
            expect(await count(page)).toBe(2);
            await expect(dose(page)).toHaveValue('');
          } else if (delay >= 400) {
            expect(await count(page), 'a dose just filled in was saved').toBe(2);
            await expect(dose(page)).toHaveValue('2.5');
            await page.clock.runFor(900);
            await save(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
            await tapAt(page, await boxOf(page), 'centre');
            await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 2.5, unit: 'ml' } });
          } else {
            // A quick read is as before: what is saved, if anything, is what is shown.
            if (where === 'new') await expect.poll(() => count(page)).toBe(3);
            for (const row of await added(page)) expect(row.details).toMatchObject({ dose: { value: 2.5, unit: 'ml' } });
          }
        });
      }
    }
  }
}

test('F-21.43 medicine: a dose read after the limit is stated below the form, and tapping the medicine fills it in', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await copiedForm(page, baseURL);
  await chooseSecond(page, 3000);
  await land(page);
  await expect(dose(page)).toHaveValue('');
  await expect(note(page)).toHaveText(new RegExp(`^Not filled in, it loaded too late: ${SECOND_LABEL} 2\\.5 mL\\. Last recorded dose · Jan 15, 5:00 PM · 5 h [01] min ago\\. Tap the medicine to fill it in\\.$`));
  await page.clock.resume();
  await btn(page, SECOND_LABEL).click();
  await expect(dose(page)).toHaveValue('2.5');
  await expect(note(page)).toBeHidden();
  await btn(page, 'Save dose given').click();
  await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 2.5, unit: 'ml' } });
});

test('F-21.44 medicine: a dose typed after the limit stays when the read lands, and saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await copiedForm(page, baseURL);
  await chooseSecond(page, 1500);
  await dose(page).fill('3.5');
  await press(page, 'mg');
  await land(page);
  await expect(dose(page)).toHaveValue('3.5');
  await page.clock.resume();
  await btn(page, 'Save dose given').click();
  await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 3.5, unit: 'mg' } });
});

test('F-21.45 medicine: a read that fails after the limit does not move Save', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await copiedForm(page, baseURL);
  await chooseSecond(page, 1500, 'fail');
  const offered = await boxOf(page);
  await land(page);
  await expect(main(page)).toContainText('Could not load the previous entry.');
  expect(await boxOf(page)).toEqual(offered);
});

test('F-21.46 medicine: a time change whose read is late leaves the shown dose as it is', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await copiedForm(page, baseURL);
  await lateRead(page);
  await page.clock.pauseAt(T + MIN);
  await main(page).getByRole('group', { name: 'Time', exact: true }).getByRole('button', { name: /15/ }).evaluate((el) => (el as HTMLElement).click());
  await expect.poll(() => held(page)).toBeGreaterThan(0);
  await page.clock.runFor(1500);
  const offered = await boxOf(page);
  await land(page);
  await expect(note(page)).toBeVisible();
  await expect(dose(page)).toHaveValue('1.375');
  expect(await boxOf(page)).toEqual(offered);
});

/** The first opening of the form, with the history read held for `delay` ms. */
async function openLate(page: Page, baseURL: string | undefined, delay: number, how: How = 'hold') {
  await seed(page, baseURL);
  await goTo(page, '#/settings');
  await expect(btn(page, 'Export backup (JSON)')).toBeVisible();
  await lateRead(page, how);
  await page.clock.pauseAt(T + MIN);
  await goTo(page, '#/log/medicine');
  await expect
    .poll(async () => {
      await page.clock.runFor(1);
      return held(page);
    })
    .toBeGreaterThan(0);
  await page.clock.runFor(delay);
}

test('F-21.47 medicine: opened with a read of 990 ms, the dose shown cannot be saved at once', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await openLate(page, baseURL, 980); // with the clock steps taken while the read starts, just under the limit
  await land(page);
  await expect(dose(page)).toHaveValue('1.375');
  await save(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await tapAt(page, await boxOf(page), 'centre');
  await page.waitForTimeout(500);
  expect(await count(page)).toBe(2);
  await page.clock.runFor(900);
  await tapAt(page, await boxOf(page), 'centre');
  await expect.poll(() => count(page)).toBe(3);
});

for (const delay of [1010, 3000]) {
  test(`F-21.48 medicine: opened with a read of ${delay} ms, the form is there after 1 s and nothing is filled in or moved`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await openLate(page, baseURL, delay);
    await expect(save(page)).toBeVisible();
    await save(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const offered = await boxOf(page);
    await land(page);
    await expect(note(page)).toBeVisible();
    await expect(dose(page)).toHaveValue('');
    // A tick may have stated the newest dose above Save by now: within 2 px, as scrolling lands on whole pixels.
    expect(Math.abs((await boxOf(page)).y - offered.y)).toBeLessThanOrEqual(2);
    await expect(btn(page, SECOND_LABEL)).toHaveAttribute('aria-pressed', 'false');
  });
}

test('F-21.49 medicine: opened with a read that never ends, a typed dose saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await openLate(page, baseURL, 1100, 'never');
  await expect(save(page)).toBeVisible();
  await press(page, SECOND_LABEL);
  await dose(page).fill('3.5');
  await press(page, 'mL');
  await page.clock.runFor(1100);
  await page.clock.resume();
  await btn(page, 'Save dose given').click();
  await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 3.5, unit: 'ml' } });
});

for (const size of SIZES) {
  test(`F-21.50 medicine ${size.width}x${size.height}: a line another tab adds above Save does not move it`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(size);
    await fixClock(context);
    await copiedForm(page, baseURL);
    const before = await boxOf(page);
    const other = await context.newPage();
    await open(other, baseURL);
    await putRaw(other, 'entries', stored(medicine(713, {}, { start: T - MIN, doseHistoryConfirmed: 1 })));
    await expect(main(page).getByText(/^Newest recorded dose/)).toBeAttached();
    // Within 2 px: scrolling lands on whole pixels.
    expect(Math.abs((await boxOf(page)).y - before.y)).toBeLessThanOrEqual(2);
  });
}
