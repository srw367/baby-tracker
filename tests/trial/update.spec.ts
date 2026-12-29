// #193 (N-07, D-07): one test build replaces another through the service worker, as on the phones. Its own server swaps
// between two real builds, so no other spec sees the change. Synthetic data only.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { expect, test } from '@playwright/test';
import { buildApp } from '../support/build-app';
import {
  asFile,
  controlled,
  exportJsonButton,
  installShareStub,
  main,
  ofKind,
  openImport,
  pickFile,
  saveFileButton,
  sharedFiles,
} from '../integration/transfer-support';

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
  root = mkdtempSync(join(tmpdir(), 'bt-update-'));
  await buildApp('trial', join(root, 'first'), '0.0.1-first');
  await buildApp('trial', join(root, 'second'), '0.0.2-second');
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

test('N-07 D-07 D-09.106 a second test build takes over from the first, keeps the entries and imports the backup of the first', async ({ page, context }) => {
  const script = (dir: string) => readdirSync(join(root, dir, 'assets')).find((f) => /^index-.*\.js$/.test(f))!;
  expect(script('second')).not.toBe(script('first'));
  const running = () => page.locator('script[type="module"]').getAttribute('src');

  await installShareStub(page, 'share');
  serving = join(root, 'first');
  await page.goto(url);
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await controlled(page);
  expect(await running()).toContain(script('first'));
  await page.getByRole('button', { name: /diaper/i }).click();
  await expect(page.getByRole('button', { name: 'Wet', exact: true })).toBeVisible();
  await page.waitForTimeout(500); // Home is longer than the screen: a second tap at once, where the first was, is ignored (ADR 0050)
  await page.getByRole('button', { name: 'Wet', exact: true }).click();
  await expect(page.getByText('Wet diaper logged')).toBeVisible();

  await page.getByRole('link', { name: 'Settings' }).click();
  await exportJsonButton(page).click();
  await saveFileButton(page).click();
  await expect.poll(async () => (await sharedFiles(page)).length).toBe(1);
  const backup = (await sharedFiles(page))[0]!;
  expect(backup.name).toMatch(/^TEST-/);

  serving = join(root, 'second');
  await page.evaluate(async () => void (await (await navigator.serviceWorker.ready).update()));
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect.poll(running).toContain(script('second'));
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(page.getByText('TEST · made-up data only')).toBeVisible();
  expect(await ofKind(page, 'diaper')).toHaveLength(1);

  await openImport(page, url);
  await pickFile(page, asFile(backup.text, backup.name));
  await expect(main(page).getByText('Everything in this file is already on this phone.')).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  expect(await running()).toContain(script('second'));
  await expect.poll(() => page.evaluate(async () => (await caches.keys()).length)).toBe(1);
});
