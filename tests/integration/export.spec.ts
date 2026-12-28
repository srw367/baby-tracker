import { readFileSync } from 'node:fs';
import { test, expect, devices } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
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
  SCREENS,
  corruptExportStringify,
  darkScan,
  deviceId,
  exportCsvButton,
  exportJsonButton,
  expectPanelInView,
  expectTouchTarget,
  fixClock,
  importLink,
  installShareStub,
  lastExportAt,
  main,
  open,
  panelRects,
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
import type { ShareMode } from './transfer-support';

// #12 export (D-09, N-01, N-02, P-09): Settings > Data and the export panel.
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
// Cases: D-09.30, D-09.31, D-09.13 (the failed-export half), D-09.15 (lastExportAt rules), D-09.14 (the name in the UI),
// D-09.34 (Settings touch targets and dark mode), P-09.S22 (no network while exporting). The V halves are Vitest tests.
// The clock is fixed at T = 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027, so the file name is
// baby-tracker-2027-01-15-2200.json (hand-calculated) and "Last exported" reads "Jan 15, 10:00 PM".
// The share sheet is stubbed by an init script (transfer-support.ts installShareStub).
// ADR 0040 failure and cancellation coverage for both formats is in phase-1b-backup.spec.ts.
// #85 (design 7.1): D-09.58 (an Android userAgent) and the canShare-false case of D-09.42.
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
  expect(env.schemaVersion).toBe(SCHEMA_VERSION);
  expect(env.entries).toHaveLength(2);
  expect(env.exportedAt).toBe(T);
  expect(env.exportedBy).toBe(await deviceId(page));
  await expect(main(page).getByText(LAST_EXPORTED)).toBeVisible();
  expect(await lastExportAt(page)).toBe(T);
});

test('D-09 Export backup (JSON) from the built app carries the version in package.json', async ({ page, context, baseURL }) => {
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
  await fixClock(context);
  await installShareStub(page, 'share');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);

  await exportJsonButton(page).click();
  await saveFileButton(page).click();
  await expect(main(page).getByText(TXT.checkHint)).toBeVisible();

  const files = await sharedFiles(page);
  expect(files).toHaveLength(1);
  expect((JSON.parse(files[0]!.text) as { appVersion: string }).appVersion).toBe(version);
});

test('D-09.42 share rejecting with NotAllowedError: the panel names the error and stays ready', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'fail');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await exportJsonButton(page).click();
  await saveFileButton(page).click();
  await expect(main(page).getByText("Couldn't open the share sheet (NotAllowedError).")).toBeVisible();
  await expect(saveFileButton(page)).toBeVisible();
  await expect(main(page).getByText(/Last exported/)).toHaveCount(0);
});

test('D-09.42 canShare false: the panel shows exactly the unavailable line with its code, stays ready, and share is not called', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'cannot');
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await exportJsonButton(page).click();
  await saveFileButton(page).click();
  await expect(main(page).getByText('Local file sharing is unavailable on this device. Nothing was saved. (cannot-share-file-type)', { exact: true })).toBeVisible();
  await expect(saveFileButton(page)).toBeEnabled();
  expect(await sharedFiles(page)).toHaveLength(0);
  expect(await lastExportAt(page)).toBeUndefined();
});

