import { readFileSync } from 'node:fs';
import { test, expect, devices } from '@playwright/test';
import { CSV_COLUMNS, csvRecords } from '../fixtures/csv-parse';
import {
  HOUR,
  ID_BOTTLE,
  ID_DIAPER,
  ID_STOPPED_SLEEP,
  MIN,
  T,
  TXT,
  cancelButton,
  cspViolations,
  corruptExportStringify,
  darkScan,
  deviceId,
  exportCsvButton,
  exportJsonButton,
  expectTouchTarget,
  fixClock,
  importLink,
  installShareStub,
  lastExportAt,
  main,
  open,
  patchRaw,
  putRaw,
  recordCsp,
  saveFileButton,
  seedBottle,
  seedDiaper,
  seedSleep,
  sharedFiles,
  watchPage,
} from './transfer-support';

// #12 export (D-09, N-01, N-02, P-09): Settings > Data, the export panel, saving through the share sheet or a download.
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
// Cases: D-09.30, D-09.31, D-09.13 (the failed-export half), D-09.15 (lastExportAt rules), D-09.14 (the name in the UI),
// D-09.34 (Settings touch targets and dark mode), P-09.S22 (no network while exporting). The V halves are Vitest tests.
// The clock is fixed at T = 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027, so the file name is
// baby-tracker-2027-01-15-2200.json (hand-calculated) and "Last exported" reads "Jan 15, 10:00 PM".
// The share sheet is stubbed by an init script (transfer-support.ts installShareStub); a download is read from the download event.
// SELECTOR ASSUMPTIONS: see the header of transfer-support.ts.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const NAME_JSON = 'baby-tracker-2027-01-15-2200.json';
const NAME_CSV = 'baby-tracker-2027-01-15-2200.csv';
const LAST_EXPORTED = /Last exported: Jan 15, 10:00\sPM/;

async function seedTwo(page: Parameters<typeof seedDiaper>[0]) {
  await seedDiaper(page, { start: T - 10 * MIN });
  await seedSleep(page, { id: ID_STOPPED_SLEEP, start: T - 3 * HOUR, end: T - HOUR, type: 'nap', rating: 3, settle: 10 });
}

test('D-09.30 Export backup (JSON) then Save file: the shared File has the right name and type, its text passes the import check, "Last exported" shows the time and the check hint', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'share');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await expect(main(page).getByText('Not exported yet')).toBeVisible();

  await exportJsonButton(page).click();
  // ready: file name (D-09.14 in the UI), size, counts, and the instruction for the iPhone share sheet
  await expect(main(page).getByText(NAME_JSON)).toBeVisible();
  await expect(main(page).getByText(/\d[\d.,]*\s?(bytes|KB|MB)/)).toBeVisible();
  await expect(main(page).getByText(/2 entries/)).toBeVisible();
  await expect(main(page).getByText(/Save to Files/)).toBeVisible();
  await expect(main(page).getByText(/On My iPhone/)).toBeVisible();
  expect(await sharedFiles(page)).toHaveLength(0); // nothing is shared until the second tap

  await saveFileButton(page).click();
  await expect(main(page).getByText(TXT.checkHint)).toBeVisible();
  const files = await sharedFiles(page);
  expect(files).toHaveLength(1);
  expect(files[0]!.name).toBe(NAME_JSON);
  expect(files[0]!.type).toBe('application/json');
  // "passes checkImportText": the same text is imported for real in import.spec.ts (D-09.32); here the envelope is checked
  // without importing app code (a missing module must not stop Playwright listing every spec).
  const env = JSON.parse(files[0]!.text) as { format: string; schemaVersion: number; exportedAt: number; exportedBy: string; entries: unknown[] };
  expect(env.format).toBe('baby-tracker-export');
  expect(env.schemaVersion).toBe(2);
  expect(env.entries).toHaveLength(2);
  expect(env.exportedAt).toBe(T);
  expect(env.exportedBy).toBe(await deviceId(page));
  await expect(main(page).getByText(LAST_EXPORTED)).toBeVisible();
  expect(await lastExportAt(page)).toBe(T);
});

test('D-09.30 / D-09.15 share rejecting with AbortError (the sheet was closed): "Not saved.", the panel stays ready, lastExportAt is not set', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'abort');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await exportJsonButton(page).click();
  await saveFileButton(page).click();
  await expect(main(page).getByText(TXT.notSaved)).toBeVisible();
  await expect(saveFileButton(page)).toBeVisible(); // still ready: the parent can try again
  await expect(main(page).getByText(/Last exported/)).toHaveCount(0);
  await expect(main(page).getByText('Not exported yet')).toBeVisible();
  expect(await lastExportAt(page)).toBeUndefined();
});

