// #275 (D-07, P-01, N-07): the old copy on screen, and an installed release that updates to it. Synthetic data only.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { goToReady, open } from '../integration/support';
import {
  claimed,
  controlled,
  exportJsonButton,
  installShareStub,
  main,
  ofKind,
  openImport,
  pickFile,
  asFile,
  saveFileButton,
  sharedFiles,
} from '../integration/transfer-support';
import { buildApp } from '../support/build-app';
import { expectTopLineClear } from '../support/top-line';

const TEXT = 'Old copy · use the new app';
const line = (page: Page) => page.getByText(TEXT, { exact: true });
const ready = (page: Page) => expect(page.locator('#app[data-state="ready"]')).toBeVisible();

async function logWet(page: Page) {
  await page.getByRole('button', { name: /diaper/i }).click();
  await expect(page.getByRole('button', { name: 'Wet', exact: true })).toBeVisible();
  await page.waitForTimeout(500); // a second tap at once, where the first was, is ignored (ADR 0050)
  await page.getByRole('button', { name: 'Wet', exact: true }).click();
  await expect(page.getByText('Wet diaper logged')).toBeVisible();
}

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
]) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test(`D-07 N-07 #275 the line is at the top of Home, a log form, Timeline and Settings and covers no control (${size.width})`, async ({ page, baseURL }) => {
      await open(page, baseURL);
      await expectTopLineClear(page, line(page), 'home with no entries');
      for (const hash of ['#/log/diaper', '#/log/feed', '#/timeline', '#/settings']) {
        await goToReady(page, hash);
        await expectTopLineClear(page, line(page), hash);
      }
    });

    test(`D-07 #275 an entry can be logged and is still there after a reload (${size.width})`, async ({ page, baseURL }) => {
      await open(page, baseURL);
      await logWet(page);
      const before = await ofKind(page, 'diaper');
      expect(before).toHaveLength(1);
      await page.reload();
      await ready(page);
      await expect(line(page)).toBeVisible();
      expect(await ofKind(page, 'diaper')).toEqual(before);
    });
  });
}

test('D-07 #275 the old copy works offline, line included', async ({ page, context, baseURL }) => {
  await page.goto(baseURL!);
  await claimed(page);
  await context.setOffline(true);
  await page.reload();
  await ready(page);
  await expect(line(page)).toBeVisible();
});

test.describe('an installed release updates to the old copy', () => {
  const TYPES: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.webmanifest': 'application/manifest+json',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
  };
  let root: string;
  let serving: string;
  let server: Server;
  let url: string;

  test.beforeAll(async () => {
    test.setTimeout(120_000);
    root = mkdtempSync(join(tmpdir(), 'bt-old-update-'));
    // The same source and version, as on main: only the old copy's own change must be enough to update.
    await buildApp('release', join(root, 'release'));
    await buildApp('old', join(root, 'old'));
    server = createServer((req, res) => {
      const path = new URL(req.url!, 'http://x').pathname.replace(/^\/baby-tracker\//, '') || 'index.html';
      try {
        const body = readFileSync(join(serving, normalize(join('/', path))));
        res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache' });
        res.end(body);
      } catch {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((r) => server.listen(0, 'localhost', r));
    url = `http://localhost:${(server.address() as AddressInfo).port}/baby-tracker/`;
  });
  test.afterAll(async () => {
    server?.closeAllConnections();
    await new Promise((r) => server?.close(r));
    rmSync(root, { recursive: true, force: true });
  });

  async function exportBackup(page: Page, count: number) {
    await page.getByRole('link', { name: 'Settings' }).click();
    await exportJsonButton(page).click();
    await saveFileButton(page).click();
    await expect.poll(async () => (await sharedFiles(page)).length).toBe(count);
    return (await sharedFiles(page)).at(-1)!;
  }

  test('D-07 N-07 #275 the update shows the line, keeps the entry and still exports it', async ({ page, context }) => {
    await installShareStub(page, 'share');
    serving = join(root, 'release');
    await page.goto(url);
    await ready(page);
    await controlled(page);
    await expect(line(page)).toHaveCount(0);
    await logWet(page);
    const before = await ofKind(page, 'diaper');
    expect(before).toHaveLength(1);
    const first = await exportBackup(page, 1);

    serving = join(root, 'old');
    await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()));
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(line(page)).toBeVisible();
    await ready(page);
    expect(await ofKind(page, 'diaper')).toEqual(before);

    // The share stub starts empty again after the reload.
    const second = await exportBackup(page, 1);
    const name = /^baby-tracker-\d{4}-\d{2}-\d{2}-\d{4}\.json$/;
    expect(first.name).toMatch(name);
    expect(second.name).toMatch(name);
    expect(second.text).toContain((before[0] as { id: string }).id);
    await openImport(page, url);
    await pickFile(page, asFile(second.text, second.name));
    await expect(main(page).getByText('Everything in this file is already on this phone.')).toBeVisible();

    await context.setOffline(true);
    await page.reload();
    await ready(page);
    await expect(line(page)).toBeVisible();
    expect(await ofKind(page, 'diaper')).toEqual(before);
    await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(1);
  });
});
