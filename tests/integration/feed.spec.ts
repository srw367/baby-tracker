import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { test, expect, devices, type BrowserContext, type Page } from '@playwright/test';
import { expectTime, open, setTime, writeUnseen } from './support';

// #7 log a feed (F-01 no solids, F-04, F-06, F-08; design entry-logging-ui 5.1, 6.2, 6.3, 6.5, 10).
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
// Stored data is read with the raw IndexedDB API (no test hooks in the app).
//
// SELECTOR ASSUMPTIONS (the design gives wording, not markup); the sw-engineer should match them or tell the PM:
//  - Home: button "Feed" (exact) -> #/log/feed. The Home timers section is <section aria-label="Running timers">.
//  - Chooser (#/log/feed), buttons in <main>: "Left", "Right" (exact; each starts a timer at once),
//    "Repeat last bottle · <amount> <unit> <milk>" (only when a bottle exists; matched by /^Repeat last bottle/),
//    "Bottle…" (/^Bottle/), "Past feed…" (/^Past feed/). Time chips as in diaper.spec.ts, in a group named "Time".
//  - Running screen (#/log/feed/<uuid>): heading "Breast feed · running"; buttons "Switch to Left|Right" and "Stop"
//    (exact); an "Ended" group with the same chips and one datetime-local input; elapsed as m:ss or h:mm:ss text.
//  - Home timer card for a running breast feed: text "Breast · Right" with the elapsed time and the buttons
//    "Switch to Left|Right" and "Stop" (one tap each).
//  - Bottle form (#/log/feed/bottle): textbox named /amount/i, toggle buttons "Breast milk" and "Formula"
//    (aria-pressed), a "Save" button. Success toast contains "logged"; the form's validation text is exactly
//    "Enter the amount." / "Choose breast milk or formula." / "Between 0.5 and 32 oz." / "Between 5 and 1,000 ml.".
//  - Past feed form (#/log/feed/past): the "Time" group with the picker; rows are role=group named "Side 1",
//    "Side 2"; each has buttons "Left"/"Right" (aria-pressed) and a textbox named /minutes/i; "+ Add side"; "Save".
//  - Already-running bar: text matching /already running/ with buttons "Open it" and "Stop it and start new".
//  - Edit screens: titles "Edit bottle" and "Edit feed", Save button "Save", toasts "Bottle updated" / "Feed updated".
//  - The Home timer card for a feed running over 24 h says "Running over 24 h"; its button opens the running screen.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

// 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027 (hand-calculated)
const T = Date.parse('2027-01-16T03:00:00Z');
const MIN = 60_000;
const HOUR = 60 * MIN;
const STORE_DB = 'baby-tracker';
const NY = 'America/New_York';
const CHI = 'America/Chicago';
const UUID_URL = /#\/log\/feed\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Fixed clock for the whole context: Date.now() is `t` until setNow moves it. */
async function fixClock(context: BrowserContext, t: number = T) {
  await context.clock.install({ time: new Date(t) });
  await context.clock.setFixedTime(new Date(t));
}
const setNow = (context: BrowserContext, t: number) => context.clock.setFixedTime(new Date(t));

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

interface Seg {
  side: 'left' | 'right';
  start: number;
  startZone: string;
  end: number | null;
  endZone: string | null;
}
interface StoredFeed {
  id: string;
  kind: string;
  details:
    | { method: 'breast'; segments: Seg[] }
    | { method: 'bottle'; milk: 'breast_milk' | 'formula'; amount: { value: number; unit: 'oz' | 'ml' } };
  start: number;
  startZone: string;
  end: number | null;
  endZone: string | null;
  running: number;
  comment: string;
  location: { placeId: string | null; name: string };
  deleted: number;
}
const feeds = async (page: Page) => (await getAll<StoredFeed>(page, 'entries')).filter((e) => e.kind === 'feed' && e.deleted === 0);
const segs = (e: StoredFeed) => (e.details.method === 'breast' ? e.details.segments : []);

const main = (page: Page) => page.locator('main');
const btn = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name, exact: typeof name === 'string' });
const timeChip = (page: Page, label: RegExp) => main(page).getByRole('group', { name: 'Time' }).getByRole('button', { name: label });
const timers = (page: Page) => page.locator('section[aria-label="Running timers"]');
const toast = (page: Page) => page.getByRole('status');
const goTo = (page: Page, hash: string) => page.evaluate((h) => (location.hash = h), hash);
const home = (page: Page) => page.getByRole('button', { name: 'Feed', exact: true });
const saveBtn = (page: Page) => main(page).getByRole('button', { name: 'Save', exact: true });
const amountBox = (page: Page) => main(page).getByRole('textbox', { name: /amount/i });

/** Writes a running breast feed straight into IndexedDB (the app is not told): stands in for a second phone or a stale screen. */
async function seedRunningFeed(page: Page, id: string, start: number, side: 'left' | 'right' = 'right') {
  const meta = (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((x) => x.key === 'deviceId');
  await putRaw(page, 'entries', {
    id,
    kind: 'feed',
    schemaVersion: SCHEMA_VERSION,
    createdBy: meta!.value,
    createdAt: start,
    updatedAt: start,
    rev: null,
    deleted: 0,
    start,
    startZone: NY,
    end: null,
    endZone: null,
    running: 1,
    location: { placeId: 'home', name: 'Home' },
    comment: '',
    details: { method: 'breast', segments: [{ side, start, startZone: NY, end: null, endZone: null }] },
    dirty: 1,
    localSeq: 1,
  });
}
const SEEDED = '77777777-7777-4777-8777-777777777777';

/** Home -> Feed -> Left or Right: exactly two taps. Waits for the running screen. */
async function startFeed(page: Page, side: 'Left' | 'Right') {
  await home(page).click(); // tap 1
  await btn(page, side).click(); // tap 2
  await expect(page).toHaveURL(UUID_URL);
}
async function logBottle(page: Page, milk: 'Breast milk' | 'Formula', amount: string) {
  await goTo(page, '#/log/feed/bottle');
  await amountBox(page).fill(amount);
  await btn(page, milk).click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
}

// ---------------------------------------------------------------- breast feed: start, switch, stop

test('F-01.12 / F-04 Home > Feed > Left: two taps start a running feed with one open left segment', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  const all = await feeds(page);
  expect(all).toHaveLength(1);
  const [e] = all;
  expect(e!.running).toBe(1);
  expect(e!.end).toBeNull();
  expect(e!.start).toBe(T);
  expect(e!.startZone).toBe(NY);
  expect(e!.location).toEqual({ placeId: 'home', name: 'Home' });
  expect(e!.comment).toBe('');
  expect(segs(e!)).toEqual([{ side: 'left', start: T, startZone: NY, end: null, endZone: null }]);
  await expect(page.getByText('Breast feed · running')).toBeVisible();
});

