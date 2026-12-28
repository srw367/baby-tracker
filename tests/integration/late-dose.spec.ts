// #208: a copied dose is never saved unless it was on the screen long enough to read (F-21). The history read is held
// from outside the app and released after a set time on the stopped page clock. Real taps. Made-up data only.
import { test, expect, devices, type Page } from '@playwright/test';
import { btn, fixClock, goTo, HOUR, main, MIN, ofKind, open, putRaw, setNow, T } from './support';
import { eid, stored } from '../fixtures/export-builders';
import { medicine, product, PRODUCT_LABEL } from '../fixtures/phase-1b';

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
/** The note when the form shows a dose already: the last one is only stated. */
const bare = (page: Page, name: string, amount: string) => main(page).getByText(new RegExp(`^${name} ${amount.replace('.', '\\.')} · .*recorded dose`));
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
  await expect(bare(page, PRODUCT_LABEL, '1.375 mL')).toBeVisible();
  await expect(main(page)).not.toContainText(/Not filled in|Tap the medicine to fill/);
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
    expect(await boxOf(page)).toEqual(offered);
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
    expect(await boxOf(page)).toEqual(before);
  });
}

// ---- a change that comes by itself moves no control and never scrolls the page

/** Where every control and the Optional heading are, and the scroll: all of it must stand. */
const layout = (page: Page) =>
  page.evaluate(() => ({
    scroll: window.scrollY,
    at: Array.from(document.querySelectorAll<HTMLElement>('main button, main input, main h3, main h4, main legend, main .optional-group > *:first-child'))
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => `${(el.textContent || el.getAttribute('aria-label') || '').replace(/\d+:\d+/, 'h:mm')} ${Math.round(el.getBoundingClientRect().x)},${Math.round(el.getBoundingClientRect().y)}`),
  }));
const newestShown = (page: Page) => main(page).getByText(/^Newest recorded dose/).filter({ visible: true });
const chip = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const optional = (page: Page) => main(page).getByText('Optional', { exact: true });

const TARGETS = {
  medicine: (page: Page) => chip(page, SECOND_LABEL),
  'dose field': dose,
  Save: save,
  'Optional heading': optional,
};
/** `later`: a dose's time passes and a tick brings it. `tab`: another tab saves one. */
const ARRIVALS = ['tick', 'tab'] as const;

for (const size of [...SIZES, { width: 390, height: 844 }]) {
  for (const arrival of ARRIVALS) {
    for (const [target, locate] of Object.entries(TARGETS)) {
      test(`F-21.51 medicine ${size.width}x${size.height}: a tap on the ${target} just as a ${arrival} brings a dose goes where it was aimed`, async ({ page, context, baseURL }) => {
        await page.setViewportSize(size);
        await fixClock(context);
        await seed(page, baseURL);
        const newer = stored(medicine(713, { dose: { value: 6.125, unit: 'mg' } }, { start: arrival === 'tick' ? T + 5 * MIN : T - MIN, doseHistoryConfirmed: 1 }));
        if (arrival === 'tick') await putRaw(page, 'entries', newer);
        await btn(page, 'Meds').click();
        await expect(dose(page)).toHaveValue('1.375');
        const el = locate(page);
        await el.evaluate((n) => n.scrollIntoView({ block: 'center' }));
        const box = (await el.boundingBox())!;
        const before = await layout(page);

        if (arrival === 'tick') await setNow(context, T + 10 * MIN);
        else {
          const other = await context.newPage();
          await open(other, baseURL);
          await putRaw(other, 'entries', newer);
        }
        await expect(newestShown(page)).toHaveCount(1);
        expect(await layout(page), 'a control moved, or the page scrolled').toEqual(before);
        await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
        await page.waitForTimeout(500);

        if (target === 'medicine') {
          await expect(chip(page, SECOND_LABEL)).toHaveAttribute('aria-pressed', 'true');
          await expect(dose(page)).toHaveValue('2.5');
          expect(await count(page)).toBe(3);
        } else if (target === 'dose field') {
          await expect(dose(page)).toBeFocused();
          await expect(dose(page)).toBeInViewport();
          expect(await count(page)).toBe(3);
        } else if (target === 'Save') {
          // The copy is stale: the check at save time refuses it.
          await expect(main(page).getByRole('alert')).toContainText('A newer dose was recorded');
          expect(await count(page)).toBe(3);
        } else {
          await expect(dose(page)).toHaveValue('1.375');
          await expect(chip(page, PRODUCT_LABEL)).toHaveAttribute('aria-pressed', 'true');
          expect(await count(page)).toBe(3);
        }
      });
    }
  }
}

