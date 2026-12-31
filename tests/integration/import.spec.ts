import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  DAY,
  HOUR,
  ID_BOTTLE,
  ID_DIAPER,
  ID_FEED,
  ID_SLEEP,
  ID_STOPPED_FEED,
  ID_STOPPED_SLEEP,
  IMG,
  MIN,
  SCREENS,
  SENTINEL,
  T,
  TXT,
  asFile,
  cancelButton,
  cspViolations,
  darkScan,
  deepArrayText,
  deletionBlock,
  dumpAll,
  envelope,
  expectPanelInView,
  expectTouchTarget,
  exportJsonButton,
  fileCopyOf,
  fileDiaper,
  fileInput,
  fileRunningSleep,
  fixClock,
  getAll,
  homePlace,
  importButton,
  installShareStub,
  lastExportAt,
  main,
  open,
  openImport,
  pickFile,
  problemRows,
  putRaw,
  recordCsp,
  saveFileButton,
  seedBottle,
  seedBreast,
  seedDiaper,
  seedSleep,
  sharedFiles,
  summaryRow,
  watchPage,
  withoutLocal,
  zoneSetting,
  patchRaw,
} from './transfer-support';

// #12 import (D-09, N-01, N-02, P-09): #/settings/import, the dry-run summary, refusals, deletions, the round trip.
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only. The V halves are Vitest tests.
// Cases: D-09.32 (round trip through the UI, two contexts), D-09.33 (dry run, then the same file again), D-09.34 (refusals,
// touch targets, dark mode), D-09.37 (deletions, safeguards, seed changes, a hostile Home name), D-09.35 (the PM decision 144
// text for times in the future), D-09.15 (import leaves deviceMeta alone), P-09.S21 (file text never reaches the page),
// P-09.S22 (no network while importing), D-09.59 (#85: accept by content, .json or .txt) and D-09.63 (empty or too big .txt).
// The clock is fixed at T = 2027-01-16T03:00Z (10:00 PM EST, 15 Jan 2027). Files are built in memory and set on the input
// with setInputFiles; nothing is written to disk.
// Raw IndexedDB reads and writes are used for seeding and for "unchanged" checks (the whole of all four stores).
// SELECTOR ASSUMPTIONS: see the header of transfer-support.ts. The timeline is still a placeholder screen, so "the timeline
// shows the entries" (D-09.32) is not asserted here; the stores are compared instead.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const E1 = '00000001-0000-4000-8000-000000000001';
const E2 = '00000002-0000-4000-8000-000000000002';
const E3 = '00000003-0000-4000-8000-000000000003';
const E4 = '00000004-0000-4000-8000-000000000004';
const PLACE_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const refusedShown = async (page: Page) => {
  await expect(main(page).getByText(TXT.cantImport)).toBeVisible();
  await expect(main(page).getByText(TXT.nothingChanged)).toBeVisible();
  await expect(importButton(page)).toHaveCount(0);
};
const IMPORTED = /Imported: .*\d+ new/;

/** The Settings "Home" place and the homeZone setting, renamed and moved, through the raw API (as if the parent had set them). */
async function setHomeNameAndZone(page: Page, name: string, zone: string) {
  const home = (await getAll<Record<string, unknown>>(page, 'places')).find((p) => p.id === 'home')!;
  await putRaw(page, 'places', { ...home, name, updatedAt: T, dirty: 1, localSeq: 2 });
  await putRaw(page, 'sharedSettings', { key: 'homeZone', value: zone, schemaVersion: SCHEMA_VERSION, updatedAt: T, rev: null, dirty: 1, localSeq: 1 });
}

