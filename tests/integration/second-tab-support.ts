// Shared helpers for second-tab.spec.ts (#75, design pwa-shell.md 9.5 and 11). Not a spec file.
// Two pages of one browser context share storage. The "holder" (page A) stands in for the other tab: it keeps a raw
// transaction alive, which Playwright's WebKit cannot produce by freezing a page. Synthetic data only.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test as base } from '@playwright/test';
import type { Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { STORE_DB } from './support';

export * from './transfer-support';

export const test = base.extend<{ holder: Page }>({
  /** Page A. Closing it, which happens even when the test fails, ends any transaction it holds. */
  holder: async ({ context }, use) => {
    const page = await context.newPage();
    await use(page);
    await page.close();
  },
});

export const ALL_STORES = ['entries', 'places', 'sharedSettings', 'deviceMeta'] as const;
export const NOTICE_TEXT =
  'Keep this app open. If it is also open in a browser tab, switch to that tab, let any saving finish, close it and come back here. If you have to close this app, check the timeline before you log this again.';
export const NOT_SAVED_TOAST = 'The change that was waiting was not saved.';

export const ready = (page: Page) => page.locator('#app[data-state="ready"]');
export const errorScreen = (page: Page) => page.locator('#app[data-state="error"]');
export const notice = (page: Page) => page.getByRole('alertdialog', { name: 'Not saved yet' });
export const toastWith = (page: Page, text: string) => page.getByRole('status').filter({ hasText: text });
export const navLink = (page: Page, name: 'Home' | 'Timeline' | 'Settings') =>
  page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name });
export const quickLog = (page: Page, kind: 'diaper') => page.locator(`[data-log-kind="${kind}"]`);

/**
 * Keeps one transaction on `stores` alive in `page` by issuing another get from each onsuccess until released.
 * Resolves once the transaction has really started.
 */
export async function hold(page: Page, stores: readonly string[], mode: 'readonly' | 'readwrite') {
  await page.evaluate(
    ([name, list, txMode]) =>
      new Promise<void>((started, refused) => {
        const req = indexedDB.open(name);
        req.onerror = () => refused(new Error('open failed'));
        req.onsuccess = () => {
          const db = req.result;
          const tx = db.transaction(list, txMode);
          const store = tx.objectStore(list[0]!);
          let released = false;
          const finished = new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onabort = () => {
              db.close();
              reject(new Error('the held transaction aborted'));
            };
          });
          finished.catch(() => {});
          const spin = () => {
            const get = store.get('held-by-the-other-tab');
            get.onsuccess = () => {
              started();
              if (!released) spin();
            };
          };
          spin();
          (window as unknown as { __release: () => Promise<void> }).__release = () => {
            released = true;
            return finished;
          };
        };
      }),
    [STORE_DB, [...stores], mode] as [string, string[], IDBTransactionMode],
  );
  return {
    release: () => page.evaluate(() => (window as unknown as { __release: () => Promise<void> }).__release()),
  };
}

/** Before page scripts run: storage.persist() answers `answer` and counts its calls in window.__persistCalls. */
export async function stubPersist(page: Page, answer: boolean) {
  await page.addInitScript((granted) => {
    const w = window as unknown as { __persistCalls: number };
    w.__persistCalls = 0;
    const persist = async () => {
      w.__persistCalls += 1;
      return granted;
    };
    if (navigator.storage) Object.defineProperty(Object.getPrototypeOf(navigator.storage), 'persist', { value: persist, configurable: true, writable: true });
    else Object.defineProperty(navigator, 'storage', { value: { persist }, configurable: true });
  }, answer);
}
export const persistCalls = (page: Page) => page.evaluate(() => (window as unknown as { __persistCalls?: number }).__persistCalls ?? 0);

// ---------------------------------------------------------------- the page's timers (needs context.clock.install first)

/** Stops the context's timers, so the 5 s of a slow write pass only when the test says so. */
export async function pauseClock(page: Page) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 10_000);
}

/** The write under test must have been issued, and the clock paused, before this: 4 s shows nothing, 5.5 s the notice. */
export async function passSlowWrite(page: Page) {
  await page.clock.runFor(4_000);
  await expect(notice(page)).toBeHidden();
  await page.clock.runFor(1_500);
  await expect(notice(page)).toBeVisible();
}

/** The system Back gesture; resolves after the app has had the hashchange and any hash it put back has been delivered. */
export const systemBack = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        window.addEventListener(
          'hashchange',
          () => {
            const channel = new MessageChannel();
            channel.port1.onmessage = () => resolve();
            channel.port2.postMessage(0);
          },
          { once: true },
        );
        history.back();
      }),
  );

/**
 * The next `n` adds or puts to `store` are accepted and then abort their transaction when they run, i.e. only once the
 * hold is released. (support.ts failNextWrites refuses a put as it is issued, before the lock; a create uses add.)
 */
