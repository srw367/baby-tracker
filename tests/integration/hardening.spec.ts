import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { test, expect, devices, type BrowserContext, type Page } from '@playwright/test';

// #30 Sev 3 hardening from the #7 reviews, at the screen level (design entry-logging-ui 3.3, 4.5, 6.2, 9, 10).
//  - item 1 (F-04.24): a tampered or invalid RUNNING entry must not block logging. Applied reading: it is treated as not
//    running (the repository test F-04.23 pins the same), so Home still loads and a new timer can start in two taps.
//  - item 2 (F-01.19): past-feed minutes accept plain digits only; "1e1" and "0x10" are refused.
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
//
// SELECTOR ASSUMPTIONS: same as feed.spec.ts and sleep.spec.ts (Home buttons "Feed" and "Sleep"; chooser buttons "Left",
// "Night"; past feed rows are groups "Side 1" with a textbox named /minutes/i; Save; toast contains "logged").
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

// 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027 (hand-calculated)
const T = Date.parse('2027-01-16T03:00:00Z');
const MIN = 60_000;
const HOUR = 60 * MIN;
const STORE_DB = 'baby-tracker';
const NY = 'America/New_York';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const BAD_ID = '99999999-9999-4999-8999-999999999999';

async function open(page: Page, baseURL: string | undefined, hash = '') {
  await page.goto((baseURL ?? '/') + hash);
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
}
async function fixClock(context: BrowserContext, t: number = T) {
  await context.clock.install({ time: new Date(t) });
  await context.clock.setFixedTime(new Date(t));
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
async function putRaw(page: Page, store: string, rec: Record<string, unknown>) {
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

interface Stored {
  id: string;
  kind: string;
  running: number;
  deleted: number;
  details: Record<string, unknown>;
  start: number;
  end: number | null;
}
const entries = async (page: Page, kind: string) => (await getAll<Stored>(page, 'entries')).filter((e) => e.kind === kind && e.deleted === 0);

const main = (page: Page) => page.locator('main');
const btn = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name, exact: typeof name === 'string' });
const toast = (page: Page) => page.getByRole('status');
const goTo = (page: Page, hash: string) => page.evaluate((h) => (location.hash = h), hash);
const saveBtn = (page: Page) => main(page).getByRole('button', { name: 'Save', exact: true });

async function base(page: Page, kind: 'sleep' | 'feed') {
  const meta = (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((x) => x.key === 'deviceId');
  const t = T - 30 * MIN;
  return {
    id: BAD_ID,
    kind,
    schemaVersion: SCHEMA_VERSION,
    createdBy: meta!.value,
    createdAt: t,
    updatedAt: t,
    rev: null,
    deleted: 0,
    start: t,
    startZone: NY,
    end: null,
    endZone: null,
    running: 1,
    location: { placeId: 'home', name: 'Home' },
    comment: '',
    dirty: 1,
    localSeq: 1,
  };
}

type Tamper = { label: string; kind: 'sleep' | 'feed'; make: (b: Record<string, unknown>) => Record<string, unknown> };
const SEG = (zone: string) => ({ side: 'left', start: T - 30 * MIN, startZone: zone, end: null, endZone: null });
const TAMPERED: Tamper[] = [
  { label: 'a running sleep with a startZone that is not a time zone', kind: 'sleep', make: (b) => ({ ...b, startZone: 'Mars/Olympus_Mons', details: { type: 'night', rating: null, settleMinutes: null } }) },
  { label: 'a running sleep whose details are null', kind: 'sleep', make: (b) => ({ ...b, details: null }) },
  { label: 'a running sleep with an end set', kind: 'sleep', make: (b) => ({ ...b, end: T - 10 * MIN, endZone: NY, details: { type: 'nap', rating: null, settleMinutes: null } }) },
  { label: 'a running breast feed whose segments are not an array', kind: 'feed', make: (b) => ({ ...b, details: { method: 'breast', segments: {} } }) },
  { label: 'a running breast feed with a segment in a bad zone', kind: 'feed', make: (b) => ({ ...b, details: { method: 'breast', segments: [SEG('Nowhere/Land')] } }) },
  { label: 'a running bottle (a bottle has no timer)', kind: 'feed', make: (b) => ({ ...b, details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } } }) },
];

