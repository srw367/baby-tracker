import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { test, expect, devices, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { FORM_CONTROLS, expectNewToast, expectTime, measureControls, open, setTime, writeUnseen } from './support';

// #8 log sleep (F-02, F-04, F-15, F-17, TZ-02 / D-10; design entry-logging-ui 5.1, 5.3, 6.4, 6.5, 10; decision 100).
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
// Stored data is read with the raw IndexedDB API (no test hooks in the app).
//
// SELECTOR ASSUMPTIONS (the design gives wording, not markup); the sw-engineer should match them or tell the PM.
// Same patterns as feed.spec.ts, plus:
//  - Home: button "Sleep" (exact) -> #/log/sleep. The Home timers section is <section aria-label="Running timers">; a
//    running sleep card reads "Night sleep" or "Nap" with the elapsed time and one "Stop" button.
//  - Chooser (#/log/sleep), buttons in <main>: "Nap" and "Night" (exact; each starts a timer at once), "Past sleep..."
//    (/^Past sleep/). Time chips in a group named "Time" (chips -5, -15, -30, -1 h and one datetime-local picker).
//    With a sleep running, the chooser shows its card (Stop, Open) instead of Nap and Night.
//  - Running screen (#/log/sleep/<uuid>): heading "Night sleep . running" or "Nap . running" (matched as /running/);
//    a group "Sleep type" with the toggle buttons "Nap" and "Night" (aria-pressed); elapsed as m:ss or h:mm:ss text;
//    "Started 9:02 PM" (read-only text) with a button "Change" (exact, in <main>) that reveals a group "Started" (the
//    chips Now, -5, -15, -30, -1 h and one datetime-local input, shown in the ENTRY's start zone). Before Change there is
//    no "Started" group at all. A changed start shows a button "Undo" (exact, anywhere on the page: running screen or
//    toast) that restores the exact original start and goes away;
//    a group "Ended" (chips and one datetime-local input); the stop button is /^Stop/ ("Stop and save").
//  - Put-down rating, wherever it is shown (running screen, past form, edit form, and the second ask after a stop):
//    a group "Put-down rating" with five buttons whose names start with 1 to 5 (aria-pressed on the selected one);
//    "1" is labelled "Went down easily" and "5" "Very hard" (visible text). The prompt card for a night sleep has a
//    button "Skip" (exact). A nap, and a night after Skip, shows only a button /^Rate put-down/ until it is tapped.
//    The second ask when a night sleep with no rating is stopped (decision 100) is the same group plus "Skip", shown
//    on whatever screen the app is on right after the stop (Home, or the running screen). The stop is saved first.
//  - Time to put down: a textbox named /time to put down/i with stepper buttons /^More: .*put down/i and
//    /^Less: .*put down/i. It saves 600 ms after the last change (poll the store). Invalid text -> aria-invalid="true".
//  - Past form (#/log/sleep/past): group "Sleep type" (Nap, Night; neither pressed at first), groups "Start" and "End"
//    (each with the chips and a datetime-local input; Start must be set, End is Now until changed), the rating group,
//    the settle textbox, a "Save" button. Toast contains "logged".
//  - Edit screen (#/log/sleep/<id> of a stopped sleep): title "Edit sleep"; group "Sleep type"; group "Start" (the
//    start time, shown and typed in the ENTRY's own start zone); the rating group; the settle textbox; "Save";
//    toast "Sleep updated". The end time is kept as stored (no end editor is assumed).
//  - Messages: "Use Past sleep for older sleeps." (start over 24 h old on the chooser), "Choose nap or night.",
//    "Set when the sleep started.", "The end is before the start.", "That time is in the future.",
//    "That's over 24 hours. Check the start and end.", and the "already running" bar with "Open it" and
//    "Stop it and start new".
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

// 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan 2027 (hand-calculated)
const T = Date.parse('2027-01-16T03:00:00Z');
const MIN = 60_000;
const HOUR = 60 * MIN;
const STORE_DB = 'baby-tracker';
const NY = 'America/New_York';
const CHI = 'America/Chicago';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const UUID_URL = new RegExp(`#/log/sleep/${UUID}$`);
const SEEDED = '88888888-8888-4888-8888-888888888888';
const SEEDED_FEED = '77777777-7777-4777-8777-777777777777';
const EDIT_ID = '66666666-6666-4666-8666-666666666666';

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

interface StoredSleep {
  id: string;
  kind: string;
  details: { type: 'nap' | 'night'; rating: number | null; settleMinutes: number | null };
  start: number;
  startZone: string;
  end: number | null;
  endZone: string | null;
  running: number;
  comment: string;
  location: { placeId: string | null; name: string };
  deleted: number;
  rev: number | null;
  createdAt: number;
}
interface StoredEntry {
  id: string;
  kind: string;
  running: number;
  deleted: number;
  details: { method?: string };
}
const sleeps = async (page: Page) => (await getAll<StoredSleep>(page, 'entries')).filter((e) => e.kind === 'sleep' && e.deleted === 0);
const runningCount = async (page: Page) => (await getAll<StoredEntry>(page, 'entries')).filter((e) => e.running === 1 && e.deleted === 0);

const main = (page: Page) => page.locator('main');
const btn = (page: Page, name: string | RegExp) => main(page).getByRole('button', { name, exact: typeof name === 'string' });
const group = (page: Page, name: string) => main(page).getByRole('group', { name });
const timeChip = (page: Page, label: RegExp, g = 'Time') => group(page, g).getByRole('button', { name: label });
const timers = (page: Page) => page.locator('section[aria-label="Running timers"]');
const toast = (page: Page) => page.getByRole('status').and(page.locator('.toast'));
const goTo = (page: Page, hash: string) => page.evaluate((h) => (location.hash = h), hash);
const homeSleep = (page: Page) => page.getByRole('button', { name: 'Sleep', exact: true });
const saveBtn = (page: Page) => main(page).getByRole('button', { name: 'Save', exact: true });
const stopBtn = (page: Page) => main(page).getByRole('button', { name: /^Stop/ });
const sleepType = (page: Page) => group(page, 'Sleep type');
const rating = (page: Page) => page.getByRole('group', { name: 'Put-down rating' });
const ratingBtn = (page: Page, n: number) => rating(page).getByRole('button', { name: new RegExp(`^${n}(\\b|$)`) });
const skipBtn = (page: Page) => page.getByRole('button', { name: 'Skip', exact: true });
const rateRow = (page: Page) => page.getByRole('button', { name: /^Rate put-down/ });
const settleBox = (page: Page) => page.getByRole('textbox', { name: /time to put down/i });
const settleMore = (page: Page) => page.getByRole('button', { name: /^More: .*put down/i });
const comment = (page: Page) => page.getByRole('textbox', { name: /comment/i });

/** Home -> Sleep -> Nap or Night: exactly two taps. Waits for the running screen. */
async function startSleep(page: Page, type: 'Nap' | 'Night') {
  await homeSleep(page).click(); // tap 1
  await btn(page, type).click(); // tap 2
  await expect(page).toHaveURL(UUID_URL);
}
async function seedSleep(
  page: Page,
  o: { id: string; start: number; end?: number | null; startZone?: string; endZone?: string; type?: 'nap' | 'night'; rating?: number | null; settle?: number | null; comment?: string },
) {
  const meta = (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((x) => x.key === 'deviceId');
  const end = o.end ?? null;
  await putRaw(page, 'entries', {
    id: o.id,
    kind: 'sleep',
    schemaVersion: SCHEMA_VERSION,
    createdBy: meta!.value,
    createdAt: o.start,
    updatedAt: o.start,
    rev: null,
    deleted: 0,
    start: o.start,
    startZone: o.startZone ?? NY,
    end,
    endZone: end === null ? null : (o.endZone ?? o.startZone ?? NY),
    running: end === null ? 1 : 0,
    location: { placeId: 'home', name: 'Home' },
    comment: o.comment ?? '',
    details: { type: o.type ?? 'night', rating: o.rating ?? null, settleMinutes: o.settle ?? null },
    dirty: 1,
    localSeq: 1,
  });
}
async function seedRunningFeed(page: Page, id: string, start: number) {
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
    details: { method: 'breast', segments: [{ side: 'left', start, startZone: NY, end: null, endZone: null }] },
    dirty: 1,
    localSeq: 1,
  });
}

// ---------------------------------------------------------------- F-02 / F-04: start, running screen, stop

test('F-02.4 Home > Sleep > Night: two taps start a running night sleep (end null, running 1, location Home, comment empty)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Night');
  const all = await sleeps(page);
  expect(all).toHaveLength(1);
  const [e] = all;
  expect(e!.running).toBe(1);
  expect(e!.end).toBeNull();
  expect(e!.endZone).toBeNull();
  expect(e!.start).toBe(T);
  expect(e!.startZone).toBe(NY);
  expect(e!.details).toEqual({ type: 'night', rating: null, settleMinutes: null });
  expect(e!.location).toEqual({ placeId: 'home', name: 'Home' });
  expect(e!.comment).toBe('');
  await expect(page.getByText(/Night sleep.*running/)).toBeVisible();
});

test('F-02.4 Home > Sleep > Nap: two taps start a running nap; no put-down prompt is shown for a nap', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  const [e] = await sleeps(page);
  expect(e!.details).toEqual({ type: 'nap', rating: null, settleMinutes: null });
  expect(e!.running).toBe(1);
  await expect(page.getByText(/Nap.*running/)).toBeVisible();
  await expect(rating(page)).toBeHidden();
  await expect(skipBtn(page)).toHaveCount(0);
});