for (const size of [...SIZES, { width: 390, height: 797 }, { width: 390, height: 844 }]) {
  test(`F-21.52 medicine ${size.width}x${size.height}: after a late opening, the tick that states the newest dose moves nothing`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(size);
    await fixClock(context);
    await openLate(page, baseURL, 1500);
    await land(page);
    await expect(note(page)).toBeAttached();
    await chip(page, SECOND_LABEL).evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const box = (await chip(page, SECOND_LABEL).boundingBox())!;
    const before = await layout(page);
    await page.clock.runFor(61_000);
    await expect(newestShown(page)).toHaveCount(1);
    expect(await layout(page), 'a control moved, or the page scrolled').toEqual(before);
    await page.clock.resume();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(chip(page, SECOND_LABEL)).toHaveAttribute('aria-pressed', 'true');
    await expect(dose(page)).toHaveValue('2.5');
  });
}

test('F-21.53 medicine: a line that a tick could not place is put in its place by the parent\'s next action', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await copiedForm(page, baseURL);
  const other = await context.newPage();
  await open(other, baseURL);
  await putRaw(other, 'entries', stored(medicine(713, {}, { start: T - MIN, doseHistoryConfirmed: 1 })));
  await expect(newestShown(page)).toHaveCount(1);
  await btn(page, 'mL').click();
  await expect(newestShown(page)).toHaveCount(1);
  const [line, button] = [(await newestShown(page).boundingBox())!, await boxOf(page)];
  expect(line.y, 'the newest dose is said above Save').toBeLessThan(button.y);
});

test('F-21.54 medicine: typing after a late read leaves a note that only states the last dose', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await copiedForm(page, baseURL);
  await chooseSecond(page, 1500);
  await land(page);
  await expect(note(page)).toBeVisible();
  await dose(page).fill('3.5');
  await expect(bare(page, SECOND_LABEL, '2.5 mL')).toBeVisible();
  await expect(main(page)).not.toContainText(/Not filled in|Tap the medicine to fill/);
  await page.clock.resume();
  await chip(page, SECOND_LABEL).click();
  await expect(dose(page)).toHaveValue('3.5');
});

test('F-21.55 medicine: the late note follows a newer dose of the same medicine', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await copiedForm(page, baseURL);
  await chooseSecond(page, 1500);
  await land(page);
  await expect(note(page)).toContainText('2.5 mL');
  await page.clock.resume();
  const other = await context.newPage();
  await open(other, baseURL);
  const second = { medicineName: SECOND_LABEL, medicineProductId: SECOND, dose: { value: 6.125, unit: 'mg' } };
  await putRaw(other, 'entries', stored(medicine(713, second, { start: T - MIN, doseHistoryConfirmed: 1 })));
  await expect(note(page)).toContainText('6.125 mg');
  await expect(note(page)).not.toContainText('2.5 mL');
});

test('F-21.56 medicine: the late note is announced once, not again as its age changes', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await copiedForm(page, baseURL);
  await chooseSecond(page, 1500);
  await land(page);
  const said = main(page).getByRole('status').filter({ hasText: 'at the end of the form' });
  await expect(said).toHaveCount(1);
  const first = await said.textContent();
  const shown = await note(page).textContent();
  await setNow(context, T + 30 * MIN);
  await page.clock.runFor(1100);
  await expect(note(page)).not.toHaveText(shown!);
  await expect(said).toHaveCount(1);
  expect(await said.textContent()).toBe(first);
});

for (const size of SIZES) {
  test(`F-21.57 medicine ${size.width}x${size.height}: the late note is not scrolled to, and can be scrolled clear of the nav`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(size);
    await fixClock(context);
    await copiedForm(page, baseURL);
    await chooseSecond(page, 1500);
    const scroll = await page.evaluate(() => window.scrollY);
    await land(page);
    await expect(note(page)).toBeAttached();
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const [n, nav] = [(await note(page).boundingBox())!, (await page.locator('.nav').boundingBox())!];
    expect(n.y).toBeGreaterThanOrEqual(0);
    expect(n.y + n.height).toBeLessThanOrEqual(nav.y);
  });
}