test('F-01.12 Right starts a right segment in two taps', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Right');
  expect(segs((await feeds(page))[0]!).map((s) => s.side)).toEqual(['right']);
});

test('F-01.12 Left, Switch to Right, reload, still Right; Stop: segments left then right, both closed, entry end = last segment end', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await setNow(context, T + 10 * MIN);
  await btn(page, 'Switch to Right').click();
  await expect(btn(page, 'Switch to Left')).toBeVisible();
  let [e] = await feeds(page);
  expect(segs(e!)).toEqual([
    { side: 'left', start: T, startZone: NY, end: T + 10 * MIN, endZone: NY },
    { side: 'right', start: T + 10 * MIN, startZone: NY, end: null, endZone: null },
  ]);

  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(page.getByText('Breast feed · running')).toBeVisible();
  await expect(btn(page, 'Switch to Left')).toBeVisible(); // still on Right

  await setNow(context, T + 22 * MIN);
  await btn(page, 'Stop').click();
  await expect.poll(async () => (await feeds(page))[0]!.running).toBe(0);
  [e] = await feeds(page);
  expect(segs(e!).map((s) => [s.side, s.start, s.end])).toEqual([
    ['left', T, T + 10 * MIN],
    ['right', T + 10 * MIN, T + 22 * MIN],
  ]);
  expect(e!.end).toBe(T + 22 * MIN);
  expect(e!.endZone).toBe(NY);
  expect(e!.start).toBe(T);
  expect(await getAll(page, 'entries')).toHaveLength(1); // one entry, not one per side
});

test('F-01.12 switching sides several times keeps one entry with a segment per switch (L, R, L)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await setNow(context, T + 5 * MIN);
  await btn(page, 'Switch to Right').click();
  await expect(btn(page, 'Switch to Left')).toBeVisible();
  await setNow(context, T + 9 * MIN);
  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await btn(page, 'Switch to Left').click();
  await expect(btn(page, 'Switch to Right')).toBeVisible();
  await setNow(context, T + 12 * MIN);
  await btn(page, 'Stop').click();
  await expect.poll(async () => (await feeds(page))[0]!.running).toBe(0);
  const [e] = await feeds(page);
  expect(segs(e!).map((s) => [s.side, s.start - T, (s.end ?? 0) - T])).toEqual([
    ['left', 0, 5 * MIN],
    ['right', 5 * MIN, 9 * MIN],
    ['left', 9 * MIN, 12 * MIN],
  ]);
  expect(await getAll(page, 'entries')).toHaveLength(1);
});

test('F-04.13 start a feed, close the page, move the clock 10 min, open a new page: the Home card shows 10:00', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await page.close();
  await setNow(context, T + 10 * MIN);
  const again = await context.newPage();
  await open(again, baseURL);
  await expect(timers(again)).toContainText('Breast');
  await expect(timers(again)).toContainText('10:00');
  expect((await feeds(again))[0]!.running).toBe(1);
});

test('F-04.13 the running screen after a reload also resumes from the stored UTC start (10:00 after 10 min)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Right');
  await setNow(context, T + 10 * MIN);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(main(page)).toContainText('10:00');
});

test('F-04.21 from the Home card: Switch is one tap, Stop is one tap; Stop shows a toast with Edit', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await goTo(page, '#/');
  await expect(timers(page)).toContainText('Breast · Left');
  await setNow(context, T + 6 * MIN);
  await timers(page).getByRole('button', { name: 'Switch to Right', exact: true }).click(); // 1 tap
  await expect(timers(page)).toContainText('Breast · Right');
  expect(segs((await feeds(page))[0]!).map((s) => s.side)).toEqual(['left', 'right']);
  await setNow(context, T + 15 * MIN);
  await timers(page).getByRole('button', { name: 'Stop', exact: true }).click(); // 1 tap
  await expect(toast(page)).toContainText(/stopped/i);
  await expect(toast(page).getByRole('button', { name: 'Edit' })).toBeVisible();
  const [e] = await feeds(page);
  expect(e!.running).toBe(0);
  expect(e!.end).toBe(T + 15 * MIN);
  await expect(timers(page)).not.toContainText('Breast');
});

test('F-04.15 Stop with "Ended -5 min" stores end = the tap time - 5 min on the entry and on the last segment', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await setNow(context, T + 20 * MIN);
  await main(page).getByRole('group', { name: 'Ended' }).getByRole('button', { name: /^[-−]5 min/ }).click();
  await btn(page, 'Stop').click();
  await expect.poll(async () => (await feeds(page))[0]!.running).toBe(0);
  const [e] = await feeds(page);
  expect(e!.end).toBe(T + 15 * MIN);
  expect(segs(e!)[0]!.end).toBe(T + 15 * MIN);
});

test('F-04.15 an end before the start is refused with "The end is before the start." and the timer keeps running', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await setNow(context, T + 3 * MIN);
  await main(page).getByRole('group', { name: 'Ended' }).getByRole('button', { name: /^[-−]15 min/ }).click(); // 12 min before the start
  await btn(page, 'Stop').click();
  await expect(page.getByRole('alert').filter({ hasText: 'The end is before the start.' })).toBeVisible();
  expect((await feeds(page))[0]!.running).toBe(1);
});

test('F-04.20 Back from a running screen leaves at once (it saves as you go); the timer keeps running and shows on Home', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByText('Discard this entry?')).toHaveCount(0);
  await expect(timers(page)).toContainText('Breast · Left');
  expect((await feeds(page))[0]!.running).toBe(1);
});

test('F-04.19 a double tap on Left starts exactly one feed', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  await btn(page, 'Left').dblclick();
  await expect(page).toHaveURL(UUID_URL);
  await page.waitForTimeout(300);
  expect(await feeds(page)).toHaveLength(1);
});

// ---------------------------------------------------------------- only one running feed

test('F-04.14 with a feed running, the chooser shows it (side, Switch, Stop, Open) instead of Left and Right', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await goTo(page, '#/log/feed');
  await expect(btn(page, 'Left')).toHaveCount(0);
  await expect(btn(page, 'Right')).toHaveCount(0);
  await expect(main(page)).toContainText('Left'); // the running side is shown
  await expect(btn(page, 'Switch to Right')).toBeVisible();
  await expect(btn(page, 'Stop')).toBeVisible();
  await expect(btn(page, /^Open/)).toBeVisible();
  await btn(page, /^Open/).click();
  await expect(page).toHaveURL(UUID_URL);
});