test('F-04.17 start a night sleep, close the page, move the clock 10 min, open a new page: the Home card shows 10:00; Stop on the card (one tap) stores end and running 0', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Night');
  await page.close();
  await setNow(context, T + 10 * MIN);
  const again = await context.newPage();
  await open(again, baseURL);
  await expect(timers(again)).toContainText('Night sleep');
  await expect(timers(again)).toContainText('10:00');
  expect((await sleeps(again))[0]!.running).toBe(1);
  await timers(again).getByRole('button', { name: 'Stop', exact: true }).click(); // 1 tap
  await expect(toast(again)).toContainText(/stopped/i);
  await expect(toast(again).getByRole('button', { name: 'Edit' })).toBeVisible();
  await expect.poll(async () => (await sleeps(again))[0]!.running).toBe(0);
  const [e] = await sleeps(again);
  expect(e!.end).toBe(T + 10 * MIN);
  expect(e!.endZone).toBe(NY);
  expect(e!.start).toBe(T);
  await expect(timers(again)).not.toContainText('Night sleep');
});

test('F-04.17 the running screen after a reload also resumes from the stored UTC start (10:00 after 10 min)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await setNow(context, T + 10 * MIN);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(main(page)).toContainText('10:00');
});

test('F-04.17 a nap started with the -30 min chip counts from the stored start: 30:00 at the tap, 40:00 ten minutes later', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await timeChip(page, /^[-−]30 min/).click();
  await btn(page, 'Nap').click();
  await expect(page).toHaveURL(UUID_URL);
  await expect(main(page)).toContainText('30:00');
  await setNow(context, T + 10 * MIN);
  await expect(main(page)).toContainText('40:00');
});

test('F-04.20 Back from a running sleep screen leaves at once (it saves as you go); the timer keeps running and shows on Home', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Night');
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByText('Discard this entry?')).toHaveCount(0);
  await expect(timers(page)).toContainText('Night sleep');
  expect((await sleeps(page))[0]!.running).toBe(1);
});

test('F-04.19 a double tap on Night starts exactly one sleep', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await btn(page, 'Night').dblclick();
  await expect(page).toHaveURL(UUID_URL);
  await page.waitForTimeout(300);
  expect(await sleeps(page)).toHaveLength(1);
});

test('F-04.16 Stop with "Ended -5 min" stores end = the tap time - 5 min', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await setNow(context, T + 20 * MIN);
  await group(page, 'Ended').getByRole('button', { name: /^[-−]5 min/ }).click();
  await stopBtn(page).click();
  await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
  const [e] = await sleeps(page);
  expect(e!.end).toBe(T + 15 * MIN);
  expect(e!.endZone).toBe(NY);
});

test('F-04.16 an end before the start is refused with "The end is before the start." and the timer keeps running', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await setNow(context, T + 3 * MIN);
  await group(page, 'Ended').getByRole('button', { name: /^[-−]15 min/ }).click(); // 12 min before the start
  await stopBtn(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'The end is before the start.' })).toBeVisible();
  expect((await sleeps(page))[0]!.running).toBe(1);
});

test('F-04.16 an Ended time in the picker is typed in the device zone and stored as UTC', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await setNow(context, T + HOUR);
  await setTime(page, 'Ended', '2027-01-15T22:40'); // 10:40 PM EST = 03:40Z
  await stopBtn(page).click();
  await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
  expect((await sleeps(page))[0]!.end).toBe(T + 40 * MIN);
});

const changeBtn = (page: Page) => main(page).getByRole('button', { name: 'Change', exact: true });
const undoBtn = (page: Page) => page.getByRole('button', { name: 'Undo', exact: true });
const STARTED_CHIPS = [
  { label: /^Now/, name: 'Now', min: 0 },
  { label: /^[-−]5 min/, name: '-5 min', min: 5 },
  { label: /^[-−]15 min/, name: '-15 min', min: 15 },
  { label: /^[-−]30 min/, name: '-30 min', min: 30 },
  { label: /^[-−]1 h/, name: '-1 h', min: 60 },
] as const;
/** A running night sleep that started 3 h ago (00:00Z = 7:00 PM EST), so a reset to 0:00 or to Now would be caught. */
async function openAged(page: Page, context: BrowserContext, baseURL: string | undefined, startZone = NY) {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: SEEDED, start: T - 3 * HOUR, startZone, type: 'night', rating: 3 });
  await goTo(page, `#/log/sleep/${SEEDED}`);
  await expect(page.getByText(/Night sleep.*running/)).toBeVisible();
  await expect(main(page)).toContainText('3:00:00');
}

test('F-02.10 Change on "Started" edits the start of a running sleep: 9:00 PM EST, startZone kept, still running; Undo restores 10:00 PM', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Night');
  await changeBtn(page).click(); // Change must exist: no "if"
  await setTime(page, 'Started', '2027-01-15T21:00'); // 02:00Z
  await expect.poll(async () => (await sleeps(page))[0]!.start).toBe(T - HOUR);
  const [e] = await sleeps(page);
  expect(e!.running).toBe(1);
  expect(e!.startZone).toBe(NY);
  expect(e!.end).toBeNull();
  await expect(main(page)).toContainText('1:00:00');
  await undoBtn(page).click();
  await expect.poll(async () => (await sleeps(page))[0]!.start).toBe(T);
  expect((await sleeps(page))[0]!.startZone).toBe(NY);
});

test('F-02.10 the running sleep shows "Started 7:00 PM" as read-only text with a Change button; no Started chip, Now or time input is there until Change', async ({ page, context, baseURL }) => {
  await openAged(page, context, baseURL);
  await expect(main(page)).toContainText('Started 7:00 PM');
  await expect(changeBtn(page)).toBeVisible();
  await expect(group(page, 'Started')).toHaveCount(0);
  await expect(undoBtn(page)).toHaveCount(0);
  // tap every chip of the Ended group: none of them may touch the start
  for (const c of STARTED_CHIPS.slice(0, 3)) await timeChip(page, c.label, 'Ended').click(); // Now, -5, -15
  await page.waitForTimeout(300);
  const [e] = await sleeps(page);
  expect(e!.start).toBe(T - 3 * HOUR);
  expect(e!.running).toBe(1);
});

test('F-02.10 one tap on Change opens the time control and moves nothing: the stored start stays 3 h old and no Undo shows', async ({ page, context, baseURL }) => {
  await openAged(page, context, baseURL);
  await changeBtn(page).click();
  await expect(group(page, 'Started')).toBeVisible();
  await page.waitForTimeout(300);
  expect((await sleeps(page))[0]!.start).toBe(T - 3 * HOUR);
  await expect(main(page)).toContainText('3:00:00');
  await expect(undoBtn(page)).toHaveCount(0);
});

for (const c of STARTED_CHIPS) {
  test(`F-02.10 Change then the Started chip ${c.name}: the start becomes tap time - ${c.min} min and Undo restores the exact original (3 h old, startZone kept)`, async ({ page, context, baseURL }) => {
    await openAged(page, context, baseURL);
    await changeBtn(page).click();
    await timeChip(page, c.label, 'Started').click();
    await expect.poll(async () => (await sleeps(page))[0]!.start).toBe(T - c.min * MIN);
    expect((await sleeps(page))[0]!.running).toBe(1);
    await expect(undoBtn(page)).toBeVisible();
    await undoBtn(page).click();
    await expect.poll(async () => (await sleeps(page))[0]!.start).toBe(T - 3 * HOUR);
    const [e] = await sleeps(page);
    expect(e!.startZone).toBe(NY);
    expect(e!.running).toBe(1);
    expect(e!.end).toBeNull();
    await expect(main(page)).toContainText('3:00:00'); // not 0:00
    await expect(undoBtn(page)).toHaveCount(0);
  });
}

test.describe('F-02.10 / D-10 the phone zone differs from the entry start zone', () => {
  test.use({ timezoneId: CHI });
  test('F-02.10 / D-10 a night started in New York, edited on a phone in Chicago: the picker is in New York time, the typed time is read as New York, startZone stays New York; Undo restores', async ({ page, context, baseURL }) => {
    await openAged(page, context, baseURL, NY); // start 00:00Z = 7:00 PM EST = 6:00 PM CST; now 9:00 PM CST
    await expect(main(page)).toContainText('Started 7:00 PM'); // the entry's own zone, not 6:00 PM
    await changeBtn(page).click();
    await expectTime(page, 'Started', '2027-01-15T19:00'); // New York wall time
    await setTime(page, 'Started', '2027-01-15T21:00'); // 9:00 PM EST = 02:00Z (read as Chicago it would be 03:00Z = now)
    await expect.poll(async () => (await sleeps(page))[0]!.start).toBe(T - HOUR);
    const [e] = await sleeps(page);
    expect(e!.startZone).toBe(NY);
    expect(e!.running).toBe(1);
    expect(e!.end).toBeNull();
    await undoBtn(page).click();
    await expect.poll(async () => (await sleeps(page))[0]!.start).toBe(T - 3 * HOUR);
    expect((await sleeps(page))[0]!.startZone).toBe(NY);
  });
});

// ---------------------------------------------------------------- only one running sleep; sleep next to a feed

