import { test, expect, devices, type Page } from '@playwright/test';

// #26 verifier findings on #6: the edit screen (design 4.8), dark mode (5.4) and touch targets (N-01).
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
// Selector assumptions are the same as diaper.spec.ts. The edit route is #/log/diaper/<id>, title "Edit diaper",
// Save button "Save", success toast "Diaper updated".
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

// 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027 = 9:00 PM CST (Chicago) on 15 Jan (hand-calculated)
const T = new Date('2027-01-16T03:00:00Z');
const STORE_DB = 'baby-tracker';

async function open(page: Page, baseURL: string | undefined, hash = '') {
  await page.goto((baseURL ?? '/') + hash);
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
}
async function fixClock(page: Page) {
  await page.clock.install({ time: T });
  await page.clock.setFixedTime(T);
}
async function goTo(page: Page, hash: string) {
  await page.evaluate((h) => (location.hash = h), hash);
}
async function getAll<R = Record<string, unknown>>(page: Page, store: string): Promise<R[]> {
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
interface StoredEntry {
  id: string;
  start: number;
  startZone: string;
  details: { type: string };
  location: { placeId: string | null; name: string };
  deleted: number;
}
const entries = async (page: Page) => (await getAll<StoredEntry>(page, 'entries')).filter((e) => e.deleted === 0);

/** Rewrites one stored entry (test setup only: stands in for data from another zone or kind). */
async function patchStored(page: Page, id: string, patch: Record<string, unknown>) {
  await page.evaluate(
    ([db, key, p]) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(db as string);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          const tx = req.result.transaction('entries', 'readwrite');
          const st = tx.objectStore('entries');
          const g = st.get(key as string);
          g.onsuccess = () => st.put({ ...(g.result as object), ...(p as object) });
          tx.oncomplete = () => {
            req.result.close();
            resolve();
          };
          tx.onerror = () => reject(new Error('write failed'));
        };
      }),
    [STORE_DB, id, patch] as [string, string, Record<string, unknown>],
  );
}

const chip = (page: Page, name: string | RegExp) => page.locator('main').getByRole('button', { name });
const type = (page: Page, t: 'Wet' | 'Dirty' | 'Both') => page.locator('main').getByRole('button', { name: t, exact: true });
const toast = (page: Page) => page.getByRole('status');
const save = (page: Page) => page.locator('main').getByRole('button', { name: 'Save', exact: true });
const settingsRow = (page: Page, name: string) => page.locator('main li').filter({ has: page.locator('bdi', { hasText: name }) });

async function withPlaces(page: Page, baseURL: string | undefined, ...names: string[]) {
  await open(page, baseURL, '#/settings');
  for (const n of names) {
    await page.getByRole('textbox', { name: /add place/i }).fill(n);
    await page.getByRole('button', { name: 'Add' }).click();
  }
}
async function logWet(page: Page, baseURL: string | undefined) {
  await open(page, baseURL, '#/log/diaper');
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  return (await entries(page))[0]!;
}

const lum = (rgb: string) => {
  const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('F-07.8 the toast Edit opens the edit form; Wet to Dirty then Save updates the one entry, no duplicate', async ({ page, baseURL }) => {
  const first = await logWet(page, baseURL);
  await toast(page).getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByText('Edit diaper')).toBeVisible();
  expect(new URL(page.url()).hash).toBe(`#/log/diaper/${first.id}`);
  await expect(type(page, 'Wet')).toHaveAttribute('aria-pressed', 'true');
  await type(page, 'Dirty').click();
  await save(page).click();
  await expect(toast(page)).toContainText('Diaper updated');
  const all = await entries(page);
  expect(all).toHaveLength(1);
  expect(all[0]!.id).toBe(first.id);
  expect(all[0]!.details.type).toBe('dirty');
  expect(all[0]!.start).toBe(first.start);
  expect(await getAll(page, 'entries')).toHaveLength(1); // no soft-deleted copy either
});

