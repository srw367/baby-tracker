import { test, expect, devices, type Page } from '@playwright/test';
import { STORE_DB, btn, fixClock, group, main, ofKind, open, saveBtn, toast } from './support';

// #101: what happens while a save is still being written. A raw read-write transaction holds the entries store, so the
// app's own write queues behind it until release(). WebKit, `vite preview`, synthetic data only.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

/** Blocks every write to `entries` until release() is called in the page. */
async function holdWrites(page: Page) {
  await page.evaluate(
    (db) =>
      new Promise<void>((resolve, reject) => {
        const r = indexedDB.open(db);
        r.onerror = () => reject(new Error('open failed'));
        r.onsuccess = () => {
          const w = window as unknown as { release: () => void };
          const st = r.result.transaction('entries', 'readwrite').objectStore('entries');
          let held = true;
          w.release = () => (held = false);
          const spin = () => {
            const g = st.get('none');
            g.onsuccess = () => {
              resolve();
              if (held) spin();
              else r.result.close();
            };
          };
          spin();
        };
      }),
    STORE_DB,
  );
}
const release = (page: Page) => page.evaluate(() => (window as unknown as { release: () => void }).release());
async function fillSolids(page: Page, food: string) {
  await main(page).getByRole('textbox', { name: /food/i }).fill(food);
  await group(page, /like/i).getByRole('button', { name: '4', exact: true }).click();
  await group(page, /eat/i).getByRole('button', { name: '3', exact: true }).click();
}
const foods = async (page: Page) => (await ofKind(page, 'solids')).map((e) => (e.details as { food: string }).food).sort();

test('F-18.36 the "Solids logged" toast shows only after the entry is stored, and a reload right after it keeps the entry', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/solids');
  await fillSolids(page, 'Peas');
  await holdWrites(page);
  await saveBtn(page).click();
  await page.waitForTimeout(500); // the write is held: nothing may claim success yet
  await expect(toast(page)).toHaveCount(0);
  await expect(saveBtn(page)).toBeDisabled();
  await release(page);
  await expect(toast(page)).toContainText('Solids logged');
  await page.reload();
  expect(await foods(page)).toEqual(['Peas']);
});

for (const [how, leave] of [
  ['a tap on Timeline in the nav', (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Timeline' }).click()],
  ['the browser Back gesture', (page: Page) => page.evaluate(() => history.back())],
] as const)
  test(`F-18.36 leaving by ${how} while the save is still being written does not lose the entry`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await btn(page, 'Solids').click();
    await fillSolids(page, 'Peas');
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    await holdWrites(page);
    await saveBtn(page).click();
    await leave(page);
    await page.waitForTimeout(300);
    await release(page);
    await expect(toast(page)).toContainText('Solids logged');
    expect(await foods(page)).toEqual(['Peas']);
    await expect(page.getByText('Discard this entry?')).toHaveCount(0);
    await expect(btn(page, 'Solids').or(main(page).getByRole('button', { name: /previous day/i }))).toBeVisible();
  });
