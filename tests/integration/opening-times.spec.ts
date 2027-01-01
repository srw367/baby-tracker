// #325, design pwa-shell.md 14: the record of the last openings, in the built app, and its section in Settings (14.4).
// Made-up data only.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { ALL_STORES, hold, openAtV2, v2Records } from './second-tab-support';
import { fileText, test as siteTest } from './site-support';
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
import { claimed, controlled, fixClock, open, putRaw } from './support';

const KEY = 'baby-tracker:openings';

interface Row {
  t: number;
  marks: number[];
  seen: number;
  why?: string;
  blocked?: number;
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

// The new version's worker answers the page at once, or only after the app has stopped waiting for its reload.
for (const [when, late] of [
  ['at once', 0],
  ['1.5 s late', 1500],
] as const) {
  siteTest(`N-04.30 an opening that ends in the update’s reload says so, with the new version’s page ${when}`, async ({ page, site }) => {
    await page.goto(site.url);
    await claimed(page);
    await controlled(page);
    const version = /baby-tracker-shell-(\w+)/.exec((await page.evaluate(() => caches.keys())).join())![1]!;
    const held = late
      ? `const answer = FetchEvent.prototype.respondWith;
         FetchEvent.prototype.respondWith = function (r) {
           answer.call(this, this.request.mode === 'navigate' ? new Promise((done) => setTimeout(done, ${late})).then(() => r) : r);
         };\n`
      : '';
    expect(fileText('sw.js'), 'the version is in sw.js').toContain(version);
    site.other.set('sw.js', held + fileText('sw.js').replaceAll(version, 'ffffffffffffffff'));
    await page.evaluate(async () => {
      const reg = (await navigator.serviceWorker.getRegistration())!;
      await reg.update();
      while (!reg.waiting) await new Promise((r) => setTimeout(r, 50));
    });
    await page.evaluate((k) => localStorage.removeItem(k), KEY);

    await page.reload(); // the old version's page: it finds the new one waiting, asks it to take over and reloads
    const both = async () => {
      const list = await rows(page).catch(() => []); // the page may be in the middle of its reload
      return list.length === 2 && list[0]!.marks.length === 4;
    };
    await expect.poll(both, { message: 'the row of the update and the finished row of the start after it', timeout: 15_000 }).toBe(true);
    const [next, update] = await rows(page);
    expect(update!.why).toBe('update');
    expect(next!.why).toBeUndefined();

    await page.evaluate(() => (location.hash = '#/settings'));
    await showButton(page).click();
    await expect(items(page).nth(1)).toContainText(' s, then started again for a new version');
    await expect(items(page).nth(0)).not.toContainText('new version');
  });
}

test('N-04.30 an opening held up by an older open copy is on record as blocked', async ({ page, context, baseURL }) => {
  const holder = await context.newPage();
  await openAtV2(holder, baseURL, v2Records());
  await page.goto(baseURL!);
  await expect.poll(async () => (await rows(page))[0]?.blocked, { message: 'saved while it waits' }).toBe(1);
  await holder.close();
  await ready(page);
  await expect.poll(async () => (await rows(page))[0]?.marks.length).toBe(4);
  expect((await rows(page))[0]!.blocked).toBe(1);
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

// ---------------------------------------------------------------- the Settings section (design 14.4)

const section = (page: Page) => page.getByRole('region', { name: 'Opening times' });
const showButton = (page: Page) => section(page).getByRole('button', { name: 'Show opening times' });
const hideButton = (page: Page) => section(page).getByRole('button', { name: 'Hide opening times' });
const clearButton = (page: Page) => section(page).getByRole('button', { name: 'Clear opening times' });
const items = (page: Page) => section(page).getByRole('listitem');

const SUBHEAD = 'How long the app took to open. Kept on this phone only.';
const ABOVE = 'After a slow opening, take a screenshot of this list.';
const BELOW = [
  'Felt slow, but the time is short? The wait was in the phone, before the app started.',
  'No line for that time? The app was still open and only came back. That is not measured.',
];
const NO_ROWS = 'No openings recorded yet.';

/** The stored list is exactly `text` (null: nothing stored): the app's own rows are not written over it. Clear still works. */
async function stored(page: Page, text: string | null) {
  await page.addInitScript(
    ([key, value]) => {
      const set = Storage.prototype.setItem;
      if (sessionStorage.getItem('test:seeded') === null) {
        sessionStorage.setItem('test:seeded', '1');
        if (value === null) localStorage.removeItem(key!);
        else set.call(localStorage, key!, value);
      }
      Storage.prototype.setItem = function (this: Storage, k: string, v: string) {
        if (this === window.localStorage && k === key) return;
        set.call(this, k, v);
      };
    },
    [KEY, text] as const,
  );
}

/** Where each heading above the section stands, measured from the first one, so that scrolling does not count. */
const headingsAbove = (page: Page) =>
  page.evaluate(() => {
    const all = [...document.querySelectorAll('main h2')];
    const own = all.findIndex((h) => h.textContent === 'Opening times');
    const first = all[0]!.getBoundingClientRect().top;
    return all.slice(0, own + 1).map((h) => `${h.textContent} ${Math.round(h.getBoundingClientRect().top - first)}`);
  });

test.describe('Settings', () => {
  test.use({ timezoneId: 'America/New_York' });

  const NOW = Date.parse('2026-12-31T12:00:00Z');
  const ROWS = [
    { t: Date.parse('2026-12-31T08:12:00Z'), marks: [4400, 4500, 4900, 5100], seen: 5100, worker: { wait: 0, read: 0, server: 1 } },
    { t: Date.parse('2026-12-31T06:40:00Z'), marks: [300, 350, 500, 600], seen: 600, worker: { wait: 20, read: 30, server: 0 } },
    { t: Date.parse('2026-12-31T04:05:00Z'), marks: [300, 400], seen: 4000, why: 'error' },
  ];

  test('N-04.35 closed at first, then the list with its words; Hide closes it', async ({ page, context, baseURL }) => {
    await fixClock(context, NOW);
    await stored(page, JSON.stringify(ROWS));
    await open(page, baseURL, '#/settings');
    await expect(section(page).getByRole('heading', { name: 'Opening times' })).toBeVisible();
    await expect(section(page).getByText(SUBHEAD)).toBeVisible();
    await expect(showButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(items(page)).toHaveCount(0);
    for (const hidden of [ABOVE, ...BELOW, NO_ROWS]) await expect(section(page).getByText(hidden)).toBeHidden();
    await expect(clearButton(page)).toBeHidden();

    await showButton(page).click();
    await expect(hideButton(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(section(page).locator('ol > li')).toHaveCount(3);
    const text = (await items(page).allInnerTexts()).map((t) => t.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim());
    expect(text).toEqual([
      'Dec 31, 3:12 AM · 5.1 s, slow App files 4.4 s · Update check 0.1 s · Saved data 0.4 s · First screen 0.2 s 1 file came from the server.',
      'Dec 31, 1:40 AM · 0.6 s',
      'Dec 30, 11:05 PM · did not open, 4.0 s or more App files 0.3 s · Update check 0.1 s · Saved data not finished',
    ]);
    for (const line of [ABOVE, ...BELOW]) await expect(section(page).getByText(line)).toBeVisible();
    await expect(section(page).getByText(NO_ROWS)).toBeHidden();

    await page.waitForTimeout(500); // a person's pace: a quicker tap on the same spot is ignored (ADR 0050)
    await hideButton(page).click();
    await expect(showButton(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(section(page).getByText(ABOVE)).toBeHidden();
    await expect(clearButton(page)).toBeHidden();
  });

  test('N-04.35 at 320 px with 200 % text: no sideways scroll, buttons of 60 px; Clear empties, says so and moves the focus', async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.emulateMedia({ colorScheme: 'dark' });
    await fixClock(context, NOW);
    await stored(page, JSON.stringify(ROWS));
    const dialogs: string[] = [];
    page.on('dialog', (d) => dialogs.push(d.message()));
    await open(page, baseURL, '#/settings');
    await page.evaluate(() => (document.documentElement.style.fontSize = document.body.style.fontSize = '32px'));
    const tall = async (b: ReturnType<typeof showButton>) => expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(60);
    const noSideways = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      expect(
        await section(page).evaluate((s) =>
          [s, ...s.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > 320.5 || (e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 1)).map((e) => e.tagName),
        ),
      ).toEqual([]);
    };

    await tall(showButton(page));
    await noSideways();
    const before = await headingsAbove(page);
    expect(before.length).toBeGreaterThan(1);

    await showButton(page).click();
    await expect(items(page)).toHaveCount(3);
    await tall(hideButton(page));
    await tall(clearButton(page));
    await noSideways();
    expect(await headingsAbove(page)).toEqual(before);

    await page.waitForTimeout(500); // a person's pace: a quicker tap on the same spot is ignored (ADR 0050)
    await clearButton(page).click();
    await expect(section(page).getByRole('status')).toHaveText('Cleared.');
    await expect(section(page).getByText(NO_ROWS)).toBeVisible();
    await expect(items(page)).toHaveCount(0);
    await expect(hideButton(page)).toBeFocused();
    await expect(hideButton(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(clearButton(page)).toBeHidden();
    await expect(section(page).getByText(ABOVE)).toBeHidden();
    expect(await page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull();
    expect(dialogs).toEqual([]);
    await noSideways();
    expect(await headingsAbove(page)).toEqual(before);
  });

  test('N-04.35 no openings on record: the list says so', async ({ page, baseURL }) => {
    await stored(page, null);
    await open(page, baseURL, '#/settings');
    await showButton(page).click();
    await expect(section(page).getByText(NO_ROWS)).toBeVisible();
    await expect(items(page)).toHaveCount(0);
  });

  const good = ROWS[1]!;
  for (const [what, text, count] of [
    ['text that is not JSON', '{[', 0],
    ['an object in place of the list', '{"t":1}', 0],
    ['rows of another shape', '[null,7,"x",{},{"t":"now","marks":[],"seen":1},{"t":1798765432123,"marks":"no","seen":1}]', 0],
    ['impossible dates', JSON.stringify([{ ...good, t: 1e20 }, { ...good, t: -1 }, { ...good, t: 8.64e15 + 1 }]).replace('[', '[{"t":1e999,"marks":[],"seen":1},'), 0],
    ['one good row beside an impossible date', JSON.stringify([{ ...good, t: 1e20 }, good]), 1],
  ] as const) {
    test(`N-04.35 D-01 a stored list with ${what} does not break Settings`, async ({ page, baseURL }) => {
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await stored(page, text);
      await open(page, baseURL, '#/settings');
      await expect(page.getByRole('heading', { name: 'Units' })).toBeVisible();
      await showButton(page).click();
      await expect(items(page)).toHaveCount(count);
      if (count === 0) await expect(section(page).getByText(NO_ROWS)).toBeVisible();
      else await expect(items(page)).toHaveText(/Dec 31, 1:40\sAM · 0\.6\ss/);
      await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
      expect(errors).toEqual([]);
    });
  }

  test('N-04.35 the section stands after the other sections and above the Baby section', async ({ page, baseURL }) => {
    await open(page, baseURL, '#/settings');
    const names = () => page.locator('main h2:visible').allInnerTexts();
    await expect.poll(async () => (await names()).at(-1)).toBe('Opening times');
    await putRaw(page, 'sharedSettings', {
      key: 'baby', value: { birthDate: '2026-03-04', sex: 'female' }, schemaVersion: 4,
      updatedAt: Date.UTC(2026, 11, 1), rev: null, dirty: 1, localSeq: 1,
    });
    await open(page, baseURL, '#/settings');
    await expect.poll(async () => (await names()).slice(-2)).toEqual(['Opening times', 'Baby']);
  });

  test('N-04.35 not shown before the other sections', async ({ page, context, baseURL }) => {
    await page.goto(baseURL!);
    await claimed(page);
    const holder = await context.newPage();
    await open(holder, baseURL);
    await open(page, baseURL);
    await page.clock.install(); // the limit that shows the sections without their reads does not run out
    const held = await hold(holder, ALL_STORES, 'readwrite');
    await page.evaluate(() => (location.hash = '#/settings'));
    const own = page.locator('section[aria-labelledby="openings-h"]');
    await expect(own).toHaveCount(1);
    await expect(own).toBeHidden();
    await expect(page.locator('section[aria-labelledby="units-h"]')).toBeHidden();
    await held.release();
    await expect(own).toBeVisible();
    await expect(page.locator('section[aria-labelledby="units-h"]')).toBeVisible();
  });

  test('N-04.34 another page holds the data for 3 s: Settings shows that opening as slow, with "Saved data" as the long part', async ({ page, context, baseURL }) => {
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
    await page.evaluate(() => (location.hash = '#/settings'));
    await showButton(page).click();
    const first = items(page).first();
    await expect(first).toContainText(' s, slow');
    const seconds = /Saved data (\d+\.\d)\ss/.exec(await first.innerText());
    expect(Number(seconds?.[1])).toBeGreaterThanOrEqual(2);
  });
});