test('F-02.8 with a sleep running, the chooser shows it (Stop, Open) instead of Nap and Night', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Night');
  await goTo(page, '#/log/sleep');
  await expect(btn(page, 'Nap')).toHaveCount(0);
  await expect(btn(page, 'Night')).toHaveCount(0);
  await expect(main(page)).toContainText('Night sleep');
  await expect(btn(page, 'Stop')).toBeVisible();
  await expect(btn(page, /^Open/)).toBeVisible();
  await btn(page, /^Open/).click();
  await expect(page).toHaveURL(UUID_URL);
});

test('F-02.8 a forced conflict (a sleep already running that this screen did not know about): tapping Night shows "already running"; nothing is stopped without a tap', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep'); // chooser open: Nap and Night shown
  await expect(btn(page, 'Night')).toBeVisible();
  await writeUnseen(page, () => seedSleep(page, { id: SEEDED, start: T - 5 * MIN, type: 'nap' })); // raw write: this screen is not told, so it is stale
  await btn(page, 'Night').click();
  await expect(page.getByText(/already running/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open it' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stop it and start new' })).toBeVisible();
  const all = await sleeps(page);
  expect(all).toHaveLength(1);
  expect(all[0]!.running).toBe(1); // untouched
});

test('F-02.8 "Stop it and start new" stops the old sleep and starts the new one with the chosen type; only one sleep is running', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await writeUnseen(page, () => seedSleep(page, { id: SEEDED, start: T - 5 * MIN, type: 'nap' }));
  await setNow(context, T + 4 * MIN);
  await btn(page, 'Night').click();
  await page.getByRole('button', { name: 'Stop it and start new' }).click();
  await expect.poll(async () => (await sleeps(page)).length).toBe(2);
  const all = (await sleeps(page)).sort((x, y) => x.start - y.start);
  expect(all[0]!.id).toBe(SEEDED);
  expect(all[0]!.running).toBe(0);
  expect(all[0]!.end).toBe(T + 4 * MIN);
  expect(all[1]!.running).toBe(1);
  expect(all[1]!.details.type).toBe('night');
  expect(all.filter((e) => e.running === 1)).toHaveLength(1);
});

test('F-02.8 "Open it" opens the sleep that is running', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await writeUnseen(page, () => seedSleep(page, { id: SEEDED, start: T - 5 * MIN, type: 'nap' }));
  await btn(page, 'Night').click();
  await page.getByRole('button', { name: 'Open it' }).click();
  await expect(page).toHaveURL(new RegExp(`#/log/sleep/${SEEDED}$`));
});

test('F-04.25 a sleep can start while a breast feed is running: both timers show on Home; stopping the sleep leaves the feed running', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedRunningFeed(page, SEEDED_FEED, T - 10 * MIN);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(timers(page)).toContainText('Breast');
  await startSleep(page, 'Night');
  await goTo(page, '#/');
  await expect(timers(page)).toContainText('Breast');
  await expect(timers(page)).toContainText('Night sleep');
  expect(await runningCount(page)).toHaveLength(2);
  await setNow(context, T + 5 * MIN);
  await timers(page).locator('.timer-card', { hasText: 'Night sleep' }).getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
  const running = await runningCount(page);
  expect(running).toHaveLength(1);
  expect(running[0]!.id).toBe(SEEDED_FEED);
});

test('F-04.25 a breast feed can start while a sleep is running: the sleep keeps running', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await goTo(page, '#/');
  await page.getByRole('button', { name: 'Feed', exact: true }).click();
  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await main(page).getByRole('button', { name: 'Left', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`#/log/feed/${UUID}$`));
  expect(await runningCount(page)).toHaveLength(2);
  expect((await sleeps(page))[0]!.running).toBe(1);
});

test('F-04.18 a sleep running 25 h (raw data): the Home card says "Running over 24 h", its button opens the running screen, and a stop at a picked time inside 24 h saves', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const start = T - 25 * HOUR; // 9:00 PM EST on 14 Jan
  await seedSleep(page, { id: SEEDED, start, type: 'night' });
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(timers(page)).toContainText('Running over 24 h');
  await timers(page).getByRole('button', { name: /stop|end/i }).click();
  await expect(page).toHaveURL(new RegExp(`#/log/sleep/${SEEDED}$`));
  await setTime(page, 'Ended', '2027-01-14T21:20'); // 20 min after the start, EST
  await stopBtn(page).click();
  await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
  const [e] = await sleeps(page);
  expect(e!.end).toBe(start + 20 * MIN);
  expect(e!.start).toBe(start);
});

// ---------------------------------------------------------------- F-06 time on the chooser

for (const [label, min] of [
  [/^[-−]5 min/, 5],
  [/^[-−]15 min/, 15],
  [/^[-−]30 min/, 30],
  [/^[-−]1 h/, 60],
] as const) {
  test(`F-02.9 chip -${min} min then Night: the sleep starts at the tap time - ${min} min`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/sleep');
    await timeChip(page, label).click();
    await btn(page, 'Night').click();
    await expect(page).toHaveURL(UUID_URL);
    const [e] = await sleeps(page);
    expect(e!.start).toBe(T - min * MIN);
    expect(e!.startZone).toBe(NY);
  });
}

test('F-02.9 the chooser time defaults to Now (pressed); the chips are 5, 10, 15, 30 and 60 minutes, day chips and a typed time', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  const g = group(page, 'Time');
  await expect(g.getByRole('button', { name: /^Now/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(g.getByRole('button')).toHaveText([/^Now/, /^[-−]5 min/, /^[-−]10 min/, /^[-−]15 min/, /^[-−]30 min/, /^[-−]1 h/, 'Today', 'Yesterday', 'Other day…', 'AM', 'PM']);
  await expect(g.locator('input[inputmode="numeric"]')).toHaveCount(1); // the typed time (ADR 0043)
});

test('F-02.9 a picker time 3 h ago starts the sleep then; startZone is the device zone', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await setTime(page, 'Time', '2027-01-15T19:00'); // 7:00 PM EST = 00:00Z
  await btn(page, 'Nap').click();
  await expect(page).toHaveURL(UUID_URL);
  const [e] = await sleeps(page);
  expect(e!.start).toBe(Date.UTC(2027, 0, 16, 0, 0));
  expect(e!.startZone).toBe(NY);
});

test('F-02.9 a start 25 h ago says "Use Past sleep for older sleeps." and saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await setTime(page, 'Time', '2027-01-14T21:00');
  await btn(page, 'Night').click();
  await expect(page.getByRole('alert').filter({ hasText: 'Use Past sleep for older sleeps.' })).toBeVisible();
  expect(await sleeps(page)).toHaveLength(0);
  await expect(btn(page, 'Night')).toBeEnabled();
});

test('F-02.9 a start 10 min in the future shows "That time is in the future." and saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await setTime(page, 'Time', '2027-01-15T22:10');
  await btn(page, 'Nap').click();
  await expect(page.getByRole('alert').filter({ hasText: 'That time is in the future.' })).toBeVisible();
  expect(await sleeps(page)).toHaveLength(0);
});

// ---------------------------------------------------------------- F-02.5 Nap <-> Night

test('F-02.5 Nap <-> Night on the running screen updates details.type and keeps the rating and settle minutes', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await rateRow(page).click();
  await ratingBtn(page, 4).click();
  await expect.poll(async () => (await sleeps(page))[0]!.details.rating).toBe(4);
  await settleMore(page).click(); // blank + gives 5
  await expect.poll(async () => (await sleeps(page))[0]!.details.settleMinutes).toBe(5);

  await sleepType(page).getByRole('button', { name: 'Night', exact: true }).click();
  await expect.poll(async () => (await sleeps(page))[0]!.details.type).toBe('night');
  expect((await sleeps(page))[0]!.details).toEqual({ type: 'night', rating: 4, settleMinutes: 5 });
  await expect(sleepType(page).getByRole('button', { name: 'Night', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(/Night sleep.*running/)).toBeVisible();

  await sleepType(page).getByRole('button', { name: 'Nap', exact: true }).click();
  await expect.poll(async () => (await sleeps(page))[0]!.details.type).toBe('nap');
  expect((await sleeps(page))[0]!.running).toBe(1);
  expect(await sleeps(page)).toHaveLength(1);
});

// ---------------------------------------------------------------- F-15 put-down rating

test('F-15.5 a night sleep prompts for the rating right after it starts: five buttons 1 to 5, labels on 1 and 5, and Skip', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Night');
  await expect(rating(page)).toBeVisible();
  for (const n of [1, 2, 3, 4, 5]) await expect(ratingBtn(page, n)).toBeVisible();
  await expect(rating(page).getByRole('button')).toHaveCount(5);
  await expect(page.getByText('Went down easily')).toBeVisible();
  await expect(page.getByText('Very hard')).toBeVisible();
  await expect(skipBtn(page)).toBeVisible();
});

test('F-15.5 tapping 3 saves rating 3 in one tap; the selection shows; another number changes it; tapping the selected one clears it', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Night');
  await ratingBtn(page, 3).click(); // one tap
  await expect.poll(async () => (await sleeps(page))[0]!.details.rating).toBe(3);
  expect((await sleeps(page))[0]!.running).toBe(1); // the timer was not touched
  await expect(ratingBtn(page, 3)).toHaveAttribute('aria-pressed', 'true');
  await ratingBtn(page, 5).click();
  await expect.poll(async () => (await sleeps(page))[0]!.details.rating).toBe(5);
  await expect(ratingBtn(page, 5)).toHaveAttribute('aria-pressed', 'true');
  await expect(ratingBtn(page, 3)).toHaveAttribute('aria-pressed', 'false');
  await ratingBtn(page, 5).click(); // the selected one again
  await expect.poll(async () => (await sleeps(page))[0]!.details.rating).toBeNull();
});

