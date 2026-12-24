import { expect, test, type Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { csvRecords } from '../fixtures/csv-parse';
import { eid, stored, tomb } from '../fixtures/export-builders';
import { AFTER_HOME_MIDNIGHT, LOCAL_OFFSET, OFFSET, medicine, offsetBackup, phase1bFile, temperature } from '../fixtures/phase-1b';
import {
  T, asFile, deletionBlock, dumpAll, exportCsvButton, exportJsonButton, fileInput, fixClock,
  goTo, importButton, installShareStub, lastExportAt, main, open, openImport, pickFile,
  putRaw, saveFileButton, sharedFiles,
} from './transfer-support';

test.use({ timezoneId: 'America/New_York' });

for (const [kind, record] of [['medicine', medicine()], ['temperature', temperature()]] as const) {
  test(`D-05 D-09 a single ${kind} tombstone requires two confirmations and writes only on the second`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await putRaw(page, 'entries', stored(record));
    await openImport(page, baseURL);
    await pickFile(page, asFile(phase1bFile({ entries: [tomb(record, T)] })));
    const before = await dumpAll(page);
    await expect(deletionBlock(page)).toContainText(/1.*will be deleted/i);
    await expect(deletionBlock(page)).toContainText(new RegExp(kind, 'i'));
    await importButton(page).click();
    const confirm = main(page).getByRole('button', { name: 'Delete and import' });
    await expect(confirm).toBeVisible();
    expect(await dumpAll(page)).toEqual(before);
    await confirm.click();
    await expect.poll(async () => (await dumpAll(page)).entries).toEqual([
      expect.objectContaining({ id: record.id, deleted: 1 }),
    ]);
  });
}

test('D-09 D-10 D-11 legacy fixed-offset home zone works in Home, Timeline and both exports when Intl rejects raw offsets', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'share');
  await page.addInitScript(() => {
    const native = Intl.DateTimeFormat;
    const reject = (args: Parameters<typeof native>) => {
      if (/^[+\-\u2212]/u.test(args[1]?.timeZone ?? '')) throw new RangeError('Synthetic unsupported raw offset');
    };
    Intl.DateTimeFormat = new Proxy(native, {
      apply(target, self, args: Parameters<typeof native>) {
        reject(args);
        return Reflect.apply(target, self, args);
      },
      construct(target, args: Parameters<typeof native>, newTarget) {
        reject(args);
        return Reflect.construct(target, args, newTarget);
      },
    });
  });
  await openImport(page, baseURL);
  expect(await page.evaluate(() => {
    try { new Intl.DateTimeFormat('en', { timeZone: '+05:45' }); return false; }
    catch (error) { return error instanceof RangeError; }
  })).toBe(true);
  await pickFile(page, asFile(offsetBackup()));
  await expect(importButton(page), 'receiver must accept the original offset spellings').toBeVisible();
  await importButton(page).click();
  await expect(main(page).getByText(/Imported: 2 new/)).toBeVisible();

  await goTo(page, '#/');
  await expect(main(page).getByText('Diapers · 1')).toBeVisible();
  await goTo(page, '#/timeline');
  await expect(main(page).getByText('After home midnight')).toBeVisible();
  await expect(main(page).getByText('Before home midnight')).toHaveCount(0);
  await expect(main(page).getByText(/12:01\s*AM/i).first()).toBeVisible();

  await goTo(page, '#/settings');
  await exportCsvButton(page).click();
  await saveFileButton(page).click();
  await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
  const row = csvRecords((await sharedFiles(page))[0]!.text).rows.find((r) => r.id === eid(719));
  expect(row).toMatchObject({
    day_home: '2027-01-16', start_home: '2027-01-16 00:01', start_local: '2027-01-15 14:46',
    start_utc: new Date(AFTER_HOME_MIDNIGHT).toISOString(),
  });

  await page.reload();
  await expect(exportJsonButton(page)).toBeVisible();
  await exportJsonButton(page).click();
  await saveFileButton(page).click();
  await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
  const body = (await sharedFiles(page))[0]!.text;
  expect(JSON.parse(body)).toMatchObject({
    schemaVersion: SCHEMA_VERSION,
    entries: expect.arrayContaining([expect.objectContaining({ id: eid(719), start: AFTER_HOME_MIDNIGHT, startZone: LOCAL_OFFSET })]),
    sharedSettings: expect.arrayContaining([expect.objectContaining({ key: 'homeZone', value: OFFSET })]),
  });
  await openImport(page, baseURL);
  await pickFile(page, asFile(body));
  await expect(main(page).getByText(/everything in this file is already on this phone/i)).toBeVisible();
});