for (const c of TAMPERED) {
  test(`F-04.24 ${c.label}: Home still loads and a new ${c.kind === 'sleep' ? 'night sleep' : 'breast feed'} starts in two taps; the bad record is left untouched`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    const bad = c.make(await base(page, c.kind));
    await putRaw(page, 'entries', bad);
    await page.reload();
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible(); // no boot error, no crash on Home
    await expect(page.getByRole('button', { name: 'Sleep', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Feed', exact: true })).toBeVisible();

    if (c.kind === 'sleep') {
      await page.getByRole('button', { name: 'Sleep', exact: true }).click(); // tap 1
      await btn(page, 'Night').click(); // tap 2
      await expect(page).toHaveURL(new RegExp(`#/log/sleep/${UUID}$`));
    } else {
      await page.getByRole('button', { name: 'Feed', exact: true }).click(); // tap 1
      await btn(page, 'Left').click(); // tap 2
      await expect(page).toHaveURL(new RegExp(`#/log/feed/${UUID}$`));
    }
    const all = await entries(page, c.kind);
    expect(all).toHaveLength(2);
    const fresh = all.find((e) => e.id !== BAD_ID)!;
    expect(fresh.running).toBe(1);
    expect(fresh.start).toBe(T);
    const kept = all.find((e) => e.id === BAD_ID)!;
    expect(kept.running).toBe(1); // D-05: still there, not stopped, not deleted
    expect(kept.details).toEqual(bad.details);
    expect(kept.start).toBe(bad.start);
  });
}

test('F-04.24 with a tampered running feed in the store, the feed chooser opens and shows Left and Right (no crash, no stale card)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', { ...(await base(page, 'feed')), details: { method: 'breast', segments: {} } });
  await open(page, baseURL, '#/log/feed');
  await expect(btn(page, 'Left')).toBeVisible();
  await expect(btn(page, 'Right')).toBeVisible();
});

test('F-04.24 with a tampered running sleep in the store, the sleep chooser opens and shows Nap and Night; a past sleep can still be saved', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', { ...(await base(page, 'sleep')), startZone: 'Mars/Olympus_Mons', details: { type: 'night', rating: null, settleMinutes: null } });
  await open(page, baseURL, '#/log/sleep');
  await expect(btn(page, 'Nap')).toBeVisible();
  await expect(btn(page, 'Night')).toBeVisible();
  await goTo(page, '#/log/sleep/past');
  await main(page).getByRole('group', { name: 'Sleep type' }).getByRole('button', { name: 'Nap', exact: true }).click();
  await main(page).getByRole('group', { name: 'Start' }).getByRole('button', { name: /^[-−]1 h/ }).click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await entries(page, 'sleep')).filter((e) => e.running === 0)).toHaveLength(1);
});

