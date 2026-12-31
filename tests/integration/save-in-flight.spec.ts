import { test, expect, devices, type Page } from '@playwright/test';
import { STORE_DB, btn, fixClock, goToReady, group, main, ofKind, open, saveBtn, toast, burstOver } from './support';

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
  await burstOver(page); // the next tap is usually Save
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

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const question = (page: Page) => page.getByText('Discard this entry?');

// Each way out of the form ends on Timeline, so a save that then moved the parent Home would be seen.
const WAYS = [
  {
    how: 'a tap on Timeline in the nav',
    start: async (page: Page, baseURL: string | undefined) => {
      await open(page, baseURL);
      await btn(page, 'Solids').click();
    },
    leave: (page: Page) => nav(page).getByRole('link', { name: 'Timeline' }).click(),
  },
  {
    how: 'the browser Back gesture',
    start: async (page: Page, baseURL: string | undefined) => {
      await open(page, baseURL, '#/timeline');
      await goToReady(page, '#/log/solids');
    },
    leave: (page: Page) => page.evaluate(() => history.back()),
  },
];

/** Fills Solids, holds the write, taps Save and tries to leave: the form is still dirty, so the app asks first. */
async function saveThenLeave(page: Page, baseURL: string | undefined, way: (typeof WAYS)[number]) {
  await way.start(page, baseURL);
  await fillSolids(page, 'Peas');
  await expect(nav(page)).toBeVisible();
  await holdWrites(page);
  await saveBtn(page).click();
  await way.leave(page);
  // Asserted while the write is still held: the save itself later goes Home, which would hide a swallowed tap.
  await expect(question(page)).toBeVisible();
  await expect(page).toHaveURL(/#\/log\/solids$/);
}

for (const way of WAYS) {
  test(`F-18.36 ${way.how} while the save is still being written asks first, and the save then finishes and goes Home`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await saveThenLeave(page, baseURL, way);
    await release(page); // well within the 5 s of the "Not saved yet" notice (#75)
    await expect(toast(page)).toContainText('Solids logged');
    await expect(btn(page, 'Solids')).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    expect(await foods(page)).toEqual(['Peas']);
  });

  test(`F-18.36 Discard after ${way.how} while the save is still being written: the parent stays on Timeline and the entry is stored once`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await saveThenLeave(page, baseURL, way);
    await btn(page, 'Discard').click();
    await expect(page).toHaveURL(/#\/timeline$/);
    await expect(main(page).getByRole('button', { name: /previous day/i })).toBeVisible();
    await release(page);
    await expect(toast(page)).toContainText('Solids logged'); // the save has finished, so any jump has happened
    await page.waitForTimeout(500);
    await expect(page).toHaveURL(/#\/timeline$/);
    await expect(main(page).getByRole('button', { name: /previous day/i })).toBeVisible();
    expect(await foods(page)).toEqual(['Peas']);
  });
}