test.describe('D-09.32 round trip through the UI', () => {
  test('D-09.32 export from one phone, import into a fresh empty one: the stores are equal apart from dirty and localSeq, and nothing else on the phone changes', async ({ browser, baseURL }) => {
    const opts = { ...devices['iPhone 13'], timezoneId: 'America/New_York', baseURL: baseURL ?? undefined };
    // ---- phone A: one entry of each kind, one deleted, a running sleep, Home renamed, home zone Chicago
    const ctxA = await browser.newContext(opts);
    const a = await ctxA.newPage();
    await fixClock(ctxA);
    await installShareStub(a, 'share');
    await open(a, baseURL, '#/settings');
    await seedDiaper(a, { start: T - 10 * MIN });
    await seedSleep(a, { id: ID_STOPPED_SLEEP, start: T - 5 * HOUR, end: T - 3 * HOUR, type: 'nap', rating: 3, settle: 10 });
    await seedSleep(a, { id: ID_SLEEP, start: T - 30 * MIN, type: 'night' }); // running
    await seedBreast(a, { id: ID_STOPPED_FEED, start: T - 2 * HOUR, end: T - 2 * HOUR + 12 * MIN, side: 'left' });
    await seedBottle(a, { id: ID_BOTTLE, start: T - HOUR, oz: 4 });
    await patchRaw(a, ID_BOTTLE, { deleted: 1 });
    await setHomeNameAndZone(a, 'Casa', 'America/Chicago');
    await a.reload();
    await expect(a.locator('#app[data-state="ready"]')).toBeVisible();
    await a.evaluate(() => (location.hash = '#/settings'));
    await exportJsonButton(a).click();
    await saveFileButton(a).click();
    await expect.poll(async () => (await sharedFiles(a)).length).toBe(1);
    const shared = (await sharedFiles(a))[0]!;
    const dumpA = await dumpAll(a);
    expect(dumpA.entries).toHaveLength(5);
    await ctxA.close();

    // ---- phone B: fresh context, empty storage
    const ctxB = await browser.newContext(opts);
    const b = await ctxB.newPage();
    await fixClock(ctxB);
    await open(b, baseURL, '#/settings');
    const before = await dumpAll(b);
    expect(before.entries).toHaveLength(0);
    await b.evaluate(() => (location.hash = '#/settings/import'));
    await expect(fileInput(b)).toBeAttached();
    await pickFile(b, asFile(shared.text, shared.name));

    // the summary: counts per kind, the setting changes, and the safeguards for an update of the seeded records
    await expect(summaryRow(b, 'Feeds')).toContainText(/Feeds\s+2\s+0\s+0\s+0/);
    await expect(summaryRow(b, 'Sleep')).toContainText(/Sleep\s+2\s+0\s+0\s+0/);
    await expect(summaryRow(b, 'Diapers')).toContainText(/Diapers\s+1\s+0\s+0\s+0/);
    await expect(main(b).locator('li').filter({ hasText: /Home time zone/ })).toContainText('America/Chicago');
    await expect(main(b).locator('li').filter({ hasText: /Home is renamed/ })).toContainText('Casa');
    await expect(main(b).getByText(/1 deleted entr/)).toBeVisible();
    await expect(deletionBlock(b)).toHaveCount(0); // a seed update is not a deletion
    await importButton(b).click();
    await expect(main(b).getByText(IMPORTED)).toBeVisible();

    const after = await dumpAll(b);
    expect(withoutLocal(after.entries)).toEqual(withoutLocal(dumpA.entries));
    expect(withoutLocal(after.places)).toEqual(withoutLocal(dumpA.places));
    expect(withoutLocal(after.sharedSettings)).toEqual(withoutLocal(dumpA.sharedSettings));
    // D-09.28 written fields
    for (const e of after.entries) {
      expect(e.rev).toBeNull();
      expect(e.dirty).toBe(1);
      expect(e.localSeq).toBe(1);
    }
    // D-09.15: the import does not touch deviceMeta (this phone keeps its own device id)
    expect(after.deviceMeta).toEqual(before.deviceMeta);
    await ctxB.close();
  });
});

test.describe('D-09.41 round trip with every logged kind together (#56)', () => {
  test('D-09.41 a diaper, a bottle, a breast feed, a sleep and a solids entry: export JSON, import that file on a fresh phone, the counts and kinds match', async ({ browser, baseURL }) => {
    const opts = { ...devices['iPhone 13'], timezoneId: 'America/New_York', baseURL: baseURL ?? undefined };
    const ctxA = await browser.newContext(opts);
    const a = await ctxA.newPage();
    await fixClock(ctxA);
    await installShareStub(a, 'share');
    await open(a, baseURL, '#/settings');
    await seedDiaper(a, { start: T - 10 * MIN });
    await seedBottle(a, { id: ID_BOTTLE, start: T - HOUR, oz: 4 });
    await seedBreast(a, { id: ID_STOPPED_FEED, start: T - 2 * HOUR, end: T - 2 * HOUR + 12 * MIN, side: 'left' });
    await seedSleep(a, { id: ID_STOPPED_SLEEP, start: T - 5 * HOUR, end: T - 3 * HOUR, type: 'nap', rating: 3, settle: 10 });
    const deviceMeta = await getAll<{ key: string; value: string }>(a, 'deviceMeta');
    const me = deviceMeta.find((m) => m.key === 'deviceId')?.value ?? 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await putRaw(a, 'entries', {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', kind: 'solids', schemaVersion: SCHEMA_VERSION, createdBy: me, createdAt: T - 90 * MIN, updatedAt: T - 90 * MIN, rev: null,
      deleted: 0, start: T - 90 * MIN, startZone: 'America/New_York', end: null, endZone: null, running: 0, location: { placeId: 'home', name: 'Home' },
      comment: '', details: { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: 'formula' }, dirty: 1, localSeq: 1,
    });
    await a.reload();
    await expect(a.locator('#app[data-state="ready"]')).toBeVisible();
    await a.evaluate(() => (location.hash = '#/settings'));
    await exportJsonButton(a).click();
    await saveFileButton(a).click();
    await expect.poll(async () => (await sharedFiles(a)).length).toBe(1);
    const shared = (await sharedFiles(a))[0]!;
    const dumpA = await dumpAll(a);
    expect(dumpA.entries).toHaveLength(5);
    await ctxA.close();

    const ctxB = await browser.newContext(opts);
    const b = await ctxB.newPage();
    await fixClock(ctxB);
    await open(b, baseURL, '#/settings');
    expect((await dumpAll(b)).entries).toHaveLength(0);
    await b.evaluate(() => (location.hash = '#/settings/import'));
    await expect(fileInput(b)).toBeAttached();
    await pickFile(b, asFile(shared.text, shared.name));
    await importButton(b).click();
    await expect(main(b).getByText(IMPORTED)).toBeVisible();
    const after = await dumpAll(b);
    expect(after.entries).toHaveLength(5);
    const kinds = (rows: Array<Record<string, unknown>>) => rows.map((e) => `${e.kind}:${(e.details as { method?: string } | null)?.method ?? ''}`).sort();
    expect(kinds(after.entries)).toEqual(['diaper:', 'feed:bottle', 'feed:breast', 'sleep:', 'solids:']);
    expect(kinds(after.entries)).toEqual(kinds(dumpA.entries));
    expect(withoutLocal(after.entries)).toEqual(withoutLocal(dumpA.entries));
    await ctxB.close();
  });
});

