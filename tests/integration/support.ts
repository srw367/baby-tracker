// Shared helpers for the #34 / #35 Playwright specs (layout.spec.ts, running-writes.spec.ts). Not a spec file.
// Stored data is read and seeded with the raw IndexedDB API (no test hooks in the app). Synthetic data only.
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { expect } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';

// 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027 (hand-calculated)
export const T = Date.parse('2027-01-16T03:00:00Z');
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const STORE_DB = 'baby-tracker';
export const NY = 'America/New_York';
export const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const SLEEP_URL = new RegExp(`#/log/sleep/${UUID}$`);
export const FEED_URL = new RegExp(`#/log/feed/${UUID}$`);

export const ID_SLEEP = '88888888-8888-4888-8888-888888888888';
export const ID_FEED = '77777777-7777-4777-8777-777777777777';
export const ID_BOTTLE = '55555555-5555-4555-8555-555555555555';
export const ID_DIAPER = '44444444-4444-4444-8444-444444444444';
export const ID_STOPPED_SLEEP = '66666666-6666-4666-8666-666666666666';
export const ID_STOPPED_FEED = '33333333-3333-4333-8333-333333333333';

export async function open(page: Page, baseURL: string | undefined, hash = '') {
  const url = new URL((baseURL ?? '/') + hash, baseURL);
  const here = page.url();
  if (here.split('#')[0] === url.href.split('#')[0]) {
    // Already in the app: goto would only change the hash, so the old document, its toast and `data-state="ready"` would
    // all stay and satisfy the next assertion before the new screen or save had happened (#101).
    await page.evaluate((h) => history.replaceState(history.state, '', h), url.href);
    await page.reload();
  } else await page.goto(url.href);
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await settled(page);
}
/** Settings reports "ready" on its places alone; its other live queries paint later and make the page taller (#101). */
async function settled(page: Page) {
  if (new URL(page.url()).hash !== '#/settings') return;
  await expect(page.locator('main .last-exported')).not.toBeEmpty();
  await expect(page.locator('main .places > li')).not.toHaveCount(0);
  await expect(page.locator('main .units-group')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('main .zone-now')).not.toBeEmpty();
}
// ---------------------------------------------------------------- the service worker (#178)

const hasController = (page: Page) => page.evaluate(() => !!navigator.serviceWorker.controller);
const workerActive = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });

/**
 * Leaves the app's page under the service worker, by reloading it once a worker is active. Never wait for `controller`
 * alone: the first worker can run clients.claim() while a page is still navigating, and that page then never gets one.
 * A navigation that starts with an active worker is always controlled. The reload drops what is in the page (typed input,
 * patched prototypes) and is one more document load, so call this before those and before a load counter is installed.
 */
export async function controlled(page: Page) {
  await workerActive(page);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  expect(await hasController(page), 'page must be controlled').toBe(true);
}

/**
 * The first claim itself, without a reload that would hide a worker that never claims. Only for a page that loaded the
 * app before any worker was registered: it exists when clients.claim() runs, so it cannot be missed.
 */
export async function claimed(page: Page) {
  await workerActive(page);
  await expect.poll(() => hasController(page), { message: 'the first worker claims the page' }).toBe(true);
}

/** Fixed clock for the whole context: Date.now() is `t` until setNow moves it. Timers keep running in real time. */
export async function fixClock(context: BrowserContext, t: number = T) {
  await context.clock.install({ time: new Date(t) });
  await context.clock.setFixedTime(new Date(t));
}
export const setNow = (context: BrowserContext, t: number) => context.clock.setFixedTime(new Date(t));
/**
 * For a `fixClock` test: a raw write that an open Feed, Sleep or Outing screen must not see (#159, #163, #239). The screen paints from a
 * first read, then its live query reads again on a timer; if that read saw the write, the chooser would rightly give way to
 * the running timer before the tap. The screen must be up when this is called: wait for something Home does not have, or
 * use goToReady (#331: Home's Outing button passed for the chooser's, which then read after the write). Pausing the clock runs what is due, so that read starts before the write, and nothing
 * reads again. The clock then runs again with the same fixed time.
 */