test('F-04.14 a forced conflict (a feed already running that this screen did not know about): tapping Left shows "already running"; nothing is stopped without a tap', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed'); // chooser open: Left/Right shown
  await expect(btn(page, 'Left')).toBeVisible();
  await writeUnseen(page, () => seedRunningFeed(page, SEEDED, T - 5 * MIN)); // raw write: this screen is not notified, so it is stale
  await btn(page, 'Left').click();
  await expect(page.getByText(/already running/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open it' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop it and start new' })).toBeVisible();
  const all = await feeds(page);
  expect(all).toHaveLength(1);
  expect(all[0]!.running).toBe(1); // untouched
});

test('F-04.14 "Stop it and start new" stops the old feed and starts the new one on the chosen side; only one feed is running', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  await writeUnseen(page, () => seedRunningFeed(page, SEEDED, T - 5 * MIN));
  await setNow(context, T + 4 * MIN);
  await btn(page, 'Left').click();
  await page.getByRole('button', { name: 'Stop it and start new' }).click();
  await expect.poll(async () => (await feeds(page)).length).toBe(2);
  const all = (await feeds(page)).sort((x, y) => x.start - y.start);
  expect(all[0]!.id).toBe(SEEDED);
  expect(all[0]!.running).toBe(0);
  expect(all[0]!.end).toBe(T + 4 * MIN);
  expect(all[1]!.running).toBe(1);
  expect(segs(all[1]!).map((x) => x.side)).toEqual(['left']);
  expect(all.filter((e) => e.running === 1)).toHaveLength(1);
});

test('F-04.14 "Open it" opens the running feed', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  await writeUnseen(page, () => seedRunningFeed(page, SEEDED, T - 5 * MIN));
  await btn(page, 'Left').click();
  await page.getByRole('button', { name: 'Open it' }).click();
  await expect(page).toHaveURL(new RegExp(`#/log/feed/${SEEDED}$`));
});

test('F-04.14 a bottle can be logged while a breast feed is running (only one RUNNING feed; a bottle has no timer)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await logBottle(page, 'Formula', '4');
  const all = await feeds(page);
  expect(all).toHaveLength(2);
  expect(all.filter((e) => e.running === 1)).toHaveLength(1);
});

// ---------------------------------------------------------------- F-06 time on the feed forms

for (const [label, min] of [
  [/^[-−]5 min/, 5],
  [/^[-−]15 min/, 15],
  [/^[-−]30 min/, 30],
  [/^[-−]1 h/, 60],
] as const) {
  test(`F-06.17 chip -${min} min then Left: the feed and its first segment start at the tap time - ${min} min`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed');
    await timeChip(page, label).click();
    await btn(page, 'Left').click();
    await expect(page).toHaveURL(UUID_URL);
    const [e] = await feeds(page);
    expect(e!.start).toBe(T - min * MIN);
    expect(segs(e!)[0]!.start).toBe(T - min * MIN);
    expect(e!.startZone).toBe(NY);
  });
}

test('F-06.17 the chooser time defaults to Now (pressed), the time chips are 5, 10, 15, 30 and 60 minutes, day chips and a typed time', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  const group = main(page).getByRole('group', { name: 'Time' });
  await expect(group.getByRole('button', { name: /^Now/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(group.getByRole('button')).toHaveText([/^Now/, /^[-−]5 min/, /^[-−]10 min/, /^[-−]15 min/, /^[-−]30 min/, /^[-−]1 h/, 'Today', 'Yesterday', 'Other day…', 'AM', 'PM']);
  await expect(group.locator('input[inputmode="numeric"]')).toHaveCount(1); // the typed time (ADR 0043)
});

test('F-06.18 a picker time 3 h ago starts the feed then; startZone is the device zone', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  await setTime(page, 'Time', '2027-01-15T19:00'); // 7:00 PM EST = 00:00Z
  await btn(page, 'Right').click();
  await expect(page).toHaveURL(UUID_URL);
  const [e] = await feeds(page);
  expect(e!.start).toBe(Date.UTC(2027, 0, 16, 0, 0));
  expect(e!.startZone).toBe(NY);
});

test('F-06.18 a start 25 h ago says "Use Past feed for older feeds." and saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  await setTime(page, 'Time', '2027-01-14T21:00'); // 25 h before 10:00 PM 15 Jan
  await btn(page, 'Left').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Use Past feed for older feeds.' })).toBeVisible();
  expect(await feeds(page)).toHaveLength(0);
  await expect(btn(page, 'Left')).toBeEnabled(); // the buttons work again
});

test('F-06.12 a start 10 min in the future shows "That time is in the future." and saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  await setTime(page, 'Time', '2027-01-15T22:10');
  await btn(page, 'Left').click();
  await expect(page.getByRole('alert').filter({ hasText: 'That time is in the future.' })).toBeVisible();
  expect(await feeds(page)).toHaveLength(0);
});

// ---------------------------------------------------------------- F-08 comments

test('F-08.7 a comment typed on the chooser is stored trimmed on the new feed', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  const box = page.getByRole('textbox', { name: /comment/i });
  await expect(box).toHaveAttribute('maxlength', '1000');
  await box.fill('   Synthetic note   ');
  await btn(page, 'Left').click();
  await expect(page).toHaveURL(UUID_URL);
  expect((await feeds(page))[0]!.comment).toBe('Synthetic note');
});

test('F-08.7 a comment typed on the running screen is saved when the field loses focus, without a Save button', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  const box = page.getByRole('textbox', { name: /comment/i });
  await box.fill('sleepy');
  await box.blur();
  await expect.poll(async () => (await feeds(page))[0]!.comment).toBe('sleepy');
  expect((await feeds(page))[0]!.running).toBe(1); // still running
});

test('F-08.7 a comment typed on the bottle form is stored; whitespace only is stored as empty', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/bottle');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill('  half finished ');
  await amountBox(page).fill('3');
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  await setNow(context, T + MIN);
  await goTo(page, '#/log/feed/bottle');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill('   ');
  await amountBox(page).fill('2');
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  const comments = (await feeds(page)).sort((a, b) => a.start - b.start).map((e) => e.comment);
  expect(comments).toEqual(['half finished', '']);
});

