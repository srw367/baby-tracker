// #208: a copied dose is never saved unless it was on the screen long enough to read (F-21, ADR 0033). What the form
// says about the last dose stands above Save; when that changes by itself, or Save moves, Save waits (ADR 0050).
// The history read is held from outside the app and released after a set time on the stopped page clock. Real taps.
// Made-up data only.
import { test, expect, devices, type Locator, type Page } from '@playwright/test';
import { btn, fixClock, goTo, HOUR, main, MIN, ofKind, open, putRaw, setNow, T } from './support';
import { eid, fPlace, stored } from '../fixtures/export-builders';
import { medicine, product, PRODUCT_LABEL, temperature } from '../fixtures/phase-1b';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const SECOND = eid(720);
const SECOND_LABEL = 'Sample syrup';
const SIZES = [{ width: 320, height: 568 }, { width: 390, height: 664 }, { width: 390, height: 844 }];
const at = (size: { width: number; height: number }) => `${size.width}x${size.height}`;
type How = 'hold' | 'never' | 'fail';
type Gate = { held: number; release?: boolean; pass?: boolean };

/** Every history read from now on is held until released, never answers, or fails once released. */
async function lateRead(page: Page, how: How = 'hold') {
  await page.evaluate((how) => {
    const gate: Gate = { held: 0 };
    (window as unknown as { gate: Gate }).gate = gate;
    const orig = IDBIndex.prototype.openCursor;
    IDBIndex.prototype.openCursor = function (this: IDBIndex, ...args: Parameters<typeof orig>) {
      const request = orig.apply(this, args);
      if (this.name !== '[kind+start]' || gate.pass) return request;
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
const chip = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
/** The line that states a dose without having filled it in, or the copied dose's own line. */
const lastLine = (page: Page) => main(page).getByText(/recorded dose( before this time)? · /).filter({ hasNotText: /^Newest/ });
const newestLine = (page: Page) => main(page).getByText(/^Newest recorded dose/);
const loading = (page: Page) => main(page).getByText(/Loading the last dose…/);
const offer = (page: Page) => main(page).getByText(/Not filled in|Tap the medicine to fill/);
const alert = (page: Page) => main(page).getByRole('alert').filter({ hasText: /\S/ });
const notFilled = (name: string, amount: string, when: string, age: string) =>
  new RegExp(`^Not filled in, it loaded too late: ${name} ${amount.replace('.', '\\.')}\\. Last recorded dose · Jan 15, ${when} · ${age} \\d+ min ago\\. Tap the medicine to fill it in\\.$`);
const stated = (name: string, amount: string) => new RegExp(`^${name} ${amount.replace('.', '\\.')} · Last recorded dose`);

const waits = (el: Locator) => expect(el).toHaveAttribute('aria-disabled', 'true');
const works = (el: Locator) => expect(el).not.toHaveAttribute('aria-disabled', 'true');
const count = async (page: Page) => (await ofKind(page, 'medicine')).length;
const added = async (page: Page) => (await ofKind(page, 'medicine')).filter((r) => r.start >= T);
/** A press from code: no finger, no scrolling, so the positions taken before it stand. */
const press = (page: Page, name: string) => btn(page, name).evaluate((el) => (el as HTMLElement).click());
const boxOf = async (el: Locator) => (await el.boundingBox())!;
type Box = Awaited<ReturnType<typeof boxOf>>;
const tapBox = (page: Page, box: Box, spot: 'centre' | 'bottom' = 'centre') =>
  page.touchscreen.tap(box.x + box.width / 2, spot === 'centre' ? box.y + box.height / 2 : box.y + box.height - 2);
const toCentre = (el: Locator) => el.evaluate((n) => n.scrollIntoView({ block: 'center' }));
/** The parent brings it on screen and taps it. */
async function tap(page: Page, el: Locator) {
  await toCentre(el);
  await tapBox(page, await boxOf(el));
}
/** Where the medicines, the dose field and its units are, and the scroll: nothing that comes by itself may move these. */
const above = (page: Page) =>
  page.evaluate(() => ({
    scroll: window.scrollY,
    at: Array.from(document.querySelectorAll<HTMLElement>('main [aria-label="Medicine"] button, main [aria-label="Dose"], main [aria-label="Dose unit"] button'))
      .map((el) => `${el.textContent} ${Math.round(el.getBoundingClientRect().x)},${Math.round(el.getBoundingClientRect().y)}`),
  }));
async function isAboveSave(page: Page, line: Locator) {
  await expect(line).toBeVisible();
  const [l, s] = [await boxOf(line), await boxOf(save(page))];
  expect(l.y + l.height, 'the line stands above Save').toBeLessThanOrEqual(s.y + 1);
}

const secondDose = (n: number, value: number, unit: string, start: number, over: Record<string, unknown> = {}) =>
  stored(medicine(n, { medicineName: SECOND_LABEL, medicineProductId: SECOND, dose: { value, unit } }, { start, doseHistoryConfirmed: 1, ...over }));
const firstDose = (n: number, value: number, unit: string, start: number) =>
  stored(medicine(n, { dose: { value, unit } }, { start, doseHistoryConfirmed: 1 }));
async function products(page: Page, baseURL: string | undefined) {
  await open(page, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'sharedSettings', stored(product(SECOND, SECOND_LABEL)));
}
async function seed(page: Page, baseURL: string | undefined) {
  await products(page, baseURL);
  await putRaw(page, 'entries', firstDose(711, 1.375, 'ml', T - HOUR));
  await putRaw(page, 'entries', secondDose(721, 2.5, 'ml', T - 5 * HOUR));
}
/** A new form with the first medicine's dose copied, Save in the middle of the screen. */
async function copiedForm(page: Page, baseURL: string | undefined, value = '1.375') {
  await btn(page, 'Meds').click();
  await expect(dose(page)).toHaveValue(value);
  await toCentre(save(page));
  await works(save(page));
}
async function seededForm(page: Page, baseURL: string | undefined) {
  await seed(page, baseURL);
  await copiedForm(page, baseURL);
}
/** The second medicine chosen; its read is out for `delay` ms. */
async function chooseSecond(page: Page, delay: number, how: How = 'hold') {
  await lateRead(page, how);
  await page.clock.pauseAt(T + MIN);
  await press(page, SECOND_LABEL);
  await expect.poll(() => held(page)).toBeGreaterThan(0);
  if (delay) await page.clock.runFor(delay);
}
const timeChip = (page: Page, name: RegExp) =>
  main(page).getByRole('group', { name: 'Time', exact: true }).getByRole('button', { name }).evaluate((el) => (el as HTMLElement).click());
/** The time chip "15 min ago"; its read is out for `delay` ms. */
async function earlier(page: Page, delay: number, how: How = 'hold') {
  await lateRead(page, how);
  await page.clock.pauseAt(T + MIN);
  await timeChip(page, /15/);
  await expect.poll(() => held(page)).toBeGreaterThan(0);
  await page.clock.runFor(delay);
}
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
/** Another tab of the app. Opened before the clock is stopped: it needs its timers to start. */
async function otherTab(page: Page, baseURL: string | undefined) {
  const other = await page.context().newPage();
  await open(other, baseURL);
  return other;
}

// ---------------------------------------------------------------- how long the read took

for (const size of SIZES) {
  for (const delay of [0, 390, 410, 990, 1010, 3000]) {
    for (const where of ['old', 'new'] as const) {
      test(`F-21.42 medicine ${at(size)}, read ${delay} ms late: a tap on Save's ${where} place saves nothing unseen`, async ({ page, context, baseURL }) => {
        await page.setViewportSize(size);
        await fixClock(context);
        await seededForm(page, baseURL);
        const before = await boxOf(save(page));
        await chooseSecond(page, delay);
        // Past the limit Save is back before the read lands: the parent aims at it there.
        const offered = delay > 1000 ? await boxOf(save(page)) : before;
        const stood = await above(page);
        await land(page);
        expect(await above(page), 'the medicines or the dose field moved').toEqual(stood);
        if (delay > 1000) {
          await expect(dose(page)).toHaveValue('');
          await isAboveSave(page, lastLine(page));
        } else await expect(dose(page)).toHaveValue('2.5');
        await (delay < 400 ? works : waits)(save(page));
        if (where === 'new') await toCentre(save(page));
        await tapBox(page, where === 'new' ? await boxOf(save(page)) : offered, 'bottom');
        await page.waitForTimeout(400);

        if (delay < 400) {
          // As before: what is saved, if anything, is what is shown.
          if (where === 'new') await expect.poll(() => count(page)).toBe(3);
          for (const row of await added(page)) expect(row.details).toMatchObject({ dose: { value: 2.5, unit: 'ml' } });
          return;
        }
        expect(await count(page), 'a dose was stored before it could be read').toBe(2);
        await page.clock.runFor(900);
        await works(save(page));
        if (delay > 1000) return;
        await tap(page, save(page));
        await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 2.5, unit: 'ml' } });
      });
    }
  }
}

// ---------------------------------------------------------------- past the limit: stated above Save, never filled in

for (const size of SIZES) {
  test(`F-21.43 medicine ${at(size)}: a dose read after the limit is stated above Save, and tapping the medicine fills it in`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(size);
    await fixClock(context);
    await seededForm(page, baseURL);
    await chooseSecond(page, 3000);
    await land(page);
    await expect(lastLine(page)).toHaveText(notFilled(SECOND_LABEL, '2.5 mL', '5:00 PM', '5 h'));
    await isAboveSave(page, lastLine(page));
    await expect(lastLine(page)).toBeInViewport();
    await expect(dose(page)).toHaveValue('');
    await page.clock.resume();
    await tap(page, chip(page, SECOND_LABEL));
    await expect(dose(page)).toHaveValue('2.5');
    await expect(offer(page)).toHaveCount(0);
    await works(save(page));
    await page.waitForTimeout(500);
    await tap(page, save(page));
    await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 2.5, unit: 'ml' } });
  });
}