test('D-09.30 / D-09.15 share failing (not an abort): "Couldn\'t open the share sheet." with a Download button and the iCloud Drive warning; lastExportAt is not set until the download', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'fail');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await exportJsonButton(page).click();
  await saveFileButton(page).click();
  await expect(main(page).getByText(TXT.shareFailed)).toBeVisible();
  await expect(main(page).getByText(TXT.iCloudWarning)).toBeVisible();
  expect(await lastExportAt(page)).toBeUndefined();

  const shared = (await sharedFiles(page))[0]!;
  const [download] = await Promise.all([page.waitForEvent('download'), main(page).getByRole('button', { name: 'Download' }).click()]);
  expect(download.suggestedFilename()).toBe(NAME_JSON);
  expect(readFileSync(await download.path()!, 'utf8')).toBe(shared.text); // the same file as the share attempt
  await expect.poll(() => lastExportAt(page)).toBe(T);
});

test('D-09.30 / D-09.15 with no navigator.share: Save file starts a download of the same file, the iCloud Drive warning shows, lastExportAt is set', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'none');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await exportJsonButton(page).click();
  await expect(main(page).getByText(NAME_JSON)).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), saveFileButton(page).click()]);
  expect(download.suggestedFilename()).toBe(NAME_JSON);
  expect((JSON.parse(readFileSync(await download.path()!, 'utf8')) as { format: string }).format).toBe('baby-tracker-export');
  await expect(main(page).getByText(TXT.iCloudWarning)).toBeVisible();
  await expect(main(page).getByText(LAST_EXPORTED)).toBeVisible();
  expect(await lastExportAt(page)).toBe(T);
});

test('D-09.30 Cancel on the ready panel closes it and writes nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'share');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await exportJsonButton(page).click();
  await expect(saveFileButton(page)).toBeVisible();
  await cancelButton(page).click();
  await expect(saveFileButton(page)).toHaveCount(0);
  await expect(exportJsonButton(page)).toBeVisible();
  expect(await sharedFiles(page)).toHaveLength(0);
  expect(await lastExportAt(page)).toBeUndefined();
});

test('D-09.40 a phone with a solids entry next to a diaper and a nap: Export backup (JSON) is offered with all 3 entries, and the file passes the import check (#51)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'share');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  const id = await deviceId(page);
  await putRaw(page, 'entries', {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', kind: 'solids', schemaVersion: 2, createdBy: id, createdAt: T - HOUR, updatedAt: T - HOUR, rev: null,
    deleted: 0, start: T - HOUR, startZone: 'America/New_York', end: null, endZone: null, running: 0, location: { placeId: 'home', name: 'Home' },
    comment: '', details: { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: 'formula' }, dirty: 1, localSeq: 1,
  });
  await exportJsonButton(page).click();
  await expect(main(page).getByText(TXT.makeFailed)).toHaveCount(0);
  await expect(main(page).getByText(/3 entries/)).toBeVisible();
  await saveFileButton(page).click();
  const shared = (await sharedFiles(page))[0]!;
  const file = JSON.parse(shared.text) as { entries: Array<{ kind: string }> };
  expect(file.entries.map((e) => e.kind).sort()).toEqual(['diaper', 'sleep', 'solids']);
});

test('D-09.13 if the file cannot be checked (JSON.stringify returns damaged text) the export fails: no file is offered and nothing is shared', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'share');
  await corruptExportStringify(page);
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await exportJsonButton(page).click();
  await expect(main(page).getByText(TXT.makeFailed)).toBeVisible();
  await expect(main(page).getByText('Code: self-check:refused:not-json')).toBeVisible(); // a fixed app code, no user text (#51)
  await expect(saveFileButton(page)).toHaveCount(0);
  expect(await sharedFiles(page)).toHaveLength(0);
  expect(await lastExportAt(page)).toBeUndefined();
});