test('P-09.S10 a feed comment <img src=x onerror=alert(1)> shows as literal text; no element, no dialog', async ({ page, context, baseURL }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  const comment = '<img src=x onerror=alert(1)>';
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill(comment);
  await btn(page, 'Left').click();
  await expect(page).toHaveURL(UUID_URL);
  expect((await feeds(page))[0]!.comment).toBe(comment);
  await expect(page.getByRole('textbox', { name: /comment/i })).toHaveValue(comment);
  expect(await page.locator('#app img').count()).toBe(0);
  await goTo(page, '#/');
  expect(await page.locator('#app img').count()).toBe(0);
  await page.waitForTimeout(200);
  expect(dialogs).toEqual([]);
});

// ---------------------------------------------------------------- location (F-16, F-19 entry part for feeds)

test('F-19.8 a temporary default place is the default for a new breast feed and a new bottle', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await page.getByRole('textbox', { name: /add place/i }).fill('Grandma');
  await page.getByRole('button', { name: 'Add' }).click();
  await page.locator('main li').filter({ has: page.locator('bdi', { hasText: 'Grandma' }) }).getByRole('button', { name: 'Use as default' }).click();
  await goTo(page, '#/log/feed');
  await expect(btn(page, 'Grandma')).toHaveAttribute('aria-pressed', 'true');
  await btn(page, 'Left').click();
  await expect(page).toHaveURL(UUID_URL);
  await logBottle(page, 'Formula', '4');
  const all = await feeds(page);
  expect(all).toHaveLength(2);
  for (const e of all) expect(e.location.name).toBe('Grandma');
});

test('F-16.14 one tap on a saved place chip on the chooser selects it; the new feed is saved there', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await page.getByRole('textbox', { name: /add place/i }).fill('Park');
  await page.getByRole('button', { name: 'Add' }).click();
  await goTo(page, '#/log/feed');
  await btn(page, 'Park').click();
  await expect(btn(page, 'Park')).toHaveAttribute('aria-pressed', 'true');
  await btn(page, 'Left').click();
  await expect(page).toHaveURL(UUID_URL);
  expect((await feeds(page))[0]!.location.name).toBe('Park');
});

// ---------------------------------------------------------------- F-01 bottle

test('F-01.13 Bottle...: Save without an amount shows "Enter the amount." and saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await home(page).click();
  await btn(page, /^Bottle/).click();
  await expect(page).toHaveURL(/#\/log\/feed\/bottle$/);
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Enter the amount.' })).toBeVisible();
  await expect(amountBox(page)).toHaveAttribute('aria-invalid', 'true');
  expect(await feeds(page)).toHaveLength(0);
  await expect(saveBtn(page)).toBeEnabled();
});

test('F-01.13 a first bottle with no milk chosen says "Choose breast milk or formula." and saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/bottle');
  await expect(btn(page, 'Formula')).toHaveAttribute('aria-pressed', 'false');
  await expect(btn(page, 'Breast milk')).toHaveAttribute('aria-pressed', 'false');
  await amountBox(page).fill('4');
  await saveBtn(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Choose breast milk or formula.' })).toBeVisible();
  expect(await feeds(page)).toHaveLength(0);
});

test('F-01.13 4 oz formula saves { value: 4, unit: oz }, milk formula, as a point in time with no timer', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/bottle');
  await amountBox(page).fill('4');
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  const [e] = await feeds(page);
  expect(e!.details).toEqual({ method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } });
  expect(e!.start).toBe(T);
  expect(e!.startZone).toBe(NY);
  expect(e!.end).toBeNull();
  expect(e!.endZone).toBeNull();
  expect(e!.running).toBe(0);
  expect(e!.location).toEqual({ placeId: 'home', name: 'Home' });
  expect(new URL(page.url()).hash).toMatch(/^(#\/?)?$/); // back on Home
  await expect(timers(page)).not.toContainText('Bottle'); // no timer card for a bottle
});

test('F-01.13 breast milk, and a decimal typed with a comma ("4,5") is 4.5 oz', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/bottle');
  await amountBox(page).fill('4,5');
  await btn(page, 'Breast milk').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await feeds(page))[0]!.details).toEqual({ method: 'bottle', milk: 'breast_milk', amount: { value: 4.5, unit: 'oz' } });
});

test('F-01.13 the amount must be positive and at most 32 oz: 0, 0.4 and 40 are refused with the range message and save nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/bottle');
  await btn(page, 'Formula').click();
  for (const bad of ['0', '0.4', '40', '-3']) {
    await amountBox(page).fill(bad);
    await saveBtn(page).click();
    await expect(page.getByRole('alert').filter({ hasText: 'Between 0.5 and 32 oz.' })).toBeVisible();
    expect(await feeds(page)).toHaveLength(0);
  }
  await amountBox(page).fill('32'); // the maximum itself is fine
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await feeds(page))[0]!.details).toMatchObject({ amount: { value: 32, unit: 'oz' } });
});

test('F-01.13 text that is not a number is refused and saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/bottle');
  await btn(page, 'Formula').click();
  await amountBox(page).fill('abc');
  await saveBtn(page).click();
  await expect(amountBox(page)).toHaveAttribute('aria-invalid', 'true');
  expect(await feeds(page)).toHaveLength(0);
});

test('F-01.13 a double tap on Save stores exactly one bottle', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/bottle');
  await amountBox(page).fill('4');
  await btn(page, 'Formula').click();
  await saveBtn(page).dblclick();
  await expect(toast(page)).toContainText(/logged/);
  await page.waitForTimeout(300);
  expect(await feeds(page)).toHaveLength(1);
});

test('F-01.13 a time chip applies to the bottle: -30 min stores start = tap time - 30 min', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/bottle');
  await timeChip(page, /^[-−]30 min/).click();
  await amountBox(page).fill('3');
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await feeds(page))[0]!.start).toBe(T - 30 * MIN);
});

test('F-01.13 a dirty bottle form + Back asks "Discard this entry?"; Discard saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await home(page).click();
  await btn(page, /^Bottle/).click();
  await amountBox(page).fill('4');
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await page.getByRole('button', { name: 'Discard' }).click();
  expect(await feeds(page)).toHaveLength(0);
});

test('F-01.14 with units set to metric the bottle form is in ml, saves unit ml, and refuses over 1,000 ml', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'deviceMeta', { key: 'units', value: 'metric' }); // until #9 has a settings control
  await goTo(page, '#/log/feed/bottle');
  await expect(main(page)).toContainText('ml');
  await expect(main(page)).not.toContainText(/\boz\b/);
  await btn(page, 'Breast milk').click();
  await amountBox(page).fill('1500');
  await saveBtn(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Between 5 and 1,000 ml.' })).toBeVisible();
  expect(await feeds(page)).toHaveLength(0);
  await amountBox(page).fill('120');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await feeds(page))[0]!.details).toEqual({ method: 'bottle', milk: 'breast_milk', amount: { value: 120, unit: 'ml' } });
});

