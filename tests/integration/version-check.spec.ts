// #112 part 1 / #42 (design data-model-and-storage.md 7.4.2, 7.4.3, 7.4.6; ADR 0049): the stored version is read before the
// app opens the database and checked again on every open. WebKit, iPhone profile, synthetic data only.
// A "newer database" is the app's own database upgraded by hand, from a blank page outside the service worker's scope.
// A connection "closed by the browser" (a page back from the background) is the app's close handler fired by hand.
// SELECTOR ASSUMPTIONS (design 7.4.3 gives the wording): the newer-data screen is the boot error screen; the "Not saved"
// notice is a toast with role "status".
import { devices, expect, type BrowserContext, type Page } from '@playwright/test';
import {
  ALL_STORES,
  HOUR,
  ID_SLEEP,
  STORE_DB,
  T,
  btn,
  commentBox,
  dumpAll,
  errorScreen,
  fixClock,
  hold,
  main,
  navLink,
  open,
  openComment,
  ready,
  seedDiaper,
  seedSleep,
  stopBtn,
  test,
  toastWith,
  upgraded,
  v2Records,
  type Records,
} from './second-tab-support';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const CURRENT = SCHEMA_VERSION * 10;
const NEWER = (SCHEMA_VERSION + 1) * 10;
const TITLE = 'This copy of the app is older than your data';
const KEEP_LINE = /Your entries are stored inside this app, so don['’]t delete it or clear website data\./;
const NOT_SAVED = 'Not saved: this copy of the app is older than your data. Note the entry, then close the app and open it again.';
const COMMENT = 'synthetic comment';

const retry = (page: Page) => page.getByRole('button', { name: 'Try again' });

// ---------------------------------------------------------------- outside the app

/** A page of the same origin that the app and its service worker never see. */
async function blankPage(context: BrowserContext, baseURL: string | undefined, page?: Page) {
  const p = page ?? (await context.newPage());
  await context.route('**/__blank.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>blank</title>' }));
  await p.goto(new URL('/__blank.html', baseURL).href);
  return p;
}

/** Native version, stores, indexes and records, read raw. */
const snapshot = (page: Page) =>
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

/** Upgrades to the next schema version as a newer app would, optionally dropping the places store. */
const makeNewer = (page: Page, o: { dropPlaces?: boolean } = {}) =>
  page.evaluate(
    ([name, version, dropPlaces]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(name, version);
        req.onerror = () => reject(new Error('upgrade failed'));
        req.onupgradeneeded = () => {
          if (dropPlaces) req.result.deleteObjectStore('places');
        };
        req.onsuccess = () => {
          req.result.close();
          resolve();
        };
      }),
    [STORE_DB, NEWER, !!o.dropPlaces] as [string, number, boolean],
  );

/**
 * In the running app: the browser closes the app's connection and, before the app can reopen it, the database becomes
 * newer. The upgrade is requested in the same task, so it is ahead of any reopen.
 */
async function closedThenNewer(page: Page) {
  await page.evaluate(
    ([name, version]) =>
      new Promise<void>((resolve, reject) => {
        const w = window as unknown as { __conns: IDBDatabase[] };
        const apps = w.__conns.filter((c) => c.onclose);
        if (apps.length !== 1) return reject(new Error(`expected the app's one connection, found ${apps.length}`));
        apps[0]!.close();
        apps[0]!.dispatchEvent(new Event('close'));
        const req = indexedDB.open(name, version);
        req.onerror = () => reject(new Error('upgrade failed'));
        req.onsuccess = () => {
          req.result.close();
          resolve();
        };
      }),
    [STORE_DB, NEWER] as [string, number],
  );
}

// ---------------------------------------------------------------- watching the app

/** Before page scripts: records the app's opens, connections and transactions, and counts the app's document loads. */
async function watchStorage(page: Page) {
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
      return realTx.apply(this, args);
    };
  });
}
const opens = (page: Page) => page.evaluate(() => (window as unknown as { __opens: (number | null)[] }).__opens);
const transactions = (page: Page) => page.evaluate(() => (window as unknown as { __tx: string[] }).__tx);
const loads = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem('loads') ?? 0));