test.describe('D-09.33 dry run and the same file again', () => {
  const file = () => envelope({ entries: [fileDiaper(E1, T - 3 * HOUR), fileDiaper(E2, T - 2 * HOUR, { details: { type: 'dirty' } })], places: [homePlace(), { ...homePlace(), id: PLACE_A, name: 'Park' }], sharedSettings: [zoneSetting('America/New_York')] });

  test('D-09.33 choose a file, see the summary, Cancel: every store is unchanged', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await seedDiaper(page, { id: ID_DIAPER, start: T - HOUR });
    const before = await dumpAll(page);
    await openImport(page, baseURL);
    await pickFile(page, asFile(file()));
    await expect(summaryRow(page, 'Diapers')).toContainText(/Diapers\s+2\s+0\s+0\s+0/);
    await expect(importButton(page)).toBeVisible();
    await cancelButton(page).click();
    await expect(importButton(page)).toHaveCount(0);
    expect(await dumpAll(page)).toEqual(before);
  });

  test('D-09.33 after importing a file, choosing it again says everything is already here, with no Import button; nothing changes', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await openImport(page, baseURL);
    await pickFile(page, asFile(file()));
    await importButton(page).click();
    await expect(main(page).getByText(IMPORTED)).toBeVisible();
    await main(page).getByRole('button', { name: 'Done' }).click();
    const afterFirst = await dumpAll(page);
    expect(afterFirst.entries).toHaveLength(2);

    await openImport(page, baseURL);
    await pickFile(page, asFile(file()));
    await expect(main(page).getByText(TXT.already)).toBeVisible();
    await expect(importButton(page)).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: 'Done' })).toBeVisible();
    await expect(summaryRow(page, 'Diapers')).toContainText(/Diapers\s+0\s+0\s+2\s+0/);
    expect(await dumpAll(page)).toEqual(afterFirst);
  });

  test('D-09.33 the summary of a file made by this phone says so', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await installShareStub(page, 'share');
    await open(page, baseURL, '#/settings');
    await seedDiaper(page, { id: ID_DIAPER, start: T - HOUR });
    await exportJsonButton(page).click();
    await saveFileButton(page).click();
    await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
    const shared = (await sharedFiles(page))[0]!;
    const before = await dumpAll(page);
    await openImport(page, baseURL);
    await pickFile(page, asFile(shared.text, shared.name));
    await expect(main(page).getByText(/Backup from this phone/)).toBeVisible();
    await expect(main(page).getByText(TXT.already)).toBeVisible();
    await expect(importButton(page)).toHaveCount(0);
    expect(await dumpAll(page)).toEqual(before);
    expect(await lastExportAt(page)).toBe(T); // D-09.15: unchanged by a dry run
  });
});

