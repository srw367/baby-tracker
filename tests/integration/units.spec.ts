import { test, expect, devices, type Page } from '@playwright/test';
import { allEntries, btn, entryOf, fixClock, goTo, HOUR, ID_BOTTLE, open, saveBtn, seedBottle, setNow, T, toast, getAll, STORE_DB } from './support';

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

test('F-13.15 the Units choice is not shown before the Location list above it, so it cannot move under a tap (#186)', async ({ page, baseURL }) => {
  await open(page, baseURL);
  const release = await holdPlaces(page);
  await goTo(page, '#/settings');
  // The unit and the zone are read; only the places are still out.
  await expect(page.locator('.units-group')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('main .zone-now')).not.toBeEmpty();
  await expect(page.locator('main .places > li')).toHaveCount(0);
  await expect(page.locator('input[name="units"][value="metric"]')).toBeHidden();
  await expect(page.locator('main select[aria-label="Home time zone"]')).toBeHidden();
  await release();
  await expect(page.locator('main .places > li')).not.toHaveCount(0);
  await radio(page, METRIC).check();
  await expect(radio(page, METRIC)).toBeChecked();
});

test('F-13.16 when the places cannot be read, the Units choice and the backup buttons are still shown (#186)', async ({ page, baseURL }) => {
  await open(page, baseURL);
  await page.evaluate(() => {
    const getAll = IDBObjectStore.prototype.getAll;
    IDBObjectStore.prototype.getAll = function (...args) {
      if (this.name === 'places') throw new DOMException('test', 'UnknownError');
      return getAll.apply(this, args);
    };
  });
  await goTo(page, '#/settings');
  await expect(radio(page, METRIC)).toBeVisible();
  await expect(btn(page, 'Export backup (JSON)')).toBeVisible();
  await expect(page.locator('main .places > li')).toHaveCount(0);
});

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
