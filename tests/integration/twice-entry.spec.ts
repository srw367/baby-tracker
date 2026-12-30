import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import { btn, main, open, toast } from './transfer-support';
import {
  DAY, HOUR, MIN, T0, T, asFile, counter, del, diaper, envelope, expectTouchTarget, exportJsonButton, fixClock,
  heading, importButton, installShareStub, keepBoth, leaveBoth, bringBack, liveIds, med, openImport, pairsNow, pickFile,
  saveFileButton, seed, sharedFiles, start, tap, OTHER, pair, entriesNow,
} from './twice-support';

// D-12 where a parent sees it (docs/design/same-event.md 3): D-12.40, .42, .43, .49. WebKit, iPhone profile.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const x = diaper(1, 'me', T0);
const y = diaper(2, 'other', T0 + 3 * MIN);
const m = med(3, 'me', T0 + 42 * MIN, 2.5);
const n = med(4, 'other', T0 + 54 * MIN, 5);

const homeButton = (page: Page, text: string | RegExp) =>
  main(page).getByRole('button', { name: typeof text === 'string' ? new RegExp(`^${text}`) : text });
const anyHomeFlag = (page: Page) => main(page).getByRole('button', { name: /may be logged twice|deleted event|to check|one dose or two|entry to check/i });

// ---------------------------------------------------------------- Home

test('D-12.42 S-13 Home has nothing about pairs without a question', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, diaper(2, 'other', T0 + 3 * HOUR)], '#/');
  await expect(btn(page, 'Catch up')).toBeVisible();
  await expect(anyHomeFlag(page)).toHaveCount(0);
});

test('D-12.42 one pair: the button, its second line, 60 px; a tap opens the screen', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/');
  const button = homeButton(page, '1 event may be logged twice');
  await expect(button).toContainText('Totals may count both.');
  await expectTouchTarget(button, 'Home button');
  await button.click();
  await expect(heading(page, 'Logged twice?')).toBeVisible();
});

test('D-12.42 two pairs: the plural', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y, diaper(5, 'me', T0 - DAY), diaper(6, 'other', T0 - DAY)], '#/');
  await expect(homeButton(page, '2 events may be logged twice')).toBeVisible();
});

test('D-12.42 only a deleted one', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [del(x), del(y)], '#/');
  await expect(homeButton(page, '1 deleted event to check')).toBeVisible();
});

test('D-12.42 both sorts: "3 events to check"', async ({ page, context, baseURL }) => {
  const rows = [x, y, diaper(5, 'me', T0 - DAY), diaper(6, 'other', T0 - DAY), del(diaper(7, 'me', T0 - 2 * DAY)), del(diaper(8, 'other', T0 - 2 * DAY))];
  await start(page, context, baseURL, rows, '#/');
  await expect(homeButton(page, '3 events to check')).toBeVisible();
});

for (const [name, rows, text] of [
  ['a pair', [m, n], 'Medicine: one dose or two\\?'],
  ['deleted entries', [del(m), del(n)], 'Medicine: deleted entry to check'],
] as const) {
  test(`D-12.42 F-21 medicine, ${name}: its own button near the top, above the night card`, async ({ page, context, baseURL }) => {
    await start(page, context, baseURL, [...rows], '#/');
    const button = homeButton(page, new RegExp(`^${text}`));
    await expectTouchTarget(button, 'medicine button');
    const above = await button.evaluate((el) => {
      const night = document.querySelector('.night-card')!;
      const tiles = document.querySelector('.care-tiles')!;
      const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      return follows(el, night) && follows(tiles, el);
    });
    expect(above).toBe(true);
    await button.click();
    await expect(main(page)).toContainText('Tylenol');
  });
}

