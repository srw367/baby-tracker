// #288 piece 3b: S-08.2 (design stats-and-charts.md 7.3). With 2 years of made-up data in the store, the time from the
// tap to the frame after the chart is drawn, measured in the page. S-08 asks for under 1 s on each phone, which is the
// system test S-08.M1. Here the median of 3 is held to the same 1 s (design 7.3), so one stalled run does not fail it.
// The clock is real, so the data ends 12 hours before now.
import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { generateSynthetic } from '../support/synthetic-data';
import { STORE_DB, goTo, open } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });
test.setTimeout(120_000);

const LIMIT_MS = 1000;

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
            for (const x of r as object[]) tx.objectStore(s as string).put(x);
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

/** Does `tap` in the page and waits for the chart of `days` days; returns the milliseconds to the frame after it. */
const timed = (page: Page, tap: 'nav' | 'range' | 'tab', days: 7 | 30, drawing: 'overview' | 'sleep' = 'sleep') =>
  page.evaluate(
    ([tap, days, drawing]) =>
      new Promise<number>((resolve, reject) => {
        const target =
          tap === 'nav'
            ? [...document.querySelectorAll<HTMLElement>('nav a')].find((a) => a.textContent === 'Stats')
            : [...document.querySelectorAll<HTMLElement>('main button')].find((b) => b.textContent === (tap === 'tab' ? 'Sleep' : `${days} days`));
        if (!target) return reject(new Error('nothing to tap'));
        const main = document.querySelector('main')!;
        const title = drawing === 'sleep' ? 'Sleep per day' : '24 hours';
        const drawn = () => main.querySelector(`svg[aria-label^="${title}"]`)?.closest('section')?.querySelectorAll('tbody tr').length === days;
        const limit = setTimeout(() => reject(new Error('the chart was not drawn in 15 s')), 15_000);
        const t0 = performance.now();
        const observer = new MutationObserver(() => {
          if (!drawn()) return;
          observer.disconnect();
          clearTimeout(limit);
          requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - t0)));
        });
        observer.observe(main, { childList: true, subtree: true });
        target.click();
      }),
    [tap, days, drawing] as const,
  );

const median = (all: number[]) => [...all].sort((a, b) => a - b)[Math.floor(all.length / 2)]!;

test('S-08.2 with 2 years of data each chart is drawn in time after the tap, on Sleep at 7 and 30 days', async ({ page, baseURL }) => {
  await open(page, baseURL);
  const { entries, places, sharedSettings } = generateSynthetic(Date.now() - 12 * 3_600_000);
  expect(entries.length).toBeGreaterThan(14_000);
  await bulkPut(page, 'places', places.filter((p) => p.id !== 'home'));
  await bulkPut(page, 'entries', entries);
  await bulkPut(page, 'sharedSettings', sharedSettings);
  await open(page, baseURL);

  const week: number[] = [];
  const month: number[] = [];
  for (let i = 0; i < 3; i++) {
    await goTo(page, '#/');
    await expect(page.getByRole('region', { name: 'Quick log' })).toBeVisible();
    await goTo(page, '#/stats');
    await expect(page.getByRole('img', { name: /^24 hours/ })).toBeVisible();
    week.push(await timed(page, 'tab', 7));
    month.push(await timed(page, 'range', 30));
  }
  console.log(`S-08.2 tap to chart, ms: Stats (7 days) ${week.map(Math.round)}; 30 days ${month.map(Math.round)}`);
  expect(median(week), `7 days: ${week}`).toBeLessThan(LIMIT_MS);
  expect(median(month), `30 days: ${month}`).toBeLessThan(LIMIT_MS);
});

test('S-08.2 S-04.4 with 2 years of data the Overview is drawn in time after the tap, at 7 and 30 days', async ({ page, baseURL }) => {
  await open(page, baseURL);
  const { entries, places, sharedSettings } = generateSynthetic(Date.now() - 12 * 3_600_000);
  await bulkPut(page, 'places', places.filter((p) => p.id !== 'home'));
  await bulkPut(page, 'entries', entries);
  await bulkPut(page, 'sharedSettings', sharedSettings);
  await open(page, baseURL);

  const week: number[] = [];
  const month: number[] = [];
  for (let i = 0; i < 3; i++) {
    await goTo(page, '#/');
    await expect(page.getByRole('region', { name: 'Quick log' })).toBeVisible();
    week.push(await timed(page, 'nav', 7, 'overview'));
    month.push(await timed(page, 'range', 30, 'overview'));
  }
  console.log(`S-08.2 tap to Overview, ms: 7 days ${week.map(Math.round)}; 30 days ${month.map(Math.round)}`);
  expect(median(week), `7 days: ${week}`).toBeLessThan(LIMIT_MS);
  expect(median(month), `30 days: ${month}`).toBeLessThan(LIMIT_MS);
});