test.describe('D-09.34 refusals show their reason, change nothing and offer another file', () => {
  const cases: [string, () => Promise<ReturnType<typeof asFile>> | ReturnType<typeof asFile>, string | RegExp][] = [
    ['an empty file (D-09.19)', () => asFile('', 'empty.json'), TXT.empty],
    ['a newer schema version', () => asFile(envelope({ schemaVersion: SCHEMA_VERSION + 1 })), TXT.newer],
    ['a JSON file that is not an export', () => asFile({ hello: 'world' }), TXT.notBackup],
    ['text that is not JSON', () => asFile('this is not json'), TXT.notBackup],
    ['a record that cannot be read', () => asFile(envelope({ entries: [fileDiaper(E1, T - HOUR, { start: 'noon' })] })), TXT.damaged],
    ['a file over 25 MB', () => ({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.alloc(25 * 1024 * 1024 + 1, 32) }), TXT.tooBig],
    ['a time too far ahead of this phone (plan time, more than a day)', () => asFile(envelope({ entries: [fileDiaper(E1, T + 3 * DAY)] })), TXT.future],
  ];
  for (const [name, make, text] of cases) {
    test(`D-09.34 ${name}: reason text, "Nothing was changed", no Import button, stores unchanged`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, '#/settings');
      await seedDiaper(page, { id: ID_DIAPER, start: T - HOUR });
      const before = await dumpAll(page);
      await openImport(page, baseURL);
      await pickFile(page, await make());
      await refusedShown(page);
      await expect(main(page).getByText(text)).toBeVisible();
      await expect(main(page).getByRole('button', { name: 'Choose another file' })).toBeVisible();
      expect(await dumpAll(page)).toEqual(before);
    });
  }

  // ADR 0076 and 0078: a running timer comes in beside this phone's, up to 5 of one kind from one phone.
  test("D-09.34 F-04 a running timer on the phone and another phone's running sleep in the file: accepted, both run", async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await seedSleep(page, { id: ID_SLEEP, start: T - 20 * MIN, type: 'night' });
    await openImport(page, baseURL);
    await pickFile(page, asFile(envelope({ entries: [fileRunningSleep(E3, T - 10 * MIN)] }))); // createdBy: DEVICE, not this phone
    await importButton(page).click();
    await expect(main(page).getByText(IMPORTED)).toBeVisible();
    const running = (await getAll<{ id: string; running: number }>(page, 'entries')).filter((e) => e.running === 1);
    expect(running.map((e) => e.id).sort()).toEqual([ID_SLEEP, E3].sort());
  });

  test('D-09.34 F-04 a running sleep on the phone and 5 more from the same phone in the file: the running-timer text, nothing changed', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await seedSleep(page, { id: ID_SLEEP, start: T - 20 * MIN, type: 'night' });
    const before = await dumpAll(page);
    const createdBy = (await getAll<{ createdBy: string }>(page, 'entries'))[0]!.createdBy;
    await openImport(page, baseURL);
    const five = Array.from({ length: 5 }, (_, i) => fileRunningSleep(E3.slice(0, -1) + String(i + 3), T - (10 - i) * MIN, { createdBy }));
    await pickFile(page, asFile(envelope({ entries: five })));
    await refusedShown(page);
    await expect(main(page).getByText(TXT.running)).toBeVisible();
    expect(await dumpAll(page)).toEqual(before);
  });

  test('D-09.34 a bad record is listed as app text with each variable part in a bdi, and Choose another file returns to the picker', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await openImport(page, baseURL);
    await pickFile(page, asFile(envelope({ entries: [fileDiaper(E1, T - HOUR), fileDiaper(E2, T - HOUR, { start: 'noon' })] })));
    await refusedShown(page);
    const rows = problemRows(page);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(/Entry 2/);
    await expect(rows.first()).toContainText(/can't be read/);
    expect(await rows.first().locator('bdi').count()).toBeGreaterThanOrEqual(1);
    await main(page).getByRole('button', { name: 'Choose another file' }).click();
    await expect(fileInput(page)).toBeAttached();
    await expect(main(page).getByText(TXT.cantImport)).toHaveCount(0);
  });

  test('D-09.34 touch targets on the import screen: the file chooser, Import, Cancel, Choose another file are at least 60 px', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await openImport(page, baseURL);
    await expectTouchTarget(main(page).getByRole('button', { name: /^Choose file/ }).or(main(page).locator('label', { hasText: /Choose file/ })), 'Choose file');
    await pickFile(page, asFile(envelope({ entries: [fileDiaper(E1, T - HOUR)] })));
    await expectTouchTarget(importButton(page), 'Import');
    await expectTouchTarget(cancelButton(page), 'Cancel');
    await cancelButton(page).click();
    await pickFile(page, asFile({ hello: 1 }));
    await expectTouchTarget(main(page).getByRole('button', { name: 'Choose another file' }), 'Choose another file');
  });

  test.describe('N-02 dark mode on the import screens', () => {
    test.use({ colorScheme: 'dark' });
    test('D-09.34 / N-02.3 the picker, the summary and a refusal use the dark tokens', async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, '#/settings');
      await openImport(page, baseURL);
      await darkScan(page);
      await pickFile(page, asFile(envelope({ entries: [fileDiaper(E1, T - HOUR)] })));
      await expect(importButton(page)).toBeVisible();
      await darkScan(page);
      await cancelButton(page).click();
      await pickFile(page, asFile({ hello: 1 }));
      await expect(main(page).getByText(TXT.cantImport)).toBeVisible();
      await darkScan(page);
    });
  });
});

test.describe('D-09.35 (decision 144) a time in the future is named, not "couldn\'t be read"', () => {
  test('D-09.35 export: a stored entry dated in the year 2200 is kept in the file as unreadable and the panel says the times are in the future and to check the date and time', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await installShareStub(page, 'share');
    await open(page, baseURL, '#/settings');
    await seedDiaper(page, { id: ID_DIAPER, start: T - HOUR });
    await seedDiaper(page, { id: ID_FEED, start: T - 2 * HOUR });
    await patchRaw(page, ID_FEED, { start: Date.UTC(2200, 0, 1), createdAt: Date.UTC(2200, 0, 1), updatedAt: Date.UTC(2200, 0, 1) });
    await exportJsonButton(page).click();
    await expect(saveFileButton(page)).toBeVisible();
    await expect(main(page).getByText(TXT.futureEntries)).toBeVisible();
    await expect(main(page).getByText(/couldn't be read/)).toHaveCount(0);
    await saveFileButton(page).click();
    await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
    const parsed = JSON.parse((await sharedFiles(page))[0]!.text) as { entries: unknown[]; unreadable?: unknown[] };
    expect(parsed.entries).toHaveLength(1);
    expect(parsed.unreadable).toHaveLength(1);
  });

  test('D-09.35 import: a file with an entry dated in the year 2200 is refused with the same future-time text; nothing changes', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    const before = await dumpAll(page);
    await openImport(page, baseURL);
    const y2200 = Date.UTC(2200, 0, 1);
    await pickFile(page, asFile(envelope({ entries: [fileDiaper(E1, y2200)] })));
    await refusedShown(page);
    await expect(main(page).getByText(TXT.futureEntries)).toBeVisible();
    expect(await dumpAll(page)).toEqual(before);
  });
});