test('D-12.42 a question older than 7 days shows on Home after the screen was closed', async ({ page, context, baseURL }) => {
  const old = [diaper(1, 'me', T0 - 16 * DAY), diaper(2, 'other', T0 - 16 * DAY)];
  await start(page, context, baseURL, old, '#/settings');
  await page.evaluate(() => (location.hash = '#/twice'));
  await expect(heading(page, 'Logged twice?')).toBeVisible();
  await page.evaluate(() => (location.hash = '#/'));
  await expect(homeButton(page, /^1 (event may be logged twice|event to check)/)).toBeVisible();
});

test('D-12.42 F-21 older medicine: "Medicine: older entry to check"', async ({ page, context, baseURL }) => {
  const old = [med(1, 'me', T0 - 16 * DAY), med(2, 'other', T0 - 16 * DAY)];
  await start(page, context, baseURL, old, '#/settings');
  await page.evaluate(() => (location.hash = '#/twice'));
  await expect(heading(page, 'Logged twice?')).toBeVisible();
  await page.evaluate(() => (location.hash = '#/'));
  await expect(homeButton(page, 'Medicine: older entry to check')).toBeVisible();
});

test('D-12.42 an older number that is too high is corrected by opening the screen', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [], '#/');
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const req = indexedDB.open('baby-tracker');
        req.onsuccess = () => {
          const tx = req.result.transaction('deviceMeta', 'readwrite');
          tx.objectStore('deviceMeta').put({ key: 'olderToCheck', value: { medicine: 0, other: 2 } });
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
        };
      }),
  );
  await open(page, baseURL, '#/');
  await homeButton(page, /^2 (events may be logged twice|events to check)/).click();
  await expect(main(page)).toContainText('Nothing left to check.');
  await page.evaluate(() => (location.hash = '#/'));
  await expect(btn(page, 'Catch up')).toBeVisible();
  await expect(anyHomeFlag(page)).toHaveCount(0);
});

// ---------------------------------------------------------------- Timeline

const flagged = (page: Page, text: string) => main(page).locator('li.timeline-row').filter({ hasText: text });

test('D-12.43 F-11 both rows say it, each with a 60 px Check, which returns to the same day', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x, y], '#/timeline/2027-01-15');
  const rows = flagged(page, 'May be logged twice');
  await expect(rows).toHaveCount(2);
  await expectTouchTarget(rows.first().getByRole('button', { name: /^Check/ }), 'Check');
  await rows.first().getByRole('button', { name: /^Check/ }).click();
  await expect(heading(page, 'Logged twice?')).toBeVisible();
  await keepBoth(page).click();
  await expect(page).toHaveURL(/#\/timeline\/2027-01-15$/);
  await expect(main(page).locator('li.timeline-row')).toHaveCount(2);
  await expect(main(page)).not.toContainText('May be logged twice');
});

test('D-12.43 F-21 medicine rows say "One dose or two?"', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [m, n], '#/timeline/2027-01-15');
  await expect(flagged(page, 'One dose or two?')).toHaveCount(2);
  await expect(main(page)).not.toContainText('May be logged twice');
});

test('D-12.43 D-11 a twin on the day before is found, on either day', async ({ page, context, baseURL }) => {
  const late = diaper(1, 'me', Date.parse('2027-01-15T04:58:00Z'));
  const early = diaper(2, 'other', Date.parse('2027-01-15T05:03:00Z'));
  await start(page, context, baseURL, [late, early], '#/timeline/2027-01-15');
  await expect(flagged(page, 'May be logged twice')).toHaveCount(1);
  await page.evaluate(() => (location.hash = '#/timeline/2027-01-14'));
  await expect(flagged(page, 'May be logged twice')).toHaveCount(1);
});

test('D-12.43 deleted entries are not on the Timeline, and a day without a pair says nothing', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [del(x), del(y), diaper(5, 'me', T0 + 5 * HOUR)], '#/timeline/2027-01-15');
  await expect(main(page).locator('li.timeline-row')).toHaveCount(1);
  await expect(main(page)).not.toContainText(/logged twice|one dose/i);
  await expect(main(page).getByRole('button', { name: /^Check/ })).toHaveCount(0);
});

// ---------------------------------------------------------------- Settings