test('F-06.8 edit reads and writes the picker in the entry own zone (Chicago), not the device zone (New York); startZone is kept', async ({ page, baseURL }) => {
  await fixClock(page);
  const first = await logWet(page, baseURL);
  expect(first.start).toBe(T.getTime());
  // pretend it was logged on a phone in Chicago (CST = UTC-6): 9:00 PM on 15 Jan
  await patchStored(page, first.id, { startZone: 'America/Chicago' });
  await goTo(page, `#/log/diaper/${first.id}`);
  const picker = page.locator('main input[type="datetime-local"]');
  await expect(picker).toHaveValue('2027-01-15T21:00'); // not 22:00, the device zone
  // 8:30 PM Chicago = 2027-01-16T02:30Z
  await picker.fill('2027-01-15T20:30');
  await save(page).click();
  await expect(toast(page)).toContainText('Diaper updated');
  const [e] = await entries(page);
  expect(e!.start).toBe(Date.UTC(2027, 0, 16, 2, 30));
  expect(e!.startZone).toBe('America/Chicago');
});

test('N-01.1 on the edit screen every button, chip, input and textarea is at least 60 px tall', async ({ page, baseURL }) => {
  const first = await logWet(page, baseURL);
  await goTo(page, `#/log/diaper/${first.id}`);
  await expect(page.getByText('Edit diaper')).toBeVisible();
  await page.getByRole('button', { name: 'Add a comment' }).click();
  const controls = page.locator('main button:visible, main input:visible:not([type="checkbox"]), main textarea:visible, main select:visible');
  const n = await controls.count();
  expect(n).toBeGreaterThanOrEqual(10); // 3 type + 6 time + location chips + comment + Save
  for (let i = 0; i < n; i++) {
    const el = controls.nth(i);
    const box = await el.boundingBox();
    const label = (await el.textContent())?.trim() || (await el.getAttribute('aria-label')) || (await el.evaluate((e) => e.tagName));
    expect(box!.height, `control "${label}"`).toBeGreaterThanOrEqual(60);
  }
});

test.describe('N-01.2 dark mode scan', () => {
  test.use({ colorScheme: 'dark' });

  async function scan(page: Page) {
    expect(lum(await page.evaluate(() => getComputedStyle(document.body).backgroundColor))).toBe(0);
    const rows = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of Array.from(document.body.querySelectorAll('*'))) {
        // the visually hidden checkbox in the location field (location-field.ts:41) is not shown
        if (el instanceof HTMLInputElement && el.type === 'checkbox') continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        out.push(`${el.tagName}|${cs.color}|${cs.backgroundColor}|${el.closest('[data-chart="night-bar"]') ? 1 : 0}`);
      }
      return out;
    });
    expect(rows.length).toBeGreaterThan(10);
    for (const row of rows) {
      const [tag, color, bgc, chart] = row.split('|') as [string, string, string, string];
      expect(lum(color), `${tag} text ${color}`).toBeLessThanOrEqual(0.4);
      if (!/rgba\(.*,\s*0\)$/.test(bgc)) expect(lum(bgc), `${tag} background ${bgc}`).toBeLessThanOrEqual(chart === '1' ? 0.4 : 0.012);
    }
  }

  test('N-01.2 dark scan on the diaper form (comment open, a place selected so the default row shows)', async ({ page, baseURL }) => {
    await withPlaces(page, baseURL, 'Park');
    await goTo(page, '#/log/diaper');
    await page.getByRole('button', { name: 'Add a comment' }).click();
    await chip(page, 'Park').click();
    await expect(page.getByRole('checkbox', { name: /until I clear it/i })).toBeAttached();
    await scan(page);
  });

  test('N-01.2 dark scan on the edit form', async ({ page, baseURL }) => {
    const first = await logWet(page, baseURL);
    await goTo(page, `#/log/diaper/${first.id}`);
    await expect(page.getByText('Edit diaper')).toBeVisible();
    await scan(page);
  });

  test('N-01.2 dark scan on Settings', async ({ page, baseURL }) => {
    await withPlaces(page, baseURL, 'Park');
    await expect(settingsRow(page, 'Park')).toBeVisible();
    await scan(page);
  });
});

