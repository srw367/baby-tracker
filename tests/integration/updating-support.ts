// Shared helpers for updating.spec.ts (#112 part 2, design data-model-and-storage.md 7.4.2 to 7.4.4, ADR 0049). Not a spec file.
// Schema version 4 does not exist yet: the upgrade under test is version 2 (or 1) to the current one. Synthetic data only.
//
// HOW AN UPGRADE IS HELD: an init script counts the puts of the versionchange transaction. At the chosen put it keeps the
// transaction alive with reads of its own and withholds that request's success event, so the upgrade stops there, however
// fast the machine is, until the test releases it. Dexie writes 200 records at a time and waits for the last put of each
// (design 7.4.2), so a hold must be at a multiple of 200 entries (or at a table's last record).
//
// SELECTOR ASSUMPTIONS (design 7.4.3): the updating screen carries data-state="upgrading", its title is a heading, and the
// progress reads "1,200 done".
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { STORE_DB, T, manyV2Records, v2Records, type Records } from './second-tab-support';
import { KEEP_LINE, blankPage } from './version-support';

export const TITLE = 'Updating your data';
export const BODY = 'The app is changing how your entries are stored. This can take a few minutes. Keep the app open and the phone unlocked.';
export const ADVICE = 'This is taking longer than expected. Close the app fully and open it again. The update starts over, and your entries stay as they are.';
/** In a stored comment: the updating screen shows a count and no data (P-09). */
export const SENTINEL = 'ZZUPGRADESENTINEL';

// ---------------------------------------------------------------- the old databases

/** Records an upgrade must not disturb: unknown fields at every level, and a sleep over the 2027 spring-forward night. */
function awkward(records: Records): Records {
  const [first, ...rest] = records.places;
  const [setting, ...settings] = records.sharedSettings;
  return {
    entries: [
      ...records.entries,
      {
        ...records.entries[0],
        id: 'eeeeeeee-0000-4000-8000-000000000001',
        kind: 'sleep',
        details: { type: 'night', rating: 4, settleMinutes: 5, unknownDetail: 'kept' },
        start: Date.parse('2027-03-14T06:30:00Z'), // 1:30 a.m. EST
        startZone: 'America/New_York',
        end: Date.parse('2027-03-14T08:30:00Z'), // 3:30 a.m. CDT
        endZone: 'America/Chicago',
        running: 0,
        deleted: 0,
        location: { placeId: 'home', name: 'Home', unknownPlaceField: 1 },
        comment: SENTINEL,
        addedByAnotherBuild: { nested: [1, 2] },
        localSeq: 9001,
      },
    ],
    places: [{ ...first, unknownField: 'kept' }, ...rest],
    sharedSettings: [{ ...setting, unknownField: 'kept' }, ...settings],
    deviceMeta: [...records.deviceMeta, { key: 'units', value: 'metric' }],
  };
}

/** A version 2 history of `n` entries: the frozen sample (running sleep, tombstone), the awkward records and diapers. */
export function v2History(n: number): Records {
  const sample = awkward(v2Records());
  const filler = manyV2Records(n - sample.entries.length).entries.map((e) => ({ ...e, id: '9' + String(e.id).slice(1) }));
  return { ...sample, entries: [...sample.entries, ...filler] };
}

/** The same as a version 1 phone would hold it: the frozen v1 sample with diapers up to `n` entries. */
export function v1History(n: number): Records {
  const sample = JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/exports/v1-sample.json'), 'utf8')) as {
    exportedBy: string;
    entries: Record<string, unknown>[];
    places: Record<string, unknown>[];
    sharedSettings: Record<string, unknown>[];
  };
  const local = (r: Record<string, unknown>, i: number) => ({ ...r, dirty: 1, localSeq: i + 1 });
  const filler = manyV2Records(n - sample.entries.length).entries.map((e) => ({ ...e, id: '9' + String(e.id).slice(1), schemaVersion: 1 }));
  return {
    entries: [...sample.entries.map(local), ...filler],
    places: sample.places.map(local),
    sharedSettings: sample.sharedSettings.map(local),
    deviceMeta: [{ key: 'deviceId', value: sample.exportedBy }],
  };
}

/**
 * Leaves the database as version 1, 2 or 3 of the app stored it (the three share their stores and indexes), with no connection open. Written from a blank page outside the
 * service worker's scope, which `page` is left on.
 */
