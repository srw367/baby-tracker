// Shared helpers for the D-12 browser specs (twice-*.spec.ts). Not a spec file. Synthetic data only: the other phone is
// OTHER, parent names are Alex and Robin. The clock is fixed at T = 2027-01-16T03:00Z (10:00 PM EST, 15 Jan 2027).
//
// SELECTOR ASSUMPTIONS (docs/design/same-event.md 3 and 4 give the wording, not the markup):
//  - Every answer is a <button> in <main> whose name is the label of the wireframes ("Keep only 1 · 2:20 AM").
//  - The first line of a question is under a heading "Logged twice?" or "Deleted"; a counter reads "1 of 3".
//  - The second step of "One dose" / "Leave deleted" has the buttons "Remove" or "Leave deleted", and "Cancel".
//  - A flagged Timeline row is an li.timeline-row that holds the flag text and its own button "Check".
//  - With nothing to ask the screen says "Nothing left to check."
import { expect } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { btn, deviceId, fixClock, getAll, main, open, putRaw, STORE_DB, T } from './transfer-support';

export * from './transfer-support';

export const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;
/** 2:20 AM EST on 15 Jan 2027, as in the wireframes of the design. */
export const T0 = Date.parse('2027-01-15T07:20:00Z');
export const TODAY = '2027-01-15';
export const eid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export type Rec = Record<string, unknown>;
/** 'me' is this phone. */
export type By = 'me' | 'other';
const record = (n: number, by: By, kind: string, start: number, details: Rec, over: Rec): Rec => ({
  id: eid(n), kind, schemaVersion: SCHEMA_VERSION, createdBy: by, createdAt: start, updatedAt: start, rev: null, deleted: 0,
  start, startZone: 'America/New_York', end: null, endZone: null, running: 0,
  location: { placeId: 'home', name: 'Home' }, comment: '', details, ...over,
});
export const diaper = (n: number, by: By, start: number, type = 'wet', over: Rec = {}) => record(n, by, 'diaper', start, { type }, over);
export const med = (n: number, by: By, start: number, ml = 2.5, name = 'Tylenol', over: Rec = {}) =>
  record(n, by, 'medicine', start, { medicineName: name, medicineProductId: null, dose: { value: ml, unit: 'ml' }, temperatureEntryId: null }, over);
export const solids = (n: number, by: By, start: number, food: string, over: Rec = {}) =>
  record(n, by, 'solids', start, { food, liking: null, reaction: 'none', amount: null, mixedWith: null }, over);
export const del = (r: Rec): Rec => ({ ...r, deleted: 1 });

export const pair = {
  two: (x: Rec, y: Rec) => `pair:two:${[x.id, y.id].sort().join(':')}`,
  one: (removed: Rec, kept: Rec) => `pair:one:${removed.id}:${kept.id}`,
  back: (original: Rec, copy: Rec) => `pair:back:${original.id}:${copy.id}`,
};

/** Puts entries and true `pair:` records into the open app's database, the app not told. */
export async function seed(page: Page, entries: Rec[], keys: string[] = []) {
  const mine = await deviceId(page);
  const rows = entries.map((e) => ({
    ...e,
    createdBy: e.createdBy === 'me' ? mine : e.createdBy === 'other' ? OTHER : e.createdBy,
    dirty: 1,
    localSeq: 1,
  }));
  const settings = keys.map((key) => ({ key, value: true, schemaVersion: SCHEMA_VERSION, updatedAt: T, rev: null, dirty: 1, localSeq: 1 }));
  await page.evaluate(
    ([db, es, ss]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(db as string);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const tx = req.result.transaction(['entries', 'sharedSettings'], 'readwrite');
          for (const r of es as object[]) tx.objectStore('entries').put(r);
          for (const r of ss as object[]) tx.objectStore('sharedSettings').put(r);
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('write failed'));
        };
      }),
    [STORE_DB, rows, settings] as const,
  );
}
/** A fresh app with these rows, on `hash`. */
export async function start(page: Page, context: BrowserContext, baseURL: string | undefined, entries: Rec[], hash: string, keys: string[] = []) {
  await fixClock(context);
  await open(page, baseURL, '#/');
  await seed(page, entries, keys);
  await open(page, baseURL, hash);
}

export const heading = (page: Page, name: 'Logged twice?' | 'Deleted') => main(page).getByRole('heading', { name, exact: true });
export const counter = (page: Page, text: string) => main(page).getByText(text, { exact: true });
export const keepOnly = (page: Page, n: 1 | 2, time: string) => btn(page, `Keep only ${n} \u00b7 ${time}`);
export const keepBoth = (page: Page) => btn(page, 'Keep both');
export const bringBack = (page: Page, n: 1 | 2, time: string) => btn(page, `Bring back ${n} \u00b7 ${time}`);
export const leaveBoth = (page: Page) => btn(page, 'Leave both deleted');
export const backButton = (page: Page) => page.getByRole('button', { name: /^(\u2039 )?Back$/ }).or(page.getByRole('link', { name: /^(\u2039 )?Back$/ }));
export const allButtons = (page: Page) => main(page).getByRole('button');

/** A parent's pause: a new button under the finger that was just there is ignored for 400 ms (ADR 0050). */
export async function tap(page: Page, button: ReturnType<typeof btn>) {
  await page.waitForTimeout(450);
  await button.click();
}
export const entriesNow = async (page: Page) => getAll<Rec>(page, 'entries');
export const liveIds = async (page: Page) => (await entriesNow(page)).filter((e) => e.deleted === 0).map((e) => e.id).sort();
export const pairsNow = async (page: Page) =>
  Object.fromEntries((await getAll<Rec>(page, 'sharedSettings')).filter((s) => String(s.key).startsWith('pair:')).map((s) => [s.key, s.value]));
export async function expectNothingWritten(page: Page, before: Rec[]) {
  expect(await entriesNow(page)).toEqual(before);
  expect(await pairsNow(page)).toEqual({});
}