test('F-01.15 Repeat last bottle: two taps from Home; amount and milk equal the previous bottle; start within 1 s of the tap', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await logBottle(page, 'Formula', '4');
  await setNow(context, T + 3 * HOUR);
  await goTo(page, '#/');
  const before = T + 3 * HOUR;
  await home(page).click(); // tap 1
  await expect(btn(page, /^Repeat last bottle/)).toContainText('4 oz formula');
  await btn(page, /^Repeat last bottle/).click(); // tap 2
  await expect(toast(page)).toContainText(/logged/);
  const all = (await feeds(page)).sort((a, b) => a.start - b.start);
  expect(all).toHaveLength(2);
  expect(all[1]!.details).toEqual(all[0]!.details);
  expect(all[1]!.details).toEqual({ method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } });
  expect(Math.abs(all[1]!.start - before)).toBeLessThanOrEqual(1000);
  expect(all[1]!.id).not.toBe(all[0]!.id);
  expect(new URL(page.url()).hash).toMatch(/^(#\/?)?$/); // back on Home
});

test('F-01.15 Repeat last bottle is not offered before any bottle exists, and not after the only bottle is a breast feed', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed');
  await expect(btn(page, /^Repeat last bottle/)).toHaveCount(0);
  await expect(btn(page, /^Bottle/)).toBeVisible();
  await btn(page, 'Left').click();
  await btn(page, 'Stop').click();
  await expect.poll(async () => (await feeds(page))[0]!.running).toBe(0);
  await goTo(page, '#/log/feed');
  await expect(btn(page, /^Repeat last bottle/)).toHaveCount(0);
});

test('F-01.15 the label follows the newest bottle (breast milk 3.5 oz), skipping a newer breast feed', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await logBottle(page, 'Breast milk', '3.5');
  await setNow(context, T + HOUR);
  await goTo(page, '#/log/feed');
  await btn(page, 'Left').click();
  await btn(page, 'Stop').click();
  await expect.poll(async () => (await feeds(page)).filter((e) => e.running === 0).length).toBe(2);
  await goTo(page, '#/log/feed');
  await expect(btn(page, /^Repeat last bottle/)).toContainText('3.5 oz breast milk');
});

test('F-01.15 a new amount is 3 taps: Feed, Bottle..., Save, with the amount and milk prefilled from the last bottle', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await logBottle(page, 'Formula', '5');
  await setNow(context, T + 2 * HOUR);
  await goTo(page, '#/');
  await home(page).click(); // tap 1
  await btn(page, /^Bottle/).click(); // tap 2
  await expect(amountBox(page)).toHaveValue('5');
  await expect(btn(page, 'Formula')).toHaveAttribute('aria-pressed', 'true');
  await saveBtn(page).click(); // tap 3
  await expect(toast(page)).toContainText(/logged/);
  const all = (await feeds(page)).sort((a, b) => a.start - b.start);
  expect(all).toHaveLength(2);
  expect(all[1]!.details).toEqual(all[0]!.details);
});

// ---------------------------------------------------------------- F-01 past feed

test('F-01.16 Past feed: start 1 h ago, Left 12, Right 10 saves ONE entry with two contiguous segments', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await home(page).click();
  await btn(page, /^Past feed/).click();
  await expect(page).toHaveURL(/#\/log\/feed\/past$/);
  await timeChip(page, /^[-−]1 h/).click(); // 9:00 PM EST = 02:00Z
  const row1 = main(page).getByRole('group', { name: 'Side 1' });
  await row1.getByRole('button', { name: 'Left', exact: true }).click();
  await row1.getByRole('textbox', { name: /minutes/i }).fill('12');
  await btn(page, '+ Add side').click();
  const row2 = main(page).getByRole('group', { name: 'Side 2' });
  await expect(row2.getByRole('button', { name: 'Right', exact: true })).toHaveAttribute('aria-pressed', 'true'); // the other side
  await row2.getByRole('textbox', { name: /minutes/i }).fill('10');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  const all = await feeds(page);
  expect(all).toHaveLength(1);
  const [e] = all;
  const t0 = T - HOUR;
  expect(segs(e!).map((s) => [s.side, s.start, s.end])).toEqual([
    ['left', t0, t0 + 12 * MIN],
    ['right', t0 + 12 * MIN, t0 + 22 * MIN],
  ]);
  expect(e!.start).toBe(t0);
  expect(e!.end).toBe(t0 + 22 * MIN);
  expect(e!.running).toBe(0);
});

test('F-01.16 a past feed that would end in the future is refused and saves nothing (start 10 min ago, 22 min of feeding)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/past');
  await timeChip(page, /^[-−]5 min/).click();
  const row1 = main(page).getByRole('group', { name: 'Side 1' });
  await row1.getByRole('textbox', { name: /minutes/i }).fill('30');
  await saveBtn(page).click();
  await expect(page.getByText('That time is in the future.')).toBeVisible();
  expect(await feeds(page)).toHaveLength(0);
});

// ---------------------------------------------------------------- F-01 no solids

test('F-01.17 the feed screens offer breast and bottle only: no solids anywhere on the chooser, bottle form or past form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  for (const hash of ['#/log/feed', '#/log/feed/bottle', '#/log/feed/past']) {
    await goTo(page, hash);
    await expect(main(page)).toContainText(/Left|Formula|Add side/);
    await expect(page.getByText(/solid/i)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /solid|puree|cereal/i })).toHaveCount(0);
  }
  await expect(page.locator('main button, main input, main select').first()).toBeVisible();
});

// ---------------------------------------------------------------- edit (design 4.8)

test('F-07.10 the toast Edit on a bottle opens the edit form; 4 oz to 5 oz and Save updates the one entry', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/feed/bottle');
  await amountBox(page).fill('4');
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await toast(page).getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByText('Edit bottle')).toBeVisible();
  const [first] = await feeds(page);
  expect(new URL(page.url()).hash).toBe(`#/log/feed/${first!.id}`);
  await expect(amountBox(page)).toHaveValue('4');
  await expect(btn(page, 'Formula')).toHaveAttribute('aria-pressed', 'true');
  await amountBox(page).fill('5');
  await btn(page, 'Breast milk').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Bottle updated');
  const all = await feeds(page);
  expect(all).toHaveLength(1);
  expect(all[0]!.id).toBe(first!.id);
  expect(all[0]!.details).toEqual({ method: 'bottle', milk: 'breast_milk', amount: { value: 5, unit: 'oz' } });
  expect(all[0]!.start).toBe(first!.start);
});