export async function storedAt(context: BrowserContext, baseURL: string | undefined, page: Page, version: 1 | 2 | 3 | 4, records: Records) {
  await blankPage(context, baseURL, page);
  await page.evaluate(
    ([name, native, data]) =>
      new Promise<void>((resolve, reject) => {
        const gone = indexedDB.deleteDatabase(name);
        gone.onerror = () => reject(new Error('delete failed'));
        gone.onsuccess = () => {
          const req = indexedDB.open(name, native);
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
    [STORE_DB, version * 10, records] as [string, number, Records],
  );
}

// ---------------------------------------------------------------- watching and steering the app

export interface Gate {
  /** Hold the upgrade at this put (1-based). */
  holdAt?: number;
  /** The put with this number throws `failName`. */
  failAt?: number;
  failName?: 'UnknownError' | 'QuotaExceededError';
  /** Tap whatever button is on screen at the upgrade's first put. */
  tapAtFirstWrite?: boolean;
  /** After the upgrade, keep the seed check waiting behind a write transaction. */
  hangCheck?: boolean;
  /** Withhold the answer of the version read until __answerRead() is called. */
  lateRead?: boolean;
  wakeLock?: 'missing' | 'granted' | 'granted-later' | 'refused-later' | 'throws';
  /** Every write of the progress text, or inside the updating screen, throws. */
  progressThrows?: boolean;
}

interface Probe {
  __writes: number;
  __held: number;
  __holdAt: number;
  __go: boolean;
  __blocked: boolean;
  __errorScreens: number;
  __appStarts: number;
  __checkHeld: boolean;
  __answerRead?: () => void;
  __threw: number;
  __strays: number;
  __updates: number;
  __wake: { types: string[]; released: boolean[]; refuse?: () => void; grant?: () => void };
}
export const probe = <K extends keyof Probe>(page: Page, key: K) => page.evaluate((k) => (window as unknown as Probe)[k as K], key) as Promise<Probe[K]>;

/**
 * Installs the counters and the gate for every later document of `page`. Everything that holds or fails acts on the first
 * app document only, so a reload runs ungated.
 */
export async function instrument(page: Page, gate: Gate = {}) {
  await page.addInitScript((g: Gate) => {
    if (!location.pathname.startsWith('/baby-tracker/')) return;
    const w = window as unknown as Probe;
    const first = !sessionStorage.getItem('gated');
    sessionStorage.setItem('gated', '1');
    sessionStorage.setItem('loads', String(Number(sessionStorage.getItem('loads') ?? 0) + 1));
    Object.assign(w, { __writes: 0, __held: 0, __holdAt: first ? (g.holdAt ?? 0) : 0, __go: false, __blocked: false, __errorScreens: 0, __appStarts: 0, __checkHeld: false, __threw: 0, __strays: 0, __updates: 0, __wake: { types: [], released: [] } });

    new MutationObserver((list) => {
      for (const m of list) {
        const el = m.target as HTMLElement;
        const state = el.getAttribute('data-state');
        if (el.id === 'app' && state === 'ready') w.__appStarts += 1;
        if (state === 'error') w.__errorScreens += 1;
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
    window.addEventListener('unhandledrejection', () => (w.__strays += 1));

    if ('ServiceWorkerRegistration' in window) {
      const realUpdate = ServiceWorkerRegistration.prototype.update;
      ServiceWorkerRegistration.prototype.update = function (this: ServiceWorkerRegistration) {
        w.__updates += 1;
        return realUpdate.call(this);
      };
    }

    const realOpen = IDBFactory.prototype.open;
    let reads = 0;
    IDBFactory.prototype.open = function (this: IDBFactory, name: string, version?: number) {
      const req = version === undefined ? realOpen.call(this, name) : realOpen.call(this, name, version);
      req.addEventListener('blocked', () => (w.__blocked = true));
      if (first && g.lateRead && version === undefined && reads++ === 0) {
        req.addEventListener(
          'success',
          (event) => {
            event.stopImmediatePropagation();
            w.__answerRead = () => req.onsuccess?.call(req, event);
          },
          { once: true },
        );
      }
      return req;
    };

    const realPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      const tx = this.transaction;
      if (tx.mode !== 'versionchange') return realPut.apply(this, args);
      const n = ++w.__writes;
      if (n === 1 && g.tapAtFirstWrite) document.querySelector<HTMLElement>('#app button')?.click();
      if (first && n === g.failAt) throw new DOMException('synthetic', g.failName);
      const req = realPut.apply(this, args);
      if (n === w.__holdAt) {
        const store = this;
        req.addEventListener(
          'success',
          (event) => {
            event.stopImmediatePropagation(); // Dexie's handler, set after this one, waits
            w.__held = n;
            const spin = () => {
              const get = store.get('held-by-the-test');
              get.onsuccess = () => {
                if (!w.__go) return spin();
                w.__go = false;
                req.onsuccess?.call(req, { target: req } as unknown as Event);
              };
            };
            spin();
          },
          { once: true },
        );
      }
      return req;
    };

    if (first && g.hangCheck) {
      const realTx = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<IDBDatabase['transaction']>) {
        const names = typeof args[0] === 'string' ? [args[0]] : Array.from(args[0] as Iterable<string>);
        const seedCheck = (args[1] ?? 'readonly') === 'readonly' && names.length === 3 && !names.includes('entries');
        if (seedCheck && w.__writes > 0 && !w.__checkHeld) {
          const hold = realTx.call(this, names, 'readwrite');
          const spin = () => {
            hold.objectStore(names[0]!).get('held-by-the-test').onsuccess = spin;
          };
          spin();
          w.__checkHeld = true;
        }
        return realTx.apply(this, args);
      };
    }

    if (g.wakeLock) {
      const api = {
        request(type: string) {
          w.__wake.types.push(type);
          if (g.wakeLock === 'throws') throw new DOMException('synthetic', 'NotAllowedError');
          if (g.wakeLock === 'refused-later') {
            return new Promise((_, reject) => (w.__wake.refuse = () => reject(new DOMException('synthetic', 'NotAllowedError'))));
          }
          const i = w.__wake.released.push(false) - 1;
          const lock = {
            released: false,
            release: async () => void (w.__wake.released[i] = true),
            addEventListener() {},
            removeEventListener() {},
          };
          if (g.wakeLock === 'granted-later') return new Promise((resolve) => (w.__wake.grant = () => resolve(lock)));
          return Promise.resolve(lock);
        },
      };
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: g.wakeLock === 'missing' ? undefined : api });
    }

    if (g.progressThrows) {
      const isProgress = (node: Node | null, values: unknown[]) => {
        const el = node instanceof Element ? node : (node?.parentElement ?? null);
        const inScreen = !!el && el.id !== 'app' && !!el.closest('.error-screen') && !!document.querySelector('[data-state="upgrading"]');
        return inScreen || values.some((v) => typeof v === 'string' && /\d done/.test(v));
      };
      const fail = () => {
        w.__threw += 1;
        throw new Error('synthetic failure of the progress display');
      };
      const setters: [object, string][] = [
        [Node.prototype, 'textContent'],
        [Node.prototype, 'nodeValue'],
        [CharacterData.prototype, 'data'],
        [HTMLElement.prototype, 'innerText'],
      ];
      for (const [proto, key] of setters) {
        const d = Object.getOwnPropertyDescriptor(proto, key)!;
        Object.defineProperty(proto, key, {
          ...d,
          set(this: Node, v: unknown) {
            if (isProgress(this, [v])) fail();
            d.set!.call(this, v);
          },
        });
      }
      for (const key of ['append', 'prepend', 'replaceChildren'] as const) {
        const real = Element.prototype[key] as (this: Element, ...a: unknown[]) => void;
        (Element.prototype as unknown as Record<string, unknown>)[key] = function (this: Element, ...a: unknown[]) {
          if (isProgress(this, a)) fail();
          real.apply(this, a);
        };
      }
      const text = Document.prototype.createTextNode;
      Document.prototype.createTextNode = function (this: Document, v: string) {
        if (isProgress(null, [v])) fail();
        return text.call(this, v);
      };
    }
  }, gate);
}

/** Resolves when the upgrade has stopped at put `n`. A reload, which would have restarted the upgrade, fails at once. */
export async function held(page: Page, n: number) {
  await page.waitForFunction((at) => (window as unknown as Probe).__held === at || Number(sessionStorage.getItem('loads')) > 1, n);
  expect(await loads(page), 'the app reloaded, which restarts the upgrade').toBe(1);
}

/** Lets the held upgrade go on, to the end or to the put `next`. */
export const release = (page: Page, next = 0) =>
  page.evaluate((at) => {
    const w = window as unknown as Probe;
    w.__holdAt = at;
    w.__go = true;
  }, next);

export const loads = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem('loads') ?? 0));

