import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { test, expect, devices, type Page } from '@playwright/test';
import { allEntries, btn, entryOf, fixClock, goTo, HOUR, ID_BOTTLE, open, putRaw, saveBtn, seedBottle, setNow, T, toast, getAll, STORE_DB } from './support';

// #9 units (F-13). WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
//
// SELECTOR ASSUMPTIONS (decision 165; the design gives the wording, not the markup):
//  - Settings (#/settings) has a section "Units": a radio group named "Units" with two radios named exactly
//    "US (oz, lb, °F)" and "Metric (ml, kg, °C)". Choosing one saves it at once (no Save button) through
//    settings.setUnits, which writes deviceMeta 'units'.
//  - The Bottle form (#/log/feed/bottle) has a textbox named "Amount (oz)" or "Amount (ml)".
//  - The edit screen of a stored bottle (#/log/feed/<id>) keeps the stored unit: "Amount (oz)" for a stored oz amount.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const US = 'US (oz, lb, °F)';
const METRIC = 'Metric (ml, kg, °C)';
const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const amountBox = (page: Page) => page.getByRole('textbox', { name: /amount/i });

test('F-13.3 Settings > Units: US is checked when nothing is stored, and both options are offered', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/settings');
  await expect(page.getByRole('heading', { name: 'Units' })).toBeVisible();
  await expect(radio(page, US)).toBeChecked();
  await expect(radio(page, METRIC)).not.toBeChecked();
  await goTo(page, '#/log/feed/bottle');
  await expect(amountBox(page)).toHaveAccessibleName('Amount (oz)');
});

test('F-13.10 choosing Metric saves at once; after a reload Metric is still checked and the Bottle form is in ml', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/settings');
  await radio(page, METRIC).check();
  await expect(radio(page, METRIC)).toBeChecked();
  const stored = (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((m) => m.key === 'units');
  expect(stored?.value).toBe('metric');
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(radio(page, METRIC)).toBeChecked();
  await expect(radio(page, US)).not.toBeChecked();
  await goTo(page, '#/log/feed/bottle');
  await expect(amountBox(page)).toHaveAccessibleName('Amount (ml)');
});

test('F-13.10 switching back to US shows oz in the Bottle form again', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/settings');
  await radio(page, METRIC).check();
  await radio(page, US).check();
  await expect(radio(page, US)).toBeChecked();
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(radio(page, US)).toBeChecked();
  await goTo(page, '#/log/feed/bottle');
  await expect(amountBox(page)).toHaveAccessibleName('Amount (oz)');
});

test('F-13.11 changing the unit is a setting, not an entry: stored entries are untouched and none are added', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBottle(page, { start: T - HOUR, oz: 4 });
  const before = await allEntries(page);
  await goTo(page, '#/settings');
  await radio(page, METRIC).check();
  await expect(radio(page, METRIC)).toBeChecked();
  await radio(page, US).check();
  await expect(radio(page, US)).toBeChecked();
  expect(await allEntries(page)).toEqual(before);
});

test('F-13.12 last bottle saved in ml, then US: the Bottle form is prefilled in oz (120 ml -> 4 oz), milk kept', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await radio(page, METRIC).check();
  await expect(radio(page, METRIC)).toBeChecked();
  await goTo(page, '#/log/feed/bottle');
  await amountBox(page).fill('120');
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  await setNow(context, T + 2 * HOUR);
  await goTo(page, '#/settings');
  await radio(page, US).check();
  await expect(radio(page, US)).toBeChecked();
  await goTo(page, '#/log/feed/bottle');
  await expect(amountBox(page)).toHaveAccessibleName('Amount (oz)');
  await expect(amountBox(page)).toHaveValue('4');
  await expect(btn(page, 'Formula')).toHaveAttribute('aria-pressed', 'true');
});

