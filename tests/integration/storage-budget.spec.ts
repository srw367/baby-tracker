import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import { generateSynthetic } from '../support/synthetic-data';
import { NY, STORE_DB, T, fixClock, main, open } from './support';

// #13 N-10.4 (system level, WebKit, iPhone viewport): with 2 years of synthetic data (about 15,700 entries) loaded into
// IndexedDB, the browser storage estimate stays under 100 MB (N-10), and Home and the Timeline of a busy day still render
// quickly (a smoke check for the cut F-11.24). Synthetic data only. Seeded in bulk through the raw IndexedDB API.
// The test is slow to seed, so it has a long timeout.
test.use({ ...devices['iPhone 13'], timezoneId: NY });
test.setTimeout(180_000);

const BUDGET = 100_000_000;
const RENDER_MAX_MS = 2000;

async function bulkPut(page: Page, store: string, recs: unknown[]) {
  const CHUNK = 2000;
  for (let i = 0; i < recs.length; i += CHUNK) {
    await page.evaluate(
      ([db, s, r]) =>
        new Promise<void>((resolve, reject) => {
          const req = indexedDB.open(db as string);
          req.onerror = () => reject(new Error('open failed'));
          req.onsuccess = () => {
            const tx = req.result.transaction(s as string, 'readwrite');
            const os = tx.objectStore(s as string);
            for (const x of r as object[]) os.put(x);
            tx.oncomplete = () => {
              req.result.close();
              resolve();
            };
            tx.onerror = () => reject(new Error('write failed'));
          };
        }),
      [STORE_DB, store, recs.slice(i, i + CHUNK)] as [string, string, unknown[]],
    );
  }
}

test('N-10.4 2 years of data: storage estimate under 100 MB, Home and the busy-day Timeline render within 2 s', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL); // creates the database
  const { entries, places, sharedSettings } = generateSynthetic(T);
  expect(entries.length).toBeGreaterThan(14_000);
  await bulkPut(page, 'places', places.filter((p) => p.id !== 'home'));
  await bulkPut(page, 'entries', entries);
  await bulkPut(page, 'sharedSettings', sharedSettings);
  const count = await page.evaluate(
    (db) =>
      new Promise<number>((resolve, reject) => {
        const req = indexedDB.open(db);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const c = req.result.transaction('entries', 'readonly').objectStore('entries').count();
          c.onsuccess = () => {
            req.result.close();
            resolve(c.result);
          };
        };
      }),
    STORE_DB,
  );
  expect(count).toBe(entries.length);

  const est = await page.evaluate(async () => (navigator.storage && navigator.storage.estimate ? (await navigator.storage.estimate()).usage ?? null : null));
  let usage: number;
  if (typeof est === 'number' && est > 0) {
    usage = est;
    console.log(`N-10.4 storage.estimate usage=${usage} bytes for ${entries.length} entries`);
  } else {
    // WebKit gave no estimate: fall back to the size of the stored records as JSON, times 3 for index/page overhead.
    usage = Buffer.byteLength(JSON.stringify(entries), 'utf8') * 3;
    console.log(`N-10.4 NO storage.estimate; fallback record bytes x3 = ${usage}`);
  }
  expect(usage).toBeLessThan(BUDGET);

  // A busy day: 15 Jan 2027 Eastern (about 21 entries). Reload so Home reads the seeded data.
  const t0 = Date.now();
  await page.goto((baseURL ?? '/') + '#/timeline/2027-01-15');
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(main(page).locator('li').first()).toBeVisible();
  const timelineMs = Date.now() - t0;
  const t1 = Date.now();
  await page.goto((baseURL ?? '/') + '#/');
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(main(page).getByRole('button', { name: 'Feed', exact: true })).toBeVisible();
  const homeMs = Date.now() - t1;
  console.log(`N-10.4 render times: timeline=${timelineMs} ms home=${homeMs} ms (including page reload)`);
  expect(timelineMs).toBeLessThan(RENDER_MAX_MS);
  expect(homeMs).toBeLessThan(RENDER_MAX_MS);
});
