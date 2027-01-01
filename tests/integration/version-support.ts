// Shared helpers for version-check.spec.ts and reopen.spec.ts (#112 part 1, design data-model-and-storage.md 7.4.2, 7.4.3).
// A "newer database" is the app's own database upgraded by hand, from a blank page outside the service worker's scope.
// A connection "closed by the browser" (a page back from the background) is the app's close handler fired by hand.
// SELECTOR ASSUMPTIONS (design 7.4.3 gives the wording and roles): the newer-data screen is the boot error screen; the notice
// is an element with role "status" holding its text and a button named "Reload". Synthetic data only.
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { HOUR, STORE_DB, T, controlled, errorScreen, fixClock, open, seedDiaper } from './second-tab-support';

export const CURRENT = SCHEMA_VERSION * 10;
export const NEWER = (SCHEMA_VERSION + 1) * 10;
export const TITLE = 'This copy of the app is older than your data';
export const KEEP_LINE = /Your entries are stored inside this app, so don['’]t delete it or clear website data\./;
export const NOTICE =
  /Nothing more can be saved until you reload, so trying again won['’]t work\. If you just entered or changed something, write it down, then tap Reload\.\s*What you see here may be out of date\./;

export type Stored = Awaited<ReturnType<typeof snapshot>>;

export const retry = (page: Page) => page.getByRole('button', { name: 'Try again' });

// ---------------------------------------------------------------- outside the app

/** A page of the same origin that the app and its service worker never see. */
export async function blankPage(context: BrowserContext, baseURL: string | undefined, page?: Page) {
  const p = page ?? (await context.newPage());
  await context.route('**/__blank.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>blank</title>' }));
  await p.goto(new URL('/__blank.html', baseURL).href);
  return p;
}

/** Native version, stores, indexes and records, read raw. */
export const snapshot = (page: Page) =>
  page.evaluate(
    (name) =>
      new Promise<{ version: number; stores: Record<string, { indexes: string[]; rows: unknown[] }> }>((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const db = req.result;
          const stores: Record<string, { indexes: string[]; rows: unknown[] }> = {};
          const all = Array.from(db.objectStoreNames).sort();
          const tx = db.transaction(all, 'readonly');
          for (const s of all) {
            const store = tx.objectStore(s);
            const entry = { indexes: Array.from(store.indexNames).sort(), rows: [] as unknown[] };
            stores[s] = entry;
            store.getAll().onsuccess = (e) => (entry.rows = (e.target as IDBRequest<unknown[]>).result);
          }
          tx.oncomplete = () => {
            const version = db.version;
            db.close();
            resolve({ version, stores });
          };
        };
      }),
    STORE_DB,
  );

export type Drop = 'places' | 'dirtyIndex';

/** Upgrades to the next schema version as a newer app would, optionally leaving out what it removed. */
export const makeNewer = (page: Page, o: { drop?: Drop } = {}) =>
  page.evaluate(
    ([name, version, drop]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(name, version);
        req.onerror = () => reject(new Error('upgrade failed'));
        req.onupgradeneeded = () => {
          if (drop === 'places') req.result.deleteObjectStore('places');
          if (drop === 'dirtyIndex') req.transaction!.objectStore('entries').deleteIndex('dirty');
        };
        req.onsuccess = () => {
          req.result.close();
          resolve();
        };
      }),
    [STORE_DB, NEWER, o.drop ?? ''] as [string, number, string],
  );

/**
 * In the running app: the browser closes the app's connection. With `newer`, the database becomes newer before the app can
 * reopen it: the upgrade is requested in the same task, so it is ahead of any reopen.
 */
export async function closedByBrowser(page: Page, o: { newer?: boolean; drop?: Drop } = {}) {
  await page.evaluate(
    ([name, version, drop]) =>
      new Promise<void>((resolve, reject) => {
        const w = window as unknown as { __conns: IDBDatabase[] };
        const apps = w.__conns.filter((c) => c.onclose);
        if (apps.length !== 1) return reject(new Error(`expected the app's one connection, found ${apps.length}`));
        apps[0]!.close();
        apps[0]!.dispatchEvent(new Event('close'));
        if (!version) return resolve();
        const req = indexedDB.open(name, version);
        req.onerror = () => reject(new Error('upgrade failed'));
        req.onupgradeneeded = () => {
          if (drop === 'places') req.result.deleteObjectStore('places');
          if (drop === 'dirtyIndex') req.transaction!.objectStore('entries').deleteIndex('dirty');
        };
        req.onsuccess = () => {
          req.result.close();
          resolve();
        };
      }),
    [STORE_DB, o.newer || o.drop ? NEWER : 0, o.drop ?? ''] as [string, number, string],
  );
}

// ---------------------------------------------------------------- watching the app

/**
 * Before page scripts: records the app's opens, connections and transactions, and counts the app's document loads. Also runs
 * `__afterPlaceWrite`, when a test sets it, once the next write of a place (not of an entry) has committed. It has to be here:
 * Dexie binds a connection's `transaction` method when it opens it, so a later patch of the prototype is never called.
 */