test('F-15.5 Skip hides the prompt and leaves the rating null', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Night');
  await skipBtn(page).click();
  await expect(rating(page)).toBeHidden();
  await expect(skipBtn(page)).toHaveCount(0);
  expect((await sleeps(page))[0]!.details.rating).toBeNull();
  expect((await sleeps(page))[0]!.running).toBe(1);
});

test('F-15.6 a nap is never prompted: only the collapsed row "Rate put-down (optional)"; one tap expands it and one tap rates', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await expect(rating(page)).toBeHidden();
  await expect(rateRow(page)).toBeVisible();
  await rateRow(page).click();
  await expect(rating(page)).toBeVisible();
  await ratingBtn(page, 2).click();
  await expect.poll(async () => (await sleeps(page))[0]!.details.rating).toBe(2);
});

test('F-15.6 the rating can be changed after the sleep is stopped, in the edit form (toast Edit): 2 -> 5; nothing else changes', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await rateRow(page).click();
  await ratingBtn(page, 2).click();
  await expect.poll(async () => (await sleeps(page))[0]!.details.rating).toBe(2);
  await goTo(page, '#/');
  await setNow(context, T + 25 * MIN);
  await timers(page).getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(toast(page)).toContainText(/stopped/i);
  const before = (await sleeps(page))[0]!;
  await toast(page).getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByText('Edit sleep')).toBeVisible();
  await expect(ratingBtn(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await ratingBtn(page, 5).click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Sleep updated');
  const all = await sleeps(page);
  expect(all).toHaveLength(1);
  expect(all[0]!.id).toBe(before.id);
  expect(all[0]!.details).toEqual({ type: 'nap', rating: 5, settleMinutes: null });
  expect(all[0]!.start).toBe(before.start);
  expect(all[0]!.end).toBe(T + 25 * MIN);
  expect(all[0]!.running).toBe(0);
});

test.describe('F-15.8 decision 100: a night sleep whose rating was skipped is asked once more when it is stopped', () => {
  test('F-15.8 skipped at the start, stopped on the running screen: the sleep is saved first, then the rating is asked; tapping 4 saves it', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await startSleep(page, 'Night');
    await skipBtn(page).click();
    await expect(rating(page)).toBeHidden();
    await setNow(context, T + 30 * MIN);
    await stopBtn(page).click();
    await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0); // the stop is saved before the question
    expect((await sleeps(page))[0]!.end).toBe(T + 30 * MIN);
    expect((await sleeps(page))[0]!.details.rating).toBeNull();
    await expect(rating(page)).toBeVisible(); // asked again
    await expect(skipBtn(page)).toBeVisible();
    await ratingBtn(page, 4).click();
    await expect.poll(async () => (await sleeps(page))[0]!.details.rating).toBe(4);
    await expect(rating(page)).toBeHidden();
    const [e] = await sleeps(page);
    expect(e!.running).toBe(0);
    expect(e!.end).toBe(T + 30 * MIN);
  });

  test('F-15.8 skipped at the start, app closed, stopped from the Home card in a new page: asked again; Skip leaves null and it is not asked a third time', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await startSleep(page, 'Night');
    await skipBtn(page).click();
    await page.close();
    await setNow(context, T + 20 * MIN);
    const again = await context.newPage();
    await open(again, baseURL);
    await timers(again).getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(async () => (await sleeps(again))[0]!.running).toBe(0);
    await expect(rating(again)).toBeVisible();
    await skipBtn(again).click();
    await expect(rating(again)).toBeHidden();
    expect((await sleeps(again))[0]!.details.rating).toBeNull();
    await again.reload();
    await expect(again.locator('#app[data-state="ready"]')).toBeVisible();
    await again.waitForTimeout(300);
    await expect(rating(again)).toBeHidden();
    await goTo(again, '#/');
    await again.waitForTimeout(300);
    await expect(rating(again)).toBeHidden();
    expect((await sleeps(again))[0]!.details.rating).toBeNull();
  });

  test('F-15.8 a night rated at the start is not asked again at Stop', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await startSleep(page, 'Night');
    await ratingBtn(page, 3).click();
    await expect.poll(async () => (await sleeps(page))[0]!.details.rating).toBe(3);
    await setNow(context, T + 30 * MIN);
    await stopBtn(page).click();
    await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
    await expect(toast(page)).toContainText(/stopped/i);
    await page.waitForTimeout(400);
    await expect(rating(page)).toBeHidden();
    await expect(skipBtn(page)).toHaveCount(0);
    expect((await sleeps(page))[0]!.details.rating).toBe(3);
  });

  test('F-15.8 a nap that was never rated is not asked at Stop (the rating is optional for naps)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await startSleep(page, 'Nap');
    await goTo(page, '#/');
    await setNow(context, T + 30 * MIN);
    await timers(page).getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
    await expect(toast(page)).toContainText(/stopped/i);
    await page.waitForTimeout(400);
    await expect(rating(page)).toBeHidden();
    await expect(skipBtn(page)).toHaveCount(0);
  });

  test('F-15.8 a toggle to Night with no rating is asked at Stop; a night toggled to Nap is not', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await startSleep(page, 'Night');
    await skipBtn(page).click();
    await sleepType(page).getByRole('button', { name: 'Nap', exact: true }).click();
    await expect.poll(async () => (await sleeps(page))[0]!.details.type).toBe('nap');
    await setNow(context, T + 30 * MIN);
    await stopBtn(page).click();
    await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
    await page.waitForTimeout(400);
    await expect(rating(page)).toBeHidden();
  });
});

test.describe('F-15.10 decision 100: a skipped night is asked at the start and at Stop only, not on every visit', () => {
  const runUrl = (id: string) => `#/log/sleep/${id}`;
  async function expectNoPrompt(page: Page) {
    await expect(page.getByText(/Night sleep.*running/)).toBeVisible();
    await page.waitForTimeout(300);
    await expect(rating(page)).toBeHidden();
    await expect(skipBtn(page)).toHaveCount(0);
    await expect(rateRow(page)).toBeVisible(); // the collapsed optional row stays
  }

  test('F-15.10 skip, leave the running screen, reopen it: no prompt; Stop asks once more; Skip again and it is not asked a third time', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await startSleep(page, 'Night');
    const id = (await sleeps(page))[0]!.id;
    await skipBtn(page).click();
    await goTo(page, '#/');
    await expect(timers(page)).toContainText('Night sleep');
    await goTo(page, runUrl(id)); // reopen
    await expectNoPrompt(page);
    await goTo(page, '#/');
    await timers(page).locator('a.timer').click(); // reopen again, from the Home card
    await expect(page).toHaveURL(new RegExp(`${id}$`));
    await expectNoPrompt(page);
    await setNow(context, T + 30 * MIN);
    await stopBtn(page).click();
    await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
    await expect(rating(page)).toBeVisible(); // the one more ask, at Stop
    await skipBtn(page).click();
    await expect(rating(page)).toBeHidden();
    expect((await sleeps(page))[0]!.details.rating).toBeNull();
  });

  test('F-15.10 a skip also holds after the app is closed and the running screen is opened in a new page', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await startSleep(page, 'Night');
    const id = (await sleeps(page))[0]!.id;
    await skipBtn(page).click();
    // Close only after the skip is stored: the write runs after the tap, and closing first races it (gate finding).
    await expect
      .poll(async () => {
        const row = (await getAll<{ key: string; value: unknown }>(page, 'deviceMeta')).find((x) => x.key === 'ratingSkipped');
        return Array.isArray(row?.value) && (row.value as unknown[]).includes(id);
      })
      .toBe(true);
    await page.close();
    const again = await context.newPage();
    await open(again, baseURL, runUrl(id));
    await expectNoPrompt(again);
  });

  test('F-15.10 the skip belongs to one sleep: after skipping and stopping night 1, a new night is prompted at its start', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await startSleep(page, 'Night');
    await skipBtn(page).click();
    await setNow(context, T + 30 * MIN);
    await stopBtn(page).click();
    await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
    await skipBtn(page).click(); // the second ask
    await goTo(page, '#/');
    await startSleep(page, 'Night');
    await expect(rating(page)).toBeVisible();
    await expect(skipBtn(page)).toBeVisible();
  });
});

// ---------------------------------------------------------------- F-17 time to put down

test('F-17.3 Settle: blank saves null; the + button from blank gives 5; typing 20 saves 20; clearing the box saves null again', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await expect(settleBox(page)).toHaveValue('');
  expect((await sleeps(page))[0]!.details.settleMinutes).toBeNull();
  await settleMore(page).click();
  await expect(settleBox(page)).toHaveValue('5');
  await expect.poll(async () => (await sleeps(page))[0]!.details.settleMinutes).toBe(5);
  await settleBox(page).fill('20');
  await settleBox(page).blur();
  await expect.poll(async () => (await sleeps(page))[0]!.details.settleMinutes).toBe(20);
  await settleBox(page).fill('');
  await settleBox(page).blur();
  await expect.poll(async () => (await sleeps(page))[0]!.details.settleMinutes).toBeNull();
  expect((await sleeps(page))[0]!.running).toBe(1);
});

