import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import { fPairs, fSetting, pairKey, type Rec } from '../fixtures/export-builders';
import {
  HOUR,
  T,
  asFile,
  dumpAll,
  envelope,
  fileDiaper,
  fixClock,
  importButton,
  main,
  open,
  openImport,
  pickFile,
  watchPage,
} from './transfer-support';

// D-09.93 (D-12 reservation; docs/design/same-event.md 6.4): the import preview says how many answers about events
// logged twice a file adds, and the import succeeds. No other screen shows these records. WebKit, iPhone profile.
// Synthetic data only. The clock is fixed at T = 2027-01-16T03:00Z (10:00 PM EST, 15 Jan 2027).
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const DIAPER = '00000001-0000-4000-8000-000000000001';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
/** Anything a screen could say about these records. */
const TRACE = /logged twice|answers? about|pair:/i;

const changes = (page: Page) => main(page).locator('.changes li');
const fileOf = (entries: Rec[], sharedSettings: Rec[]) => asFile(envelope({ entries, places: [], sharedSettings }));
const storedPairs = async (page: Page) =>
  (await dumpAll(page)).sharedSettings
    .filter((s) => String(s.key).startsWith('pair:'))
    .map((s) => [s.key, s.value]);

test('D-09.93 the preview shows the line last, offline; the import succeeds and no other screen shows the records', async ({ page, context, baseURL }) => {
  const { errors } = watchPage(page);
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await openImport(page, baseURL);
  await context.setOffline(true);
  const before = await dumpAll(page);
  const file = fileOf(
    [fileDiaper(DIAPER, T - HOUR)],
    [...fPairs(2), ...fPairs(1, 2, null), fSetting(`parentName:${OTHER}`, 'Sample parent')],
  );
  await pickFile(page, file);
  await expect(changes(page)).toHaveText(['1 parent name is added', '2 answers about events logged twice are added']);
  expect(await dumpAll(page)).toEqual(before);

  await importButton(page).click();
  await expect(main(page).getByText(/^Imported: /)).toBeVisible();
  expect(await storedPairs(page)).toEqual([[pairKey(2), null], [pairKey(1), true], [pairKey(0), true]].sort());
  expect((await dumpAll(page)).entries.map((e) => e.id)).toEqual([DIAPER]);

  await context.setOffline(false);
  for (const hash of ['#/', '#/timeline', '#/settings']) {
    await open(page, baseURL, hash);
    await expect(main(page)).not.toContainText(TRACE);
  }

  // The same file again: nothing to add, so no line.
  await openImport(page, baseURL);
  await pickFile(page, file);
  await expect(main(page).getByText('Everything in this file is already on this phone.')).toBeVisible();
  await expect(main(page)).not.toContainText(TRACE);
  expect(errors).toEqual([]);
});

test('D-09.93 a file that only adds one answer: the singular line, and the import succeeds', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await openImport(page, baseURL);
  await pickFile(page, fileOf([], fPairs(1)));
  await expect(main(page).getByText('Settings that will change:')).toBeVisible();
  await expect(changes(page)).toHaveText(['1 answer about an event logged twice is added']);
  await importButton(page).click();
  await expect(main(page).getByText(/^Imported: /)).toBeVisible();
  expect(await storedPairs(page)).toEqual([[pairKey(0), true]]);
});