test('F-07.11 a stopped breast feed opens the edit form with its segments read only; the comment can be changed and saved', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  await setNow(context, T + 8 * MIN);
  await btn(page, 'Stop').click();
  await expect.poll(async () => (await feeds(page))[0]!.running).toBe(0);
  const [e] = await feeds(page);
  await goTo(page, `#/log/feed/${e!.id}`);
  await expect(page.getByText('Edit feed')).toBeVisible();
  await expect(main(page)).toContainText('Left');
  await expect(main(page)).toContainText('8:00'); // left side time from the stored UTC times
  await expect(main(page).locator('input[type="text"]:not([inputmode="numeric"]), input:not([type]), input[inputmode]:not([inputmode="numeric"])')).toHaveCount(0); // no segment inputs (#11)
  // exactly the Start and End typed-time boxes, one each, and no other numeric input anywhere (no segment time boxes)
  await expect(main(page).locator('input[inputmode="numeric"]')).toHaveCount(2);
  await expect(main(page).getByRole('group', { name: 'Start', exact: true }).locator('input[inputmode="numeric"]')).toHaveCount(1);
  await expect(main(page).getByRole('group', { name: 'End', exact: true }).locator('input[inputmode="numeric"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill('burped');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Feed updated');
  const after = await feeds(page);
  expect(after).toHaveLength(1);
  expect(after[0]!.comment).toBe('burped');
  expect(segs(after[0]!)).toEqual(segs(e!)); // segments unchanged
});

// #83, ADR 0042: Edit of a stopped breast feed has Start and End controls (the sleep edit's component).
// 2027-01-15 in New York: T = 10:00 PM EST. Left 8:00 PM to 9:45 PM is a forgotten timer: 1h 45m.
const FEED_START = T - 2 * HOUR; // 8:00 PM EST
const FEED_END = T - 15 * MIN; // 9:45 PM EST
const undoBtn83 = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true });
async function seedStoppedFeed(page: Page, id: string) {
  await seedRunningFeed(page, id, FEED_START, 'left');
  const [rec] = (await getAll<Record<string, unknown>>(page, 'entries')).filter((e) => e.id === id);
  await putRaw(page, 'entries', {
    ...rec,
    end: FEED_END,
    endZone: NY,
    running: 0,
    details: { method: 'breast', segments: [{ side: 'left', start: FEED_START, startZone: NY, end: FEED_END, endZone: NY }] },
  });
}

test('F-07.23 a stopped breast feed opened from the Timeline shows Start and End controls; End 8:30 PM saves, the row shows 30m, Undo restores', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedStoppedFeed(page, SEEDED);
  await goTo(page, '#/timeline');
  await page.locator('main li', { hasText: 'Breast feed' }).click();
  await expect(page.getByText('Edit feed')).toBeVisible();
  await expectTime(page, 'Start', '2027-01-15T20:00');
  await expectTime(page, 'End', '2027-01-15T21:45');
  await setTime(page, 'End', '2027-01-15T20:30');
  await saveBtn(page).click();
  const [e] = await feeds(page);
  expect(e).toMatchObject({ start: FEED_START, end: FEED_START + 30 * MIN, endZone: NY, running: 0 });
  expect(segs(e!)).toEqual([{ side: 'left', start: FEED_START, startZone: NY, end: FEED_START + 30 * MIN, endZone: NY }]);
  await expect(page.locator('main li', { hasText: 'Breast feed' })).toContainText('30m');
  await expect(page.locator('main li', { hasText: 'Breast feed' })).not.toContainText('9:45 PM');
  await undoBtn83(page).click();
  await expect.poll(async () => (await feeds(page))[0]!.end).toBe(FEED_END);
  expect(segs((await feeds(page))[0]!)[0]!.end).toBe(FEED_END);
});

test('F-07.24 a breast feed End at or before its Start shows a field error and nothing changes', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedStoppedFeed(page, SEEDED);
  await goTo(page, `#/log/feed/${SEEDED}`);
  await expect(page.getByText('Edit feed')).toBeVisible();
  const [before] = await feeds(page);
  for (const v of ['2027-01-15T20:00', '2027-01-15T19:30']) {
    await setTime(page, 'End', v); // equal to Start, then before it
    await saveBtn(page).click();
    await expect(main(page)).toContainText('The end is before the start.');
    expect((await feeds(page))[0]).toEqual(before);
  }
});

test('F-07.22 a two-side feed End between its Start and the last side switch shows a field error on End and nothing changes (#83)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedStoppedFeed(page, SEEDED);
  const [rec] = (await getAll<Record<string, unknown>>(page, 'entries')).filter((e) => e.id === SEEDED);
  const mid = FEED_START + 30 * MIN;
  await putRaw(page, 'entries', {
    ...rec,
    details: {
      method: 'breast',
      segments: [
        { side: 'left', start: FEED_START, startZone: NY, end: mid, endZone: NY },
        { side: 'right', start: mid, startZone: NY, end: FEED_END, endZone: NY },
      ],
    },
  });
  await goTo(page, `#/log/feed/${SEEDED}`);
  await expect(page.getByText('Edit feed')).toBeVisible();
  const [before] = await feeds(page);
  await setTime(page, 'End', '2027-01-15T20:10'); // after Start (8:00 PM), before the switch (8:30 PM)
  await saveBtn(page).click();
  await expect(main(page)).toContainText('The end must be after the last side switch.');
  expect((await feeds(page))[0]).toEqual(before);
});

// ---------------------------------------------------------------- a feed running over 24 h

test('F-04.22 a feed running 25 h (raw data): the Home card says "Running over 24 h", its button opens the running screen, and a stop at a picked time inside 24 h saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const start = T - 25 * HOUR; // 9:00 PM EST on 14 Jan
  const id = SEEDED;
  await seedRunningFeed(page, id, start, 'left');
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(timers(page)).toContainText('Running over 24 h');
  await timers(page).getByRole('button', { name: /stop|end/i }).click();
  await expect(page).toHaveURL(new RegExp(`#/log/feed/${id}$`));
  // end 20 min after the start = 9:20 PM EST on 14 Jan
  await setTime(page, 'Ended', '2027-01-14T21:20');
  await btn(page, 'Stop').click();
  await expect.poll(async () => (await feeds(page))[0]!.running).toBe(0);
  const [e] = await feeds(page);
  expect(e!.end).toBe(start + 20 * MIN);
  expect(segs(e!)[0]!.end).toBe(start + 20 * MIN);
});

// ---------------------------------------------------------------- guards and layout