test('F-21.44 medicine: a dose typed after the statement stays, the statement stays without its offer, and it saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  await chooseSecond(page, 1500);
  await land(page);
  await dose(page).fill('3.5');
  await expect(offer(page)).toHaveCount(0);
  await expect(lastLine(page)).toHaveText(stated(SECOND_LABEL, '2.5 mL'));
  await press(page, 'mg');
  await expect(dose(page)).toHaveValue('3.5');
  await page.clock.runFor(900);
  await tap(page, save(page));
  await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 3.5, unit: 'mg' } });
});

test('F-21.44 medicine: with only a unit picked, tapping the medicine would not fill, so nothing says it would', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  await chooseSecond(page, 1500);
  await land(page);
  await press(page, 'mg');
  await expect(offer(page)).toHaveCount(0);
  await expect(lastLine(page)).toHaveText(stated(SECOND_LABEL, '2.5 mL'));
});

test('F-21.44 medicine: a dose typed while the read is out stays, the last dose is stated above Save, and it saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  await chooseSecond(page, 1500);
  await dose(page).fill('3.5');
  await press(page, 'mL');
  await land(page);
  await expect(lastLine(page)).toHaveText(stated(SECOND_LABEL, '2.5 mL'));
  await isAboveSave(page, lastLine(page));
  await waits(save(page));
  await expect(offer(page)).toHaveCount(0);
  await expect(dose(page)).toHaveValue('3.5');
  await page.clock.runFor(900);
  await tap(page, save(page));
  await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 3.5, unit: 'ml' } });
});