async function expectNewerScreen(page: Page) {
  await expect(errorScreen(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(errorScreen(page)).toContainText('db-too-new');
  await expect(errorScreen(page)).toContainText(KEEP_LINE);
  await expect(retry(page)).toBeVisible();
  expect((await retry(page).boundingBox())!.height).toBeGreaterThanOrEqual(60);
  await expect(page.getByRole('button'), 'nothing here can delete or change data').toHaveCount(1);
}

/** The app has been opened once, holds one diaper and is running. */
async function withData(page: Page, context: BrowserContext, baseURL: string | undefined, hash = '') {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { start: T - HOUR });
  if (hash) await open(page, baseURL, hash);
}

// ---------------------------------------------------------------- at boot

test('N-07.15 the same version: the app first reads the version without one, then opens; the records are unchanged', async ({ page, context, baseURL }) => {
  await withData(page, context, baseURL);
  const before = await dumpAll(page);
  await watchStorage(page);
  await page.reload();
  await expect(ready(page)).toBeVisible();

  expect((await opens(page)).slice(0, 2)).toEqual([null, CURRENT]);
  expect(await dumpAll(page)).toEqual(before);
});

for (const dropPlaces of [false, true]) {
  const what = dropPlaces ? 'without the places store' : 'with the same stores';
  test(`N-07.14 N-07.39 a newer database ${what}: the newer-data screen with the keep line, one read-only look, nothing changed`, async ({ page, context, baseURL }) => {
    await withData(page, context, baseURL);
    await blankPage(context, baseURL, page);
    await makeNewer(page, { dropPlaces });
    const before = await snapshot(page);
    await watchStorage(page);

    await page.goto(baseURL!);
    await expectNewerScreen(page);
    expect(await opens(page), 'one open, without a version').toEqual([null]);
    expect(await transactions(page), 'no transaction is started').toEqual([]);
    expect(await snapshot(page)).toEqual(before);

    await retry(page).click();
    await expect.poll(() => loads(page)).toBe(2);
    await expectNewerScreen(page);
    expect(await snapshot(page)).toEqual(before);
  });
}

test('N-07.14 a newer database that another tab holds in a write transaction: the newer-data screen at once, nothing changed', async ({ page, holder, context, baseURL }) => {
  await withData(page, context, baseURL);
  await blankPage(context, baseURL, page);
  await makeNewer(page);
  const before = await snapshot(page);
  await blankPage(context, baseURL, holder);
  const other = await hold(holder, ALL_STORES, 'readwrite');
  await watchStorage(page);

  await page.goto(baseURL!);
  await expectNewerScreen(page);
  expect(await opens(page)).toEqual([null]);

  await other.release();
  expect(await snapshot(holder)).toEqual(before);
});

test('N-07.33 a version read that fails: the app opens as before', async ({ page, context, baseURL }) => {
  await withData(page, context, baseURL);
  const before = await dumpAll(page);
  await page.addInitScript((name) => {
    const w = window as unknown as { __failed: number };
    w.__failed = 0;
    const real = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (this: IDBFactory, n: string, version?: number) {
      if (n === name && version === undefined && w.__failed === 0) {
        w.__failed = 1;
        throw new DOMException('synthetic', 'UnknownError');
      }
      return version === undefined ? real.call(this, n) : real.call(this, n, version);
    };
  }, STORE_DB);

  await page.reload();
  await expect(ready(page)).toBeVisible();

  expect(await page.evaluate(() => (window as unknown as { __failed: number }).__failed), 'the app tried to read the version').toBe(1);
  expect(await dumpAll(page)).toEqual(before);
});

test('N-07.33 a version read that never answers: the timeout screen db-timeout (open) with Try again, nothing changed', async ({ page, context, baseURL }) => {
  await withData(page, context, baseURL);
  const other = await blankPage(context, baseURL);
  const before = await snapshot(other);
  await page.addInitScript((name) => {
    const real = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (this: IDBFactory, n: string, version?: number) {
      if (n === name && version === undefined) return new EventTarget() as unknown as IDBOpenDBRequest;
      return version === undefined ? real.call(this, n) : real.call(this, n, version);
    };
  }, STORE_DB);

  await page.reload();

  await expect(errorScreen(page)).toBeVisible({ timeout: 15_000 });
  await expect(errorScreen(page)).toContainText('db-timeout (open)');
  await expect(retry(page)).toBeVisible();
  expect(await snapshot(other)).toEqual(before);
});

// ---------------------------------------------------------------- offline

async function controlled(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

test('N-07.14 N-04 offline: a newer database gives the same screen from the cache, and nothing changes', async ({ page, context, baseURL }) => {
  await withData(page, context, baseURL);
  await controlled(page);
  await blankPage(context, baseURL, page);
  await makeNewer(page);
  const before = await snapshot(page);
  await watchStorage(page);
  await context.setOffline(true);

  await page.goto(baseURL!);
  await expectNewerScreen(page);
  expect(await opens(page)).toEqual([null]);
  expect(await snapshot(page)).toEqual(before);
});

test('N-07.15 N-04 offline: an older (v2) database is read, upgraded and shown with every record', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await controlled(page);
  await blankPage(context, baseURL, page);
  const records = v2Records();
  await page.evaluate(
    ([name, data]) =>
      new Promise<void>((resolve, reject) => {
        const gone = indexedDB.deleteDatabase(name);
        gone.onerror = () => reject(new Error('delete failed'));
        gone.onsuccess = () => {
          const req = indexedDB.open(name, 20);
          req.onerror = () => reject(new Error('open failed'));
          req.onupgradeneeded = () => {
            const db = req.result;
            const entries = db.createObjectStore('entries', { keyPath: 'id' });
            entries.createIndex('start', 'start');
            entries.createIndex('[kind+start]', ['kind', 'start']);
            entries.createIndex('running', 'running');
            entries.createIndex('dirty', 'dirty');
            db.createObjectStore('places', { keyPath: 'id' }).createIndex('dirty', 'dirty');
            db.createObjectStore('sharedSettings', { keyPath: 'key' }).createIndex('dirty', 'dirty');
            db.createObjectStore('deviceMeta', { keyPath: 'key' });
            for (const [store, rows] of Object.entries(data)) for (const row of rows) req.transaction!.objectStore(store).put(row);
          };
          req.onsuccess = () => {
            req.result.close();
            resolve();
          };
        };
      }),
    [STORE_DB, records] as [string, Records],
  );
  await watchStorage(page);
  await context.setOffline(true);

  await page.goto(baseURL!);
  await expect(ready(page)).toBeVisible();

  expect((await opens(page)).slice(0, 2)).toEqual([null, CURRENT]);
  expect(await dumpAll(page)).toEqual(upgraded(records));
});

// ---------------------------------------------------------------- the database becomes newer while the app is open

/** Opens the app on `hash` with the storage watched from this document on. */
async function running(page: Page, context: BrowserContext, baseURL: string | undefined, hash = '') {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { start: T - HOUR });
  await watchStorage(page);
  await blankPage(context, baseURL, page);
  await open(page, baseURL, hash);
  await expect.poll(() => loads(page)).toBe(1);
}

