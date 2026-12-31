// #325, design pwa-shell.md 14.5: a file missing from the worker's cache is put back, only as its own version's.
// Each test serves the built app itself (dist/, port of the system's choosing), so that it can change or hold what the
// server answers: a browser test can't reach the worker's requests in WebKit otherwise. Made-up data only.
import { readFileSync, readdirSync } from 'node:fs';
import { createServer, type Server, type ServerResponse } from 'node:http';
import { extname, join, relative } from 'node:path';
import { expect, test as base, type Page } from '@playwright/test';
import { claimed, controlled } from './support';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

const FILES = readdirSync('dist', { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => relative('dist', join(f.parentPath, f.name)).replaceAll('\\', '/'));
const PRECACHED = FILES.filter((f) => f !== 'sw.js').sort();
const SCRIPT = PRECACHED.find((f) => f.startsWith('assets/') && f.endsWith('.js'))!;

interface Site {
  url: string;
  /** Answered instead of the built file, by path under the app. */
  other: Map<string, string>;
  /** The next request for this path is not answered until the returned function is called. */
  holdOnce(path: string): { asked: Promise<void>; release(): void };
}

const test = base.extend<{ site: Site }>({
  site: async ({}, use) => {
    const other = new Map<string, string>();
    const holds = new Map<string, (res: ServerResponse, send: () => void) => void>();
    const server: Server = createServer((req, res) => {
      const path = new URL(req.url!, 'http://x').pathname.replace(/^\/baby-tracker\//, '') || 'index.html';
      const send = () => {
        const body = other.get(path) ?? (FILES.includes(path) ? readFileSync(join('dist', path)) : undefined);
        res.writeHead(body === undefined ? 404 : 200, { 'content-type': TYPES[extname(path)] ?? 'text/plain', 'cache-control': 'no-store' });
        res.end(body ?? 'not found');
      };
      const hold = holds.get(path);
      if (!hold) return send();
      holds.delete(path);
      hold(res, send);
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    await use({
      url: `http://127.0.0.1:${(server.address() as { port: number }).port}/baby-tracker/`,
      other,
      holdOnce(path) {
        let release = () => {};
        const asked = new Promise<void>((done) => void holds.set(path, (_res, send) => ((release = send), done())));
        return { asked, release: () => release() };
      },
    });
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  },
});

const ready = (page: Page) => expect(page.locator('#app[data-state="ready"]')).toBeVisible();

async function install(page: Page, site: Site) {
  await page.goto(site.url);
  await claimed(page);
  await controlled(page);
}

/** Path under the app -> body text, of every cache of the app, by cache name. */
const cacheNames = (page: Page) => page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('baby-tracker-shell-')));
const cachedPaths = (page: Page) =>
  page.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys())
      for (const r of await (await caches.open(name)).keys()) out.push(new URL(r.url).pathname.replace('/baby-tracker/', ''));
    return out.sort();
  });
const cachedText = (page: Page, path: string) =>
  page.evaluate(async (p) => {
    const hit = await caches.match(new URL(p, new URL('./', location.href)).href);
    return hit ? await hit.text() : null;
  }, path);
const remove = async (page: Page, path: string) => {
  const gone = await page.evaluate(async (p) => {
    const name = (await caches.keys()).find((k) => k.startsWith('baby-tracker-shell-'))!;
    return (await caches.open(name)).delete(new URL(p, new URL('./', location.href)).href);
  }, path);
  expect(gone, `${path} was cached`).toBe(true);
};
const fileText = (path: string) => readFileSync(join('dist', path), 'utf8');

test('N-04.26 the script deleted from the cache: the app opens, the file is back, and then it opens offline', async ({ page, context, site }) => {
  await install(page, site);
  await remove(page, SCRIPT);
  await page.reload();
  await ready(page);
  await expect.poll(() => cachedText(page, SCRIPT), { message: 'the script is put back' }).toBe(fileText(SCRIPT));
  expect(await cachedPaths(page)).toEqual(PRECACHED);
  await context.setOffline(true);
  await page.reload();
  await ready(page);
});

test('N-04.27 index.html deleted: another version’s page opens and is not stored; this version’s is put back; an api/ reply never is', async ({ page, site }) => {
  await install(page, site);
  await remove(page, 'index.html');

  site.other.set('index.html', fileText('index.html').replace('</body>', '<!-- another version --></body>'));
  await page.reload();
  await ready(page);
  await page.waitForTimeout(1000); // long enough for a put that should not happen
  expect(await cachedText(page, 'index.html')).toBeNull();

  site.other.delete('index.html');
  await page.reload();
  await ready(page);
  await expect.poll(() => cachedText(page, 'index.html'), { message: 'the page is put back' }).toBe(fileText('index.html'));

  // A navigation to api/ is routed as the shell, so its reply does reach the repair: the hash has to stop it.
  await remove(page, 'index.html');
  site.other.set('api/made-up', 'made-up api reply');
  await page.goto(site.url + 'api/made-up');
  await expect(page.locator('body')).toContainText('made-up api reply');
  await page.waitForTimeout(1000);
  expect(await cachedText(page, 'index.html')).toBeNull();
  expect(await cachedPaths(page)).toEqual(PRECACHED.filter((p) => p !== 'index.html'));
});

test('N-04.28 a repair still running while a new version is applied: only the new version’s cache is left, with exactly its files', async ({ page, site }) => {
  await install(page, site);
  const [old] = await cacheNames(page);
  const version = old!.replace('baby-tracker-shell-', '');
  await remove(page, SCRIPT);

  const held = site.holdOnce(SCRIPT);
  // The CSP lets the page fetch() nothing, so ask for the script as a picture: the worker treats it the same.
  await page.evaluate((p) => void (new Image().src = p), SCRIPT);
  await held.asked;

  // The same files under another version: another sw.js, so another cache name. The held file is listed with a query:
  // the browser would otherwise make the new worker's download of it wait for the held one.
  const sw = fileText('sw.js');
  expect(sw, 'the version is in sw.js').toContain(version);
  expect(sw, 'the script is listed in sw.js').toContain(SCRIPT);
  site.other.set('sw.js', sw.replaceAll(version, 'ffffffffffffffff').replaceAll(SCRIPT, `${SCRIPT}?next`));
  await page.evaluate(async () => {
    const reg = (await navigator.serviceWorker.getRegistration())!;
    await reg.update();
    while (!reg.waiting) await new Promise((r) => setTimeout(r, 50));
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
  });
  await page.waitForTimeout(500);
  held.release();

  const next = 'baby-tracker-shell-ffffffffffffffff';
  await expect.poll(() => cacheNames(page), { timeout: 20_000 }).toEqual([next]);
  await page.waitForTimeout(1000); // a late put into the old cache would bring it back by now
  expect(await cacheNames(page)).toEqual([next]);
  expect(await cachedPaths(page)).toEqual(PRECACHED);
});