test('F-17.3 0 and 240 are accepted and saved as typed', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await settleBox(page).fill('240');
  await settleBox(page).blur();
  await expect.poll(async () => (await sleeps(page))[0]!.details.settleMinutes).toBe(240);
  await settleBox(page).fill('0');
  await settleBox(page).blur();
  await expect.poll(async () => (await sleeps(page))[0]!.details.settleMinutes).toBe(0);
});

for (const bad of ['2.5', 'abc', '241', '-5', '+5', '1e1', '0x10', '20 min']) {
  test(`F-17.4 settle "${bad}" is refused (digits only, 0 to 240): the box is marked invalid and the stored value stays 20`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await startSleep(page, 'Nap');
    await settleBox(page).fill('20');
    await settleBox(page).blur();
    await expect.poll(async () => (await sleeps(page))[0]!.details.settleMinutes).toBe(20);
    await settleBox(page).fill(bad);
    await settleBox(page).blur();
    await expect(settleBox(page)).toHaveAttribute('aria-invalid', 'true');
    await page.waitForTimeout(900); // longer than the 600 ms autosave delay
    expect((await sleeps(page))[0]!.details.settleMinutes).toBe(20);
    await settleBox(page).fill('15'); // a valid value clears the mark and saves
    await settleBox(page).blur();
    await expect.poll(async () => (await sleeps(page))[0]!.details.settleMinutes).toBe(15);
    await expect(settleBox(page)).not.toHaveAttribute('aria-invalid', 'true');
  });
}

// ---------------------------------------------------------------- F-02.6 / F-02.7 past sleep

const pastGo = (page: Page, baseURL: string | undefined) => open(page, baseURL, '#/log/sleep/past');
const typeBtn = (page: Page, name: 'Nap' | 'Night') => sleepType(page).getByRole('button', { name, exact: true });

test('F-02.3 Past sleep: Save with no type and no start shows "Choose nap or night." and "Set when the sleep started."; nothing is saved', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await pastGo(page, baseURL);
  await expect(typeBtn(page, 'Nap')).toHaveAttribute('aria-pressed', 'false');
  await expect(typeBtn(page, 'Night')).toHaveAttribute('aria-pressed', 'false');
  await saveBtn(page).click();
  await expect(page.getByText('Choose nap or night.')).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: 'Set when the sleep started.' })).toBeVisible();
  expect(await sleeps(page)).toHaveLength(0);
  await expect(saveBtn(page)).toBeEnabled();
});

test('F-02.7 Past night spanning midnight: 10:00 PM 15 Jan to 6:00 AM 16 Jan saves 03:00Z to 11:00Z, rating 4, settle 20, zone New York on both ends', async ({ page, context, baseURL }) => {
  await fixClock(context, Date.parse('2027-01-16T13:00:00Z')); // 8:00 AM EST on 16 Jan
  await pastGo(page, baseURL);
  await typeBtn(page, 'Night').click();
  await setTime(page, 'Start', '2027-01-15T22:00');
  await setTime(page, 'End', '2027-01-16T06:00');
  await ratingBtn(page, 4).click(); // the prompt is open for a night
  await settleBox(page).fill('20');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  const all = await sleeps(page);
  expect(all).toHaveLength(1);
  const [e] = all;
  expect(e!.start).toBe(Date.parse('2027-01-16T03:00:00Z'));
  expect(e!.end).toBe(Date.parse('2027-01-16T11:00:00Z'));
  expect(e!.end! - e!.start).toBe(8 * HOUR);
  expect(e!.startZone).toBe(NY);
  expect(e!.endZone).toBe(NY);
  expect(e!.running).toBe(0);
  expect(e!.details).toEqual({ type: 'night', rating: 4, settleMinutes: 20 });
  expect(e!.location).toEqual({ placeId: 'home', name: 'Home' });
  expect(e!.comment).toBe('');
});

test('F-02.6 Past nap with the Start chip -1 h and the End left at Now: start = tap - 60 min, end = the save tap, rating and settle null', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await pastGo(page, baseURL);
  await typeBtn(page, 'Nap').click();
  await timeChip(page, /^[-−]1 h/, 'Start').click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  const [e] = await sleeps(page);
  expect(e!.start).toBe(T - HOUR);
  expect(e!.end).toBe(T);
  expect(e!.details).toEqual({ type: 'nap', rating: null, settleMinutes: null });
  expect(e!.running).toBe(0);
  expect(new URL(page.url()).hash).toMatch(/^(#\/?)?$/); // back on Home
});

test('F-02.3 Past sleep with the end before the start is refused: "The end is before the start."', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await pastGo(page, baseURL);
  await typeBtn(page, 'Nap').click();
  await setTime(page, 'Start', '2027-01-15T21:00');
  await setTime(page, 'End', '2027-01-15T20:00');
  await saveBtn(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'The end is before the start.' })).toBeVisible();
  expect(await sleeps(page)).toHaveLength(0);
});

test('F-02.3 Past sleep longer than 24 h is refused: "That\'s over 24 hours. Check the start and end."', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await pastGo(page, baseURL);
  await typeBtn(page, 'Night').click();
  await setTime(page, 'Start', '2027-01-14T20:00'); // 26 h before now (10:00 PM 15 Jan)
  await saveBtn(page).click();
  await expect(page.getByRole('alert').filter({ hasText: "That's over 24 hours. Check the start and end." })).toBeVisible();
  expect(await sleeps(page)).toHaveLength(0);
});

test('F-02.3 Past sleep that ends in the future is refused: "That time is in the future."', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await pastGo(page, baseURL);
  await typeBtn(page, 'Nap').click();
  await timeChip(page, /^[-−]1 h/, 'Start').click();
  await setTime(page, 'End', '2027-01-15T22:10');
  await saveBtn(page).click();
  await expect(page.getByRole('alert').filter({ hasText: 'That time is in the future.' })).toBeVisible();
  expect(await sleeps(page)).toHaveLength(0);
});

test('F-15.9 the past form opens the rating prompt for a Night and only the collapsed row for a Nap', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await pastGo(page, baseURL);
  await typeBtn(page, 'Night').click();
  await expect(rating(page)).toBeVisible();
  await expect(skipBtn(page)).toBeVisible();
  await typeBtn(page, 'Nap').click();
  await expect(rating(page)).toBeHidden();
  await expect(rateRow(page)).toBeVisible();
});

test('F-02.6 a double tap on Save stores exactly one past sleep', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await pastGo(page, baseURL);
  await typeBtn(page, 'Nap').click();
  await timeChip(page, /^[-−]30 min/, 'Start').click();
  await saveBtn(page).dblclick();
  await expect(toast(page)).toContainText(/logged/);
  await page.waitForTimeout(300);
  expect(await sleeps(page)).toHaveLength(1);
});

test('F-06.19 a dirty past-sleep form + Back asks "Discard this entry?"; Discard saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await homeSleep(page).click();
  await btn(page, /^Past sleep/).click();
  await expect(page).toHaveURL(/#\/log\/sleep\/past$/);
  await typeBtn(page, 'Nap').click();
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await page.getByRole('button', { name: 'Discard' }).click();
  expect(await sleeps(page)).toHaveLength(0);
});

test.describe('F-02.6 / D-10 a past sleep logged on a phone in Chicago stores Chicago on both ends', () => {
  test.use({ timezoneId: CHI });
  test('F-02.6 / D-10 start typed 8:00 PM CST = 02:00Z, end at Now (03:00Z): startZone and endZone are America/Chicago, 1 h', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await pastGo(page, baseURL);
    await typeBtn(page, 'Nap').click();
    await setTime(page, 'Start', '2027-01-15T20:00');
    await saveBtn(page).click();
    await expect(toast(page)).toContainText(/logged/);
    const [e] = await sleeps(page);
    expect(e!.start).toBe(T - HOUR);
    expect(e!.end).toBe(T);
    expect(e!.startZone).toBe(CHI);
    expect(e!.endZone).toBe(CHI);
  });
});

for (const c of [
  { name: 'spring forward 2027-03-14', startWall: '2027-03-13T22:00', endWall: '2027-03-14T06:00', now: '2027-03-14T15:00:00Z', start: '2027-03-14T03:00:00Z', end: '2027-03-14T10:00:00Z', hours: 7 },
  { name: 'fall back 2027-11-07', startWall: '2027-11-06T22:00', endWall: '2027-11-07T06:00', now: '2027-11-07T15:00:00Z', start: '2027-11-07T02:00:00Z', end: '2027-11-07T11:00:00Z', hours: 9 },
]) {
  test(`D-10.9 TZ-04 past night 10 PM to 6 AM, ${c.name}: ${c.hours} h of real time (UTC ${c.start.slice(11, 16)} to ${c.end.slice(11, 16)}), not 8 h`, async ({ page, context, baseURL }) => {
    await fixClock(context, Date.parse(c.now));
    await pastGo(page, baseURL);
    await typeBtn(page, 'Night').click();
    await setTime(page, 'Start', c.startWall);
    await setTime(page, 'End', c.endWall);
    await skipBtn(page).click();
    await saveBtn(page).click();
    await expect(toast(page)).toContainText(/logged/);
    const [e] = await sleeps(page);
    expect(e!.start).toBe(Date.parse(c.start));
    expect(e!.end).toBe(Date.parse(c.end));
    expect(e!.end! - e!.start).toBe(c.hours * HOUR);
    expect(e!.startZone).toBe(NY);
    expect(e!.endZone).toBe(NY);
  });
}

