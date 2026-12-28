import { test, expect, devices, type Locator, type Page } from '@playwright/test';
import { btn, commentBox, fixClock, goTo, group, HOUR, main, MIN, ofKind, open, openComment, putRaw, T } from './support';
import { eid, stored } from '../fixtures/export-builders';
import { medicine, product, PRODUCT_LABEL } from '../fixtures/phase-1b';

// #208 (F-21, ADR 0033): when the last dose arrives late it moves Save, so Save then takes no press for 800 ms (ADR 0050).
// The history read is held from outside the app and released after a set time on the stopped page clock. Made-up data only.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const SECOND = eid(720);
const SECOND_LABEL = 'Sample syrup';

async function holdReads(page: Page) {
  await page.evaluate(() => {
    const gate = { held: 0, release: false };
    (window as unknown as { gate: typeof gate }).gate = gate;
    const orig = IDBIndex.prototype.openCursor;
    IDBIndex.prototype.openCursor = function (this: IDBIndex, ...args: Parameters<typeof orig>) {
      const request = orig.apply(this, args);
      if (this.name !== '[kind+start]') return request;
      gate.held++;
      const store = this.objectStore;
      let handler: ((e: Event) => void) | null = null;
      Object.defineProperty(request, 'onsuccess', { configurable: true, get: () => handler, set: (f) => (handler = f) });
      request.addEventListener('success', (ev) => {
        const spin = () => {
          store.count().onsuccess = () => (gate.release ? handler?.call(request, ev) : spin());
        };
        spin();
      });
      return request;
    };
  });
}
const held = (page: Page) => page.evaluate(() => (window as unknown as { gate: { held: number } }).gate.held);
/** The held read lands. The page clock stays stopped, so no wait runs out by itself. */
const land = (page: Page) => page.evaluate(() => void ((window as unknown as { gate: { release: boolean } }).gate.release = true));

const save = (page: Page) => main(page).getByRole('button', { name: 'Save dose given', exact: true, includeHidden: true });
const dose = (page: Page) => main(page).getByRole('textbox', { name: 'Dose' });
const waits = (page: Page) => expect(save(page)).toHaveAttribute('aria-disabled', 'true');
const works = (page: Page) => expect(save(page)).not.toHaveAttribute('aria-disabled', 'true');
const doses = async (page: Page) => (await ofKind(page, 'medicine')).length;
/** A press from code: no finger and no scrolling. */
const press = (el: Locator) => el.evaluate((n) => (n as HTMLElement).click());
const boxOf = async (el: Locator) => (await el.boundingBox())!;
const tapBox = (page: Page, b: Awaited<ReturnType<typeof boxOf>>) => page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
const toCentre = (el: Locator) => el.evaluate((n) => n.scrollIntoView({ block: 'center' }));
async function tap(page: Page, el: Locator) {
  await toCentre(el);
  await tapBox(page, await boxOf(el));
}

const given = (n: number, value: number, unit: string, start: number, over: Record<string, unknown> = {}) =>
  stored(medicine(n, { dose: { value, unit }, ...over }, { start, doseHistoryConfirmed: 1 }));
async function seed(page: Page, baseURL: string | undefined) {
  await open(page, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'sharedSettings', stored(product(SECOND, SECOND_LABEL)));
  await putRaw(page, 'entries', given(711, 1.375, 'ml', T - HOUR));
  await putRaw(page, 'entries', given(721, 2.5, 'ml', T - 5 * HOUR, { medicineName: SECOND_LABEL, medicineProductId: SECOND }));
}
async function form(page: Page, value: string) {
  await btn(page, 'Meds').click();
  await expect(dose(page)).toHaveValue(value);
  await toCentre(save(page));
}

const CHANGES = {
  medicine: { before: '1.375', after: '2.5', act: (page: Page) => press(btn(page, SECOND_LABEL)), extra: false },
  // A newer dose is copied first; "15 min ago" is before it, so the earlier one is filled in and two lines appear.
  time: { before: '6.125', after: '1.375', act: (page: Page) => press(group(page, 'Time').getByRole('button', { name: /15/ })), extra: true },
};
type Change = keyof typeof CHANGES;

/** The change is made and its read is out for `delay` ms. */
async function changed(page: Page, baseURL: string | undefined, change: Change, delay: number) {
  const c = CHANGES[change];
  await seed(page, baseURL);
  if (c.extra) await putRaw(page, 'entries', given(713, 6.125, 'mg', T - 5 * MIN));
  await form(page, c.before);
  await holdReads(page);
  await page.clock.pauseAt(T + MIN);
  const before = await boxOf(save(page));
  await c.act(page);
  await expect.poll(() => held(page)).toBeGreaterThan(0);
  if (delay) await page.clock.runFor(delay);
  return before;
}