for (const size of SIZES) {
  test(`F-21.45 medicine ${at(size)}: a read that fails after the limit is said above Save, without scrolling, and Save waits`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(size);
    await fixClock(context);
    await seededForm(page, baseURL);
    await chooseSecond(page, 1500, 'fail');
    await page.evaluate(() => window.scrollTo(0, 0));
    const stood = await above(page);
    await land(page);
    await expect(alert(page)).toHaveText('Could not load the previous entry.');
    await isAboveSave(page, alert(page));
    expect(await above(page), 'the app scrolled, or a medicine moved').toEqual(stood);
    await waits(save(page));
    await tap(page, save(page));
    await page.waitForTimeout(300);
    await expect(alert(page)).toHaveText('Could not load the previous entry.'); // the tap did nothing
    expect(await count(page)).toBe(2);
  });
}

// ---------------------------------------------------------------- a change of time

test('F-21.46 medicine: a late read after a time change that finds the same dose keeps it, and Save waits for the answer', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  await earlier(page, 1500);
  await land(page);
  await expect(dose(page)).toHaveValue('1.375');
  await expect(lastLine(page)).toHaveText(/^Last recorded dose · Jan 15, 9:00 PM · /);
  await expect(offer(page)).toHaveCount(0);
  await waits(save(page));
});

test('F-21.46 medicine: a late read after a time change states the other dose, leaves the field, and Save waits and still refuses it', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seed(page, baseURL);
  await putRaw(page, 'entries', firstDose(713, 6.125, 'mg', T - 5 * MIN));
  await copiedForm(page, baseURL, '6.125');
  await earlier(page, 1500);
  await land(page);
  await expect(dose(page)).toHaveValue('6.125');
  await expect(lastLine(page)).toContainText(`Dose filled in from Jan 15, 9:55 PM`);
  await expect(lastLine(page)).toContainText(`${PRODUCT_LABEL} 1.375 mL · Last recorded dose before this time · Jan 15, 9:00 PM`);
  await expect(newestLine(page)).toContainText(`${PRODUCT_LABEL} · Jan 15, 9:55 PM`);
  await isAboveSave(page, lastLine(page));
  await expect(offer(page)).toHaveCount(0);
  await waits(save(page));
  await page.clock.runFor(900);
  await tap(page, save(page));
  await expect(alert(page)).toContainText('The dose history changed');
  expect(await count(page)).toBe(3);
});

test('F-21.46 medicine: a time change read after 600 ms fills in, and Save waits', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seed(page, baseURL);
  await putRaw(page, 'entries', firstDose(713, 6.125, 'mg', T - 5 * MIN));
  await copiedForm(page, baseURL, '6.125');
  await earlier(page, 600);
  await land(page);
  await expect(dose(page)).toHaveValue('1.375');
  await waits(save(page));
});

// ---------------------------------------------------------------- the first opening

for (const delay of [300, 980]) {
  test(`F-21.47 medicine: opened with a read of ${delay} ms, the dose is filled in and Save ${delay < 400 ? 'works at once' : 'waits'}`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await openLate(page, baseURL, delay); // with the clock steps taken while the read starts
    await land(page);
    await expect(dose(page)).toHaveValue('1.375');
    await (delay < 400 ? works : waits)(save(page));
    await tap(page, save(page));
    await page.waitForTimeout(500);
    if (delay < 400) return void (await expect.poll(() => count(page)).toBe(3));
    expect(await count(page)).toBe(2);
    await page.clock.runFor(900);
    await tap(page, save(page));
    await expect.poll(() => count(page)).toBe(3);
  });
}

for (const size of SIZES) {
  for (const delay of [1010, 3000]) {
    test(`F-21.48 medicine ${at(size)}: opened with a read of ${delay} ms, the form is there after 1 s; the dose is stated above Save, not filled in`, async ({ page, context, baseURL }) => {
      await page.setViewportSize(size);
      await fixClock(context);
      await openLate(page, baseURL, delay);
      await expect(save(page)).toBeVisible();
      await toCentre(save(page));
      const offered = await boxOf(save(page));
      const stood = await above(page);
      await land(page);
      await expect(lastLine(page)).toHaveText(notFilled(PRODUCT_LABEL, '1.375 mL', '9:00 PM', '1 h'));
      await isAboveSave(page, lastLine(page));
      expect(await above(page)).toEqual(stood);
      await expect(dose(page)).toHaveValue('');
      await expect(main(page).locator('[aria-label="Medicine"] [aria-pressed="true"]')).toHaveCount(0);
      await waits(save(page));
      await tapBox(page, offered);
      await page.waitForTimeout(400);
      expect(await count(page)).toBe(2);
    });
  }
}

for (const how of ['never', 'fail'] as const) {
  test(`F-21.49 medicine: opened with a read that ${how === 'never' ? 'never ends' : 'fails late'}, the form is there after 1 s and a typed dose saves`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await openLate(page, baseURL, 1100, how);
    await expect(save(page)).toBeVisible();
    if (how === 'fail') {
      await land(page);
      await expect(alert(page)).toHaveText('Could not load the previous entry.');
    }
    await press(page, SECOND_LABEL);
    await dose(page).fill('3.5');
    await press(page, 'mL');
    await page.clock.runFor(1100);
    await page.clock.resume();
    await page.waitForTimeout(900);
    await tap(page, save(page));
    await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 3.5, unit: 'ml' } });
  });
}

// ---------------------------------------------------------------- changes that come by themselves