export async function writeUnseen(page: Page, write: () => Promise<unknown>) {
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 2000);
  await write();
  await page.clock.resume();
  await page.clock.setFixedTime(now); // a later page or reload would otherwise replay the pause as a moving time
}

export async function getAll<R = Record<string, unknown>>(page: Page, store: string): Promise<R[]> {
  return page.evaluate(
    ([db, s]) =>
      new Promise<R[]>((resolve, reject) => {
        const req = indexedDB.open(db as string);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const g = req.result.transaction(s as string, 'readonly').objectStore(s as string).getAll();
          g.onsuccess = () => {
            req.result.close();
            resolve(g.result as R[]);
          };
        };
      }),
    [STORE_DB, store],
  );
}
export async function putRaw(page: Page, store: string, rec: Record<string, unknown>) {
  await page.evaluate(
    ([db, s, r]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(db as string);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const tx = req.result.transaction(s as string, 'readwrite');
          tx.objectStore(s as string).put(r as object);
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('write failed'));
        };
      }),
    [STORE_DB, store, rec] as [string, string, Record<string, unknown>],
  );
}

export interface Stored {
  id: string;
  kind: string;
  details: Record<string, unknown>;
  start: number;
  startZone: string;
  end: number | null;
  endZone: string | null;
  running: number;
  comment: string;
  location: { placeId: string | null; name: string };
  deleted: number;
  localSeq: number;
  updatedAt: number;
}
export interface Seg {
  side: 'left' | 'right';
  start: number;
  startZone: string;
  end: number | null;
  endZone: string | null;
}
export const allEntries = async (page: Page) => getAll<Stored>(page, 'entries');
export const entryOf = async (page: Page, id: string) => (await allEntries(page)).find((e) => e.id === id)!;
export const ofKind = async (page: Page, kind: string) => (await allEntries(page)).filter((e) => e.kind === kind && e.deleted === 0);
export const segsOf = (e: Stored) => (e.details as { segments: Seg[] }).segments;
export const sleepDetails = (e: Stored) => e.details as { type: string; rating: number | null; settleMinutes: number | null };