/** What Save stores is what the form shows. */
async function storesShown(page: Page, count: number) {
  const value = Number(await dose(page).inputValue());
  const unit = await main(page).getByRole('group', { name: 'Dose unit' }).locator('[aria-pressed="true"]').textContent();
  const name = await main(page).getByRole('group', { name: 'Medicine' }).locator('[aria-pressed="true"]').textContent();
  await tap(page, save(page));
  await expect.poll(() => doses(page)).toBe(count + 1);
  const added = (await ofKind(page, 'medicine')).filter((r) => (r as unknown as { createdAt: number }).createdAt >= T);
  expect(added).toHaveLength(1);
  expect(added[0]!.details).toMatchObject({ medicineName: name, dose: { value, unit: unit!.toLowerCase() } });
}

for (const change of Object.keys(CHANGES) as Change[]) {
  for (const delay of [0, 300, 450, 990, 1010, 3000]) {
    test(`F-21.60 after a change of ${change}, a dose read ${delay} ms late is never saved before it can be read`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      const before = await changed(page, baseURL, change, delay);
      const count = await doses(page);
      // Past 1 s Save is back before the read lands: the parent aims at it there.
      const old = delay > 1000 ? await boxOf(save(page)) : before;
      await land(page);
      await expect(dose(page)).toHaveValue(CHANGES[change].after);
      await expect(save(page)).toBeVisible();
      if (delay < 400) {
        await works(page);
        await storesShown(page, count);
        return;
      }
      await waits(page);
      await expect(save(page)).toHaveText('Save dose given');
      await tapBox(page, old);
      await tap(page, save(page));
      await page.waitForTimeout(400);
      expect(await doses(page), 'a dose was stored before it could be read').toBe(count);
      await page.clock.runFor(700);
      await waits(page);
      await page.clock.runFor(200);
      await works(page);
      await storesShown(page, count);
    });
  }
}

test('F-21.61 Save keeps the focus while it waits, ignores Enter and then takes it', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await changed(page, baseURL, 'medicine', 1500);
  await save(page).focus();
  await land(page);
  await waits(page);
  await expect(save(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  expect(await doses(page)).toBe(2);
  await page.clock.runFor(900);
  await works(page);
  await expect(save(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => doses(page)).toBe(3);
});

test('F-21.62 after a refused save, a late dose makes Save wait and then it saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seed(page, baseURL);
  await form(page, '1.375');
  await putRaw(page, 'entries', given(713, 6.125, 'mg', T - 5 * MIN));
  await page.waitForTimeout(500); // not a second tap of the one that opened the form (ADR 0050)
  await tap(page, save(page));
  await expect(main(page).getByRole('alert').filter({ hasText: 'A newer dose was recorded' })).toBeVisible();
  await holdReads(page);
  await page.clock.pauseAt(T + MIN);
  await press(btn(page, PRODUCT_LABEL));
  await expect.poll(() => held(page)).toBeGreaterThan(0);
  await page.clock.runFor(450);
  await land(page);
  await expect(dose(page)).toHaveValue('6.125');
  await waits(page);
  await page.clock.runFor(900);
  await works(page);
  await storesShown(page, 3);
});

test('F-21.63 a slow first opening of the form does not make Save wait', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await seed(page, baseURL);
  await goTo(page, '#/settings');
  await expect(btn(page, 'Export backup (JSON)')).toBeVisible();
  await holdReads(page);
  await page.clock.pauseAt(T + MIN);
  await goTo(page, '#/log/medicine');
  await expect
    .poll(async () => {
      await page.clock.runFor(1);
      return held(page);
    })
    .toBeGreaterThan(0);
  await page.clock.runFor(1500);
  await land(page);
  await expect(dose(page)).toHaveValue('1.375');
  await works(page);
});

for (const target of ['comment', 'place'] as const) {
  test(`F-21.64 with a typed dose, typing a time and then tapping a ${target} loses neither the tap nor the focus`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await seed(page, baseURL);
    await form(page, '1.375');
    await dose(page).fill('3.5');
    await group(page, 'Time').getByRole('button', { name: 'Other day…' }).tap();
    const time = group(page, 'Time').locator('input[inputmode="numeric"]');
    await time.tap();
    await page.keyboard.type('9:00');
    let box: Locator;
    if (target === 'comment') {
      await openComment(page);
      box = commentBox(page);
    } else {
      await btn(page, '+ New').tap();
      box = main(page).getByRole('textbox', { name: 'New place', exact: true });
    }
    await box.tap();
    await expect(box).toBeFocused();
    await page.keyboard.type('Park');
    await expect(box).toBeFocused();
    await expect(box).toHaveValue('Park');
    await works(page);
  });
}