test.describe('D-09.37 deletions, safeguards and setting changes', () => {
  /** Phone with one stopped nap and one bottle; the file has both as deleted plus one new diaper. */
  async function phoneWithTwo(page: Page) {
    await seedSleep(page, { id: ID_STOPPED_SLEEP, start: T - 5 * HOUR, end: T - 3 * HOUR, type: 'nap' });
    await seedBottle(page, { id: ID_BOTTLE, start: T - HOUR, oz: 4 });
  }
  const deletingFile = async (page: Page) =>
    asFile(
      envelope({
        entries: [
          await fileCopyOf(page, ID_STOPPED_SLEEP, { deleted: 1, updatedAt: T }),
          await fileCopyOf(page, ID_BOTTLE, { deleted: 1, updatedAt: T }),
          fileDiaper(E1, T - 3 * HOUR),
        ],
        places: [homePlace()],
        sharedSettings: [zoneSetting('America/New_York')],
      }),
    );

  test('D-09.37 a file that deletes 1 feed and 1 sleep shows the deletion block, "Import 1 new, delete 2", a second step, Back writes nothing, Delete and import writes', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await phoneWithTwo(page);
    const file = await deletingFile(page);
    const before = await dumpAll(page);
    await openImport(page, baseURL);
    await pickFile(page, file);

    await expect(deletionBlock(page)).toBeVisible();
    await expect(deletionBlock(page)).toContainText('Feeds 1');
    await expect(deletionBlock(page)).toContainText('Sleep 1');
    await expect(deletionBlock(page)).toContainText(TXT.cantUndo);
    const btn = importButton(page);
    await expect(btn).toHaveText(/^Import 1 new, delete 2$/);
    await btn.click();

    // the second step
    await expect(main(page).getByText(/Delete 2 entries on this phone\?/)).toBeVisible();
    await expect(main(page).getByText(TXT.cantUndo)).toBeVisible();
    await expectTouchTarget(main(page).getByRole('button', { name: 'Delete and import' }), 'Delete and import');
    await main(page).getByRole('button', { name: 'Back', exact: true }).click();
    await expect(deletionBlock(page)).toBeVisible(); // back on the summary
    expect(await dumpAll(page)).toEqual(before); // nothing was written

    await importButton(page).click();
    await main(page).getByRole('button', { name: 'Delete and import' }).click();
    await expect(main(page).getByText(/Imported: 1 new, 2 deleted/)).toBeVisible();
    const after = await dumpAll(page);
    const byId = new Map(after.entries.map((e) => [e.id as string, e]));
    expect(byId.get(ID_STOPPED_SLEEP)!.deleted).toBe(1);
    expect(byId.get(ID_BOTTLE)!.deleted).toBe(1);
    expect(byId.get(E1)!.deleted).toBe(0);
    expect(after.entries).toHaveLength(3); // soft deletes: nothing was removed (D-05)
  });

  test('D-09.37 "Export this phone first" is shown when the plan updates or deletes, opens the export panel and writes no data; it is hidden when the file only adds', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await installShareStub(page, 'share');
    await open(page, baseURL, '#/settings');
    await phoneWithTwo(page);
    const before = await dumpAll(page);
    await openImport(page, baseURL);
    await pickFile(page, await deletingFile(page));
    const first = main(page).getByRole('button', { name: 'Export this phone first' });
    await expect(first).toBeVisible();
    await first.click();
    await expect(saveFileButton(page)).toBeVisible();
    expect(await dumpAll(page)).toEqual(before); // reading, not writing
    expect(await lastExportAt(page)).toBeUndefined();
    await cancelButton(page).click();
    await expect(importButton(page)).toBeVisible();

    // a file that only adds
    await main(page).getByRole('button', { name: 'Cancel', exact: true }).click();
    await pickFile(page, asFile(envelope({ entries: [fileDiaper(E2, T - 4 * HOUR)], places: [homePlace()], sharedSettings: [zoneSetting('America/New_York')] })));
    await expect(importButton(page)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Export this phone first' })).toHaveCount(0);
    await expect(deletionBlock(page)).toHaveCount(0);
  });

  for (const screen of SCREENS) {
    test(`D-09.54 "Export this phone first" brings the export panel above the nav at ${screen.width}x${screen.height}, and again for the saved message (#111)`, async ({ page, context, baseURL }) => {
      await page.setViewportSize(screen);
      await fixClock(context);
      await installShareStub(page, 'share');
      await open(page, baseURL, '#/settings');
      await phoneWithTwo(page);
      await openImport(page, baseURL);
      await pickFile(page, await deletingFile(page));
      const first = main(page).getByRole('button', { name: 'Export this phone first' });
      await expect(first).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      await first.dispatchEvent('click');
      await expect(saveFileButton(page)).toBeVisible();
      await expectPanelInView(page, screen.height >= 844);
      await page.evaluate(() => window.scrollTo(0, 0));
      await saveFileButton(page).dispatchEvent('click');
      await expect(main(page).getByText(TXT.checkHint)).toBeVisible();
      await expectPanelInView(page, true);
    });
  }

  test('D-09.37 a file that only adds shows no deletion block and no second step: one tap imports', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await openImport(page, baseURL);
    await pickFile(page, asFile(envelope({ entries: [fileDiaper(E3, T - 3 * HOUR), fileDiaper(E4, T - 2 * HOUR)], places: [homePlace()], sharedSettings: [zoneSetting('America/New_York')] })));
    await expect(deletionBlock(page)).toHaveCount(0);
    await expect(importButton(page)).toHaveText(/^Import 2 new/);
    await importButton(page).click();
    await expect(main(page).getByText(/Imported: 2 new/)).toBeVisible();
    await expect(main(page).getByRole('button', { name: 'Delete and import' })).toHaveCount(0);
    expect((await dumpAll(page)).entries).toHaveLength(2);
  });

  test('D-09.37 a seed change is listed: "Home time zone" to America/Chicago and "Home is renamed" to Casa', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await openImport(page, baseURL);
    await pickFile(page, asFile(envelope({ places: [homePlace({ name: 'Casa' })], sharedSettings: [zoneSetting('America/Chicago')] })));
    await expect(main(page).getByText(/Settings that will change/)).toBeVisible();
    await expect(main(page).locator('li').filter({ hasText: /Home time zone/ })).toContainText('America/Chicago');
    await expect(main(page).locator('li').filter({ hasText: /Home is renamed/ })).toContainText('Casa');
    expect(await main(page).locator('li').filter({ hasText: /Home is renamed/ }).locator('bdi', { hasText: 'Casa' }).count()).toBe(1);
  });

  test('D-09.37 / P-09.S21 a valid file renaming Home to an img tag shows that literal text inside a bdi, with no img element and no dialog', async ({ page, context, baseURL }) => {
    await fixClock(context);
    const watch = watchPage(page);
    await recordCsp(page);
    await open(page, baseURL, '#/settings');
    await openImport(page, baseURL);
    await pickFile(page, asFile(envelope({ places: [homePlace({ name: IMG })], sharedSettings: [zoneSetting('America/New_York')] })));
    const row = main(page).locator('li').filter({ hasText: /Home is renamed/ });
    await expect(row).toBeVisible();
    await expect(row.locator('bdi', { hasText: IMG })).toHaveCount(1);
    expect(await page.locator('#app img').count()).toBe(0);
    expect(await page.evaluate(() => document.querySelectorAll('img[src="x"]').length)).toBe(0);
    expect(watch.dialogs).toEqual([]);
    expect(await cspViolations(page)).toEqual([]);
  });
});