async function deviceId(page: Page): Promise<string> {
  const meta = (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((x) => x.key === 'deviceId');
  return meta!.value;
}
async function base(page: Page, id: string, kind: string, start: number, over: Record<string, unknown>) {
  return putRaw(page, 'entries', {
    id,
    kind,
    schemaVersion: SCHEMA_VERSION,
    createdBy: await deviceId(page),
    createdAt: start,
    updatedAt: start,
    rev: null,
    deleted: 0,
    start,
    startZone: NY,
    end: null,
    endZone: null,
    running: 0,
    location: { placeId: 'home', name: 'Home' },
    comment: '',
    dirty: 1,
    localSeq: 1,
    ...over,
  });
}
/** A sleep written straight to the store (the app is not told). Running when `end` is omitted. */
export async function seedSleep(
  page: Page,
  o: { id?: string; start: number; end?: number | null; type?: 'nap' | 'night'; rating?: number | null; settle?: number | null; startZone?: string; comment?: string; location?: { placeId: string | null; name: string } },
) {
  const end = o.end ?? null;
  await base(page, o.id ?? ID_SLEEP, 'sleep', o.start, {
    startZone: o.startZone ?? NY,
    end,
    endZone: end === null ? null : (o.startZone ?? NY),
    running: end === null ? 1 : 0,
    details: { type: o.type ?? 'night', rating: o.rating ?? null, settleMinutes: o.settle ?? null },
    ...(o.comment !== undefined ? { comment: o.comment } : {}),
    ...(o.location ? { location: o.location } : {}),
  });
}
/** A running (open) or stopped (end given) breast feed on one side. */
export async function seedBreast(page: Page, o: { id?: string; start: number; end?: number | null; side?: 'left' | 'right'; comment?: string; location?: { placeId: string | null; name: string } }) {
  const end = o.end ?? null;
  await base(page, o.id ?? ID_FEED, 'feed', o.start, {
    end,
    endZone: end === null ? null : NY,
    running: end === null ? 1 : 0,
    details: { method: 'breast', segments: [{ side: o.side ?? 'left', start: o.start, startZone: NY, end, endZone: end === null ? null : NY }] },
    ...(o.comment !== undefined ? { comment: o.comment } : {}),
    ...(o.location ? { location: o.location } : {}),
  });
}
export async function seedBottle(page: Page, o: { id?: string; start: number; oz?: number; milk?: 'formula' | 'breast_milk' }) {
  await base(page, o.id ?? ID_BOTTLE, 'feed', o.start, { details: { method: 'bottle', milk: o.milk ?? 'formula', amount: { value: o.oz ?? 4, unit: 'oz' } } });
}
export async function seedSolids(page: Page, o: { id?: string; start: number; food?: string }) {
  await base(page, o.id ?? '99999999-9999-4999-8999-999999999999', 'solids', o.start, {
    details: { food: o.food ?? 'Banana', liking: null, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: null },
  });
}
export async function seedDiaper(page: Page, o: { id?: string; start: number; type?: 'wet' | 'dirty' | 'both' }) {
  await base(page, o.id ?? ID_DIAPER, 'diaper', o.start, { details: { type: o.type ?? 'wet' } });
}
/** Adds a saved place through Settings (the supported route), then goes to `hash`. */
export async function addPlaces(page: Page, baseURL: string | undefined, hash: string, ...names: string[]) {
  await open(page, baseURL, '#/settings');
  for (const n of names) {
    await page.getByRole('textbox', { name: /add place/i }).fill(n);
    await page.getByRole('button', { name: 'Add' }).click();
    await expect(page.locator('main bdi', { hasText: n }).first()).toBeVisible();
  }
  await goTo(page, hash);
}

export const goTo = (page: Page, hash: string) => page.evaluate((h) => (location.hash = h), hash);
/** Like goTo, then waits until the new screen has mounted and painted. Use it before measuring; `hash` must differ from the current one. */
export async function goToReady(page: Page, hash: string) {
  await page.evaluate(
    (h) =>
      new Promise<void>((resolve) => {
        document.querySelector('main')!.addEventListener('bt:screen-ready', () => resolve(), { once: true });
        location.hash = h;
      }),
    hash,
  );
  await settled(page);
}
export const main = (page: Page) => page.locator('main');
export const btn = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name, exact: typeof name === 'string' });
export const group = (page: Page, name: string | RegExp) => main(page).getByRole('group', { name, exact: typeof name === 'string' });
/** The toast only: the nap warning of the sleep form has a role=status line of its own, empty until it is shown. */
export const toast = (page: Page) => page.getByRole('status').and(page.locator('.toast'));
/**
 * Runs `act` (a save) and checks the toast IT raises. A toast stays up for 6 to 8 s, so in a test that saves twice a plain
 * toast(page) check passes at once on the first save's message, before the second write has committed (#101).
 */
export async function expectNewToast(page: Page, act: () => Promise<unknown>, text: string | RegExp) {
  await page.evaluate(() => document.querySelectorAll('.toast > span').forEach((el) => el.setAttribute('data-seen', '')));
  await act();
  await expect(toast(page).locator('> span:not([data-seen])')).toContainText(text);
}
export const timers = (page: Page) => page.locator('section[aria-label="Running timers"]');
export const saveBtn = (page: Page) => btn(page, 'Save');
/**
 * A test taps faster than a parent. Save scrolled to the spot of the last tap on a chip or rating, within 400 ms, is
 * one more tap of a burst and the app rightly ignores it (ADR 0050): wait it out before the next aimed tap.
 */