test('F-06.16 a feed chooser with a typed comment + Back asks "Discard this entry?"; Discard leaves with no feed saved', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await home(page).click();
  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill('typed');
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  expect(new URL(page.url()).hash).toBe('#/log/feed');
  await page.getByRole('button', { name: /back/i }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(home(page)).toBeVisible();
  expect(await feeds(page)).toHaveLength(0);
});

test('N-01.1 every button, chip, input and textarea on the feed chooser, running screen, bottle form and past form is at least 60 px tall; Left, Right and Repeat at least 72', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await logBottle(page, 'Formula', '4'); // so that "Repeat last bottle" exists
  await goTo(page, '#/log/feed');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  for (const name of ['Left', 'Right', /^Repeat last bottle/] as const) {
    expect((await btn(page, name).boundingBox())!.height, String(name)).toBeGreaterThanOrEqual(72);
  }
  for (const name of [/^Bottle/, /^Past feed/] as const) {
    expect((await btn(page, name).boundingBox())!.height, String(name)).toBeGreaterThanOrEqual(60);
  }
  const controls = 'main button:visible, main input:visible:not([type="checkbox"]), main textarea:visible, main select:visible';
  const scan = async (where: string) => {
    const c = page.locator(controls);
    const n = await c.count();
    expect(n, where).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < n; i++) {
      const el = c.nth(i);
      const label = (await el.textContent())?.trim() || (await el.getAttribute('aria-label')) || (await el.evaluate((e) => e.tagName));
      expect((await el.boundingBox())!.height, `${where}: control "${label}"`).toBeGreaterThanOrEqual(60);
    }
  };
  await scan('chooser');
  await goTo(page, '#/log/feed/bottle');
  await expect(amountBox(page)).toBeVisible();
  await scan('bottle form');
  await goTo(page, '#/log/feed/past');
  await expect(btn(page, '+ Add side')).toBeVisible();
  await scan('past form');
  await goTo(page, '#/log/feed');
  await btn(page, 'Left').click();
  await expect(page).toHaveURL(UUID_URL);
  await expect(page.getByText("Breast feed · running")).toBeVisible();
  await scan('running screen');
  await goTo(page, '#/');
  for (const name of ['Switch to Right', 'Stop'] as const) {
    const b = timers(page).getByRole('button', { name, exact: true });
    expect((await b.boundingBox())!.height, `Home card ${name}`).toBeGreaterThanOrEqual(60);
  }
});

// The #7 "lower half" reach check was replaced by N-01.8 (top-third rule and fit without scrolling) in tests/integration/layout.spec.ts (#34).

// ---------------------------------------------------------------- TZ-02 and TZ-04 through the UI

test('D-10.7 TZ-02 breast variant: start in New York, relaunch in Chicago, Switch, Stop: 90 min; segment zones New York then Chicago', async ({ browser, baseURL }) => {
  const mk = async (tz: string, state?: Awaited<ReturnType<BrowserContext['storageState']>>) =>
    browser.newContext({ ...devices['iPhone 13'], timezoneId: tz, ...(state ? { storageState: state } : {}) });
  const t0 = Date.parse('2027-01-16T02:00:00Z'); // 9:00 PM EST = 8:00 PM CST
  const ctx1 = await mk(NY);
  await fixClock(ctx1, t0);
  const p1 = await ctx1.newPage();
  await open(p1, baseURL);
  await startFeed(p1, 'Left');
  expect((await feeds(p1))[0]!.startZone).toBe(NY);
  const state = await ctx1.storageState({ indexedDB: true });
  await ctx1.close();

  const ctx2 = await mk(CHI, state);
  await fixClock(ctx2, t0 + 60 * MIN); // 03:00Z = 9:00 PM CST
  const p2 = await ctx2.newPage();
  await open(p2, baseURL);
  await expect(timers(p2)).toContainText('Breast · Left');
  await expect(timers(p2)).toContainText('1:00:00'); // elapsed from UTC, not from the changed wall clock
  await timers(p2).getByRole('button', { name: 'Switch to Right', exact: true }).click();
  await setNow(ctx2, t0 + 90 * MIN);
  await timers(p2).getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(async () => (await feeds(p2))[0]!.running).toBe(0);
  const [e] = await feeds(p2);
  expect(e!.end! - e!.start).toBe(90 * MIN);
  expect(e!.startZone).toBe(NY);
  expect(e!.endZone).toBe(CHI);
  expect(segs(e!).map((s) => [s.side, s.startZone, s.endZone])).toEqual([
    ['left', NY, CHI],
    ['right', CHI, CHI],
  ]);
  await ctx2.close();
});

for (const c of [
  { name: 'spring forward 2027-03-14', start: '2027-03-14T06:30:00Z', sw: '2027-03-14T07:10:00Z', stop: '2027-03-14T07:40:00Z' },
  { name: 'fall back 2027-11-07', start: '2027-11-07T05:30:00Z', sw: '2027-11-07T06:10:00Z', stop: '2027-11-07T06:40:00Z' },
]) {
  test(`D-10.9 TZ-04 breast variant, ${c.name}: Left, Switch after 40 min, Stop after 30 more: 70 min of real time, shown as 1:10:00`, async ({ page, context, baseURL }) => {
    await fixClock(context, Date.parse(c.start));
    await open(page, baseURL);
    await startFeed(page, 'Left');
    await setNow(context, Date.parse(c.sw));
    await btn(page, 'Switch to Right').click();
    await expect(btn(page, 'Switch to Left')).toBeVisible();
    await setNow(context, Date.parse(c.stop));
    await expect(main(page)).toContainText('1:10:00'); // not 2:10:00 (spring) or 0:10 (fall) from wall-clock arithmetic
    await btn(page, 'Stop').click();
    await expect.poll(async () => (await feeds(page))[0]!.running).toBe(0);
    const [e] = await feeds(page);
    expect(e!.start).toBe(Date.parse(c.start));
    expect(e!.end).toBe(Date.parse(c.stop));
    expect(e!.end! - e!.start).toBe(70 * MIN);
    expect(segs(e!).map((s) => [s.side, s.start, s.end])).toEqual([
      ['left', Date.parse(c.start), Date.parse(c.sw)],
      ['right', Date.parse(c.sw), Date.parse(c.stop)],
    ]);
    expect(e!.startZone).toBe(NY);
    expect(e!.endZone).toBe(NY);
  });
}

// ---------------------------------------------------------------- dark mode