test.describe('P-09.S21 file text never reaches the page', () => {
  /** Where each hostile value goes (every record is invalid so the problem list is built). */
  const hostile = `${SENTINEL} ${IMG}`;
  const bigDeep = () => {
    const text = JSON.stringify(envelope({ entries: [fileDiaper(E1, T - HOUR, { details: '__DEEP__' })] }));
    return text.replace('"__DEEP__"', deepArrayText(200_000));
  };
  const hostileFile = () =>
    envelope({
      appVersion: hostile,
      entries: [
        fileDiaper(E1, T - HOUR, { comment: hostile, start: 'noon' }), // comment + a bad field
        fileDiaper(E2, T - HOUR, { end: 'later', [`${SENTINEL}-key`]: hostile }), // an unknown record key
        fileDiaper(E3, T - HOUR, { kind: hostile }), // an unknown kind
        fileDiaper(E4, T - HOUR, { location: { placeId: 'home', name: hostile, extra: hostile }, start: -1 }),
      ],
      places: [homePlace({ name: 12 }), { ...homePlace({ name: hostile }), id: PLACE_A, deleted: hostile }],
      sharedSettings: [zoneSetting('America/New_York'), zoneSetting('America/Chicago'), { key: `${SENTINEL}-setting`, value: hostile, schemaVersion: 1, updatedAt: T, rev: null }],
    });
  const files: [string, () => ReturnType<typeof asFile>][] = [
    ['invalid records carrying the sentinel and an img tag in many places', () => asFile(hostileFile(), `${SENTINEL}-${IMG}.json`)],
    ['a 200,000-deep value in an entry', () => asFile(bigDeep(), `${SENTINEL}-${IMG}.json`)],
    ['text that is not JSON and contains the sentinel', () => asFile(`{"a": "${hostile}", `, `${SENTINEL}-${IMG}.json`)],
  ];
  // #85: the same hostile files picked as .txt / text/plain must be handled the same way.
  const asTxt = (f: ReturnType<typeof asFile>) => ({ ...f, name: f.name.replace(/\.json$/, '.txt'), mimeType: 'text/plain' });
  const picked = files.flatMap(([name, make]): typeof files => [
    [name, make],
    [`${name}, picked as .txt (text/plain)`, () => asTxt(make())],
  ]);
  for (const [name, make] of picked) {
    test(`P-09.S21 ${name}: only app text and numbers on the page, no img, dialog, CSP violation or console text with the sentinel`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      const watch = watchPage(page);
      await recordCsp(page);
      await open(page, baseURL, '#/settings');
      const before = await dumpAll(page);
      await openImport(page, baseURL);
      await pickFile(page, make());
      await expect(main(page).getByText(TXT.cantImport)).toBeVisible();
      await expect(importButton(page)).toHaveCount(0);

      const html = await page.evaluate(() => document.documentElement.innerHTML);
      const text = await page.evaluate(() => document.body.innerText);
      expect(html).not.toContain(SENTINEL);
      expect(text).not.toContain(SENTINEL);
      expect(html).not.toContain('onerror');
      expect(await page.locator('#app img').count()).toBe(0);
      // every problem row is the fixed shape: Entry/Place/Setting N, optional kind label, "can't be read", optional field label
      const rows = await problemRows(page).allInnerTexts();
      for (const row of rows) {
        expect(row.trim(), row).toMatch(/^(Entry|Place|Setting) \d+( . [A-Za-z ]+)?: can't be read( \([A-Za-z ]+\))?\.?$/);
      }
      for (const li of await problemRows(page).all()) expect(await li.locator('bdi').count()).toBeGreaterThanOrEqual(1);

      expect(watch.dialogs).toEqual([]);
      expect(watch.errors.filter((m) => m.includes(SENTINEL))).toEqual([]);
      expect(watch.messages.filter((m) => m.includes(SENTINEL))).toEqual([]);
      expect(watch.errors).toEqual([]);
      expect(await cspViolations(page)).toEqual([]);
      expect(await dumpAll(page)).toEqual(before);
    });
  }

  test('P-09.S21 the sentinel in a valid file (a comment, an unknown key) is stored as data but never shown on the import screen', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    await openImport(page, baseURL);
    await pickFile(page, asFile(envelope({ entries: [fileDiaper(E1, T - HOUR, { comment: hostile, [`${SENTINEL}-key`]: hostile })], places: [homePlace()], sharedSettings: [zoneSetting('America/New_York')] }), `${SENTINEL}-${IMG}.json`));
    await expect(importButton(page)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.innerHTML)).not.toContain(SENTINEL);
    await importButton(page).click();
    await expect(main(page).getByText(IMPORTED)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.innerHTML)).not.toContain(SENTINEL);
    const stored = (await getAll<Record<string, unknown>>(page, 'entries')).find((e) => e.id === E1)!;
    expect(Object.keys(stored)).not.toContain(`${SENTINEL}-key`); // unknown keys are dropped on import (rebuild)
  });
});