export const burstOver = (page: Page) => page.waitForTimeout(450);
export async function aimedTap(button: Locator) {
  await burstOver(button.page());
  await button.click();
}
export const stopBtn = (page: Page) => main(page).getByRole('button', { name: /^Stop/ });
export const backBtn = (page: Page) => page.getByRole('button', { name: /back/i });
export const changeBtn = (page: Page) => btn(page, 'Change');
export const undoBtn = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true });
export const startedChip = (page: Page, label: RegExp) => group(page, 'Started').getByRole('button', { name: label });
export const CHIP_15 = /^[-−]15 min/;
export const CHIP_30 = /^[-−]30 min/;
export const ratingGroup = (page: Page) => page.getByRole('group', { name: 'Put-down rating' });
export const ratingBtn = (page: Page, n: number) => ratingGroup(page).getByRole('button', { name: new RegExp(`^${n}(\\b|$)`) });
export const skipBtn = (page: Page) => page.getByRole('button', { name: 'Skip', exact: true });
export const settleBox = (page: Page) => page.getByRole('textbox', { name: /time to put down/i });
export const commentBox = (page: Page) => page.getByRole('textbox', { name: /comment/i });
export const addCommentBtn = (page: Page) => page.getByRole('button', { name: 'Add a comment' });
export const sleepType = (page: Page, name: 'Nap' | 'Night') => group(page, 'Sleep type').getByRole('button', { name, exact: true });
export const optionalGroup = (page: Page) => main(page).locator('.optional-group');
export const LATE_TOAST = "A change to the running timer wasn't saved.";
export const UNDO_REFUSED = 'The start was changed on another screen, so Undo was not applied.';
export const AFTER_FIRST_SWITCH = 'The start must be before the first side switch.';
export const COULDNT_LOAD = "Couldn't load this entry. Try again.";

/** Opens the "Add a comment" box if it is closed, then returns the textbox. */
export async function openComment(page: Page) {
  await expect(addCommentBtn(page).or(commentBox(page))).toBeVisible(); // the screen has finished mounting
  if (await addCommentBtn(page).isVisible()) await addCommentBtn(page).click();
  await expect(commentBox(page)).toBeVisible();
  return commentBox(page);
}

export type Step =
  | { act: 'click'; el: Locator }
  /** `el.blur()`: the field loses focus, as a tap elsewhere does (fires blur/focusout). */
  | { act: 'blur'; el: Locator }
  /** Dispatches `change` on the field, as leaving a typed-in text box does (the time field applies its typed time then). */
  | { act: 'change'; el: Locator }
  /** Sets the value and dispatches `input`, as typing does. `focus` (default true) focuses the field first. */
  | { act: 'type'; el: Locator; value: string; focus?: boolean }
  /** window `pagehide` (the page is going away). */
  | { act: 'pagehide' }
  /** document `visibilitychange` with `document.visibilityState` forced to "hidden". */
  | { act: 'hidden' };
/**
 * Runs DOM actions synchronously in ONE browser task (no await between them), after optionally starting a raw
 * IndexedDB read-modify-write on one entry FIRST. The raw transaction is created before the first action, so it is
 * ordered ahead of any transaction the app opens in response (IndexedDB runs overlapping read-write transactions in
 * creation order). Raw writes do not notify the app's live queries, so the screen does not see them.
 */