for (const size of SIZES) {
  for (const [name, start, when] of [['newer', T - MIN, '9:59 PM'], ['backdated', T - 30 * MIN, '9:30 PM']] as const) {
    test(`F-21.50 medicine ${at(size)}: another tab's ${name} dose while one is typed is said above Save, and Save waits`, async ({ page, context, baseURL }) => {
      await page.setViewportSize(size);
      await fixClock(context);
      await seededForm(page, baseURL);
      await dose(page).fill('3.5');
      await toCentre(save(page));
      const other = await otherTab(page, baseURL);
      await page.clock.pauseAt(T + MIN);
      const stood = await above(page);
      await putRaw(other, 'entries', firstDose(713, 6.125, 'mg', start));
      await page.clock.runFor(1100);
      await expect(newestLine(page)).toContainText(`Jan 15, ${when}`);
      await isAboveSave(page, newestLine(page));
      await expect(newestLine(page)).toBeInViewport();
      expect(await above(page)).toEqual(stood);
      await expect(dose(page)).toHaveValue('3.5');
      await waits(save(page));
      await page.clock.runFor(500);
      await tapBox(page, await boxOf(save(page)));
      await page.waitForTimeout(300);
      expect(await count(page)).toBe(3);
      await page.clock.runFor(900);
      await works(save(page));
      await tapBox(page, await boxOf(save(page)));
      await expect.poll(async () => (await added(page)).find((r) => r.id !== eid(713))?.details).toMatchObject({ dose: { value: 3.5, unit: 'ml' } });
    });
  }
}

const TARGETS = {
  medicine: (page: Page) => chip(page, SECOND_LABEL),
  'dose field': dose,
  Save: save,
  'Optional heading': (page: Page) => main(page).getByText('Optional', { exact: true }),
};

for (const size of SIZES) {
  /** `tick`: a dose's time passes and a tick brings it. `tab`: another tab saves one. */
  for (const arrival of ['tick', 'tab'] as const) {
    for (const [target, locate] of Object.entries(TARGETS)) {
      test(`F-21.51 medicine ${at(size)}: a tap aimed at the ${target} as a ${arrival} brings a dose stores nothing`, async ({ page, context, baseURL }) => {
        await page.setViewportSize(size);
        await fixClock(context);
        await seed(page, baseURL);
        const newer = firstDose(713, 6.125, 'mg', arrival === 'tick' ? T + 5 * MIN : T - MIN);
        if (arrival === 'tick') await putRaw(page, 'entries', newer);
        await copiedForm(page, baseURL);
        const other = await otherTab(page, baseURL);
        const el = locate(page);
        await toCentre(el);
        await page.clock.pauseAt(T + MIN);
        const box = await boxOf(el);
        const stood = await above(page);
        if (arrival === 'tick') await setNow(context, T + 10 * MIN);
        else await putRaw(other, 'entries', newer);
        await page.clock.runFor(1100);
        await expect(newestLine(page)).toBeVisible();
        expect(await above(page), 'a medicine or the dose field moved, or the page scrolled').toEqual(stood);
        await waits(save(page));
        await tapBox(page, box);
        await page.waitForTimeout(400);

        expect(await count(page)).toBe(3);
        if (target === 'medicine') {
          await expect(chip(page, SECOND_LABEL)).toHaveAttribute('aria-pressed', 'true');
          await expect(dose(page)).toHaveValue('2.5');
        } else if (target === 'dose field') await expect(dose(page)).toBeFocused();
        else await expect(dose(page)).toHaveValue('1.375');
      });
    }
  }
}

test('F-21.52 medicine: a tick that only changes the minutes does not make Save wait', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  await page.clock.pauseAt(T + MIN);
  const offered = await boxOf(save(page));
  await setNow(context, T + 2 * MIN);
  await page.clock.runFor(1100);
  await expect(lastLine(page)).toContainText('1 h 2 min ago');
  expect(await boxOf(save(page))).toEqual(offered);
  await works(save(page));
  await tapBox(page, offered);
  await expect.poll(() => count(page)).toBe(3);
});

test('F-21.52 medicine: another tab\'s dose older than the last one changes nothing, and Save does not wait', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  const other = await otherTab(page, baseURL);
  await page.clock.pauseAt(T + MIN);
  await putRaw(other, 'entries', firstDose(713, 6.125, 'mg', T - 3 * HOUR));
  await page.clock.runFor(1100);
  await page.waitForTimeout(300);
  await works(save(page));
});

test('F-21.53 medicine: a tick that moves Save makes it wait', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  // One letter a line, so that one more digit in the age is one more line: "1 h" becomes "10 h".
  await main(page).locator('.form-body > p.muted').evaluateAll((lines) => {
    for (const line of lines as HTMLElement[]) Object.assign(line.style, { width: '1ch', wordBreak: 'break-all', fontFamily: 'monospace' });
  });
  await toCentre(save(page));
  await works(save(page));
  const offered = await boxOf(save(page));
  await setNow(context, T + 9 * HOUR);
  await page.waitForTimeout(1200);
  expect((await boxOf(save(page))).y).toBeGreaterThan(offered.y);
  await waits(save(page));
});

// ---------------------------------------------------------------- other controls that such a move brings under a finger

const READING = /98\.7|°F/;
const OTHERS = {
  '"Clear linked reading"': {
    open: async () => {},
    el: (page: Page) => chip(page, 'Clear linked reading'),
    dimmed: (page: Page) => chip(page, 'Clear linked reading'),
    ignored: (page: Page) => expect(main(page).getByText(/^Linked: /)).toBeVisible(),
    done: (page: Page) => expect(main(page).getByText(/^Linked: /)).toBeHidden(),
  },
  'a temperature in the picker': {
    open: async (page: Page) => {
      await press(page, 'Clear linked reading');
      await press(page, 'Link a temperature');
    },
    el: (page: Page) => main(page).locator('.temperature-picker-reading').filter({ hasText: READING }),
    dimmed: (page: Page) => main(page).locator('.temperature-picker'),
    ignored: (page: Page) => expect(main(page).getByText(/^Linked: /)).toBeHidden(),
    done: (page: Page) => expect(main(page).getByText(/^Linked: /)).toBeVisible(),
  },
  'a location': {
    open: async () => {},
    el: (page: Page) => chip(page, 'Sample room'),
    dimmed: (page: Page) => main(page).locator('.optional-group'),
    ignored: (page: Page) => expect(chip(page, 'Sample room')).toHaveAttribute('aria-pressed', 'false'),
    done: (page: Page) => expect(chip(page, 'Sample room')).toHaveAttribute('aria-pressed', 'true'),
  },
};

