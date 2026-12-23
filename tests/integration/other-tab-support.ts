// #137: a second tab whose write is slow. One raw transaction holds the entries store and a second one, queued behind it,
// stops or changes a timer. The app's own reads and writes queue behind both until release(). Raw writes do not notify
// the app's live queries, so the screen under test does not see them. Not a spec file. Synthetic data only.
import type { Page } from '@playwright/test';
import { STORE_DB } from './support';

/** Each change is a record to put: the stored record `from` with `set` and `details` laid over it. */
export interface Change {
  from: string;
  set?: Record<string, unknown>;
  details?: Record<string, unknown>;
}

export async function otherTab(page: Page, changes: Change[]) {
  await page.evaluate(
    ([name, list]) =>
      new Promise<void>((started, refused) => {
        const req = indexedDB.open(name);
        req.onerror = () => refused(new Error('open failed'));
        req.onsuccess = () => {
          const db = req.result;
          const hold = db.transaction('entries', 'readwrite').objectStore('entries');
          const tx = db.transaction('entries', 'readwrite');
          const store = tx.objectStore('entries');
          for (const c of list) {
            const g = store.get(c.from);
            g.onsuccess = () => {
              const rec = g.result as Record<string, unknown> & { details: object };
              store.put({ ...rec, ...(c.set ?? {}), details: { ...rec.details, ...(c.details ?? {}) } });
            };
          }
          const done = new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onabort = () => reject(new Error('the other tab’s write aborted'));
          });
          let held = true;
          (window as unknown as { __release: () => Promise<void> }).__release = () => {
            held = false;
            return done;
          };
          const spin = () => {
            const g = hold.get('none');
            g.onsuccess = () => {
              started();
              if (held) spin();
            };
          };
          spin();
        };
      }),
    [STORE_DB, changes] as [string, Change[]],
  );
  return { release: () => page.evaluate(() => (window as unknown as { __release: () => Promise<void> }).__release()) };
}