export async function abortNextWrites(page: Page, store: string, n = 1) {
  await page.evaluate(
    ([name, count]) => {
      let left = count;
      for (const method of ['add', 'put'] as const) {
        const orig = IDBObjectStore.prototype[method];
        IDBObjectStore.prototype[method] = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
          const request = orig.apply(this, args);
          if (this.name === name && left > 0) {
            left -= 1;
            const tx = this.transaction;
            request.addEventListener('success', () => tx.abort());
          }
          return request;
        };
      }
    },
    [store, n] as [string, number],
  );
}

// ---------------------------------------------------------------- an older build in the other tab

export type Records = Record<(typeof ALL_STORES)[number], Record<string, unknown>[]>;

/** The frozen v2 sample (tests/fixtures/exports/v2-sample.json) as a v2 phone stored it. */
export function v2Records(): Records {
  const sample = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/exports/v2-sample.json'), 'utf8')) as {
    exportedBy: string;
    entries: Record<string, unknown>[];
    places: Record<string, unknown>[];
    sharedSettings: Record<string, unknown>[];
  };
  const local = (r: Record<string, unknown>, i: number) => ({ ...r, dirty: 1, localSeq: i + 1 });
  return {
    entries: sample.entries.map(local),
    places: sample.places.map(local),
    sharedSettings: sample.sharedSettings.map(local),
    deviceMeta: [{ key: 'deviceId', value: sample.exportedBy }],
  };
}

/** The v2 sample with `n` synthetic diapers instead of its entries. */
export function manyV2Records(n: number): Records {
  const records = v2Records();
  const first = Date.parse('2026-06-01T00:00:00Z');
  records.entries = Array.from({ length: n }, (_, i) => ({
    id: `${String(i + 1).padStart(8, '0')}-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    kind: 'diaper',
    schemaVersion: 2,
    createdBy: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    createdAt: first + i * 60_000,
    updatedAt: first + i * 60_000,
    rev: null,
    deleted: 0,
    start: first + i * 60_000,
    startZone: 'America/New_York',
    end: null,
    endZone: null,
    running: 0,
    location: { placeId: 'home', name: 'Home' },
    comment: '',
    details: { type: 'wet' },
    dirty: 1,
    localSeq: i + 1,
  }));
  return records;
}

/** The stored records after the upgrade: the same, stamped with the current schema version, in dumpAll order. */
export function upgraded(records: Records): Records {
  const key = (r: Record<string, unknown>) => String(r.id ?? r.key);
  const sorted = (rows: Record<string, unknown>[]) => [...rows].sort((a, b) => key(a).localeCompare(key(b)));
  const stamp = (rows: Record<string, unknown>[]) => sorted(rows).map((r) => ({ ...r, schemaVersion: SCHEMA_VERSION }));
  return { entries: stamp(records.entries), places: stamp(records.places), sharedSettings: stamp(records.sharedSettings), deviceMeta: sorted(records.deviceMeta) };
}

/**
 * Loads an empty same-origin page in `page` and leaves it with an open connection to a v2 database holding `records`,
 * with no versionchange handler: the older build that never lets go.
 */
export async function openAtV2(page: Page, baseURL: string | undefined, records: Records) {
  await page.route('**/__holder.html', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>holder</title>' }));
  await page.goto(new URL('__holder.html', baseURL).href);
  await page.evaluate(
    ([name, data]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(name, 20); // Dexie's version 2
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
          (window as unknown as { __older: IDBDatabase }).__older = req.result;
          resolve();
        };
      }),
    [STORE_DB, records] as [string, Records],
  );
}

// ---------------------------------------------------------------- a waiting worker (as in pwa-shell.spec.ts, F-04.U5)

export async function installAndSimulateUpdate(page: Page, baseURL: string) {
  await page.goto(baseURL);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // No wait for a controller before the reload: the other tab's first worker can run clients.claim() while this page
  // is still navigating, and then this page never gets one, nor any statechange. A new navigation is controlled.
  await page.reload(); // now the page starts controlled, as on any later launch
  await expect(ready(page)).toBeVisible();
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller), 'page must start controlled').toBe(true);
  const state = await page.evaluate(async () => {
    const reg = (await navigator.serviceWorker.getRegistration())!;
    const installed = new Promise<string>((resolve) => {
      const done = () => reg.waiting?.state === 'installed' && resolve('installed');
      reg.addEventListener('updatefound', () => {
        reg.installing?.addEventListener('statechange', done);
        done();
      });
      setTimeout(() => resolve(`timeout: waiting=${reg.waiting?.state} installing=${reg.installing?.state}`), 20_000);
      done();
    });
    void navigator.serviceWorker.register(new URL('sw.js?v=2', reg.scope).href, { scope: reg.scope }).catch(() => {});
    return installed;
  });
  expect(state, 'a genuine waiting worker').toBe('installed');
}
