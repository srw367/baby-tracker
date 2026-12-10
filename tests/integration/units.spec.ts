import { test, expect, devices, type Page } from '@playwright/test';
import { allEntries, btn, entryOf, fixClock, goTo, HOUR, ID_BOTTLE, open, saveBtn, seedBottle, setNow, T, toast, getAll } from './support';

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
