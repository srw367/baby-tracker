// #112 part 1 / #42 (design data-model-and-storage.md 7.4.2, 7.4.3, 7.4.6; ADR 0049): the stored version is read before the
// app opens the database, and a newer database is never altered. WebKit, iPhone profile, synthetic data only.
// The database changing while the app is open is in reopen.spec.ts.
import { devices, expect, type Page } from '@playwright/test';
import { ALL_STORES, STORE_DB, dumpAll, errorScreen, fixClock, hold, open, ready, test, upgraded, v2Records, type Records } from './second-tab-support';
import {
  CURRENT,
  NEWER,
  blankPage,
  expectNewerScreen,
  loads,
  makeNewer,
  opens,
  retry,
  snapshot,
  transactions,
  watchStorage,
  withData,
} from './version-support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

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

for (const drop of [undefined, 'places'] as const) {
  const what = drop ? 'without the places store' : 'with the same stores';
  test(`N-07.14 N-07.39 a newer database ${what}: the newer-data screen with the keep line, one read-only look, nothing changed`, async ({ page, context, baseURL }) => {
    await withData(page, context, baseURL);
    await blankPage(context, baseURL, page);
    await makeNewer(page, { drop });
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

// ---------------------------------------------------------------- the version rises between the read and the open

test('N-07.41 the database becomes newer, without the places store, between the version read and the open: nothing in it changes', async ({ page, context, baseURL }) => {
  await withData(page, context, baseURL);
  const other = await blankPage(context, baseURL);
  const seeded = await snapshot(other);
  await watchStorage(page);
  await page.addInitScript(
    ([name, current, newer]) => {
      const real = IDBFactory.prototype.open;
      let done = false;
      IDBFactory.prototype.open = function (this: IDBFactory, n: string, version?: number) {
        if (n === name && version === current && !done) {
          done = true;
          const up = real.call(this, n, newer as number);
          up.onupgradeneeded = () => up.result.deleteObjectStore('places');
          up.onsuccess = () => up.result.close();
        }
        return version === undefined ? real.call(this, n) : real.call(this, n, version);
      };
    },
    [STORE_DB, CURRENT, NEWER] as [string, number, number],
  );

  await page.reload();

  await expectNewerScreen(page);
  const { places: _gone, ...kept } = seeded.stores;
  expect(await snapshot(other)).toEqual({ version: NEWER, stores: kept });
});

test('N-07.41 control: a current database that lacks an index is still patched (30 to 31) and the app opens with its records', async ({ page, context, baseURL }) => {
  await withData(page, context, baseURL);
  await blankPage(context, baseURL, page);
  await page.evaluate(
    ([name, version]) =>
      new Promise<void>((resolve, reject) => {
        // Same major version, one index short: what Dexie's own schema patch repairs.
        const gone = indexedDB.open(name);
        gone.onsuccess = () => {
          const db = gone.result;
          const names = Array.from(db.objectStoreNames);
          const tx = db.transaction(names, 'readonly');
          const data: Record<string, unknown[]> = {};
          for (const s of names) tx.objectStore(s).getAll().onsuccess = (e) => (data[s] = (e.target as IDBRequest<unknown[]>).result);
          tx.oncomplete = () => {
            db.close();
            const del = indexedDB.deleteDatabase(name);
            del.onsuccess = () => {
              const req = indexedDB.open(name, version);
              req.onerror = () => reject(new Error('open failed'));
              req.onupgradeneeded = () => {
                const made = req.result;
                const entries = made.createObjectStore('entries', { keyPath: 'id' });
                entries.createIndex('start', 'start');
                entries.createIndex('[kind+start]', ['kind', 'start']);
                entries.createIndex('dirty', 'dirty');
                made.createObjectStore('places', { keyPath: 'id' }).createIndex('dirty', 'dirty');
                made.createObjectStore('sharedSettings', { keyPath: 'key' }).createIndex('dirty', 'dirty');
                made.createObjectStore('deviceMeta', { keyPath: 'key' });
                for (const [store, rows] of Object.entries(data)) for (const row of rows) req.transaction!.objectStore(store).put(row);
              };
              req.onsuccess = () => {
                req.result.close();
                resolve();
              };
            };
          };
        };
      }),
    [STORE_DB, CURRENT] as [string, number],
  );
  const before = await snapshot(page);

  await open(page, baseURL);

  const after = await snapshot(page);
  expect(after.version).toBe(CURRENT + 1);
  expect(after.stores.entries!.indexes).toContain('running');
  for (const store of ALL_STORES) expect(after.stores[store]!.rows, store).toEqual(before.stores[store]!.rows);
});