for (const [name, o] of Object.entries(OTHERS)) {
  test(`F-21.54 medicine: ${name} waits as Save does when a dose arrives`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await seed(page, baseURL);
    await putRaw(page, 'places', stored(fPlace(eid(730), 'Sample room')));
    await putRaw(page, 'entries', stored(temperature(712, {}, { start: T - 2 * HOUR })));
    await copiedForm(page, baseURL);
    await btn(page, 'Link a temperature').click();
    await main(page).locator('.temperature-picker-reading').click();
    await expect(main(page).getByText(/^Linked: /)).toBeVisible();
    await o.open(page);
    await expect(o.el(page)).toBeVisible();
    const other = await otherTab(page, baseURL);
    await page.clock.pauseAt(T + MIN);
    await page.waitForTimeout(500);
    await putRaw(other, 'entries', firstDose(713, 6.125, 'mg', T - MIN));
    await page.clock.runFor(1100);
    await expect(newestLine(page)).toBeVisible();
    await expect(o.dimmed(page)).toHaveCSS('opacity', '0.5');
    await tap(page, o.el(page));
    await page.waitForTimeout(300);
    await o.ignored(page);
    await page.clock.runFor(900);
    await tap(page, o.el(page));
    await o.done(page);
  });
}

// ---------------------------------------------------------------- the statement stays true

test('F-21.55 medicine: the statement of a dose not filled in follows the history', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  await chooseSecond(page, 1500);
  await land(page);
  await page.clock.resume();
  const other = await otherTab(page, baseURL);
  await putRaw(other, 'entries', secondDose(713, 6.125, 'mg', T - MIN));
  await expect(lastLine(page)).toContainText(`${SECOND_LABEL} 6.125 mg. Last recorded dose`);
  await expect(main(page)).not.toContainText('2.5 mL');
  await putRaw(other, 'entries', secondDose(713, 6.125, 'mg', T - MIN, { deleted: 1 }));
  await expect(lastLine(page)).toContainText(`${SECOND_LABEL} 2.5 mL. Last recorded dose`);
  await putRaw(other, 'entries', secondDose(721, 2.5, 'ml', T - 5 * HOUR, { deleted: 1 }));
  await expect(lastLine(page)).toHaveCount(0);
  await expect(offer(page)).toHaveCount(0);
});

test('F-21.55 medicine: after a late opening, a newer dose of another medicine is named as its own', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await openLate(page, baseURL, 1500);
  await land(page);
  await page.clock.resume();
  const other = await otherTab(page, baseURL);
  await putRaw(other, 'entries', secondDose(713, 6.125, 'mg', T - MIN));
  await expect(newestLine(page)).toContainText(`${SECOND_LABEL} · Jan 15, 9:59 PM`);
  await expect(lastLine(page)).toContainText(`${PRODUCT_LABEL} 1.375 mL. Earlier recorded dose · Jan 15, 9:00 PM`);
});

test('F-21.55 medicine: another medicine chosen for a typed dose drops the statement about the first', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await openLate(page, baseURL, 1500);
  await land(page);
  await dose(page).fill('3.5');
  await expect(lastLine(page)).toHaveText(stated(PRODUCT_LABEL, '1.375 mL'));
  await page.clock.resume();
  await tap(page, chip(page, SECOND_LABEL));
  await expect(lastLine(page)).toHaveText(stated(SECOND_LABEL, '2.5 mL'));
  await expect(main(page)).not.toContainText('1.375');
  await expect(dose(page)).toHaveValue('3.5');
});

// ---------------------------------------------------------------- the check at save time, meanwhile

test('F-21.56 medicine: a save refused before the tick has said why keeps Save under the finger and stores nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  const other = await otherTab(page, baseURL);
  await page.clock.pauseAt(T + MIN);
  await putRaw(other, 'entries', firstDose(713, 6.125, 'mg', T - MIN));
  const box = await boxOf(save(page));
  await tapBox(page, box);
  await expect(alert(page)).toContainText('A newer dose was recorded');
  expect(Math.abs((await boxOf(save(page))).y - box.y)).toBeLessThanOrEqual(1);
  await page.clock.runFor(1100);
  await tapBox(page, box);
  await page.waitForTimeout(400);
  expect(await count(page)).toBe(3);
  await expect(dose(page)).toHaveValue('');
});

test('F-21.56 medicine: a save refused while a late read is out stores nothing, and the read fills nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seed(page, baseURL);
  await putRaw(page, 'entries', firstDose(713, 6.125, 'mg', T - 5 * MIN));
  await copiedForm(page, baseURL, '6.125');
  await earlier(page, 1100);
  await tap(page, save(page)); // the check waits its turn behind the read
  await land(page);
  await expect(alert(page)).toContainText('The dose history changed');
  await expect(dose(page)).toHaveValue('');
  await page.clock.runFor(900);
  await tap(page, save(page));
  await page.waitForTimeout(400);
  expect(await count(page)).toBe(3);
});

// ---------------------------------------------------------------- the parent's own choice with a typed dose

for (const delay of [0, 600]) {
  test(`F-21.57 medicine: a medicine chosen for a typed dose, read after ${delay} ms: Save ${delay ? 'waits' : 'works at once'}`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await products(page, baseURL);
    await btn(page, 'Meds').click();
    await dose(page).fill('3.5');
    await page.clock.pauseAt(T + MIN);
    await page.waitForTimeout(300);
    await putRaw(page, 'entries', secondDose(721, 2.5, 'ml', T - 5 * HOUR));
    await lateRead(page);
    await press(page, SECOND_LABEL);
    await expect.poll(() => held(page)).toBeGreaterThan(0);
    if (delay) await page.clock.runFor(delay);
    await land(page);
    await expect(lastLine(page)).toHaveText(stated(SECOND_LABEL, '2.5 mL'));
    await expect(dose(page)).toHaveValue('3.5');
    await (delay ? waits : works)(save(page));
  });
}