test('F-13.13 the edit screen keeps the stored unit: a 4 oz bottle opened with Metric on shows Amount (oz) 4, unconverted', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await seedBottle(page, { start: T - HOUR, oz: 4 });
  await radio(page, METRIC).check();
  await expect(radio(page, METRIC)).toBeChecked();
  await goTo(page, `#/log/feed/${ID_BOTTLE}`);
  await expect(page.getByText('Edit bottle')).toBeVisible();
  await expect(amountBox(page)).toHaveAccessibleName('Amount (oz)');
  await expect(amountBox(page)).toHaveValue('4');
  await amountBox(page).fill('5');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Bottle updated');
  expect((await entryOf(page, ID_BOTTLE)).details).toEqual({ method: 'bottle', milk: 'formula', amount: { value: 5, unit: 'oz' } });
});

test('F-13.14 the Units radios are off until the stored value is read; then the group is ready, enabled, and shows the stored Metric', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/settings');
  await expect(page.locator('.units-group[data-ready="true"]')).toBeVisible();
  await radio(page, METRIC).check();
  await expect(radio(page, METRIC)).toBeChecked();
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(page.locator('.units-group[data-ready="true"]')).toBeVisible();
  await expect(radio(page, METRIC)).toBeEnabled();
  await expect(radio(page, METRIC)).toBeChecked();
  await expect(radio(page, US)).not.toBeChecked();
});

// Keeps a write transaction open on `places`, so that Settings cannot read its places list until the returned release runs.
async function holdPlaces(page: Page): Promise<() => Promise<void>> {
  await page.evaluate(
    (name) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const store = req.result.transaction('places', 'readwrite').objectStore('places');
          const w = window as unknown as { releasePlaces?: boolean };
          const spin = () => {
            store.count().onsuccess = () => {
              resolve();
              if (w.releasePlaces) req.result.close();
              else spin();
            };
          };
          spin();
        };
      }),
    STORE_DB,
  );
  return () => page.evaluate(() => void ((window as unknown as { releasePlaces?: boolean }).releasePlaces = true));
}

// The page clock is stopped, so the 1 s limit on waiting for the places passes only when a test runs the clock on.
async function pauseClock(page: Page) {
  await page.clock.pauseAt(T + HOUR);
}
const sections = (page: Page) => page.locator('main > section');
const shown = (page: Page) => page.locator('main > section:visible');
const babySection = (page: Page) => page.locator('main section[aria-labelledby="baby-h"]');
const SECTIONS = 5; // Location, Units, Home time zone, This phone's name, Data
// Moves the stopped clock on 1 ms at each try until `done` holds. A read that ends late leaves a timer behind (liveQuery
// delivers on one), so one single run of the clock can miss it. At 20 ms a try, a poll's 5 s hold at most 251 tries, so
// the two calls a test makes at most stay well short of the app's 1 s limit, however slow the machine is.
async function stepUntil(page: Page, done: () => Promise<boolean>, rethrown?: string) {
  await expect
    .poll(
      async () => {
        // The app rethrows a reported error from a timer, which the stopped clock hands to runFor.
        await page.clock.runFor(1).catch((e: Error) => {
          if (rethrown === undefined || !e.message.includes(rethrown)) throw e;
        });
        return done();
      },
      { intervals: [20] },
    )
    .toBe(true);
}

test('F-13.15 no section is shown before the Location list has painted, so the Units choice cannot move under a tap (#186)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const release = await holdPlaces(page);
  await pauseClock(page);
  await goTo(page, '#/settings');
  await expect(sections(page)).toHaveCount(SECTIONS);
  // The unit and the zone are read; only the places are still out.
  await stepUntil(page, async () => (await page.locator('.units-group[data-ready="true"]').count()) === 1 && (await page.locator('main .zone-now').textContent()) !== '');
  await expect(page.locator('main .places > li')).toHaveCount(0);
  await expect(shown(page)).toHaveCount(0);
  await release();
  await stepUntil(page, async () => (await page.locator('main .places > li').count()) > 0);
  await expect(shown(page)).toHaveCount(SECTIONS); // with the list, not 1 s later by the time limit
  await expect(babySection(page)).toHaveCount(0); // nothing stored: no Baby section at all
  await page.clock.resume();
  await radio(page, METRIC).check();
  await expect(radio(page, METRIC)).toBeChecked();
});