export async function inOneTask(
  page: Page,
  steps: Step[],
  raw?: { id: string; set?: Record<string, unknown>; details?: Record<string, unknown> },
) {
  const handles = [];
  for (const s of steps) handles.push('el' in s ? await s.el.elementHandle({ timeout: 10_000 }) : null);
  const spec = steps.map((s) => ({ act: s.act, value: s.act === 'type' ? s.value : '', focus: s.act === 'type' ? s.focus !== false : false }));
  await page.evaluate(
    async ({ spec, handles, raw, db }) => {
      let rawDone: Promise<void> | undefined;
      if (raw) {
        const dbh = await new Promise<IDBDatabase>((res, rej) => {
          const r = indexedDB.open(db);
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(new Error('open failed'));
        });
        rawDone = new Promise<void>((resolve, reject) => {
          const tx = dbh.transaction('entries', 'readwrite');
          const st = tx.objectStore('entries');
          const g = st.get(raw.id);
          g.onsuccess = () => {
            const rec = g.result as Record<string, unknown> & { details?: Record<string, unknown> };
            const next: Record<string, unknown> = { ...rec, ...(raw.set ?? {}) };
            if (raw.details) next.details = { ...(rec.details ?? {}), ...raw.details };
            st.put(next);
          };
          tx.oncomplete = () => {
            dbh.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('raw write failed'));
        });
      }
      spec.forEach((s, i) => {
        const el = handles[i] as HTMLElement | null;
        if (s.act === 'click') el!.click();
        else if (s.act === 'blur') el!.blur();
        else if (s.act === 'change') el!.dispatchEvent(new Event('change', { bubbles: true }));
        else if (s.act === 'type') {
          const input = el as HTMLInputElement | HTMLTextAreaElement;
          if (s.focus) input.focus();
          input.value = s.value;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        } else if (s.act === 'pagehide') window.dispatchEvent(new Event('pagehide'));
        else {
          Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
          Object.defineProperty(document, 'hidden', { value: true, configurable: true });
          document.dispatchEvent(new Event('visibilitychange'));
        }
      });
      if (rawDone) await rawDone;
    },
    { spec, handles, raw, db: STORE_DB },
  );
}
/** Read-modify-write of one stored entry through the raw API (the app is not told). Top-level fields only. */
export async function patchRaw(page: Page, id: string, set: Record<string, unknown>, details?: Record<string, unknown>) {
  await page.evaluate(
    ([db, key, p, d]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(db as string);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const tx = req.result.transaction('entries', 'readwrite');
          const st = tx.objectStore('entries');
          const g = st.get(key as string);
          g.onsuccess = () => {
            const rec = g.result as Record<string, unknown> & { details?: Record<string, unknown> };
            const next: Record<string, unknown> = { ...rec, ...(p as object) };
            if (d) next.details = { ...(rec.details ?? {}), ...(d as object) };
            st.put(next);
          };
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('write failed'));
        };
      }),
    [STORE_DB, id, set, details ?? null] as [string, string, Record<string, unknown>, Record<string, unknown> | null],
  );
}
/** Removes one stored entry through the raw API (the app is not told): stands in for a record that is simply gone. */
export async function deleteRaw(page: Page, id: string) {
  await page.evaluate(
    ([db, key]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(db as string);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const tx = req.result.transaction('entries', 'readwrite');
          tx.objectStore('entries').delete(key as string);
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('delete failed'));
        };
      }),
    [STORE_DB, id],
  );
}

// ---------------------------------------------------------------- geometry and order helpers

export const lum = (rgb: string) => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** The N-02.3 luminance checks used by every dark-mode scan in the suite. */
export async function darkScan(page: Page) {
  expect(lum(await page.evaluate(() => getComputedStyle(document.body).backgroundColor))).toBe(0);
  const rows = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (el instanceof HTMLInputElement && el.type === 'checkbox') continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      out.push(`${el.tagName}|${cs.color}|${cs.backgroundColor}`);
    }
    return out;
  });
  expect(rows.length).toBeGreaterThan(10);
  for (const row of rows) {
    const [tag, color, bgc] = row.split('|') as [string, string, string];
    expect(lum(color), `${tag} text ${color}`).toBeLessThanOrEqual(0.4);
    if (!/rgba\(.*,\s*0\)$/.test(bgc)) expect(lum(bgc), `${tag} background ${bgc}`).toBeLessThanOrEqual(0.012);
  }
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
export async function boxOf(loc: Locator, label: string): Promise<Box> {
  await expect(loc.first(), `${label} must be visible`).toBeVisible();
  const b = await loc.first().boundingBox();
  if (!b) throw new Error(`${label} has no box`);
  return b;
}
/**
 * Every element `selector` matches, with whether it is shown and how tall it is, found and measured in one step inside the
 * page (#173, as #207). A count followed by one `boundingBox` for each can meet a repaint that replaced the chips.
 */