// ---------------------------------------------------------------- edit a stopped sleep (design 4.8)

test('F-07.12 the toast Edit after a stop opens the edit form; Nap to Night, rating 3, settle 10 and a comment save to the same entry; times and zones stay', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await goTo(page, '#/');
  await setNow(context, T + 45 * MIN);
  await timers(page).getByRole('button', { name: 'Stop', exact: true }).click();
  await toast(page).getByRole('button', { name: 'Edit' }).click();
  const first = (await sleeps(page))[0]!;
  expect(new URL(page.url()).hash).toBe(`#/log/sleep/${first.id}`);
  await expect(page.getByText('Edit sleep')).toBeVisible();
  await expect(typeBtn(page, 'Nap')).toHaveAttribute('aria-pressed', 'true');
  await typeBtn(page, 'Night').click();
  if ((await rateRow(page).count()) > 0) await rateRow(page).click(); // the row is only there when the rating is not already open
  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await ratingBtn(page, 3).click();
  await settleBox(page).fill('10');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await comment(page).fill('  restless  ');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Sleep updated');
  const all = await sleeps(page);
  expect(all).toHaveLength(1);
  expect(all[0]!.id).toBe(first.id);
  expect(all[0]!.details).toEqual({ type: 'night', rating: 3, settleMinutes: 10 });
  expect(all[0]!.comment).toBe('restless');
  expect(all[0]!.start).toBe(first.start);
  expect(all[0]!.end).toBe(T + 45 * MIN);
  expect(all[0]!.startZone).toBe(NY);
  expect(all[0]!.endZone).toBe(NY);
  expect(all[0]!.running).toBe(0);
});

test('F-07.13 / D-10 a sleep logged in Chicago and ended in New York: the edit form shows its start in its own zone and saves with no data loss', async ({ page, context, baseURL }) => {
  await fixClock(context, Date.parse('2027-01-16T13:00:00Z')); // 8:00 AM EST on 16 Jan
  await open(page, baseURL);
  const start = Date.parse('2027-01-16T02:00:00Z'); // 8:00 PM CST on 15 Jan
  const end = Date.parse('2027-01-16T10:00:00Z'); // 5:00 AM EST on 16 Jan
  await seedSleep(page, { id: EDIT_ID, start, end, startZone: CHI, endZone: NY, type: 'night', rating: 2, settle: 12, comment: 'travelling' });
  await goTo(page, `#/log/sleep/${EDIT_ID}`);
  await expect(page.getByText('Edit sleep')).toBeVisible();
  await expectTime(page, 'Start', '2027-01-15T20:00'); // the entry's own zone (Chicago), not 9:00 PM New York
  await expect(ratingBtn(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await expect(settleBox(page)).toHaveValue('12');
  await ratingBtn(page, 4).click();
  await saveBtn(page).click();
  await expect(toast(page)).toContainText('Sleep updated');
  let all = await sleeps(page);
  expect(all).toHaveLength(1);
  expect(all[0]).toMatchObject({ id: EDIT_ID, start, end, startZone: CHI, endZone: NY, running: 0, comment: 'travelling', rev: null, deleted: 0 });
  expect(all[0]!.details).toEqual({ type: 'night', rating: 4, settleMinutes: 12 });
  expect(all[0]!.createdAt).toBe(start);

  // change the start: typed in the entry's own zone (7:00 PM CST = 01:00Z); the zones stay
  await goTo(page, `#/log/sleep/${EDIT_ID}`);
  await setTime(page, 'Start', '2027-01-15T19:00');
  await expectNewToast(page, () => saveBtn(page).click(), 'Sleep updated');
  all = await sleeps(page);
  expect(all[0]).toMatchObject({ id: EDIT_ID, start: Date.parse('2027-01-16T01:00:00Z'), end, startZone: CHI, endZone: NY });
});

test('F-07.12 a stopped sleep with a dirty edit form + Back asks "Discard this entry?"; Keep editing stays', async ({ page, context, baseURL }) => {
  await fixClock(context, Date.parse('2027-01-16T13:00:00Z'));
  await open(page, baseURL);
  await seedSleep(page, { id: EDIT_ID, start: Date.parse('2027-01-16T02:00:00Z'), end: Date.parse('2027-01-16T04:00:00Z'), type: 'nap' });
  await goTo(page, `#/log/sleep/${EDIT_ID}`);
  await typeBtn(page, 'Night').click();
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  expect(new URL(page.url()).hash).toBe(`#/log/sleep/${EDIT_ID}`);
  expect((await sleeps(page))[0]!.details.type).toBe('nap'); // nothing was saved
});

// ---------------------------------------------------------------- F-08 comments, F-16 / F-19 locations

test('F-08.8 a comment typed on the chooser is stored trimmed on the new sleep', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await expect(comment(page)).toHaveAttribute('maxlength', '1000');
  await comment(page).fill('   Synthetic note   ');
  await btn(page, 'Night').click();
  await expect(page).toHaveURL(UUID_URL);
  expect((await sleeps(page))[0]!.comment).toBe('Synthetic note');
});

test('F-08.8 a comment typed on the running screen is saved when the field loses focus, without a Save button, and the timer keeps running', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Nap');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await comment(page).fill('fussy at first');
  await comment(page).blur();
  await expect.poll(async () => (await sleeps(page))[0]!.comment).toBe('fussy at first');
  expect((await sleeps(page))[0]!.running).toBe(1);
  await expect(saveBtn(page)).toHaveCount(0);
});

test('F-08.8 a comment typed on the past form is stored; whitespace only is stored as empty', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await pastGo(page, baseURL);
  await typeBtn(page, 'Nap').click();
  await timeChip(page, /^[-−]1 h/, 'Start').click();
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await comment(page).fill('   ');
  await saveBtn(page).click();
  await expect(toast(page)).toContainText(/logged/);
  expect((await sleeps(page))[0]!.comment).toBe('');
});

test('P-09.S14 a sleep comment <img src=x onerror=alert(1)> shows as literal text on the running screen; no element, no dialog', async ({ page, context, baseURL }) => {
  const dialogs: string[] = [];
  page.on('dialog', (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });
  const text = '<img src=x onerror=alert(1)>';
  await fixClock(context);
  await open(page, baseURL, '#/log/sleep');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await comment(page).fill(text);
  await btn(page, 'Nap').click();
  await expect(page).toHaveURL(UUID_URL);
  expect((await sleeps(page))[0]!.comment).toBe(text);
  await expect(comment(page)).toHaveValue(text);
  expect(await page.locator('#app img').count()).toBe(0);
  await goTo(page, '#/');
  expect(await page.locator('#app img').count()).toBe(0);
  await page.waitForTimeout(200);
  expect(dialogs).toEqual([]);
});

test('F-19.8 a temporary default place is the default for a new sleep', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await page.getByRole('textbox', { name: /add place/i }).fill('Grandma');
  await page.getByRole('button', { name: 'Add' }).click();
  await page.locator('main li').filter({ has: page.locator('bdi', { hasText: 'Grandma' }) }).getByRole('button', { name: 'Use as default' }).click();
  await goTo(page, '#/log/sleep');
  await expect(btn(page, 'Grandma')).toHaveAttribute('aria-pressed', 'true');
  await btn(page, 'Night').click();
  await expect(page).toHaveURL(UUID_URL);
  expect((await sleeps(page))[0]!.location.name).toBe('Grandma');
});

test('F-16.26 one tap on a saved place chip on the chooser selects it; the new sleep is saved there', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await page.getByRole('textbox', { name: /add place/i }).fill('Park');
  await page.getByRole('button', { name: 'Add' }).click();
  await goTo(page, '#/log/sleep');
  await btn(page, 'Park').click();
  await expect(btn(page, 'Park')).toHaveAttribute('aria-pressed', 'true');
  await btn(page, 'Nap').click();
  await expect(page).toHaveURL(UUID_URL);
  expect((await sleeps(page))[0]!.location.name).toBe('Park');
});

test('F-16.26 on the running screen a place chip saves as you go: the stored location changes and the timer keeps running', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await page.getByRole('textbox', { name: /add place/i }).fill('Daycare');
  await page.getByRole('button', { name: 'Add' }).click();
  await goTo(page, '#/');
  await startSleep(page, 'Nap');
  await btn(page, 'Daycare').click();
  await expect.poll(async () => (await sleeps(page))[0]!.location.name).toBe('Daycare');
  expect((await sleeps(page))[0]!.running).toBe(1);
});

// ---------------------------------------------------------------- guards and layout

test('F-06.19 a sleep chooser with a typed comment + Back asks "Discard this entry?"; Keep editing stays; Discard leaves with no sleep saved', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await homeSleep(page).click();
  const add = page.getByRole('button', { name: 'Add a comment' });
  await expect(add).toBeVisible();
  await page.clock.runFor(BURST_WAIT_MS); // scrolled to, it can lie where Sleep was: at once, that is a double tap (ADR 0050)
  await add.click();
  await comment(page).fill('typed');
  await page.getByRole('button', { name: /back/i }).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  expect(new URL(page.url()).hash).toBe('#/log/sleep');
  await page.getByRole('button', { name: /back/i }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(homeSleep(page)).toBeVisible();
  expect(await sleeps(page)).toHaveLength(0);
});