// Dexie's liveQuery reports no AbortError to its error callback, so each way of failing is tried.
for (const [id, how, mode] of [
  ['F-13.16', 'fails', 'UnknownError'],
  ['F-13.17', 'throws AbortError', 'AbortError'],
  ['F-13.18', 'has its transaction aborted', 'abort'],
] as const) {
  test(`${id} when the places read ${how}, every section is shown at once (#186)`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await pauseClock(page);
    await page.evaluate((mode) => {
      const getAll = IDBObjectStore.prototype.getAll;
      IDBObjectStore.prototype.getAll = function (...args) {
        if (this.name !== 'places') return getAll.apply(this, args);
        if (mode !== 'abort') throw new DOMException('test', mode);
        const request = getAll.apply(this, args);
        this.transaction.abort();
        return request;
      };
    }, mode);
    await goTo(page, '#/settings');
    await expect(sections(page)).toHaveCount(SECTIONS);
    // Short of the time limit: the clock is stopped, so it is not the limit that shows them.
    await stepUntil(page, async () => (await shown(page).count()) === SECTIONS, mode === 'UnknownError' ? mode : undefined);
    await page.clock.resume(); // the stored unit can arrive at any time, on a timer
    await expect(radio(page, METRIC)).toBeEnabled();
    await expect(btn(page, 'Export backup (JSON)')).toBeVisible();
    await expect(page.locator('main .places > li')).toHaveCount(0);
  });
}

test('F-13.19 when the places read never ends, every section is shown after 1 second (#186)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await holdPlaces(page);
  await pauseClock(page);
  await goTo(page, '#/settings');
  await expect(sections(page)).toHaveCount(SECTIONS);
  await page.clock.runFor(999);
  await expect(shown(page)).toHaveCount(0);
  await page.clock.runFor(1);
  await expect(shown(page)).toHaveCount(SECTIONS);
  await expect(page.locator('main .places > li')).toHaveCount(0);
});

// The Baby section is at the foot, in its own box: shown by itself it would jump down when the others appear.
for (const [id, route] of [
  ['F-13.24', 'the Location list has painted'],
  ['F-13.25', 'the 1 second limit has passed'],
  ['F-13.26', 'the places read has failed'],
] as const) {
  test(`${id} a stored birth date: the Baby section is hidden and shown with the others; shown once ${route} (#186, S-07)`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await putRaw(page, 'sharedSettings', {
      key: 'baby', value: { birthDate: '2026-03-04', sex: 'female' }, schemaVersion: SCHEMA_VERSION,
      updatedAt: T - HOUR, rev: null, dirty: 1, localSeq: 1,
    });
    const fails = id === 'F-13.26';
    const release = fails ? undefined : await holdPlaces(page);
    await pauseClock(page);
    if (fails) {
      await page.evaluate(() => {
        const getAll = IDBObjectStore.prototype.getAll;
        IDBObjectStore.prototype.getAll = function (...args) {
          if (this.name !== 'places') return getAll.apply(this, args);
          throw new DOMException('test', 'AbortError');
        };
      });
    }
    await goTo(page, '#/settings');
    await stepUntil(page, async () => (await babySection(page).count()) === 1);
    if (!fails) {
      await expect(babySection(page)).toBeHidden();
      await expect(shown(page)).toHaveCount(0);
      if (id === 'F-13.24') {
        await release!();
        await stepUntil(page, async () => (await page.locator('main .places > li').count()) > 0);
      } else await page.clock.runFor(1000);
    }
    await stepUntil(page, async () => (await shown(page).count()) === SECTIONS);
    await expect(babySection(page)).toBeVisible();
  });
}

test('N-09.27 saving the edit form of a bottle with nothing changed says "No changes" and offers no Undo', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await seedBottle(page, { start: T - HOUR, oz: 4 });
  const before = await allEntries(page);
  await goTo(page, `#/log/feed/${ID_BOTTLE}`);
  await expect(page.getByText('Edit bottle')).toBeVisible();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('No changes');
  await expect(toast(page).getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);
  expect(await allEntries(page)).toEqual(before);
});