// #85 (design 7, 7.1): the picker takes .json and .txt on every phone, and a file is judged by its content only.
const ACCEPT = '.json,.txt,application/json,text/plain';
const INTRO = 'Pick a backup file made by this app. Its name ends in .json or .txt. Nothing changes until you confirm.';
const PHONES = [
  ['iPhone', devices['iPhone 13'].userAgent],
  ['Android', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'],
] as const;

for (const [phone, userAgent] of PHONES) {
  test.describe(`D-09.59 import on an ${phone} (#85)`, () => {
    test.use({ userAgent });
    const backup = () => envelope({ entries: [fileDiaper(E1, T - 3 * HOUR), fileDiaper(E2, T - 2 * HOUR)], places: [homePlace()], sharedSettings: [zoneSetting('America/New_York')] });

    test(`D-09.59 ${phone}: the accept attribute and the intro are exactly the design's`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, '#/settings');
      await openImport(page, baseURL);
      await expect.soft(fileInput(page)).toHaveAttribute('accept', ACCEPT);
      await expect(main(page).getByText(INTRO, { exact: true })).toBeVisible();
    });

    test(`D-09.59 ${phone}: the same backup as x.txt, x (1).txt, x.json.txt, x with no type and x.json reaches the same summary`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, '#/settings');
      const before = await dumpAll(page);
      await openImport(page, baseURL);
      const summaries: string[] = [];
      for (const [name, type] of [
        ['x.txt', 'text/plain'],
        ['x (1).txt', 'text/plain'],
        ['x.json.txt', 'text/plain'],
        ['x', ''],
        ['x.json', 'application/json'],
      ] as const) {
        await pickFile(page, asFile(backup(), name, type));
        await expect(summaryRow(page, 'Diapers'), name).toContainText(/Diapers\s+2\s+0\s+0\s+0/);
        await expect(importButton(page), name).toBeVisible();
        summaries.push(await main(page).innerText());
        await cancelButton(page).click();
        await expect(importButton(page)).toHaveCount(0);
      }
      expect(summaries.filter((s) => s !== summaries[0])).toEqual([]);
      expect(await dumpAll(page)).toEqual(before);
    });

    for (const [what, name, type, content] of [
      ['a .csv', `${SENTINEL}.csv`, 'text/csv', `id,comment\r\n1,${SENTINEL}\r\n`],
      ['a plain-text .txt', `${SENTINEL}.txt`, 'text/plain', `${SENTINEL} shopping list`],
    ] as const) {
      test(`D-09.59 P-09 ${phone}: ${what} is not a backup: the two app lines, no text or name from the file, nothing changed`, async ({ page, context, baseURL }) => {
        await fixClock(context);
        await open(page, baseURL, '#/settings');
        const before = await dumpAll(page);
        await openImport(page, baseURL);
        await pickFile(page, asFile(content, name, type));
        await refusedShown(page);
        await expect(main(page).getByText(TXT.notBackup)).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.innerHTML)).not.toContain(SENTINEL);
        expect(await dumpAll(page)).toEqual(before);
      });
    }
  });
}

