import { readFileSync } from 'node:fs';
import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import { eid, stored as onPhone } from '../fixtures/export-builders';
import { BABY, fBaby, fGrowth, fOuting } from '../fixtures/growth-outing';
import { claimed } from './support';
import {
  HOUR,
  ID_STOPPED_SLEEP,
  MIN,
  T,
  cspViolations,
  exportCsvButton,
  exportJsonButton,
  fixClock,
  getAll,
  importButton,
  installShareStub,
  lastExportAt,
  main,
  open,
  openImport,
  pickFile,
  putRaw,
  recordCsp,
  saveFileButton,
  seedDiaper,
  seedSleep,
  sharedFiles,
  watchPage,
  withoutLocal,
} from './transfer-support';

// #222 (ADR 0063, D-09, D-07): off Apple devices "Save file" downloads the file. Runs in the Chromium (Android phone)
// project and in WebKit, against `vite preview` of the production build with its CSP and service worker. Synthetic data.
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
test.use({ timezoneId: 'America/New_York' });

const STEM = 'baby-tracker-2027-01-15-2200';

async function seeded(page: Page, baseURL: string | undefined) {
  await open(page, baseURL, '#/settings');
  await seedDiaper(page, { start: T - 10 * MIN });
  await seedSleep(page, { id: ID_STOPPED_SLEEP, start: T - 3 * HOUR, end: T - HOUR, type: 'nap', rating: 3, settle: 10 });
}

/** Records each download link as it is clicked: inside a tap or not, and what became of it. */
async function spyOnLinks(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __links: { active: boolean; href: string; link: HTMLAnchorElement }[]; __revoked: string[] };
    w.__links = [];
    w.__revoked = [];
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      // WebKit before 16.4 has no userActivation; a real event being handled is the sign there.
      if (this.hasAttribute('download')) w.__links.push({ active: navigator.userActivation?.isActive ?? window.event?.isTrusted === true, href: this.href, link: this });
      click.call(this);
    };
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => {
      w.__revoked.push(url);
      revoke(url);
    };
  });
}
const links = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __links: { active: boolean; href: string; link: HTMLAnchorElement }[]; __revoked: string[] };
    return w.__links.map((l) => ({ active: l.active, blob: l.href.startsWith('blob:'), attached: l.link.isConnected, revoked: w.__revoked.includes(l.href) }));
  });

async function save(page: Page) {
  const started = page.waitForEvent('download');
  await saveFileButton(page).click();
  const file = await started;
  expect(await file.failure()).toBeNull();
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}

test.describe('on an Android phone', () => {
  test.use({ userAgent: ANDROID });

  test('D-09.99 D-07 Save file downloads the JSON backup and the CSV, and the downloaded backup imports again', async ({ page, context, browser, baseURL }) => {
    await fixClock(context);
    await installShareStub(page, 'share');
    await spyOnLinks(page);
    await recordCsp(page);
    const watch = watchPage(page);
    await seeded(page, baseURL);
    // Version 4 records: growth, an outing and the baby's details.
    for (const rec of [fGrowth(1), fOuting(2)]) await putRaw(page, 'entries', onPhone(rec));
    await putRaw(page, 'sharedSettings', onPhone(fBaby()));
    await claimed(page); // the service worker controls the page: it must not get in the way
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();

    await exportJsonButton(page).click();
    const json = await save(page);
    expect(json.name).toBe(`${STEM}.txt`);
    await expect(main(page).getByText(/Download folder \(My Files or Files\), then check it with Import a backup/)).toBeVisible();
    expect(await lastExportAt(page)).toBe(T);
    const file = JSON.parse(json.bytes.toString('utf8')) as { format: string; exportedAt: number; entries: { id: string }[] };
    expect(file.format).toBe('baby-tracker-export');
    expect(file.exportedAt).toBe(T);
    const stored = (await getAll<{ id: string }>(page, 'entries')).map((e) => e.id).sort();
    expect(file.entries.map((e) => e.id).sort()).toEqual(stored);
    expect(stored).toEqual(expect.arrayContaining([eid(1), eid(2)]));
    const byId = async (p: Page) => withoutLocal((await getAll<{ id: string }>(p, 'entries')).sort((a, b) => a.id.localeCompare(b.id)));
    const babyOn = async (p: Page) => withoutLocal((await getAll<{ key: string }>(p, 'sharedSettings')).filter((s) => s.key === 'baby'));
    const records = await byId(page);
    const baby = await babyOn(page);
    expect(baby).toMatchObject([{ value: BABY }]);

    await exportCsvButton(page).click();
    const csv = await save(page);
    expect(csv.name).toBe(`${STEM}.csv`);
    const text = csv.bytes.toString('utf8');
    expect(text.charCodeAt(0)).toBe(0xfeff);
    for (const id of stored) expect(text).toContain(id);

    expect(await links(page)).toEqual(Array(2).fill({ active: true, blob: true, attached: false, revoked: false }));
    expect(await sharedFiles(page)).toHaveLength(0);
    expect(await cspViolations(page)).toEqual([]);
    expect(watch.errors).toEqual([]);

    // Another phone with nothing on it takes the downloaded file.
    const other = await browser.newContext({ userAgent: ANDROID, timezoneId: 'America/New_York' });
    try {
      await fixClock(other);
      const second = await other.newPage();
      await open(second, baseURL, '#/settings');
      await openImport(second, baseURL);
      await pickFile(second, { name: json.name, mimeType: 'text/plain', buffer: json.bytes });
      await importButton(second).click();
      await expect(main(second).getByText(/^Imported:/)).toBeVisible();
      // Every field of every record, growth and outing details included, and the baby's details.
      expect(await byId(second)).toEqual(records);
      expect(await babyOn(second)).toEqual(baby);
    } finally {
      await other.close();
    }
  });

  test('D-09.101 a download that cannot be started: the line with its code, the panel stays ready, lastExportAt is not set', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await installShareStub(page, 'share');
    await page.addInitScript(() => {
      URL.createObjectURL = () => {
        throw new DOMException('ZZSENTINEL synthetic', 'SecurityError');
      };
    });
    await seeded(page, baseURL);
    await exportJsonButton(page).click();
    await saveFileButton(page).click();
    await expect(main(page).getByText("Couldn't start the download (SecurityError). Nothing was saved.", { exact: true })).toBeVisible();
    await expect(saveFileButton(page)).toBeEnabled();
    expect(await sharedFiles(page)).toHaveLength(0);
    expect(await lastExportAt(page)).toBeUndefined();
  });
});

test.describe('on an iPhone', () => {
  test.use({ userAgent: devices['iPhone 13'].userAgent });

  test('D-09.100 Save file still shares the JSON backup and the CSV, and nothing is downloaded', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await installShareStub(page, 'share');
    await spyOnLinks(page);
    const downloads: string[] = [];
    page.on('download', (d) => downloads.push(d.suggestedFilename()));
    await seeded(page, baseURL);
    for (const [button, name] of [
      [exportJsonButton, `${STEM}.json`],
      [exportCsvButton, `${STEM}.csv`],
    ] as const) {
      await button(page).click();
      await saveFileButton(page).click();
      await expect(main(page).getByText(/^Saved\./)).toBeVisible();
      expect((await sharedFiles(page)).at(-1)!.name).toBe(name);
    }
    expect(await sharedFiles(page)).toHaveLength(2);
    expect(await links(page)).toEqual([]);
    expect(downloads).toEqual([]);
  });
});