test('D-12.42 Settings, Data: "Events to check" lists every question, older ones too', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [diaper(1, 'me', T0 - 40 * DAY), diaper(2, 'other', T0 - 40 * DAY), del(diaper(3, 'me', T0)), del(diaper(4, 'other', T0))], '#/settings');
  const link = main(page).getByRole('button', { name: /Events to check/ }).or(main(page).getByRole('link', { name: /Events to check/ }));
  await link.click();
  await expect(counter(page, '1 of 2')).toBeVisible();
});

// ---------------------------------------------------------------- import: both parents logged the same days

/** A record of the other phone, in file form. */
const theirs = (r: Record<string, unknown>) => ({ ...r, createdBy: OTHER });
const otherBackup = (entries: Record<string, unknown>[]) => asFile(envelope({ exportedBy: OTHER, entries: entries.map(theirs), places: [], sharedSettings: [] }));

/** `deletes`: the file deletes entries here, so the import asks once more. */
async function importOther(page: Page, baseURL: string | undefined, file: ReturnType<typeof asFile>, deletes = false) {
  await openImport(page, baseURL);
  await pickFile(page, file);
  await importButton(page).click();
  if (deletes) await btn(page, 'Delete and import').click();
  await expect(main(page).getByText(/^Imported: /)).toBeVisible();
}

test('D-12.40 D-09 after an import of the other phone\'s backup the pair is named, both stay, and Keep both is remembered', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [x], '#/settings');
  const file = otherBackup([y]);
  await context.setOffline(true);
  await openImport(page, baseURL);
  await context.setOffline(false);
  await pickFile(page, file);
  await importButton(page).click();
  await expect(main(page)).toContainText('1 event may be logged twice. Nothing was removed.');
  expect(await liveIds(page)).toEqual([x.id, y.id]);
  await page.evaluate(() => (location.hash = '#/twice'));
  await keepBoth(page).click();
  await expect(toast(page)).toContainText('Both kept.');
  await open(page, baseURL, '#/');
  // The same file again would add nothing and offer no Import button, so the second one brings an unrelated entry too.
  await importOther(page, baseURL, otherBackup([y, diaper(9, 'other', T0 + 5 * HOUR)]));
  await expect(main(page)).not.toContainText(/logged twice/i);
  expect(await pairsNow(page)).toEqual({ [pair.two(x, y)]: true });
});

test('D-12.40 many pairs from one import: the number, and questions older than 7 days on Home', async ({ page, context, baseURL }) => {
  const mine = [0, 1, 2].map((i) => diaper(10 + i, 'me', T0 - i * 8 * DAY));
  const others = [0, 1, 2].map((i) => diaper(20 + i, 'other', T0 - i * 8 * DAY + 2 * MIN));
  await start(page, context, baseURL, mine, '#/settings');
  await importOther(page, baseURL, otherBackup(others));
  await expect(main(page)).toContainText('3 events may be logged twice. Nothing was removed.');
  await page.evaluate(() => (location.hash = '#/'));
  await expect(homeButton(page, /^3 (events may be logged twice|events to check)/)).toBeVisible();
});

test('D-12.49 row 6 through the import screen: asked on "done" and on Home; Bring back 2 shows its dose; one row on the Timeline', async ({ page, context, baseURL }) => {
  // This phone deleted m; the file of the other phone, made before, has m live and n deleted.
  await start(page, context, baseURL, [del(m), n], '#/settings');
  await importOther(page, baseURL, asFile(envelope({ exportedBy: OTHER, entries: [{ ...m, createdBy: (await entriesNow(page)).find((e) => e.id === m.id)!.createdBy }, theirs(del(n))], places: [], sharedSettings: [] })), true);
  await expect(main(page)).toContainText('1 deleted event to check.');
  await page.evaluate(() => (location.hash = '#/'));
  await expect(homeButton(page, '1 deleted event to check')).toBeVisible();
  await homeButton(page, /^Medicine: deleted entry to check/).click();
  await expect(main(page)).toContainText('5 mL');
  await expect(main(page)).toContainText('Other phone');
  await tap(page, bringBack(page, 2, '3:14 AM'));
  await expect(toast(page)).toContainText('Entry is back.');
  await page.evaluate(() => (location.hash = '#/timeline/2027-01-15'));
  await expect(main(page).locator('li.timeline-row').filter({ hasText: '5 mL' })).toHaveCount(1);
});