test('D-09 the file picker refuses CSV input without offering an import', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await openImport(page, baseURL);
  await expect(fileInput(page)).toHaveAttribute('accept', /json/i);
  await fileInput(page).setInputFiles({ name: 'sheet.csv', mimeType: 'text/csv', buffer: Buffer.from('id,kind\r\n1,medicine\r\n') });
  await expect(main(page).getByText(/can.t be imported/i)).toBeVisible();
  await expect(importButton(page)).toHaveCount(0);
  expect((await dumpAll(page)).entries).toEqual([]);
});

const shareModes = ['missing-share', 'missing-canShare', 'unsupported', 'capability-error', 'failed', 'cancelled', 'success'] as const;
type ShareMode = (typeof shareModes)[number];

async function spyOnHandoff(page: Page, mode: ShareMode) {
  await page.addInitScript((result) => {
    const trace = { share: 0, anchor: 0, guidanceAtShare: false };
    Object.assign(window, { __handoff: trace });
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.hasAttribute('download')) {
        trace.anchor += 1;
        return;
      }
      click.call(this);
    };
    const canShare = ({ files }: ShareData) => {
      if (result === 'capability-error') throw new Error('Synthetic canShare failure');
      return Boolean(files?.length) && result !== 'unsupported';
    };
    const share = async ({ files }: ShareData) => {
      if (!files?.length) throw new Error('Expected file handoff');
      trace.share += 1;
      trace.guidanceAtShare = /Save to Files/i.test(document.body.innerText) && /On My iPhone/i.test(document.body.innerText);
      if (result === 'failed') throw new DOMException('Synthetic failure', 'NotAllowedError');
      if (result === 'cancelled') throw new DOMException('Synthetic cancellation', 'AbortError');
    };
    Object.defineProperty(navigator, 'share', { configurable: true, value: result === 'missing-share' ? undefined : share });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: result === 'missing-canShare' ? undefined : canShare });
  }, mode);
}

const handoff = (page: Page) => page.evaluate(() =>
  (window as unknown as { __handoff: { share: number; anchor: number; guidanceAtShare: boolean } }).__handoff);

for (const [type, openExport] of [['JSON', exportJsonButton], ['CSV', exportCsvButton]] as const) {
  for (const mode of shareModes) {
    test(`D-09 P-09 ${type} share-only save shows guidance and handles ${mode} without a download`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await spyOnHandoff(page, mode);
      const downloads: string[] = [];
      page.on('download', (download) => downloads.push(download.suggestedFilename()));
      await open(page, baseURL, '#/settings');
      await openExport(page).click();
      await expect.soft(main(page).getByText(/Save to Files/i).first()).toBeVisible();
      await expect.soft(main(page).getByText(/On My iPhone/i).first()).toBeVisible();
      if (type === 'JSON') await expect.soft(main(page).getByText(/private.*backup|backup.*private/i).first()).toBeVisible();
      expect(await handoff(page)).toMatchObject({ share: 0, anchor: 0 });

      await saveFileButton(page).click();
      const attemptsShare = mode === 'success' || mode === 'failed' || mode === 'cancelled';
      if (mode === 'success') {
        await expect.poll(async () => (await handoff(page)).share).toBe(1);
        if (type === 'JSON') await expect.poll(() => lastExportAt(page)).toBe(T);
      } else {
        const feedback = mode === 'cancelled' ? /not saved|cancelled/i
          : mode === 'failed' ? /couldn.t.*shar|shar.*fail|couldn.t save/i
            : /unavailable|not supported|can.t share/i;
        await expect.soft(main(page).getByText(feedback).first()).toBeVisible();
      }
      expect.soft(await handoff(page)).toEqual({ share: attemptsShare ? 1 : 0, anchor: 0, guidanceAtShare: attemptsShare });
      await expect.soft(main(page).getByRole('button', { name: /download/i })).toHaveCount(0);
      await expect.soft(main(page).getByRole('link', { name: /download/i })).toHaveCount(0);
      expect.soft(downloads).toEqual([]);
      expect(await lastExportAt(page)).toBe(mode === 'success' && type === 'JSON' ? T : undefined);
    });
  }
}