/** Counts every read of a picked file's content, so "refused before it is read" can be checked. */
async function spyOnReads(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __reads: number };
    w.__reads = 0;
    for (const m of ['text', 'arrayBuffer', 'stream', 'slice'] as const) {
      const real = Blob.prototype[m] as (...a: unknown[]) => unknown;
      Object.defineProperty(Blob.prototype, m, {
        configurable: true,
        value(this: Blob, ...a: unknown[]) {
          if (this instanceof File) w.__reads += 1;
          return real.apply(this, a);
        },
      });
    }
    for (const m of ['readAsText', 'readAsArrayBuffer'] as const) {
      const real = FileReader.prototype[m] as (...a: unknown[]) => void;
      Object.defineProperty(FileReader.prototype, m, {
        configurable: true,
        value(this: FileReader, ...a: unknown[]) {
          w.__reads += 1;
          real.apply(this, a);
        },
      });
    }
  });
}
const reads = (page: Page) => page.evaluate(() => (window as unknown as { __reads: number }).__reads);

test.describe('D-09.63 an empty or too-big .txt (#85)', () => {
  for (const [what, size, text] of [
    ['an empty .txt', 0, TXT.empty],
    ['a .txt over the size limit (25 MiB + 1 byte)', 25 * 1024 * 1024 + 1, TXT.tooBig],
  ] as const) {
    test(`D-09.63 ${what}: its reason, the file is not read, nothing changed`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await spyOnReads(page);
      await open(page, baseURL, '#/settings');
      await seedDiaper(page, { id: ID_DIAPER, start: T - HOUR });
      const before = await dumpAll(page);
      await openImport(page, baseURL);
      await pickFile(page, { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.alloc(size, 32) });
      await refusedShown(page);
      await expect(main(page).getByText(text)).toBeVisible();
      expect(await reads(page)).toBe(0);
      expect(await dumpAll(page)).toEqual(before);
    });
  }

  test('D-09.63 the read counter does count a .txt that is read (control)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await spyOnReads(page);
    await open(page, baseURL, '#/settings');
    await openImport(page, baseURL);
    await pickFile(page, asFile('not a backup', 'x.txt', 'text/plain'));
    await expect(main(page).getByText(TXT.notBackup)).toBeVisible();
    expect(await reads(page)).toBeGreaterThan(0);
  });
});

test.describe('P-09.S22 nothing leaves the page while importing', () => {
  test('P-09.S22 import of a valid file: every request is same-origin, none is a fetch, XHR, socket or beacon, no CSP violation', async ({ page, context, baseURL }) => {
    const origin = new URL(baseURL ?? 'http://localhost:4173').origin;
    await fixClock(context);
    await recordCsp(page);
    const watch = watchPage(page);
    await open(page, baseURL, '#/settings');
    await openImport(page, baseURL); // reloads the page: WebKit reports the same-origin sw.js re-fetch as xhr, so record after it
    const requests: { url: string; type: string }[] = [];
    page.on('request', (r) => requests.push({ url: r.url(), type: r.resourceType() }));
    await pickFile(page, asFile(envelope({ entries: [fileDiaper(E1, T - HOUR)], places: [homePlace()], sharedSettings: [zoneSetting('America/New_York')] })));
    await importButton(page).click();
    await expect(main(page).getByText(IMPORTED)).toBeVisible();
    const external = requests.filter((r) => !r.url.startsWith('data:') && !r.url.startsWith('blob:') && new URL(r.url).origin !== origin);
    expect(external).toEqual([]);
    expect(requests.filter((r) => ['fetch', 'xhr', 'websocket', 'eventsource', 'ping'].includes(r.type))).toEqual([]);
    expect(await cspViolations(page)).toEqual([]);
    expect(watch.errors).toEqual([]);
  });
});

test.describe('D-09.104 a backup of the test build (#216)', () => {
  const file = () => envelope({ entries: [fileDiaper(E1, T - HOUR)], places: [homePlace()], sharedSettings: [zoneSetting('America/New_York')] });

  for (const name of ['TEST-baby-tracker-2027-01-15-2200.json', 'test-baby-tracker-2027-01-15-2200.txt']) {
    test(`D-09.104 ${name} is refused before it is read, with no summary and nothing stored`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await spyOnReads(page);
      await open(page, baseURL, '#/settings');
      await openImport(page, baseURL);
      const before = await dumpAll(page);
      await pickFile(page, asFile(file(), name));
      await refusedShown(page);
      await expect(main(page).getByText('This file is from the test copy of the app.', { exact: true })).toBeVisible();
      await expect(main(page).getByRole('table')).toHaveCount(0);
      expect(await reads(page)).toBe(0);
      expect(await dumpAll(page)).toEqual(before);
    });
  }

  for (const name of ['baby-tracker-2027-01-15-2200.json', 'baby-tracker-TEST-2027-01-15.json']) {
    test(`D-09.105 ${name} still imports`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, '#/settings');
      await openImport(page, baseURL);
      await pickFile(page, asFile(file(), name));
      await importButton(page).click();
      await expect(main(page).getByText(IMPORTED)).toBeVisible();
      expect(await getAll(page, 'entries')).toHaveLength(1);
    });
  }
});