// #85 (ADR 0055): Chrome for Android refuses to share .json, so off Apple devices the backup is .txt with its own wording.
test.describe('D-09.58 the export panel on an Android phone (#85)', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });

  const NAME_TXT = 'baby-tracker-2027-01-15-2200.txt';
  const HINT =
    'In the share sheet, pick the choice that saves the file on this phone. Its name differs by phone. Avoid Drive, Gmail, Messages, notes and AI apps, and any other app that uploads or sends the file.';
  const NOTE = 'This private backup contains the full care records. On this phone the file name ends in .txt.';
  const SHARED_JSON = "Shared. The app can't tell whether the file was saved. Look for it on this phone, then check it with Import a backup.";
  const SHARED_CSV = "Shared. The app can't tell whether the file was saved. Look for it on your phone.";

  async function ready(page: Page, context: BrowserContext, baseURL: string | undefined, mode: ShareMode) {
    await fixClock(context);
    await installShareStub(page, mode);
    await open(page, baseURL, '#/settings');
    await seedTwo(page);
  }
  const exact = (page: Page, text: string) => main(page).getByText(text, { exact: true });

  test('D-09.58 JSON: the .txt name, the Android hint and note before Save, a text/plain File of that name, the "Shared." text, lastExportAt set', async ({ page, context, baseURL }) => {
    await ready(page, context, baseURL, 'share');
    await exportJsonButton(page).click();
    await expect(exact(page, NAME_TXT)).toBeVisible();
    await expect(exact(page, HINT)).toBeVisible();
    await expect(exact(page, NOTE)).toBeVisible();
    await expect(main(page).getByText(/iPhone|iCloud/)).toHaveCount(0);
    expect(await sharedFiles(page)).toHaveLength(0);

    await saveFileButton(page).click();
    await expect(exact(page, SHARED_JSON)).toBeVisible();
    await expect(main(page).getByText(/Saved\./)).toHaveCount(0);
    const files = await sharedFiles(page);
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe(NAME_TXT);
    expect(files[0]!.type).toBe('text/plain');
    const file = JSON.parse(files[0]!.text) as { format: string; entries: unknown[] };
    expect(file.format).toBe('baby-tracker-export');
    expect(file.entries).toHaveLength(2);
    await expect(main(page).getByText(LAST_EXPORTED)).toBeVisible();
    expect(await lastExportAt(page)).toBe(T);
  });

  test('D-09.58 JSON with share rejecting NotAllowedError: the failure line, share called once, no download, lastExportAt unchanged', async ({ page, context, baseURL }) => {
    const downloads: string[] = [];
    page.on('download', (d) => downloads.push(d.suggestedFilename()));
    await ready(page, context, baseURL, 'fail');
    await exportJsonButton(page).click();
    await saveFileButton(page).click();
    await expect(exact(page, "Couldn't open the share sheet (NotAllowedError).")).toBeVisible();
    await expect(saveFileButton(page)).toBeEnabled(); // still ready
    const files = await sharedFiles(page); // one File per share() call
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe(NAME_TXT);
    expect(files[0]!.type).toBe('text/plain');
    expect(downloads).toEqual([]);
    expect(await lastExportAt(page)).toBeUndefined();
    await expect(exact(page, 'Not exported yet')).toBeVisible();
  });

  test('D-09.58 CSV: the Android hint before Save, a .csv text/csv File, and after sharing the CSV text', async ({ page, context, baseURL }) => {
    await ready(page, context, baseURL, 'share');
    await exportCsvButton(page).click();
    await expect(exact(page, NAME_CSV)).toBeVisible();
    await expect(exact(page, HINT)).toBeVisible();
    await expect(exact(page, NOTE)).toHaveCount(0);
    await saveFileButton(page).click();
    await expect(exact(page, SHARED_CSV)).toBeVisible();
    const files = await sharedFiles(page);
    expect(files).toHaveLength(1);
    expect(files[0]!.name).toBe(NAME_CSV);
    expect(files[0]!.type).toBe('text/csv');
    expect(await lastExportAt(page)).toBeUndefined();
  });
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
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', kind: 'solids', schemaVersion: SCHEMA_VERSION, createdBy: id, createdAt: T - HOUR, updatedAt: T - HOUR, rev: null,
    deleted: 0, start: T - HOUR, startZone: 'America/New_York', end: null, endZone: null, running: 0, location: { placeId: 'home', name: 'Home' },
    comment: '', details: { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: 'formula' }, dirty: 1, localSeq: 1,
  });
  await exportJsonButton(page).click();
  await expect(main(page).getByText(TXT.makeFailed)).toHaveCount(0);
  await expect(main(page).getByText(/3 entries/)).toBeVisible();
  await saveFileButton(page).click();
  await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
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