// ---------------------------------------------------------------- a read that is still out says so, and is always stated

const LOADING = 'Loading the last dose…';
const TYPED = {
  'an amount': { medicine: false, unit: false, says: [PRODUCT_LABEL, '1.375 mL', '9:00 PM'] },
  'an amount and unit': { medicine: false, unit: true, says: [PRODUCT_LABEL, '1.375 mL', '9:00 PM'] },
  'medicine, amount and unit': { medicine: true, unit: true, says: [SECOND_LABEL, '2.5 mL', '5:00 PM'] },
};

for (const delay of [1100, 3000]) {
  for (const [what, o] of Object.entries(TYPED)) {
    test(`F-21.58 medicine: opened with a read of ${delay} ms, ${what} typed meanwhile: it says it is loading, then states the last dose and Save waits`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await openLate(page, baseURL, 1010);
      await expect(loading(page)).toHaveText(LOADING);
      await isAboveSave(page, loading(page));
      if (o.medicine) await press(page, SECOND_LABEL);
      await dose(page).fill('3.5');
      if (o.unit) await press(page, 'mL');
      // A medicine chosen meanwhile is asked about anew: its answer, too, is let come late enough to be news.
      await page.clock.runFor(o.medicine ? Math.max(600, delay - 1010) : delay - 1010);
      await land(page);
      await expect(lastLine(page)).toHaveText(stated(o.says[0]!, o.says[1]!));
      await expect(lastLine(page)).toContainText(o.says[2]!);
      await isAboveSave(page, lastLine(page));
      await expect(loading(page)).toHaveCount(0);
      await expect(offer(page)).toHaveCount(0);
      await expect(dose(page)).toHaveValue('3.5');
      await waits(save(page));
      await tap(page, save(page));
      await page.waitForTimeout(300);
      expect(await count(page)).toBe(2);
    });
  }
}

test('F-21.59 medicine: a medicine chosen with a read of over 1 s says it is loading from 1 s, and not before', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  await chooseSecond(page, 990);
  await expect(loading(page)).toHaveCount(0);
  await page.clock.runFor(20);
  await expect(loading(page)).toHaveText(LOADING);
  await isAboveSave(page, loading(page));
  await expect(offer(page)).toHaveCount(0);
  await land(page);
  await expect(loading(page)).toHaveCount(0);
  await expect(lastLine(page)).toHaveText(notFilled(SECOND_LABEL, '2.5 mL', '5:00 PM', '5 h'));
  await waits(save(page));
});

test('F-21.59 medicine: a time changed with a read of over 1 s says it is loading beside the copied dose\'s own line', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  await earlier(page, 1100);
  await expect(loading(page)).toHaveText(/^Last recorded dose · Jan 15, 9:00 PM · .+ ago\. Loading the last dose…$/);
  await expect(dose(page)).toHaveValue('1.375');
  await land(page);
  await expect(loading(page)).toHaveCount(0);
  await expect(lastLine(page)).toHaveText(/^Last recorded dose · Jan 15, 9:00 PM · /);
  await waits(save(page));
});

test('F-21.60 medicine: with nothing recorded, loading and nothing look different, and Save waits when the answer comes', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await products(page, baseURL);
  await goTo(page, '#/settings');
  await expect(btn(page, 'Export backup (JSON)')).toBeVisible();
  await lateRead(page);
  await page.clock.pauseAt(T + MIN);
  await goTo(page, '#/log/medicine');
  await expect
    .poll(async () => {
      await page.clock.runFor(1);
      return held(page);
    })
    .toBeGreaterThan(0);
  await page.clock.runFor(1100);
  await expect(loading(page)).toHaveText(LOADING);
  await land(page);
  await expect(loading(page)).toHaveCount(0);
  await expect(main(page)).not.toContainText('recorded dose');
  await waits(save(page));
  await page.clock.runFor(900);
  await works(save(page));
});

test('F-21.61 medicine: with a read that never ends it keeps saying it is loading, and a typed dose saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await openLate(page, baseURL, 1100, 'never');
  await press(page, SECOND_LABEL);
  await dose(page).fill('3.5');
  await press(page, 'mL');
  await page.clock.runFor(30_000);
  await expect(loading(page)).toHaveText(LOADING);
  await page.clock.resume();
  await page.waitForTimeout(900);
  await tap(page, save(page));
  await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 3.5, unit: 'ml' } });
});

test('F-21.61 medicine: beside a read that never ends, what a tick finds is stated', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await openLate(page, baseURL, 500, 'never');
  await page.evaluate(() => void ((window as unknown as { gate: Gate }).gate.pass = true)); // later reads answer
  await page.clock.runFor(2100); // the form is drawn at 1 s and ticks from the next second
  await expect(newestLine(page)).toContainText(`${PRODUCT_LABEL} · Jan 15, 9:00 PM`);
  await expect(loading(page)).toHaveText(LOADING);
});

for (const delay of [0, 600, 1500]) {
  test(`F-21.61 medicine: a read that fails after ${delay} ms stays said in the line, also after tapping the medicine again, and a typed dose saves`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await seededForm(page, baseURL);
    await chooseSecond(page, delay, 'fail');
    await dose(page).fill('3.5');
    await press(page, 'mL');
    await page.evaluate(() => void ((window as unknown as { gate: Gate }).gate.pass = true));
    await land(page);
    const failed = main(page).getByText('Could not load the previous entry.');
    await expect(failed).toBeVisible();
    await isAboveSave(page, failed);
    await expect(loading(page)).toHaveCount(0);
    await press(page, SECOND_LABEL);
    await expect(failed).toBeVisible();
    await page.clock.runFor(1100); // a tick then states the newest dose beside it, and that is news
    await expect(newestLine(page)).toBeVisible();
    await page.clock.runFor(900);
    await expect(failed).toBeVisible();
    await tap(page, save(page));
    await expect.poll(async () => (await added(page))[0]?.details).toMatchObject({ dose: { value: 3.5, unit: 'ml' } });
  });
}