/** The screen stays, the notice shows, nothing reloads and the newer database is as it was. */
async function expectKept(page: Page, url: string, before: Awaited<ReturnType<typeof snapshot>>) {
  await expect(toastWith(page, NOT_SAVED)).toBeVisible();
  await page.waitForTimeout(1_000); // a reload would be under way by now
  expect(await loads(page), 'no reload').toBe(1);
  await expect(errorScreen(page)).toHaveCount(0);
  expect(page.url()).toBe(url);
  expect(await snapshot(page)).toEqual(before);
}

test('N-07.38 closed by the browser and now newer, nothing typed: the app reloads once to the newer-data screen', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL);
  await closedThenNewer(page);
  const before = await snapshot(page);

  await navLink(page, 'Timeline').click();

  await expectNewerScreen(page);
  await page.waitForTimeout(1_000);
  expect(await loads(page), 'exactly one reload').toBe(2);
  expect(await snapshot(page)).toEqual(before);
});

test('N-07.38 back from the background and offline: the reopen is refused and the app reloads once to the newer-data screen', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL);
  await controlled(page);
  await context.setOffline(true);
  const visibility = (state: 'hidden' | 'visible') =>
    page.evaluate((s) => {
      Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await visibility('hidden');
  await closedThenNewer(page);
  const before = await snapshot(page);
  await visibility('visible');

  // Coming back may read the database by itself and reload before this tap; then there is nothing left to tap.
  await navLink(page, 'Timeline')
    .click({ timeout: 3_000 })
    .catch(() => {});

  await expectNewerScreen(page);
  await page.waitForTimeout(1_000);
  expect(await loads(page)).toBe(2);
  expect(await snapshot(page)).toEqual(before);
});

test('N-07.38 typed input, then Save: the form and its comment stay, "Not saved" shows, a second Save stores nothing either', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/log/diaper');
  await (await openComment(page)).fill(COMMENT);
  const url = page.url();
  await closedThenNewer(page);
  const before = await snapshot(page);

  await btn(page, 'Wet').click();

  await expectKept(page, url, before);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  await btn(page, 'Wet').click();
  await page.waitForTimeout(500);
  expect(await loads(page)).toBe(1);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  expect(await snapshot(page)).toEqual(before);
});

test('N-07.38 typed input and the reopen comes from a read, not a save: the form stays with what was typed, "Not saved" shows', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/log/medicine');
  await (await openComment(page)).fill(COMMENT);
  const url = page.url();
  await closedThenNewer(page);
  const before = await snapshot(page);

  await btn(page, 'Link a temperature').click();

  await expectKept(page, url, before);
  await expect(commentBox(page)).toHaveValue(COMMENT);
});

test('N-07.38 a save that fails on the reopen with nothing typed (diaper): no reload, "Not saved", nothing stored', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/log/diaper');
  await expect(btn(page, 'Wet')).toBeVisible();
  const url = page.url();
  await closedThenNewer(page);
  const before = await snapshot(page);

  await btn(page, 'Wet').click();

  await expectKept(page, url, before);
});

test('N-07.38 stopping a running sleep that cannot be saved: the screen stays, "Not saved", the timer is still running in the data', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { start: T - HOUR, type: 'nap' });
  await watchStorage(page);
  await blankPage(context, baseURL, page);
  await open(page, baseURL, `#/log/sleep/${ID_SLEEP}`);
  await expect(stopBtn(page)).toBeVisible();
  const url = page.url();
  await closedThenNewer(page);
  const before = await snapshot(page);

  await stopBtn(page).click();

  await expectKept(page, url, before);
  await expect(main(page)).toBeVisible();
  expect(before.stores.entries!.rows).toContainEqual(expect.objectContaining({ id: ID_SLEEP, running: 1, end: null }));
});