test.describe('N-01.2 dark mode scan of the feed screens', () => {
  test.use({ colorScheme: 'dark' });
  const lum = (rgb: string) => {
    const [r, g, b] = (rgb.match(/[\d.]+/g) ?? ['0', '0', '0']).slice(0, 3).map((v) => {
      const c = Number(v) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  async function scan(page: Page) {
    expect(lum(await page.evaluate(() => getComputedStyle(document.body).backgroundColor))).toBe(0);
    const rows = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of Array.from(document.body.querySelectorAll('*'))) {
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

  test('N-01.2 dark scan on the feed chooser, the bottle form, the past form, the running screen and the Home card', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed');
    await expect(btn(page, 'Left')).toBeVisible();
    await scan(page);
    await goTo(page, '#/log/feed/bottle');
    await expect(amountBox(page)).toBeVisible();
    await scan(page);
    await goTo(page, '#/log/feed/past');
    await expect(btn(page, '+ Add side')).toBeVisible();
    await scan(page);
    await goTo(page, '#/log/feed');
    await btn(page, 'Left').click();
    await expect(page).toHaveURL(UUID_URL);
    await expect(page.getByText("Breast feed · running")).toBeVisible();
    await scan(page);
    await goTo(page, '#/');
    await expect(timers(page)).toContainText('Breast');
    await scan(page);
  });
});

// ---------------------------------------------------------------- F-02.10 the running screen's Started time (#36)
// SELECTOR ASSUMPTIONS (same as sleep.spec.ts): "Started 7:00 PM" is read-only text; a button "Change" (exact, in <main>)
// reveals a group "Started" (chips Now, -5, -15, -30, -1 h and a datetime-local input, in the entry's start zone); after a
// change a button "Undo" (exact, anywhere on the page) restores the exact original start and goes away.
const changeBtn = (page: Page) => main(page).getByRole('button', { name: 'Change', exact: true });
const undoBtn = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true });
const startedGroup = (page: Page) => main(page).getByRole('group', { name: 'Started' });
const STARTED_CHIPS = [
  { label: /^Now/, name: 'Now', min: 0 },
  { label: /^[-−]5 min/, name: '-5 min', min: 5 },
  { label: /^[-−]15 min/, name: '-15 min', min: 15 },
  { label: /^[-−]30 min/, name: '-30 min', min: 30 },
  { label: /^[-−]1 h/, name: '-1 h', min: 60 },
] as const;
/** A running left-side breast feed that started 3 h ago (00:00Z = 7:00 PM EST): a reset to Now or 0:00 would be caught. */
async function openAgedFeed(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL);
  await seedRunningFeed(page, SEEDED, T - 3 * HOUR, 'left');
  await goTo(page, `#/log/feed/${SEEDED}`);
  await expect(page.getByText('Breast feed · running')).toBeVisible();
  await expect(main(page)).toContainText('3:00:00');
}

test('F-02.10 the running feed shows "Started 7:00 PM" as read-only text with a Change button; no Started chip, Now or time input is there until Change', async ({ page, context, baseURL }) => {
  await openAgedFeed(page, context, baseURL);
  await expect(main(page)).toContainText('Started 7:00 PM');
  await expect(changeBtn(page)).toBeVisible();
  await expect(startedGroup(page)).toHaveCount(0);
  await expect(undoBtn(page)).toHaveCount(0);
  for (const c of STARTED_CHIPS.slice(0, 3)) await main(page).getByRole('group', { name: 'Ended' }).getByRole('button', { name: c.label }).click(); // Now, -5, -15
  await page.waitForTimeout(300);
  const [e] = await feeds(page);
  expect(e!.start).toBe(T - 3 * HOUR);
  expect(segs(e!)[0]!.start).toBe(T - 3 * HOUR);
  expect(e!.running).toBe(1);
});

test('F-02.10 one tap on Change opens the time control on the running feed and moves nothing: the stored start stays 3 h old and no Undo shows', async ({ page, context, baseURL }) => {
  await openAgedFeed(page, context, baseURL);
  await changeBtn(page).click();
  await expect(startedGroup(page)).toBeVisible();
  await page.waitForTimeout(300);
  const [e] = await feeds(page);
  expect(e!.start).toBe(T - 3 * HOUR);
  expect(segs(e!)[0]!.start).toBe(T - 3 * HOUR);
  await expect(main(page)).toContainText('3:00:00');
  await expect(undoBtn(page)).toHaveCount(0);
});

for (const c of STARTED_CHIPS) {
  test(`F-02.10 running feed: Change then the Started chip ${c.name} sets the start to tap time - ${c.min} min and Undo restores the exact original (3 h old, startZone kept)`, async ({ page, context, baseURL }) => {
    await openAgedFeed(page, context, baseURL);
    await changeBtn(page).click();
    await startedGroup(page).getByRole('button', { name: c.label }).click();
    await expect.poll(async () => (await feeds(page))[0]!.start).toBe(T - c.min * MIN);
    expect((await feeds(page))[0]!.running).toBe(1);
    await expect(undoBtn(page)).toBeVisible();
    await undoBtn(page).click();
    await expect.poll(async () => (await feeds(page))[0]!.start).toBe(T - 3 * HOUR);
    const [e] = await feeds(page);
    expect(e!.startZone).toBe(NY);
    expect(e!.running).toBe(1);
    expect(e!.end).toBeNull();
    expect(segs(e!)).toHaveLength(1);
    expect(segs(e!)[0]).toMatchObject({ side: 'left', start: T - 3 * HOUR, startZone: NY, end: null });
    await expect(main(page)).toContainText('3:00:00'); // not 0:00
    await expect(undoBtn(page)).toHaveCount(0);
  });
}

test.describe('F-02.10 / D-10 running feed: the phone zone differs from the entry start zone', () => {
  test.use({ timezoneId: CHI });
  test('F-02.10 / D-10 a feed started in New York, edited on a phone in Chicago: the picker is in New York time, startZone stays New York; Undo restores', async ({ page, context, baseURL }) => {
    await openAgedFeed(page, context, baseURL); // start 7:00 PM EST = 6:00 PM CST; now 9:00 PM CST
    await expect(main(page)).toContainText('Started 7:00 PM');
    await changeBtn(page).click();
    await expectTime(page, 'Started', '2027-01-15T19:00');
    await setTime(page, 'Started', '2027-01-15T21:00'); // 02:00Z as New York time
    await expect.poll(async () => (await feeds(page))[0]!.start).toBe(T - HOUR);
    expect((await feeds(page))[0]!.startZone).toBe(NY);
    expect((await feeds(page))[0]!.running).toBe(1);
    await undoBtn(page).click();
    await expect.poll(async () => (await feeds(page))[0]!.start).toBe(T - 3 * HOUR);
    expect((await feeds(page))[0]!.startZone).toBe(NY);
  });
});