test('F-21.62 medicine: a medicine chosen for a typed dose while a tick is reading gets its own answer at once', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await products(page, baseURL);
  await btn(page, 'Meds').click();
  await dose(page).fill('3.5');
  await page.clock.pauseAt(T + MIN);
  await page.waitForTimeout(300);
  await lateRead(page);
  await putRaw(page, 'entries', secondDose(721, 2.5, 'ml', T - 5 * HOUR));
  await page.clock.runFor(1100);
  await expect.poll(() => held(page)).toBeGreaterThan(0); // the tick's read, which stays out
  await page.evaluate(() => void ((window as unknown as { gate: Gate }).gate.pass = true));
  await press(page, SECOND_LABEL);
  await expect(lastLine(page)).toHaveText(stated(SECOND_LABEL, '2.5 mL'));
  await expect(dose(page)).toHaveValue('3.5');
  await works(save(page));
});

test('F-21.63 medicine: a product added for a typed dose takes the other medicine\'s line away', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await openLate(page, baseURL, 1500);
  await land(page);
  await dose(page).fill('3.5');
  await expect(lastLine(page)).toHaveText(stated(PRODUCT_LABEL, '1.375 mL'));
  await page.clock.resume();
  await tap(page, btn(page, 'Add medicine'));
  await main(page).getByRole('textbox', { name: 'Product name' }).fill('Sample drops');
  await main(page).getByRole('checkbox', { name: /I confirm this label/ }).check();
  await tap(page, btn(page, 'Add product'));
  await expect(chip(page, 'Sample drops')).toHaveAttribute('aria-pressed', 'true');
  await expect(main(page)).not.toContainText('recorded dose');
  await expect(dose(page)).toHaveValue('3.5');
});

// ---------------------------------------------------------------- at the bottom of the page a shorter line moves the medicines

test('F-21.64 medicine: at the bottom of the page, a dose deleted elsewhere moves the medicines, and they wait and look so', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fixClock(context);
  await seededForm(page, baseURL);
  const other = await otherTab(page, baseURL);
  await page.clock.pauseAt(T + MIN);
  await putRaw(other, 'entries', firstDose(713, 6.125, 'mg', T - MIN));
  await page.clock.runFor(1100);
  await expect(newestLine(page)).toBeVisible();
  await page.clock.runFor(900);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const before = await boxOf(chip(page, SECOND_LABEL));
  await putRaw(other, 'entries', stored(medicine(713, {}, { start: T - MIN, doseHistoryConfirmed: 1, deleted: 1 })));
  await page.clock.runFor(1100);
  await expect(newestLine(page)).toBeHidden();
  const after = await boxOf(chip(page, SECOND_LABEL));
  expect(after.y, 'the medicines moved down').toBeGreaterThan(before.y + 10);
  await expect(main(page).getByRole('group', { name: 'Medicine' })).toHaveCSS('opacity', '0.5');
  await expect(main(page).getByRole('group', { name: 'Dose unit' })).toHaveCSS('opacity', '0.5');
  await tapBox(page, after);
  await page.waitForTimeout(300);
  await expect(chip(page, SECOND_LABEL)).toHaveAttribute('aria-pressed', 'false');
  await page.clock.runFor(900);
  await tapBox(page, after);
  await expect(chip(page, SECOND_LABEL)).toHaveAttribute('aria-pressed', 'true');
});

// ---------------------------------------------------------------- a failure is where Save is pressed

for (const size of SIZES) {
  test(`F-21.67 medicine ${at(size)}: when Save can be pressed after a failed read, the failure is on the screen above it`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(size);
    await fixClock(context);
    await seededForm(page, baseURL);
    await chooseSecond(page, 1500, 'fail');
    await land(page);
    await page.clock.runFor(900);
    await works(save(page));
    await page.evaluate(() => window.scrollTo(0, 0));
    await save(page).evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
    const failed = main(page).getByText('Could not load the previous entry.');
    await expect(failed).toBeInViewport();
    await isAboveSave(page, failed);
  });
}

test('F-21.67 medicine: a failed read after a time change keeps the copied dose\'s date beside the failure', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seededForm(page, baseURL);
  await earlier(page, 1500, 'fail');
  await land(page);
  await expect(dose(page)).toHaveValue('1.375');
  await expect(main(page).getByText(/Could not load the previous entry\./)).toHaveText(/^Last recorded dose · Jan 15, 9:00 PM · .+ ago\. Could not load the previous entry\.$/);
});

// ---------------------------------------------------------------- never less than main says
// For each way to ask for the last dose: what main's form says at the moment its Save can be pressed (the dose's time, as
// `says`). Whenever Save can be pressed here, the lines above it say that too, or that the dose is still loading.
// Run with main's log-care.ts in place, every row of 700 ms and under passes but those beside a tick's read, where
// main's Save could be pressed with nothing said. So the dose named in `says` is what main states.