// F-04.23 / F-04.24 at the route: a link or bookmark to a damaged running entry must not crash the app.
// The design (decisions for #8 and #30) says such a route shows the edit path's own message, so any one of the three
// edit-route messages is accepted here (exact texts from design F-07.9); the running screen and the edit form are not.
// The "end set" sleep and the running bottle are skipped: they are readable records that may open the edit form.
const GONE = /This entry was deleted\.|This entry can't be edited on this screen\.|Couldn't load this entry\. Try again\./;
for (const c of TAMPERED.filter((t) => !/end set|a bottle/.test(t.label))) {
  test(`F-04.23 / F-04.24 opening #/log/${c.kind}/<id> of ${c.label} directly: no crash, no running screen, a message and a way Home`, async ({ page, context, baseURL }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fixClock(context);
    await open(page, baseURL);
    await putRaw(page, 'entries', c.make(await base(page, c.kind)));
    await page.goto((baseURL ?? '/') + `#/log/${c.kind}/${BAD_ID}`);
    await page.reload(); // a fresh load straight onto the route
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible(); // not the boot error screen
    await expect(main(page)).toContainText(GONE);
    await expect(page.getByText(/running/)).toHaveCount(0);
    await expect(btn(page, 'Stop')).toHaveCount(0);
    await expect(saveBtn(page)).toHaveCount(0);
    await expect(btn(page, 'Home')).toBeVisible();
    await btn(page, 'Home').click();
    await expect(page.getByRole('button', { name: c.kind === 'sleep' ? 'Sleep' : 'Feed', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
    const kept = (await entries(page, c.kind)).find((e) => e.id === BAD_ID)!;
    expect(kept.running).toBe(1); // D-05: still there, untouched
  });
}

// ---------------------------------------------------------------- past-feed minutes: plain digits only

for (const bad of ['1e1', '0x10', '10.0', '+10', '1_0']) {
  test(`F-01.19 past feed minutes "${bad}" are refused ("Minutes are 1 to 120 for each side."), nothing is saved; "12" then saves`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed/past');
    await main(page).getByRole('group', { name: 'Time' }).getByRole('button', { name: /^[-−]1 h/ }).click();
    const row1 = main(page).getByRole('group', { name: 'Side 1' });
    await row1.getByRole('textbox', { name: /minutes/i }).fill(bad);
    await saveBtn(page).click();
    await expect(page.getByText('Minutes are 1 to 120 for each side.')).toBeVisible();
    expect(await entries(page, 'feed')).toHaveLength(0);
    await expect(saveBtn(page)).toBeEnabled();

    await row1.getByRole('textbox', { name: /minutes/i }).fill('12');
    await saveBtn(page).click();
    await expect(toast(page)).toContainText(/logged/);
    const all = await entries(page, 'feed');
    expect(all).toHaveLength(1);
    const segs = (all[0]!.details as { segments: Array<{ start: number; end: number }> }).segments;
    expect(segs).toHaveLength(1);
    expect(segs[0]!.end - segs[0]!.start).toBe(12 * MIN);
    expect(segs[0]!.start).toBe(T - HOUR);
  });
}

test('F-01.19 a bad value in the second row is refused too, and the first row stays as typed', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/past');
  await main(page).getByRole('group', { name: 'Time' }).getByRole('button', { name: /^[-−]1 h/ }).click();
  await main(page).getByRole('group', { name: 'Side 1' }).getByRole('textbox', { name: /minutes/i }).fill('12');
  await btn(page, '+ Add side').click();
  await main(page).getByRole('group', { name: 'Side 2' }).getByRole('textbox', { name: /minutes/i }).fill('1e1');
  await saveBtn(page).click();
  await expect(page.getByText('Minutes are 1 to 120 for each side.')).toBeVisible();
  await expect(main(page).getByRole('group', { name: 'Side 1' }).getByRole('textbox', { name: /minutes/i })).toHaveValue('12');
  expect(await entries(page, 'feed')).toHaveLength(0);
});

// ---------------------------------------------------------------- F-04.28 (#35): an entry the screens cannot render, opened by link
// Design entry-logging-ui 6.5 (canEdit / editBlock) and ADR 0026: the screen shows EXACTLY "Couldn't load this entry. Try again."
// with a Home button: not blank, not the running screen, not the edit form; no uncaught error; the record is unchanged (D-05).
// (The F-04.23 / F-04.24 route tests above accept any of the three edit-route messages; these pin the one for unreadable records.)
const COULDNT_LOAD = "Couldn't load this entry. Try again.";
const UNREADABLE: Tamper[] = [
  { label: 'a running breast feed with details null', kind: 'feed', make: (b) => ({ ...b, details: null }) },
  { label: 'a running breast feed with details {}', kind: 'feed', make: (b) => ({ ...b, details: {} }) },
  { label: 'a running breast feed with segments not an array', kind: 'feed', make: (b) => ({ ...b, details: { method: 'breast', segments: {} } }) },
  { label: 'a running sleep with details null', kind: 'sleep', make: (b) => ({ ...b, details: null }) },
  { label: 'a running sleep with location null', kind: 'sleep', make: (b) => ({ ...b, location: null, details: { type: 'night', rating: null, settleMinutes: null } }) },
  { label: 'a running breast feed whose comment is a number', kind: 'feed', make: (b) => ({ ...b, comment: 42, details: { method: 'breast', segments: [SEG(NY)] } }) },
  { label: 'a running sleep with a startZone that is not a time zone', kind: 'sleep', make: (b) => ({ ...b, startZone: 'Mars/Olympus_Mons', details: { type: 'night', rating: null, settleMinutes: null } }) },
];
for (const c of UNREADABLE) {
  test(`F-04.28 opening #/log/${c.kind}/<id> of ${c.label}: "${COULDNT_LOAD}" and a Home button; no running screen, no edit form, no uncaught error, record unchanged`, async ({ page, context, baseURL }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fixClock(context);
    await open(page, baseURL);
    const bad = c.make(await base(page, c.kind));
    await putRaw(page, 'entries', bad);
    await page.goto((baseURL ?? '/') + `#/log/${c.kind}/${BAD_ID}`);
    await page.reload(); // a fresh load straight onto the route
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible(); // not the boot error screen, not blank
    await expect(main(page).getByText(COULDNT_LOAD)).toBeVisible();
    await expect(page.getByText(/running/)).toHaveCount(0);
    await expect(page.getByText(/^Edit (sleep|feed|diaper|bottle)$/)).toHaveCount(0);
    await expect(btn(page, /^Stop/)).toHaveCount(0);
    await expect(saveBtn(page)).toHaveCount(0);
    await expect(btn(page, 'Home')).toBeVisible();
    await btn(page, 'Home').click();
    await expect(page.getByRole('button', { name: c.kind === 'sleep' ? 'Sleep' : 'Feed', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
    const kept = (await getAll<Record<string, unknown>>(page, 'entries')).find((e) => e.id === BAD_ID)!;
    expect(kept).toEqual(bad); // D-05: stored exactly as it was, not repaired, not stopped, not deleted
  });
}