test('D-12.40 D-09 an answer survives export and import into a new app', async ({ page, context, browser, baseURL }) => {
  await installShareStub(page, 'share');
  await start(page, context, baseURL, [x, y], '#/twice');
  await keepBoth(page).click();
  await expect(toast(page)).toContainText('Both kept.');
  await open(page, baseURL, '#/settings');
  await exportJsonButton(page).click();
  await saveFileButton(page).click();
  await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
  const [backup] = await sharedFiles(page);
  expect(backup!.text).toContain(pair.two(x, y));

  const fresh = await browser.newContext({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });
  try {
    await fixClock(fresh, T);
    const phone = await fresh.newPage();
    await openImport(phone, baseURL);
    await pickFile(phone, asFile(backup!.text));
    await importButton(phone).click();
    await expect(main(phone).getByText(/^Imported: /)).toBeVisible();
    await expect(main(phone)).not.toContainText(/logged twice/i);
    expect(await liveIds(phone)).toEqual([x.id, y.id]);
    await phone.evaluate(() => (location.hash = '#/twice'));
    await expect(main(phone)).toContainText('Nothing left to check.');
  } finally {
    await fresh.close();
  }
});

test('D-12.40 an import with no look-alike says nothing about it', async ({ page, context, baseURL }) => {
  // Passes before the feature exists: it pins that the result screen stays as it is then.
  await start(page, context, baseURL, [x], '#/settings');
  await importOther(page, baseURL, otherBackup([diaper(9, 'other', T0 + 5 * HOUR)]));
  await expect(main(page)).not.toContainText(/logged twice|to check/i);
});

// ---------------------------------------------------------------- questions that were there before, or came with an import that was left

const sixteenDaysOld = [diaper(1, 'me', T0 - 16 * DAY), diaper(2, 'other', T0 - 16 * DAY)];
const olderButton = (page: Page) => homeButton(page, /^1 (event may be logged twice|event to check)/);

test('D-12.42 a question older than 7 days that was on the phone before the update shows on Home', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings'); // Home has never been open: as on the first start after the update
  await seed(page, sixteenDaysOld);
  await open(page, baseURL, '#/');
  await expect(olderButton(page)).toBeVisible();
});

test('D-12.40 D-09 leaving while the import runs: the older question still shows on Home', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [sixteenDaysOld[0]!], '#/settings');
  await openImport(page, baseURL);
  await pickFile(page, otherBackup([sixteenDaysOld[1]!]));
  await importButton(page).evaluate((el: HTMLElement) => {
    el.click();
    location.hash = '#/';
  });
  await expect(btn(page, 'Catch up')).toBeVisible();
  await expect(olderButton(page)).toBeVisible();
});

test('D-12.40 D-09 an import marks a full search as due before it writes, so a closed app still gets one', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [sixteenDaysOld[0]!], '#/settings');
  await openImport(page, baseURL);
  await pickFile(page, otherBackup([sixteenDaysOld[1]!]));
  await expect.poll(() => page.evaluate(() => localStorage.getItem('baby-tracker:full-search'))).toBe('1');
  await page.evaluate(() => {
    // the import stops at its write, as when the app is closed there
    IDBObjectStore.prototype.add = () => {
      throw new DOMException('injected write failure', 'DataError');
    };
  });
  await importButton(page).click();
  await expect(main(page)).toContainText('Nothing was imported');
  expect(await page.evaluate(() => localStorage.getItem('baby-tracker:full-search'))).toBeNull();
});