interface Ask {
  /** Sets up, holds the reads and does the action on the stopped clock, with no time passed yet. */
  act(page: Page, baseURL: string | undefined): Promise<void>;
  /** Typed as soon as there is a form to type in. */
  types?: boolean;
  says: string[];
  /** A copied dose by its amount: while the field holds it, the lines carry its date, loading or not. */
  dates?: Record<string, string>;
}
const COMPARE: Record<string, Ask> = {
  'the first opening': { act: (page, baseURL) => openLate(page, baseURL, 0), says: ['9:00 PM'] },
  'the first opening, typed at once': { act: (page, baseURL) => openLate(page, baseURL, 0), types: true, says: ['9:00 PM'] },
  'another medicine': {
    act: async (page, baseURL) => {
      await seededForm(page, baseURL);
      await chooseSecond(page, 0);
    },
    says: ['5:00 PM'],
  },
  'another medicine, typed at once': {
    act: async (page, baseURL) => {
      await seededForm(page, baseURL);
      await chooseSecond(page, 0);
    },
    types: true,
    says: ['5:00 PM'],
  },
  'another time': {
    act: async (page, baseURL) => {
      await seed(page, baseURL);
      await putRaw(page, 'entries', firstDose(713, 6.125, 'mg', T - 5 * MIN));
      await copiedForm(page, baseURL, '6.125');
      await earlier(page, 0);
    },
    says: ['9:00 PM', '9:55 PM'],
    dates: { '6.125': '9:55 PM', '1.375': '9:00 PM' },
  },
  'a later time than the copied dose': {
    act: async (page, baseURL) => {
      await seed(page, baseURL);
      await putRaw(page, 'entries', firstDose(713, 6.125, 'mg', T - 5 * MIN));
      await copiedForm(page, baseURL, '6.125');
      await timeChip(page, /15/);
      await expect(dose(page)).toHaveValue('1.375');
      await lateRead(page);
      await page.clock.pauseAt(T + MIN);
      await timeChip(page, /^Now/);
    },
    says: ['9:55 PM'],
    dates: { '6.125': '9:55 PM', '1.375': '9:00 PM' },
  },
  'an earlier time than the copied dose, which is not the newest': {
    act: async (page, baseURL) => {
      await seed(page, baseURL);
      await putRaw(page, 'entries', firstDose(714, 3.5, 'ml', T - 30 * MIN));
      await putRaw(page, 'entries', firstDose(713, 6.125, 'mg', T - 5 * MIN));
      await copiedForm(page, baseURL, '6.125');
      await timeChip(page, /15/);
      await expect(dose(page)).toHaveValue('3.5');
      await lateRead(page);
      await page.clock.pauseAt(T + MIN);
      await timeChip(page, /1 h/);
    },
    says: ['9:00 PM', '9:55 PM'],
    dates: { '6.125': '9:55 PM', '3.5': '9:30 PM', '1.375': '9:00 PM' },
  },
  'a time whose last dose cannot be copied': {
    act: async (page, baseURL) => {
      await products(page, baseURL);
      await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - HOUR })));
      await putRaw(page, 'entries', firstDose(713, 6.125, 'mg', T - 5 * MIN));
      await copiedForm(page, baseURL, '6.125');
      await earlier(page, 0);
    },
    says: ['Medicine history unavailable'],
    dates: { '6.125': '9:55 PM' },
  },
  'another time, with a typed dose': {
    act: async (page, baseURL) => {
      await seededForm(page, baseURL);
      await dose(page).fill('3.5');
      await lateRead(page);
      await page.clock.pauseAt(T + MIN);
      await main(page).getByRole('group', { name: 'Time', exact: true }).getByRole('button', { name: /15/ }).evaluate((el) => (el as HTMLElement).click());
    },
    says: ['9:00 PM'],
  },
  'a medicine chosen for a typed dose while a tick is reading': {
    act: async (page, baseURL) => {
      await products(page, baseURL);
      await btn(page, 'Meds').click();
      await dose(page).fill('3.5');
      await page.clock.pauseAt(T + MIN);
      await page.waitForTimeout(300);
      await lateRead(page);
      await putRaw(page, 'entries', secondDose(721, 2.5, 'ml', T - 5 * HOUR));
      await page.clock.runFor(1100);
      await expect.poll(() => held(page)).toBeGreaterThan(0);
      await press(page, SECOND_LABEL);
    },
    says: ['5:00 PM'],
  },
};

/** Where Save can be pressed, what the lines above it hold; and at any time, the date of a copied dose. */
async function compared(page: Page, { says, dates }: Ask, answered: boolean) {
  const seen = await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll<HTMLButtonElement>('main button')).find((el) => el.textContent === 'Save dose given');
    const pressable = !!button && getComputedStyle(button).visibility !== 'hidden' && !button.disabled && button.getAttribute('aria-disabled') !== 'true';
    const lines = Array.from(document.querySelectorAll<HTMLElement>('main .form-body > p.muted')).map((el) => el.innerText).join('\n');
    return { pressable, lines, value: document.querySelector<HTMLInputElement>('main [aria-label="Dose"]')?.value ?? '' };
  });
  const date = dates?.[seen.value];
  if (date) expect(seen.lines, `the copied ${seen.value} without its date`).toContain(date);
  if (!seen.pressable || (!answered && seen.lines.includes(LOADING))) return;
  for (const fact of says) expect(seen.lines, `Save can be pressed ${answered ? 'after' : 'before'} the answer`).toContain(fact);
}

for (const [name, ask] of Object.entries(COMPARE)) {
  for (const delay of [0, 300, 700, 1100, 3000]) {
    test(`F-21.65 medicine, ${name}, read ${delay} ms: whenever Save can be pressed the form says no less than main's`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await ask.act(page, baseURL);
      const type = async () => {
        if (ask.types) await dose(page).fill('3.5');
      };
      if (delay > 1000) {
        await page.clock.runFor(1010);
        await compared(page, ask, false);
        await type();
        await compared(page, ask, false);
        await page.clock.runFor(delay - 1010);
        await land(page);
      } else {
        if (delay) await page.clock.runFor(delay);
        await compared(page, ask, false);
        await land(page);
        await type();
      }
      await compared(page, ask, true);
      await page.clock.runFor(900);
      await works(save(page));
      await compared(page, ask, true);
    });
  }
}