export async function watchStorage(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __opens: (number | null)[]; __conns: IDBDatabase[]; __tx: string[] };
    w.__opens = [];
    w.__conns = [];
    w.__tx = [];
    if (location.pathname.startsWith('/baby-tracker/')) sessionStorage.setItem('loads', String(Number(sessionStorage.getItem('loads') ?? 0) + 1));
    const realOpen = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (this: IDBFactory, name: string, version?: number) {
      w.__opens.push(version ?? null);
      const req = version === undefined ? realOpen.call(this, name) : realOpen.call(this, name, version);
      req.addEventListener('success', () => w.__conns.push(req.result));
      return req;
    };
    const realTx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<IDBDatabase['transaction']>) {
      w.__tx.push(args[1] ?? 'readonly');
      const tx = realTx.apply(this, args);
      const after = (window as unknown as { __afterPlaceWrite?: (db: IDBDatabase) => void }).__afterPlaceWrite;
      if (after && args[1] === 'readwrite' && tx.objectStoreNames.contains('places') && !tx.objectStoreNames.contains('entries')) {
        delete (window as unknown as { __afterPlaceWrite?: unknown }).__afterPlaceWrite;
        tx.addEventListener('complete', () => after(this));
      }
      return tx;
    };
  });
}
export const opens = (page: Page) => page.evaluate(() => (window as unknown as { __opens: (number | null)[] }).__opens);
export const transactions = (page: Page) => page.evaluate(() => (window as unknown as { __tx: string[] }).__tx);
export const loads = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem('loads') ?? 0));

/** `loads` for a poll across a reload the test asked for: undefined (not yet) while the navigation takes the page. */
export const loadsSoon = (page: Page) =>
  loads(page).catch((e: unknown) => {
    if (String(e).includes('Execution context was destroyed')) return undefined;
    throw e;
  });

export async function expectNewerScreen(page: Page) {
  await expect(errorScreen(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(errorScreen(page)).toContainText('db-too-new');
  await expect(errorScreen(page)).toContainText(KEEP_LINE);
  await expect(errorScreen(page)).toContainText('connect to the internet and tap Try again');
  await expect(retry(page)).toBeVisible();
  expect((await retry(page).boundingBox())!.height).toBeGreaterThanOrEqual(60);
  await expect(page.getByRole('button'), 'nothing here can delete or change data').toHaveCount(1);
}

/** The app has been opened once, holds one diaper and is running. */
export async function withData(page: Page, context: BrowserContext, baseURL: string | undefined, hash = '') {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { start: T - HOUR });
  if (hash) await open(page, baseURL, hash);
}

// ---------------------------------------------------------------- the notice after a failed reopen

export const stopped = (page: Page) => page.getByRole('status').filter({ hasText: 'Nothing more can be saved until you reload' });
export const reloadButton = (page: Page) => stopped(page).getByRole('button', { name: 'Reload', exact: true });

/**
 * The app is open on `hash` with one diaper, and its storage is watched from this document on. `underWorker`: this document
 * is under the service worker; its reload comes before the watching, so `loads` still counts from here.
 */
export async function running(page: Page, context: BrowserContext, baseURL: string | undefined, hash = '', { underWorker = false } = {}) {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { start: T - HOUR });
  if (underWorker) await controlled(page);
  await watchStorage(page);
  await blankPage(context, baseURL, page);
  await open(page, baseURL, hash);
  await expect.poll(() => loads(page)).toBe(1);
  if (underWorker) expect(await page.evaluate(() => !!navigator.serviceWorker.controller), 'page must be controlled').toBe(true);
}

export async function expectNotice(page: Page) {
  await expect(stopped(page)).toBeVisible();
  await expect(stopped(page)).toContainText(NOTICE);
  await expect(stopped(page)).toContainText(KEEP_LINE);
  await expect(reloadButton(page)).toBeVisible();
  expect((await reloadButton(page).boundingBox())!.height).toBeGreaterThanOrEqual(60);
}

/** The screen and its notice stay: 10 s of the app's timers later nothing has reloaded and nothing stored has changed. */
export async function expectStopped(page: Page, url: string, before: Stored, seen: () => Promise<Stored> = () => snapshot(page)) {
  await expectNotice(page);
  await page.clock.runFor(10_000);
  await page.waitForTimeout(500); // real time, for a reload that was already under way
  await expectNotice(page);
  expect(await loads(page), 'no reload').toBe(1);
  await expect(errorScreen(page)).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(await seen()).toEqual(before);
}

/** The tap, then exactly one reload, to the newer-data screen, with the newer database as it was. */
export async function reloadToNewer(page: Page, before: Stored, tap: () => Promise<void> = () => reloadButton(page).click()) {
  await tap();
  await expectNewerScreen(page);
  await page.waitForTimeout(1_000);
  expect(await loads(page), 'exactly one reload').toBe(2);
  await expect(stopped(page)).toHaveCount(0);
  expect(await snapshot(page)).toEqual(before);
}