test('D-09.31 Export spreadsheet (CSV): the file has the BOM and the 35-column header, =1+1 becomes \'=1+1, a deleted entry is not in it, and the panel says so', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'share');
  await open(page, baseURL, '#/settings');
  await seedDiaper(page, { start: T - 10 * MIN });
  await patchRaw(page, ID_DIAPER, { comment: '=1+1' });
  await seedBottle(page, { id: ID_BOTTLE, start: T - HOUR, oz: 4 });
  await patchRaw(page, ID_BOTTLE, { deleted: 1 }); // a deleted entry
  await seedSleep(page, { id: ID_STOPPED_SLEEP, start: T - 3 * HOUR, end: T - HOUR, type: 'nap' });

  await exportCsvButton(page).click();
  await expect(main(page).getByText(NAME_CSV)).toBeVisible();
  await expect(main(page).getByText(TXT.deletedOnlyInJson)).toBeVisible();
  await saveFileButton(page).click();

  await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
  const file = (await sharedFiles(page))[0]!;
  expect(file.name).toBe(NAME_CSV);
  expect(file.type).toMatch(/csv/);
  expect(file.text.charCodeAt(0)).toBe(0xfeff);
  const { header, rows } = csvRecords(file.text);
  expect(header).toEqual([...CSV_COLUMNS]);
  expect(rows.map((r) => r.id).sort()).toEqual([ID_DIAPER, ID_STOPPED_SLEEP].sort()); // the deleted bottle is not a row
  expect(rows.find((r) => r.id === ID_DIAPER)!.comment).toBe("'=1+1");
  expect(file.text).not.toContain(ID_BOTTLE);
  // D-09.15: a CSV save is not a backup, so it does not set lastExportAt
  expect(await lastExportAt(page)).toBeUndefined();
  await expect(main(page).getByText(/Last exported/)).toHaveCount(0);
});

test('D-09.34 Settings > Data: the three buttons are touch targets of at least 60 px and Import a backup opens #/settings/import', async ({ page, baseURL }) => {
  await open(page, baseURL, '#/settings');
  await expect(main(page).getByRole('heading', { name: 'Data' })).toBeVisible();
  await expectTouchTarget(exportJsonButton(page), 'Export backup (JSON)');
  await expectTouchTarget(exportCsvButton(page), 'Export spreadsheet (CSV)');
  await expectTouchTarget(importLink(page), 'Import a backup');
  await importLink(page).click();
  await expect(page).toHaveURL(/#\/settings\/import$/);
  await expect(page.getByRole('button', { name: /settings/i }).or(page.getByRole('link', { name: /settings/i })).first()).toBeVisible(); // Back to Settings
});

test('D-09.34 the export panel buttons (Save file, Cancel) are touch targets of at least 60 px', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'share');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await exportJsonButton(page).click();
  await expectTouchTarget(saveFileButton(page), 'Save file');
  await expectTouchTarget(cancelButton(page), 'Cancel');
});

test.describe('N-02 dark mode follows the phone on the export screens', () => {
  test.use({ colorScheme: 'dark' });
  test('D-09.34 / N-02.3 Settings with the Data section and the ready export panel use the dark tokens', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await installShareStub(page, 'share');
    await open(page, baseURL, '#/settings');
    await seedTwo(page);
    await expect(main(page).getByRole('heading', { name: 'Data' })).toBeVisible();
    await darkScan(page);
    await exportJsonButton(page).click();
    await expect(saveFileButton(page)).toBeVisible();
    await darkScan(page);
  });
});

test.describe('P-09.S22 nothing leaves the page while exporting', () => {
  const NETWORK_TYPES = ['fetch', 'xhr', 'websocket', 'eventsource', 'ping', 'other'];
  for (const mode of ['share', 'none'] as const) {
    test(`P-09.S22 export through ${mode === 'share' ? 'the share sheet' : 'a download'}: every request is same-origin, none is a fetch, XHR, socket or beacon, no CSP violation`, async ({ page, context, baseURL }) => {
      const origin = new URL(baseURL ?? 'http://localhost:4173').origin;
      await fixClock(context);
      await installShareStub(page, mode);
      await recordCsp(page);
      const watch = watchPage(page);
      await open(page, baseURL, '#/settings');
      await seedTwo(page);
      const requests: { url: string; type: string }[] = [];
      page.on('request', (r) => requests.push({ url: r.url(), type: r.resourceType() }));

      await exportJsonButton(page).click();
      await expect(saveFileButton(page)).toBeVisible();
      if (mode === 'none') await Promise.all([page.waitForEvent('download'), saveFileButton(page).click()]);
      else await saveFileButton(page).click();
      await expect(main(page).getByText(TXT.checkHint)).toBeVisible();
      await exportCsvButton(page).click();
      await expect(saveFileButton(page)).toBeVisible();

      const external = requests.filter((r) => !r.url.startsWith('data:') && !r.url.startsWith('blob:') && new URL(r.url).origin !== origin);
      expect(external).toEqual([]);
      expect(requests.filter((r) => NETWORK_TYPES.includes(r.type) && !r.url.startsWith('blob:'))).toEqual([]);
      expect(await cspViolations(page)).toEqual([]);
      expect(watch.errors).toEqual([]);
    });
  }
});
