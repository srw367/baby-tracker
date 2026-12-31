// #325, design pwa-shell.md 14: the record of the last openings, in the built app. The Settings section has its own
// tests later. Made-up data only.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { ALL_STORES, hold } from './second-tab-support';
import {
  asFile,
  envelope,
  exportCsvButton,
  exportJsonButton,
  fileDiaper,
  importButton,
  installShareStub,
  main,
  openImport,
  pickFile,
  saveFileButton,
  seedDiaper,
  sharedFiles,
} from './transfer-support';
import { claimed, controlled, open } from './support';

const KEY = 'baby-tracker:openings';

interface Row {
  t: number;
  marks: number[];
  seen: number;
  why?: string;
  worker?: unknown;
}
const rows = (page: Page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]') as Row[], KEY);
const ready = (page: Page) => expect(page.locator('#app[data-state="ready"]')).toBeVisible();
const rising = (marks: number[]) => marks.every((m, i) => m >= (marks[i - 1] ?? 0));

test('N-04.29 one opening of the built app leaves one row with four rising marks and the worker’s times', async ({ page, baseURL }) => {
  await page.goto(baseURL!);
  await claimed(page);
  await controlled(page);
  await page.evaluate((k) => localStorage.removeItem(k), KEY);
  await page.reload();
  await ready(page);
  await expect.poll(async () => (await rows(page))[0]?.worker, { message: 'a row with the worker’s answer' }).toBeTruthy();
  const list = await rows(page);
  expect(list).toHaveLength(1);
  const [row] = list;
  expect(row!.marks).toHaveLength(4);
  expect(rising(row!.marks)).toBe(true);
  expect(Math.abs(Date.now() - row!.t)).toBeLessThan(60_000);
  expect(row!.why).toBeUndefined();
  expect(row!.worker).toEqual({ wait: expect.any(Number), read: expect.any(Number), server: 0 });
});

test('N-04.30 a start that ends on the error screen is on record with why "error"', async ({ page, baseURL }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'indexedDB', { value: undefined }));
  await page.goto(baseURL!);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expect.poll(async () => (await rows(page))[0]?.why).toBe('error');
  expect((await rows(page))[0]!.marks.length).toBeLessThan(4);
});

for (const part of ['access', 'reading and writing']) {
  test(`N-04.31 localStorage that throws on ${part}: the app still reaches ready, with no error screen`, async ({ page, baseURL }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript((all) => {
      const boom = () => {
        throw new DOMException('no storage', 'SecurityError');
      };
      if (all) Object.defineProperty(window, 'localStorage', { get: boom });
      else
        for (const m of ['getItem', 'setItem', 'removeItem'] as const) {
          const real = Storage.prototype[m] as (...a: string[]) => unknown;
          // Only localStorage: sessionStorage has the same prototype and is not what is under test.
          Storage.prototype[m] = function (this: Storage, ...a: string[]) {
            return this === window.localStorage ? boom() : real.apply(this, a);
          } as never;
        }
    }, part === 'access');
    await page.goto(baseURL!);
    await ready(page);
    await page.waitForTimeout(2500); // past the save after ready and the reply limit
    await ready(page);
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('N-04.34 another page holds the data for 3 s: that opening is on record as slow, with "Saved data" as the long part', async ({ page, context, baseURL }) => {
  await page.goto(baseURL!);
  await claimed(page);
  const holder = await context.newPage();
  await open(holder, baseURL);
  await open(page, baseURL);
  await page.evaluate((k) => localStorage.removeItem(k), KEY);
  const held = await hold(holder, ALL_STORES, 'readwrite');
  await page.reload();
  await page.waitForTimeout(3000);
  await held.release();
  await ready(page);
  await expect.poll(async () => (await rows(page))[0]?.marks.length, { message: 'the finished row' }).toBe(4);
  const [first] = await rows(page);
  const parts = first!.marks.map((m, i) => m - (first!.marks[i - 1] ?? 0));
  expect(first!.marks[3], 'slow: 2 s or more').toBeGreaterThanOrEqual(2000);
  expect(parts[2], `parts ${parts.join(', ')}`).toBeGreaterThanOrEqual(2000);
  expect(Math.max(...parts)).toBe(parts[2]);
});

test.describe('P-09.S51', () => {
  test.use({ timezoneId: 'America/New_York' });

  // A made-up older row: its numbers can be searched for in a file.
  const SEEDED = { t: 1798765432123, marks: [1111, 2222, 3333, 4444], seen: 4444, why: 'left' };

  test('P-09.S51 neither export holds the record of openings, and an import leaves it as it was', async ({ page, baseURL }, info) => {
    const android = info.project.name === 'chromium-android'; // there a backup is saved as a download (ADR 0063)
    const now = Date.now();
    await installShareStub(page, 'share');
    await open(page, baseURL, '#/settings');
    await page.evaluate(([k, row]) => localStorage.setItem(k!, JSON.stringify([row])), [KEY, SEEDED] as const);
    await seedDiaper(page, { start: now - 600_000 });
    await open(page, baseURL, '#/settings');
    await expect.poll(async () => (await rows(page)).length, { message: 'the app records openings' }).toBeGreaterThan(1);
    expect((await rows(page)).at(-1)).toEqual(SEEDED);

    const files: { name: string; text: string }[] = [];
    for (const button of [exportJsonButton, exportCsvButton]) {
      await open(page, baseURL, '#/settings');
      await button(page).click();
      if (android) {
        const download = page.waitForEvent('download');
        await saveFileButton(page).click();
        const d = await download;
        files.push({ name: d.suggestedFilename(), text: readFileSync(await d.path(), 'utf8') });
      } else {
        await saveFileButton(page).click();
        await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
        files.push(...(await sharedFiles(page)));
      }
    }
    // Android saves the JSON backup under .txt (ADR 0063).
    expect(files.map((f) => f.name.split('.').at(-1)).sort()).toEqual(['csv', android ? 'txt' : 'json']);
    for (const f of files) for (const word of ['openings', String(SEEDED.t), '"marks"']) expect(f.text, `${f.name}: ${word}`).not.toContain(word);

    await openImport(page, baseURL);
    const before = await rows(page);
    await pickFile(page, asFile(envelope({ exportedAt: now, entries: [fileDiaper('99999999-9999-4999-8999-999999999999', now - 3_600_000)] })));
    await importButton(page).click();
    await expect(main(page).getByText(/Imported: 1 new/)).toBeVisible();
    expect(await rows(page)).toEqual(before);
  });
});