/** Raises the two events boot listens for, as an error of some other script would; both have been handled on return. */
export const strayErrors = (page: Page) =>
  page.evaluate(() => {
    const error = new Error('synthetic stray error');
    window.dispatchEvent(new ErrorEvent('error', { error, message: error.message }));
    const promise = Promise.resolve();
    window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', { promise, reason: new Error('synthetic stray rejection') }));
  });

/** Changes document.visibilityState, as locking the phone or switching apps does. */
export const setVisibility = (page: Page, state: 'visible' | 'hidden') =>
  page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => s === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);

export const installClock = (context: BrowserContext) => context.clock.install({ time: new Date(T) });

// ---------------------------------------------------------------- the screen

export const updating = (page: Page) => page.locator('[data-state="upgrading"]');
export const done = (n: number) => new RegExp(`(?<![\\d,])${n.toLocaleString('en-US')} done`);

/** The text of each status region of the screen, which is what a screen reader is told. */
export const statusTexts = (page: Page) => page.locator('main [role="status"]').allTextContents();

/** The updating screen of design 7.4.3: its words, and nothing to tap. */
export async function expectUpdating(page: Page) {
  await expect(updating(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(updating(page)).toContainText(BODY);
  await expect(updating(page)).toContainText(KEEP_LINE);
  await expect(page.getByRole('button'), 'nothing that could restart the upgrade').toHaveCount(0);
  await expect(page.getByRole('link')).toHaveCount(0);
}

export const currentStamp = SCHEMA_VERSION;