export const measureControls = (page: Page, selector: string) =>
  page.evaluate(
    (selector) =>
      [...document.querySelectorAll(selector)].map((el) => {
        const r = el.getBoundingClientRect();
        const shown = r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
        return { shown, height: r.height, label: el.textContent?.trim() || el.getAttribute('aria-label') || el.tagName };
      }),
    selector,
  );
/** The form controls of `main` for `measureControls`, without checkboxes. */
export const FORM_CONTROLS = 'main button, main input:not([type="checkbox"]), main textarea, main select';

/** True when `a` comes before `b` in document order. */
export async function domBefore(a: Locator, b: Locator): Promise<boolean> {
  const ha = await a.first().elementHandle({ timeout: 10_000 });
  const hb = await b.first().elementHandle({ timeout: 10_000 });
  return ha!.evaluate((x, y) => !!(x.compareDocumentPosition(y as Node) & Node.DOCUMENT_POSITION_FOLLOWING), hb);
}
/** `a` is before `b` both in the DOM and on the screen (smaller top). */
export async function expectBefore(a: Locator, an: string, b: Locator, bn: string) {
  const ba = await boxOf(a, an);
  const bb = await boxOf(b, bn);
  expect(await domBefore(a, b), `${an} must come before ${bn} in the DOM`).toBe(true);
  expect(ba.y, `${an} (top ${ba.y}) must be above ${bn} (top ${bb.y})`).toBeLessThan(bb.y);
}

// ---------------------------------------------------------------- #40 helpers: injected failures and transaction counts

export const SAVE_FAILED = "Couldn't save. Your entry is still here; try again.";
/** A visible alert carrying the SAVE_FAILED text (the form-level line of a running screen). */
export const saveFailedAlert = (page: Page) => page.getByRole('alert').filter({ hasText: SAVE_FAILED });

/**
 * The next `n` writes to `store` are refused by the browser (a rejected `put`, as a full disk or a closed connection would
 * do), then writes work again. Install it right before the action under test: any raw write made by the tests in this page
 * (seed, patchRaw, deleteRaw, inOneTask's raw step) uses the same `put` and would use the failure up. One counter per store.
 */
export async function failNextWrites(page: Page, store: string, n = 1) {
  await page.evaluate(
    ([name, count]) => {
      const w = window as unknown as { __failPutsBy?: Record<string, number>; __failPutsInstalled?: boolean };
      w.__failPutsBy ??= {};
      if (!w.__failPutsInstalled) {
        w.__failPutsInstalled = true;
        const orig = IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
          const by = w.__failPutsBy!;
          if ((by[this.name] ?? 0) > 0) {
            by[this.name] = (by[this.name] ?? 0) - 1;
            throw new DOMException('injected write failure', 'DataError');
          }
          return orig.apply(this, args);
        };
      }
      w.__failPutsBy[name as string] = count as number;
    },
    [store, n] as [string, number],
  );
}
/** The next `n` writes to the `entries` store are refused (see failNextWrites). */
export const failNextEntryWrites = (page: Page, n = 1) => failNextWrites(page, 'entries', n);
/** The next `n` writes to the `sharedSettings` store (the temporary default place, the home zone) are refused. */
export const failNextSettingWrites = (page: Page, n = 1) => failNextWrites(page, 'sharedSettings', n);
/** How many injected failures of `store` have not been used yet (0 = every one was consumed by a write attempt). */
export const injectedLeft = (page: Page, store = 'entries') =>
  page.evaluate((name) => (window as unknown as { __failPutsBy?: Record<string, number> }).__failPutsBy?.[name] ?? 0, store);

/**
 * Logs every SUCCESSFUL `put` on the `entries` store of this page (a refused or injected-failure put is not logged), as a
 * full copy of the stored value, in the order the browser accepted them. Read it with entryPutLog and turn it into short
 * texts with describePuts. Install it after the seed and before the action under test.
 */