test('F-04.U6 N-01.15 the nav bar is shown and the update banner is absent on the sleep chooser, running screen and past form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await startSleep(page, 'Nap');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await goTo(page, '#/log/sleep/past');
  await expect(typeBtn(page, 'Nap')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await expect(page.locator('.banner')).toBeHidden();
});

/** The decision-100 second-ask card: each control at least 60 px tall. */
const askCard = (page: Page) => page.locator('section[aria-label="Put-down question"]');
async function scanAskCard(page: Page, where: string) {
  const card = askCard(page);
  await expect(card, where).toBeVisible();
  const within = 'section[aria-label="Put-down question"]';
  const controls = (await measureControls(page, `${within} button, ${within} input, ${within} textarea`)).filter((c) => c.shown);
  expect(controls.length, `${where}: five rating buttons and Skip`).toBeGreaterThanOrEqual(6);
  for (const c of controls) expect(c.height, `${where}: control "${c.label}"`).toBeGreaterThanOrEqual(60);
}
/** Start a night, Skip, stop it from the running screen: the second-ask card is showing afterwards. */
async function reachSecondAsk(page: Page, context: BrowserContext) {
  await startSleep(page, 'Night');
  await skipBtn(page).click();
  await setNow(context, T + 30 * MIN);
  await stopBtn(page).click();
  await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
  await expect(askCard(page)).toBeVisible();
}

test('N-01.3 every button, chip, input and textarea on the sleep chooser, running screen, past form, second-ask card and edit form is at least 60 px tall; Nap and Night at least 72',async ({ page, context, baseURL }) => {
  await fixClock(context, Date.parse('2027-01-16T13:00:00Z'));
  await open(page, baseURL);
  expect((await homeSleep(page).boundingBox())!.height, 'Home Sleep').toBeGreaterThanOrEqual(72);
  await goTo(page, '#/log/sleep');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  for (const name of ['Nap', 'Night'] as const) {
    expect((await btn(page, name).boundingBox())!.height, name).toBeGreaterThanOrEqual(72);
  }
  expect((await btn(page, /^Past sleep/).boundingBox())!.height, 'Past sleep').toBeGreaterThanOrEqual(60);
  const scan = async (where: string) => {
    const controls = (await measureControls(page, FORM_CONTROLS)).filter((c) => c.shown);
    expect(controls.length, where).toBeGreaterThanOrEqual(6);
    for (const c of controls) expect(c.height, `${where}: control "${c.label}"`).toBeGreaterThanOrEqual(60);
  };
  await scan('chooser');
  await goTo(page, '#/log/sleep/past');
  await typeBtn(page, 'Night').click();
  await expect(rating(page)).toBeVisible();
  await scan('past form');
  await page.getByRole('button', { name: /back/i }).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await goTo(page, '#/log/sleep');
  await btn(page, 'Night').click();
  await expect(page).toHaveURL(UUID_URL);
  await expect(rating(page)).toBeVisible();
  await scan('running screen');
  await goTo(page, '#/');
  for (const name of ['Stop'] as const) {
    const b = timers(page).getByRole('button', { name, exact: true });
    expect((await b.boundingBox())!.height, `Home card ${name}`).toBeGreaterThanOrEqual(60);
  }
  await timers(page).getByRole('button', { name: 'Stop', exact: true }).click(); // the night is unrated: the second ask shows
  await scanAskCard(page, 'second-ask card');
  await seedSleep(page, { id: EDIT_ID, start: T - 5 * HOUR, end: T - 3 * HOUR, type: 'nap' });
  await goTo(page, `#/log/sleep/${EDIT_ID}`);
  await expect(page.getByText('Edit sleep')).toBeVisible();
  await scan('edit form');
});

test('N-01.3 the second-ask card (decision 100): all five rating buttons are at least 60 x 60 px, in one row, inside the card and inside the 390 px screen', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await reachSecondAsk(page, context);
  expect(page.viewportSize()!.width).toBe(390);
  const card = (await askCard(page).boundingBox())!;
  const boxes = [];
  for (const n of [1, 2, 3, 4, 5]) boxes.push((await ratingBtn(page, n).boundingBox())!);
  for (const [i, b] of boxes.entries()) {
    expect(b.height, `rating ${i + 1} height`).toBeGreaterThanOrEqual(60);
    expect(b.width, `rating ${i + 1} width`).toBeGreaterThanOrEqual(60);
    expect(Math.abs(b.y - boxes[0]!.y), `rating ${i + 1} row`).toBeLessThanOrEqual(2);
    expect(b.x, `rating ${i + 1} left edge in card`).toBeGreaterThanOrEqual(card.x);
    expect(b.x + b.width, `rating ${i + 1} right edge in card`).toBeLessThanOrEqual(card.x + card.width + 0.5);
    expect(b.x + b.width, `rating ${i + 1} right edge on screen`).toBeLessThanOrEqual(390);
  }
});

// The #8 "lower half" reach check was replaced by N-01.8 (top-third rule and fit without scrolling) in tests/integration/layout.spec.ts (#34).

test('N-01.3 the five rating buttons are each at least 60 x 60 px and sit in one row', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startSleep(page, 'Night');
  const boxes = [];
  for (const n of [1, 2, 3, 4, 5]) boxes.push((await ratingBtn(page, n).boundingBox())!);
  for (const [i, b] of boxes.entries()) {
    expect(b.height, `rating ${i + 1} height`).toBeGreaterThanOrEqual(60);
    expect(b.width, `rating ${i + 1} width`).toBeGreaterThanOrEqual(60);
    expect(Math.abs(b.y - boxes[0]!.y), `rating ${i + 1} row`).toBeLessThanOrEqual(2);
  }
  const vw = page.viewportSize()!.width;
  expect(boxes[4]!.x + boxes[4]!.width).toBeLessThanOrEqual(vw);
});

// ---------------------------------------------------------------- TZ-02 and TZ-04 through the UI

async function travel(browser: Browser, baseURL: string | undefined, startIso: string, stopIso: string) {
  const mk = async (tz: string, state?: Awaited<ReturnType<BrowserContext['storageState']>>) =>
    browser.newContext({ ...devices['iPhone 13'], timezoneId: tz, ...(state ? { storageState: state } : {}) });
  const t0 = Date.parse(startIso);
  const t1 = Date.parse(stopIso);
  const ctx1 = await mk(NY);
  await fixClock(ctx1, t0);
  const p1 = await ctx1.newPage();
  await open(p1, baseURL);
  await startSleep(p1, 'Night');
  expect((await sleeps(p1))[0]!.startZone).toBe(NY);
  const state = await ctx1.storageState({ indexedDB: true });
  await ctx1.close();

  const ctx2 = await mk(CHI, state);
  await fixClock(ctx2, t0 + 60 * MIN);
  const p2 = await ctx2.newPage();
  await open(p2, baseURL);
  await expect(timers(p2)).toContainText('Night sleep');
  await expect(timers(p2)).toContainText('1:00:00'); // elapsed from UTC, not from the changed wall clock
  await setNow(ctx2, t1);
  await timers(p2).getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(async () => (await sleeps(p2))[0]!.running).toBe(0);
  const [e] = await sleeps(p2);
  await ctx2.close();
  return e!;
}

test('D-10.8 TZ-02 through the UI: start a night sleep in New York, relaunch in Chicago, stop 2 h later: duration 2 h, startZone New York, endZone Chicago', async ({ browser, baseURL }) => {
  const e = await travel(browser, baseURL, '2027-01-16T02:00:00Z', '2027-01-16T04:00:00Z'); // 9:00 PM EST; 10:00 PM CST
  expect(e.end! - e.start).toBe(2 * HOUR);
  expect(e.start).toBe(Date.parse('2027-01-16T02:00:00Z'));
  expect(e.end).toBe(Date.parse('2027-01-16T04:00:00Z'));
  expect(e.startZone).toBe(NY);
  expect(e.endZone).toBe(CHI);
  expect(e.running).toBe(0);
});

test('D-10.11 TZ-02 midnight variant through the UI: start 11:30 PM EST, relaunch in Chicago, stop 12:30 AM CST (1:30 AM EST): duration 2 h across home midnight', async ({ browser, baseURL }) => {
  const e = await travel(browser, baseURL, '2027-01-15T04:30:00Z', '2027-01-15T06:30:00Z');
  expect(e.end! - e.start).toBe(2 * HOUR);
  expect(e.startZone).toBe(NY);
  expect(e.endZone).toBe(CHI);
});

test('D-10.8 TZ-02 on the running screen in Chicago: the start shows in its own zone (9:00 PM) and the elapsed time is 1:00:00', async ({ browser, baseURL }) => {
  const t0 = Date.parse('2027-01-16T02:00:00Z');
  const ctx1 = await browser.newContext({ ...devices['iPhone 13'], timezoneId: NY });
  await fixClock(ctx1, t0);
  const p1 = await ctx1.newPage();
  await open(p1, baseURL);
  await startSleep(p1, 'Night');
  const state = await ctx1.storageState({ indexedDB: true });
  await ctx1.close();
  const ctx2 = await browser.newContext({ ...devices['iPhone 13'], timezoneId: CHI, storageState: state });
  await fixClock(ctx2, t0 + HOUR);
  const p2 = await ctx2.newPage();
  await open(p2, baseURL);
  await timers(p2).locator('a.timer').click();
  await expect(p2).toHaveURL(UUID_URL);
  await expect(main(p2)).toContainText('1:00:00');
  await expect(main(p2)).toContainText('9:00 PM');
  await ctx2.close();
});