test('F-19.14 an edit of an entry whose place was removed does not offer "until I clear it" (hidden or disabled)', async ({ page, baseURL }) => {
  await withPlaces(page, baseURL, 'Park');
  await goTo(page, '#/log/diaper');
  await chip(page, 'Park').click();
  await type(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  const e = (await entries(page))[0]!;
  expect(e.location.name).toBe('Park');
  await goTo(page, '#/settings');
  await settingsRow(page, 'Park').getByRole('button', { name: 'Remove' }).click();
  await settingsRow(page, 'Park').getByRole('button', { name: 'Remove' }).click(); // inline confirm
  await expect(settingsRow(page, 'Park')).toHaveCount(0);
  await goTo(page, `#/log/diaper/${e.id}`);
  await expect(page.getByText('Edit diaper')).toBeVisible();
  const box = page.getByRole('checkbox', { name: /until I clear it/i });
  // either way it cannot make a removed place the default
  if (await box.isVisible()) await expect(box).toBeDisabled();
});

// #27 item 4: exact messages, and each test waits for the edit route to settle before it reads text, so the
// previous screen's text can never satisfy an assertion. The wording is the app's own (not user text).
test.describe('F-07.9 the edit screen gives each failure its own message', () => {
  const DELETED = 'This entry was deleted.';
  const WRONG_KIND = "This entry can't be edited on this screen.";
  const LOAD_ERROR = "Couldn't load this entry. Try again.";
  const failLoads = (page: Page) =>
    page.evaluate(() => {
      const orig = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (this: IDBObjectStore, ...a: Parameters<IDBObjectStore['get']>) {
        if (this.name === 'entries') throw new DOMException('synthetic failure', 'UnknownError');
        return orig.apply(this, a);
      };
    });
  /** Go to the edit route and wait until the route is current and exactly one of the three messages (or the form) is on screen. */
  async function openEdit(page: Page, id: string) {
    await goTo(page, `#/log/diaper/${id}`);
    await expect.poll(() => new URL(page.url()).hash).toBe(`#/log/diaper/${id}`);
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  }
  const only = async (page: Page, shown: string) => {
    await expect(page.locator('main').getByText(shown, { exact: true })).toBeVisible();
    for (const other of [DELETED, WRONG_KIND, LOAD_ERROR].filter((m) => m !== shown)) {
      await expect(page.locator('main').getByText(other, { exact: true })).toHaveCount(0);
    }
    await expect(page.getByText('Edit diaper')).toHaveCount(0); // not the edit form
  };

  test('F-07.9 a deleted entry says exactly "This entry was deleted." (control case)', async ({ page, baseURL }) => {
    const first = await logWet(page, baseURL);
    await patchStored(page, first.id, { deleted: 1 });
    await openEdit(page, first.id);
    await only(page, DELETED);
  });

  test('F-07.9 the id of an entry of another kind says the wrong-kind message (cannot be edited on this screen)', async ({ page, baseURL }) => {
    const first = await logWet(page, baseURL);
    await patchStored(page, first.id, { kind: 'feed', details: { type: 'bottle' } });
    await openEdit(page, first.id);
    await only(page, WRONG_KIND);
  });

  test('F-07.9 a load error says the load-error message (could not load this entry, try again)', async ({ page, baseURL }) => {
    const first = await logWet(page, baseURL);
    await open(page, baseURL);
    await failLoads(page);
    await openEdit(page, first.id);
    await only(page, LOAD_ERROR);
  });

  test('F-07.9 the wrong-kind message and the load-error message are different texts, each with a Home button', async ({ page, baseURL }) => {
    const first = await logWet(page, baseURL);
    await patchStored(page, first.id, { kind: 'feed', details: { type: 'bottle' } });
    await openEdit(page, first.id);
    await only(page, WRONG_KIND);
    await expect(page.locator('main').getByRole('button', { name: 'Home' })).toBeVisible();
    await patchStored(page, first.id, { kind: 'diaper', details: { type: 'wet' } });
    await failLoads(page);
    await goTo(page, '#/');
    await expect(page.getByRole('button', { name: 'Diaper' })).toBeVisible(); // left the edit route
    await openEdit(page, first.id);
    await only(page, LOAD_ERROR);
    await expect(page.locator('main').getByRole('button', { name: 'Home' })).toBeVisible();
    expect(WRONG_KIND).not.toBe(LOAD_ERROR);
  });
});