export async function startEntryPutLog(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __putLog?: unknown[]; __putLogInstalled?: boolean };
    w.__putLog = [];
    if (w.__putLogInstalled) return;
    w.__putLogInstalled = true;
    const orig = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      const r = orig.apply(this, args); // an injected failure throws here, before anything is logged
      if (this.name === 'entries') w.__putLog!.push(JSON.parse(JSON.stringify(args[0])));
      return r;
    };
  });
}
export const entryPutLog = (page: Page) => page.evaluate(() => (window as unknown as { __putLog?: Stored[] }).__putLog ?? []);
/**
 * One short text per logged put, naming what that put changed against the one before it (the first against `from`):
 * `loc:Daycare`, `comment:x`, `stop`, `start:<ms>`, `type:nap`, `rating:4`, `settleMinutes:20`; joined with `+` when a put
 * changed several things, `noop` when nothing visible changed.
 */
export function describePuts(log: Stored[], from: Stored): string[] {
  const out: string[] = [];
  let prev = from;
  for (const e of log) {
    const d: string[] = [];
    if (e.location.name !== prev.location.name) d.push(`loc:${e.location.name}`);
    if (e.comment !== prev.comment) d.push(`comment:${e.comment}`);
    if (e.running !== prev.running) d.push('stop');
    if (e.start !== prev.start) d.push(`start:${e.start}`);
    const pd = prev.details as Record<string, unknown>;
    const ed = e.details as Record<string, unknown>;
    for (const k of ['type', 'rating', 'settleMinutes']) if (ed[k] !== pd[k]) d.push(`${k}:${String(ed[k])}`);
    out.push(d.join('+') || 'noop');
    prev = e;
  }
  return out;
}

/**
 * Starts counting write ATTEMPTS on the `entries` store (this page only), from zero: every `get` of an entry made inside a
 * read-write transaction. Each repository write loads its record first, inside its own transaction, and a refused write
 * (deleted, conflict, validation) still does, so one count = one attempt. The raw read-modify-write of `inOneTask` counts as one.
 * (Counting `transaction()` calls does not work: Dexie does not go through the patched method.)
 */
export async function startEntryTxCount(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __entryTx?: number; __entryTxInstalled?: boolean };
    if (!w.__entryTxInstalled) {
      w.__entryTxInstalled = true;
      const orig = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['get']>) {
        if (this.name === 'entries' && this.transaction.mode === 'readwrite') w.__entryTx = (w.__entryTx ?? 0) + 1;
        return orig.apply(this, args);
      };
    }
    w.__entryTx = 0;
  });
}
export const entryTxCount = (page: Page) => page.evaluate(() => (window as unknown as { __entryTx?: number }).__entryTx ?? 0);

// Typed time entry (ADR 0043). `local` is 'YYYY-MM-DDTHH:MM' wall time in the field's zone.
/** Sets a time field: Other day... plus the date, then the typed time with an explicit AM or PM. */
export async function setTime(page: Page, groupName: string, local: string): Promise<void> {
  const g = group(page, groupName);
  const [d, t] = local.split('T') as [string, string];
  const [hh, mm] = t.split(':').map(Number) as [number, number];
  await g.getByRole('button', { name: 'Other day…', exact: true }).click();
  await g.locator('input[type="date"]').fill(d);
  const box = g.locator('input[inputmode="numeric"]');
  await box.fill(`${hh % 12 || 12}:${String(mm).padStart(2, '0')}`);
  const ampm = g.getByRole('button', { name: hh >= 12 ? 'PM' : 'AM', exact: true });
  if ((await ampm.getAttribute('aria-pressed')) !== 'true') await ampm.click();
  else await box.blur(); // the typed time is applied on change (blur or Enter)
}

/** Asserts the field shows this day and clock time (the result line and the Other day date). */
export async function expectTime(page: Page, groupName: string, local: string): Promise<void> {
  const g = group(page, groupName);
  const [d, t] = local.split('T') as [string, string];
  const [hh, mm] = t.split(':').map(Number) as [number, number];
  await expect(g.locator('input[type="date"]')).toHaveValue(d);
  await expect(g.locator('.field-hint')).toContainText(`${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh >= 12 ? 'PM' : 'AM'}`);
}