for (const c of [
  { name: 'spring forward 2027-03-14', start: '2027-03-14T03:00:00Z', stop: '2027-03-14T10:00:00Z', shown: '7:00:00', hours: 7 },
  { name: 'fall back 2027-11-07', start: '2027-11-07T02:00:00Z', stop: '2027-11-07T11:00:00Z', shown: '9:00:00', hours: 9 },
]) {
  test(`D-10.9 TZ-04 running night timer, ${c.name}: started 10 PM, stopped 6 AM: ${c.hours} h of real time, shown as ${c.shown}`, async ({ page, context, baseURL }) => {
    await fixClock(context, Date.parse(c.start));
    await open(page, baseURL);
    await startSleep(page, 'Night');
    await skipBtn(page).click();
    await setNow(context, Date.parse(c.stop));
    await expect(main(page)).toContainText(c.shown); // not 8:00:00 from wall-clock arithmetic
    await stopBtn(page).click();
    await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
    const [e] = await sleeps(page);
    expect(e!.start).toBe(Date.parse(c.start));
    expect(e!.end).toBe(Date.parse(c.stop));
    expect(e!.end! - e!.start).toBe(c.hours * HOUR);
    expect(e!.startZone).toBe(NY);
    expect(e!.endZone).toBe(NY);
  });
}

// ---------------------------------------------------------------- dark mode

test.describe('N-01.4 dark mode scan of the sleep screens', () => {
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

  test('N-01.4 dark scan on the sleep chooser, the past form, the running screen (rating prompt open), the Home card, the second-ask card and the edit form', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/sleep');
    await expect(btn(page, 'Night')).toBeVisible();
    await scan(page);
    await goTo(page, '#/log/sleep/past');
    await typeBtn(page, 'Night').click();
    await expect(rating(page)).toBeVisible();
    await scan(page);
    await page.getByRole('button', { name: /back/i }).click();
    await page.getByRole('button', { name: 'Discard' }).click();
    await goTo(page, '#/log/sleep');
    await btn(page, 'Night').click();
    await expect(page).toHaveURL(UUID_URL);
    await expect(rating(page)).toBeVisible();
    await ratingBtn(page, 3).click(); // a selected rating button must also pass
    await expect(ratingBtn(page, 3)).toHaveAttribute('aria-pressed', 'true');
    await scan(page);
    await goTo(page, '#/');
    await expect(timers(page)).toContainText('Night sleep');
    await scan(page);
    await timers(page).getByRole('button', { name: 'Stop', exact: true }).click(); // rated 3: no second ask
    await expect.poll(async () => (await sleeps(page))[0]!.running).toBe(0);
    await seedSleep(page, { id: SEEDED, start: T - HOUR, type: 'night' }); // a new unrated night
    await goTo(page, `#/log/sleep/${SEEDED}`);
    await skipBtn(page).click();
    await stopBtn(page).click();
    await expect(askCard(page)).toBeVisible(); // the second-ask card (decision 100)
    await scan(page);
    await seedSleep(page, { id: EDIT_ID, start: T - 5 * HOUR, end: T - 3 * HOUR, type: 'nap', rating: 2 });
    await goTo(page, `#/log/sleep/${EDIT_ID}`);
    await expect(page.getByText('Edit sleep')).toBeVisible();
    await scan(page);
  });
});

// #64: the edit form of a stopped sleep has an End control (same component as Past sleep); a running sleep has none.
const NAP_START = Date.parse('2027-01-16T15:00:00Z'); // 10:00 AM EST
const NAP_END = Date.parse('2027-01-16T16:30:00Z'); // 11:30 AM EST
const NOW_64 = Date.parse('2027-01-16T20:00:00Z');

test('F-07.19 Edit sleep End 30 min earlier: end changes, start stays, endZone set; the Timeline row shows the new range and duration; Undo restores the old end', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW_64);
  await open(page, baseURL);
  await seedSleep(page, { id: EDIT_ID, start: NAP_START, end: NAP_END, type: 'nap' });
  await goTo(page, '#/timeline');
  await page.locator('main li', { hasText: 'Nap' }).click();
  await expect(page.getByText('Edit sleep')).toBeVisible();
  await expectTime(page, 'End', '2027-01-16T11:30');
  const zoneBefore = (await sleeps(page))[0]!.endZone;
  await setTime(page, 'End', '2027-01-16T11:00');
  await saveBtn(page).click();
  const [e] = await sleeps(page);
  expect(e).toMatchObject({ start: NAP_START, end: NAP_END - 30 * MIN, endZone: zoneBefore, running: 0 });
  await expect(page.locator('main li', { hasText: 'Nap' })).toContainText('11:00 AM');
  await expect(page.locator('main li', { hasText: 'Nap' })).toContainText("1h 0m");
  await expect(page.locator('main li', { hasText: 'Nap' })).not.toContainText('11:30 AM');
  await undoBtn(page).click();
  await expect.poll(async () => (await sleeps(page))[0]!.end).toBe(NAP_END);
  expect((await sleeps(page))[0]!.start).toBe(NAP_START);
});

test('F-07.19 Edit sleep End equal to or before Start shows "The end is before the start." and saves nothing', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW_64);
  await open(page, baseURL);
  await seedSleep(page, { id: EDIT_ID, start: NAP_START, end: NAP_END, type: 'nap' });
  await goTo(page, `#/log/sleep/${EDIT_ID}`);
  for (const v of ['2027-01-16T10:00', '2027-01-16T09:30']) {
    await setTime(page, 'End', v); // equal to Start, then before it
    await saveBtn(page).click();
    await expect(main(page)).toContainText('The end is before the start.');
    expect((await sleeps(page))[0]!.end).toBe(NAP_END);
  }
});

test('F-07.19 a running sleep edit form has no End control (it is stopped with Stop)', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW_64);
  await open(page, baseURL);
  await seedSleep(page, { id: EDIT_ID, start: NAP_START, type: 'nap' });
  await goTo(page, `#/log/sleep/${EDIT_ID}`);
  await expect(page.getByRole('button', { name: /^Stop/ }).first()).toBeVisible();
  await expect(main(page).getByRole('group', { name: 'End', exact: true })).toHaveCount(0);
});

/** One row, the end labels under 1 and 5, each button 60 px high and at least 44 px wide, nothing outside the screen. */
async function expectOneRow(page: Page, width: number) {
  const buttons: { x: number; y: number; width: number; height: number }[] = [];
  for (const n of [1, 2, 3, 4, 5]) buttons.push((await ratingBtn(page, n).boundingBox())!);
  expect(new Set(buttons.map((b) => Math.round(b.y))).size, 'one row').toBe(1);
  for (const [i, b] of buttons.entries()) {
    // Five 60 px buttons fit from 360 px up; narrower, they are as wide as fits.
    expect(b.width, `rating ${i + 1} width`).toBeGreaterThanOrEqual(width >= 360 ? 60 : 44);
    expect(b.height, `rating ${i + 1} height`).toBeGreaterThanOrEqual(60);
    expect(b.x, `rating ${i + 1} left`).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, `rating ${i + 1} right`).toBeLessThanOrEqual(width);
  }
  const ends = page.locator('.rating-ends:visible > span');
  const low = (await ends.first().boundingBox())!;
  const high = (await ends.last().boundingBox())!;
  const [one, five] = [buttons[0]!, buttons[4]!];
  expect(low.y, 'label of 1 below').toBeGreaterThanOrEqual(one.y + one.height);
  expect(low.x, 'label of 1 starts under 1').toBeGreaterThanOrEqual(one.x - 0.5);
  expect(low.x, 'label of 1 starts under 1').toBeLessThan(one.x + one.width);
  expect(high.y, 'label of 5 below').toBeGreaterThanOrEqual(five.y + five.height);
  expect(high.x + high.width, 'label of 5 ends under 5').toBeGreaterThan(five.x);
  expect(high.x + high.width, 'label of 5 ends under 5').toBeLessThanOrEqual(five.x + five.width + 0.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth), 'no sideways scroll').toBeLessThanOrEqual(width);
}

const textSize = (page: Page, size: string) => page.evaluate((f) => (document.documentElement.style.fontSize = document.body.style.fontSize = f), size);

for (const width of [320, 360, 375, 390]) {
  for (const font of ['16px', '20px', '26px']) {
    test(`N-02 N-01.3 F-15 sleep form at ${width} px, ${font} text: five rating buttons in one row, labels under 1 and 5 (#316)`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: 700 });
      await fixClock(context);
      await open(page, baseURL);
      await startSleep(page, 'Night');
      await textSize(page, font);
      await expectOneRow(page, width);
      await skipBtn(page).click();
      await rateRow(page).click(); // the same five without the question's card
      await expectOneRow(page, width);
    });

    test(`N-02 N-01.3 F-15 Home's question at ${width} px, ${font} text: five rating buttons in one row, labels under 1 and 5 (#316)`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: 700 });
      await fixClock(context);
      await open(page, baseURL);
      await seedSleep(page, { id: SEEDED, start: T - HOUR, type: 'night' });
      await page.reload();
      await textSize(page, font);
      await timers(page).getByRole('button', { name: 'Stop', exact: true }).click();
      await expect(askCard(page)).toBeVisible();
      await expectOneRow(page, width);
    });
  }
}