test('D-09.31 Export spreadsheet (CSV): the file has the BOM and current header, =1+1 becomes \'=1+1, a deleted entry is not in it, and the panel says so', async ({ page, context, baseURL }) => {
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
    test(`P-09.S22 export with ${mode === 'share' ? 'available' : 'unavailable'} sharing: every request is same-origin, none is a fetch, XHR, socket or beacon, no CSP violation`, async ({ page, context, baseURL }) => {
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
      await saveFileButton(page).click();
      if (mode === 'share') await expect(main(page).getByText(TXT.checkHint)).toBeVisible();
      else await expect.soft(main(page).getByText(/unavailable|not supported|can.t share/i).first()).toBeVisible();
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

// #111: the panel opens at the end of the page, so it must scroll itself above the fixed nav. Taps are dispatched, not
// clicked, after the page is scrolled to the top: Playwright's click would scroll for the app.
for (const screen of SCREENS) {
  test.describe(`D-09.49 to D-09.52 the export panel comes into view at ${screen.width}x${screen.height} (#111)`, () => {
    test.use({ viewport: screen });
    const whole = screen.height >= 844; // on the short screen: the first line and the buttons

    async function settings(page: Page, context: BrowserContext, baseURL: string | undefined, mode: ShareMode) {
      await fixClock(context);
      await installShareStub(page, mode);
      await open(page, baseURL, '#/settings');
      await seedTwo(page);
      await expect(main(page).getByText('Not exported yet')).toBeVisible();
    }
    const tapFromTop = async (page: Page, button: Locator) => {
      await page.evaluate(() => window.scrollTo(0, 0));
      await button.dispatchEvent('click');
    };

    for (const [kind, button, name] of [
      ['JSON', exportJsonButton, NAME_JSON],
      ['CSV', exportCsvButton, NAME_CSV],
    ] as const) {
      test(`D-09.49 ${kind}: the file name, details and Save file are above the nav without scrolling`, async ({ page, context, baseURL }) => {
        await settings(page, context, baseURL, 'share');
        await tapFromTop(page, button(page));
        await expect(main(page).getByText(name)).toBeVisible();
        await expectPanelInView(page, whole);
      });
    }

    for (const [id, what, mode, text] of [
      ['D-09.50', 'the saved message', 'share', TXT.checkHint],
      ['D-09.51', '"Not saved." after the share sheet is closed', 'abort', TXT.notSaved],
      ['D-09.52', 'the share failure', 'fail', TXT.shareFailed.slice(0, -1)],
    ] as const) {
      test(`${id} ${what} is above the nav without scrolling`, async ({ page, context, baseURL }) => {
        await settings(page, context, baseURL, mode);
        await exportJsonButton(page).dispatchEvent('click');
        await expect(saveFileButton(page)).toBeVisible();
        await tapFromTop(page, saveFileButton(page));
        await expect(main(page).getByText(text)).toBeVisible();
        await expectPanelInView(page, whole);
      });
    }

    test('D-09.52 the "Couldn\'t make the file" message is above the nav without scrolling', async ({ page, context, baseURL }) => {
      await corruptExportStringify(page);
      await settings(page, context, baseURL, 'share');
      await tapFromTop(page, exportJsonButton(page));
      await expect(main(page).getByText(TXT.makeFailed)).toBeVisible();
      await expectPanelInView(page, true);
    });
  });
}

test('D-09.53 the view does not move when the panel is already in view, and is not scrolled while the file is being made (#111)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'abort');
  await page.addInitScript(() => {
    const w = window as unknown as { __scrolled: string[] };
    w.__scrolled = [];
    const real = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
      w.__scrolled.push(this.closest('.export-panel')?.textContent ?? '');
      real.call(this, arg);
    };
  });
  await open(page, baseURL, '#/settings');
  await seedTwo(page);
  await exportJsonButton(page).click();
  await saveFileButton(page).click();
  await expect(main(page).getByText(TXT.notSaved)).toBeVisible();

  // Room under the panel (test only), so it can sit mid-screen, neither at the top nor against the nav.
  await page.evaluate(() => {
    const spacer = document.createElement('div');
    spacer.style.height = '1000px';
    document.querySelector('.export-panel')!.after(spacer);
    const r = document.querySelector('.export-panel')!.getBoundingClientRect();
    window.scrollBy(0, r.top - 100);
  });
  await expectPanelInView(page, true);
  const before = await page.evaluate(() => window.scrollY);
  await saveFileButton(page).dispatchEvent('click');
  await expect.poll(async () => (await sharedFiles(page)).length).toBe(2);
  await expect(main(page).getByText(TXT.notSaved)).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  expect((await panelRects(page)).panelTop).toBeCloseTo(100, 0);

  const scrolled = await page.evaluate(() => (window as unknown as { __scrolled: string[] }).__scrolled);
  expect(scrolled.filter((t) => t.startsWith('Preparing'))).toEqual([]);
});
