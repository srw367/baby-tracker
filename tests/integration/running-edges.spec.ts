import { test, expect, devices } from '@playwright/test';
import type { BrowserContext, Locator, Page } from '@playwright/test';
import {
  CHIP_15,
  CHIP_30,
  HOUR,
  ID_FEED,
  ID_SLEEP,
  LATE_TOAST,
  MIN,
  T,
  UNDO_REFUSED,
  addPlaces,
  backBtn,
  btn,
  changeBtn,
  commentBox,
  describePuts,
  entryOf,
  entryPutLog,
  entryTxCount,
  failNextEntryWrites,
  failNextSettingWrites,
  fixClock,
  getAll,
  goTo,
  group,
  inOneTask,
  injectedLeft,
  main,
  open,
  openComment,
  optionalGroup,
  ratingBtn,
  saveFailedAlert,
  segsOf,
  seedBreast,
  seedSleep,
  settleBox,
  sleepDetails,
  sleepType,
  startEntryPutLog,
  startEntryTxCount,
  startedChip,
  stopBtn,
  toast,
  undoBtn, setTime,
} from './support';

// #40 running-screen edge cases after #34/#35 (design entry-logging-ui 10, "Decisions for #40"; ADR 0026; PM decisions 135
// and 141 rework):
//   F-04.41 (Stop refuses over a failed tap write; the pressed control shows what is stored; a success of the same field
//   clears the failure), F-04.42 (location dedupe against the last QUEUED key), F-04.43 (one late toast and one attempt when
//   the entry goes away while a write is pending), F-04.45 (Stop and leaving retry a failed comment or settle), F-04.46 (a
//   Conflict on an input write is attempted once and does not refuse Stop), F-19.16 (the temporary default is applied only
//   once it is set), F-02.16 (Undo before Back is never silent, incl. the Change-then-Undo-then-Back variant), F-02.17 (Undo
//   double tap), F-04.44 (Switch is disabled while Stop is in flight). F-04.39 is tightened in running-writes.spec.ts;
//   F-15.14 and F-15.15 are Vitest tests (tests/unit/ui/rating-ask.test.ts); F-04.47 (running-writes.test.ts) and F-02.18
//   (started-change.test.ts) are the V halves.
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
//
// Timing rules as running-writes.spec.ts: no fixed sleeps. A failure is injected with support.ts failNextEntryWrites (the next
// `put` on `entries` is rejected once); a real tap is Playwright `click()` on the focused field, so the blur happens first.
// Counting uses support.ts startEntryTxCount (write attempts on `entries`: entry loads inside read-write transactions, this page).
// What was actually stored, in order, is read with startEntryPutLog / entryPutLog / describePuts (successful puts only).
// Where a test must prove that a tap queued NO write, it ends with `settled()`: a comment typed and blurred, which is queued
// behind everything earlier, so once it is stored every earlier write has finished and the put log is complete.
//
// SELECTOR ASSUMPTIONS: as running-writes.spec.ts. In addition:
//  - a refused write shows "Couldn't save. Your entry is still here; try again." as a role=alert line on the running screen;
//  - after a refused Stop the Stop button is enabled again and the screen stays on `#/log/<kind>/<id>`;
//  - a pressed type, rating or place control is a button with aria-pressed="true" (the others "false");
//  - "until I clear it" is a checkbox named /until I clear it/i in the Optional group, shown once a place other than the default is chosen.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const route = (kind: 'sleep' | 'feed') => `#/log/${kind}/${kind === 'sleep' ? ID_SLEEP : ID_FEED}`;
const idOf = (kind: 'sleep' | 'feed') => (kind === 'sleep' ? ID_SLEEP : ID_FEED);
const homeBtn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const switchBtn = (page: Page) => btn(page, /^Switch to/);
const startOf = async (page: Page, kind: 'sleep' | 'feed') => (await entryOf(page, idOf(kind))).start;

async function secondTab(context: BrowserContext, baseURL: string | undefined, hash: string) {
  const b = await context.newPage();
  await open(b, baseURL, hash);
  return b;
}
/**
 * A running night (rating 3, so no prompt; 2 h old) or a running left feed (20 min old), open on its screen. `age` overrides
 * the age; `place`/`places` are saved places added through Settings first; `comment` is a comment stored before the screen opens.
 */
async function openRunning(
  page: Page,
  context: BrowserContext,
  baseURL: string | undefined,
  kind: 'sleep' | 'feed',
  o: { place?: string; places?: string[]; rating?: number | null; age?: number; comment?: string } = {},
) {
  await fixClock(context);
  const places = o.places ?? (o.place ? [o.place] : []);
  if (places.length > 0) await addPlaces(page, baseURL, '#/', ...places);
  else await open(page, baseURL);
  const comment = o.comment !== undefined ? { comment: o.comment } : {};
  if (kind === 'sleep') await seedSleep(page, { id: ID_SLEEP, start: T - (o.age ?? 2 * HOUR), type: 'night', rating: o.rating === undefined ? 3 : o.rating, ...comment });
  else await seedBreast(page, { id: ID_FEED, start: T - (o.age ?? 20 * MIN), side: 'left', ...comment });
  await goTo(page, route(kind));
  await expect(stopBtn(page), 'the running screen has finished mounting').toBeVisible();
}
const placeChip = (page: Page, name: string) => optionalGroup(page).getByRole('button', { name: new RegExp(`^${name}`) });
const pressed = (loc: Locator, on: boolean) => expect(loc).toHaveAttribute('aria-pressed', String(on));
/** The sleep type shows `shown` as pressed and the other one as not pressed. */
async function expectTypeShows(page: Page, shown: 'Nap' | 'Night') {
  await pressed(sleepType(page, shown), true);
  await pressed(sleepType(page, shown === 'Nap' ? 'Night' : 'Nap'), false);
}
/** A neutral write queued behind everything the test did so far (a comment typed and blurred): once it is stored, every earlier queued write has settled. */
async function settled(page: Page, kind: 'sleep' | 'feed', text = 'barrier') {
  const box = await openComment(page);
  await box.fill(text);
  await box.blur();
  await expect.poll(async () => (await entryOf(page, idOf(kind))).comment, { message: 'the barrier comment was stored' }).toBe(text);
}
/** The temporary default place as stored (null when none). */
async function tempLocation(page: Page) {
  const rows = await getAll<{ key: string; value: { name?: string } | null }>(page, 'sharedSettings');
  return rows.find((r) => r.key === 'tempLocation')?.value ?? null;
}
/** What the entry's puts changed, in order, since `from`. */
const putsSince = async (page: Page, from: Awaited<ReturnType<typeof entryOf>>) => describePuts(await entryPutLog(page), from);

/** Stop was refused: the screen stays, Stop is enabled again, the error is shown, nothing was stopped, no "stopped" toast. */
async function expectStopRefused(page: Page, kind: 'sleep' | 'feed') {
  await expect(stopBtn(page), 'Stop is enabled again (the app did not go Home)').toBeEnabled();
  await expect(saveFailedAlert(page)).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${route(kind)}$`));
  await expect(page.getByText(/stopped ·/)).toHaveCount(0);
  const e = await entryOf(page, idOf(kind));
  expect(e.running, 'stopTimer was never called').toBe(1);
  expect(e.end).toBeNull();
}
/** A second Stop tap, with nothing failing any more, stops the timer: the parent is not trapped on the screen. */
async function expectSecondStopWorks(page: Page, kind: 'sleep' | 'feed') {
  await stopBtn(page).click();
  await expect(homeBtn(page, kind === 'sleep' ? 'Sleep' : 'Feed')).toBeVisible();
  await expect.poll(async () => (await entryOf(page, idOf(kind))).running).toBe(0);
}

// ---------------------------------------------------------------- F-04.41 Stop refuses over a failed tap write

test('F-04.41 (a) running sleep, a real tap: a settle 20 typed in the focused box, then a real click on Stop (the blur queues the write first) and that write fails: Stop retries it, stores settle 20 and stops the timer in that one tap', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep');
  const from = await entryOf(page, ID_SLEEP);
  await startEntryPutLog(page);
  await failNextEntryWrites(page, 1);
  await settleBox(page).fill('20'); // focuses the box and types
  await stopBtn(page).click(); // a real tap: mousedown moves the focus (blur flushes the settle) before the click
  await expect(homeBtn(page, 'Sleep'), 'the one Stop tap stopped the timer and went Home').toBeVisible();
  await expect(toast(page)).toContainText(/stopped ·/);
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).running).toBe(0);
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).settleMinutes, "Stop's retry stored the settle value").toBe(20);
  expect(await injectedLeft(page), 'the blur used the one injected failure').toBe(0);
  expect(await putsSince(page, from), 'the settle was written before end, and the timer stopped once').toEqual(['settleMinutes:20', 'stop']);
});

test('F-04.41 (b) running sleep: a Nap tap whose write failed shows Night (the stored type) at once and after the refused Stop; a second Stop works and the stored type is the old one', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep');
  await failNextEntryWrites(page, 1);
  await sleepType(page, 'Nap').click();
  await expect(saveFailedAlert(page)).toBeVisible(); // the type write has failed and said so
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).type).toBe('night');
  await expectTypeShows(page, 'Night'); // not the Nap that was tapped and never stored (decision 141)
  await stopBtn(page).click();
  await expectStopRefused(page, 'sleep');
  await expectTypeShows(page, 'Night');
  await expectSecondStopWorks(page, 'sleep');
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).type).toBe('night');
});

test('F-04.41 (c) running sleep: a rating tap (4) whose write failed shows no rating selected (the stored one) at once and after the refused Stop; a second Stop works and the stored rating is the old one', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep', { rating: null }); // an unrated night shows the five buttons
  await failNextEntryWrites(page, 1);
  await ratingBtn(page, 4).click();
  await expect(saveFailedAlert(page)).toBeVisible();
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBeNull();
  await pressed(ratingBtn(page, 4), false); // the 4 was never stored
  await stopBtn(page).click();
  await expectStopRefused(page, 'sleep');
  await pressed(ratingBtn(page, 4), false);
  await expectSecondStopWorks(page, 'sleep');
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBeNull();
});

test('F-04.41 (d) running feed: a place chip tap (Daycare) whose write failed shows Home (the stored place) pressed at once and after the refused Stop; a second Stop works and the stored place is Home', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'feed', { place: 'Daycare' });
  await failNextEntryWrites(page, 1);
  await placeChip(page, 'Daycare').click();
  await expect(saveFailedAlert(page)).toBeVisible();
  expect((await entryOf(page, ID_FEED)).location.name).toBe('Home');
  await pressed(placeChip(page, 'Home'), true);
  await pressed(placeChip(page, 'Daycare'), false);
  await stopBtn(page).click();
  await expectStopRefused(page, 'feed');
  await pressed(placeChip(page, 'Home'), true);
  await pressed(placeChip(page, 'Daycare'), false);
  await expectSecondStopWorks(page, 'feed');
  expect((await entryOf(page, ID_FEED)).location.name).toBe('Home');
});

test('F-04.41 (e) running feed: a place chip tap that failed, then the same chip tapped again and stored, then Stop: stopped at the first Stop, with no error line', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'feed', { place: 'Daycare' });
  await failNextEntryWrites(page, 1);
  await placeChip(page, 'Daycare').click();
  await expect(saveFailedAlert(page)).toBeVisible();
  await placeChip(page, 'Daycare').click(); // a retry: stored this time
  await expect.poll(async () => (await entryOf(page, ID_FEED)).location.name).toBe('Daycare');
  await stopBtn(page).click();
  await expect(homeBtn(page, 'Feed'), 'the later success of the same field cleared the failure: the first Stop stops').toBeVisible();
  await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
  await expect(saveFailedAlert(page)).toHaveCount(0);
  expect((await entryOf(page, ID_FEED)).location.name).toBe('Daycare');
});

test('F-04.41 (f) running sleep: a rating 3 tap that failed, then 3 again and stored, then Stop: stopped at the first Stop, with no error line, stored rating 3', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep', { rating: null });
  await failNextEntryWrites(page, 1);
  await ratingBtn(page, 3).click();
  await expect(saveFailedAlert(page)).toBeVisible();
  await pressed(ratingBtn(page, 3), false); // shows the stored (no) rating, so the next tap of 3 is a choice, not an un-select
  await ratingBtn(page, 3).click();
  await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBe(3);
  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await stopBtn(page).click();
  await expect(homeBtn(page, 'Sleep'), 'the first Stop stops').toBeVisible();
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).running).toBe(0);
  await expect(saveFailedAlert(page)).toHaveCount(0);
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBe(3);
});

test('F-04.41 (g) running sleep: a Nap tap that failed, then a rating tap that succeeds, then Stop: refused once (a success of another field does not clear the type failure); a second Stop works', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep', { rating: null });
  await failNextEntryWrites(page, 1);
  await sleepType(page, 'Nap').click();
  await expect(saveFailedAlert(page)).toBeVisible();
  await ratingBtn(page, 4).click();
  await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBe(4);
  await stopBtn(page).click();
  await expectStopRefused(page, 'sleep');
  await expectSecondStopWorks(page, 'sleep');
  const d = sleepDetails(await entryOf(page, ID_SLEEP));
  expect(d.type).toBe('night');
  expect(d.rating).toBe(4);
});

// ---------------------------------------------------------------- F-04.42 location dedupe against the last queued key

for (const kind of ['sleep', 'feed'] as const) {
  test(`F-04.42 (a) running ${kind}: a place chip tap whose write fails leaves the stored place unchanged and shows the error; tapping the same chip again stores that place; a third tap writes nothing`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { place: 'Daycare' });
    const from = await entryOf(page, idOf(kind));
    await startEntryPutLog(page);
    const chip = placeChip(page, 'Daycare');
    await failNextEntryWrites(page, 1);
    await chip.click();
    await expect(saveFailedAlert(page)).toBeVisible();
    const failed = await entryOf(page, idOf(kind));
    expect(failed.location.name, 'the refused write stored nothing').toBe('Home');
    expect(failed.localSeq).toBe(1);

    await chip.click(); // the same chip again: a retry, not "already saved"
    await expect.poll(async () => (await entryOf(page, idOf(kind))).location.name).toBe('Daycare');
    expect((await entryOf(page, idOf(kind))).localSeq, 'one successful write after the seed').toBe(2);
    await expect(page).toHaveURL(new RegExp(`${route(kind)}$`));

    await chip.click(); // a third tap: the place is stored, nothing is written
    await settled(page, kind);
    expect(await putsSince(page, from), 'the third tap queued no entry write').toEqual(['loc:Daycare', 'comment:barrier']);
  });

  test(`F-04.42 (b) running ${kind}: stored Home; Daycare then Home tapped in one task (Home is tapped while Daycare is in flight): the stored place ends as Home, after two place writes in that order`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { place: 'Daycare' });
    const from = await entryOf(page, idOf(kind));
    await startEntryPutLog(page);
    await inOneTask(page, [
      { act: 'click', el: placeChip(page, 'Daycare') },
      { act: 'click', el: placeChip(page, 'Home') },
    ]);
    await expect.poll(async () => putsSince(page, from), { message: 'both place writes were made, Daycare first' }).toEqual(['loc:Daycare', 'loc:Home']);
    expect((await entryOf(page, idOf(kind))).location.name).toBe('Home');
    await pressed(placeChip(page, 'Home'), true);
  });

  test(`F-04.42 (c) running ${kind}: stored Home; Daycare tapped twice in one task: one place write, stored Daycare`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { place: 'Daycare' });
    const from = await entryOf(page, idOf(kind));
    await startEntryPutLog(page);
    const chip = placeChip(page, 'Daycare');
    await inOneTask(page, [
      { act: 'click', el: chip },
      { act: 'click', el: chip },
    ]);
    await settled(page, kind);
    expect(await putsSince(page, from)).toEqual(['loc:Daycare', 'comment:barrier']);
    expect((await entryOf(page, idOf(kind))).location.name).toBe('Daycare');
  });

  test(`F-04.42 (d) running ${kind}: stored Home; Daycare then Park tapped in one task with the Daycare write failing: Park is stored, and tapping Park again writes nothing`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { places: ['Daycare', 'Park'] });
    const from = await entryOf(page, idOf(kind));
    await startEntryPutLog(page);
    await failNextEntryWrites(page, 1);
    await inOneTask(page, [
      { act: 'click', el: placeChip(page, 'Daycare') },
      { act: 'click', el: placeChip(page, 'Park') },
    ]);
    await expect.poll(async () => (await entryOf(page, idOf(kind))).location.name).toBe('Park');
    expect(await injectedLeft(page), 'the Daycare write used the injected failure').toBe(0);
    await placeChip(page, 'Park').click(); // the stored place again
    await settled(page, kind);
    expect(await putsSince(page, from), 'only Park was ever stored, and the second Park tap wrote nothing').toEqual(['loc:Park', 'comment:barrier']);
  });
}

// ---------------------------------------------------------------- F-04.43 one late toast, one attempt

test('F-04.43 running feed: an unblurred comment, the entry soft-deleted by a raw write, then pagehide in the same task: the screen shows "This entry was deleted.", exactly ONE late toast with Open, and exactly one write attempt on entries after the raw delete (the comment write)', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'feed');
  await openComment(page);
  await startEntryTxCount(page);
  await inOneTask(
    page,
    [
      { act: 'type', el: commentBox(page), value: 'burped twice' },
      { act: 'pagehide' },
    ],
    { id: ID_FEED, set: { deleted: 1 } },
  );
  await expect(page.getByText('This entry was deleted.')).toBeVisible(); // the edit screen of a deleted entry
  await expect(toast(page)).toContainText(LATE_TOAST); // the typed comment could not be saved: said once
  await expect(toast(page).getByRole('button', { name: 'Open' })).toBeVisible();
  await expect(page.getByText(LATE_TOAST)).toHaveCount(1);
  // 1 = the raw soft-delete, 1 = the one attempt to save the comment. Not a second flush from the switch, nor a third from leaving.
  expect(await entryTxCount(page)).toBe(2);
  expect((await entryOf(page, ID_FEED)).comment, 'the refused comment was not stored').toBe('');
});

test('F-04.43 running sleep: a pending settle 20 and an unblurred comment, the entry soft-deleted by a raw write, then pagehide in the same task: "This entry was deleted.", exactly ONE late toast, and exactly two write attempts on entries after the raw delete (one per field)', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep');
  await openComment(page);
  await startEntryTxCount(page);
  await inOneTask(
    page,
    [
      { act: 'type', el: settleBox(page), value: '20', focus: false },
      { act: 'type', el: commentBox(page), value: 'slept badly' },
      { act: 'pagehide' },
    ],
    { id: ID_SLEEP, set: { deleted: 1 } },
  );
  await expect(page.getByText('This entry was deleted.')).toBeVisible();
  await expect(toast(page)).toContainText(LATE_TOAST);
  await expect(page.getByText(LATE_TOAST)).toHaveCount(1);
  expect(await entryTxCount(page)).toBe(3); // the raw soft-delete + the settle write + the comment write
  const e = await entryOf(page, ID_SLEEP);
  expect(e.comment).toBe('');
  expect(sleepDetails(e).settleMinutes).toBeNull();
});

// ---------------------------------------------------------------- F-02.16 Undo before Back is never silent

// Undo is only dropped when something is still queued ahead of it: a place chip tap is queued first, so the Undo waits in the
// queue while Back leaves the screen in the same task. (With an idle queue the Undo starts at once and is not at risk.)
for (const kind of ['sleep', 'feed'] as const) {
  test(`F-02.16 running ${kind}: Change -15 min (saved), then a place chip, Undo and Back clicked in one task (the Undo waits behind the chip write): the start is restored or the late toast shows, never both unchanged and silent`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { place: 'Daycare', age: 3 * HOUR });
    await expect(main(page)).toContainText('3:00:00');
    await changeBtn(page).click();
    await startedChip(page, CHIP_15).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 15 * MIN);
    await expect(undoBtn(page)).toBeVisible();

    await inOneTask(page, [
      { act: 'click', el: optionalGroup(page).getByRole('button', { name: /^Daycare/ }) },
      { act: 'click', el: undoBtn(page) },
      { act: 'click', el: backBtn(page) },
    ]);
    await expect(homeBtn(page, 'Feed'), 'Back left the screen').toBeVisible();
    const outcome = async () => {
      const restored = (await startOf(page, kind)) === T - 3 * HOUR;
      const told = (await page.getByText(LATE_TOAST).count()) > 0;
      return restored || told;
    };
    await expect.poll(outcome, { message: 'the Undo was neither applied nor reported' }).toBe(true);
    await expect(page.getByText(LATE_TOAST)).toHaveCount((await startOf(page, kind)) === T - 3 * HOUR ? 0 : 1);
  });

  test(`F-02.16 running ${kind}: another page moved the start, then a place chip, Undo (refused by ifStart) and Back in one task: nothing is overwritten and the late toast says a change was not saved`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { place: 'Daycare', age: 3 * HOUR });
    await expect(main(page)).toContainText('3:00:00');
    const b = await secondTab(context, baseURL, route(kind));
    await expect(main(b)).toContainText('3:00:00');
    await changeBtn(page).click();
    await startedChip(page, CHIP_15).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 15 * MIN);
    await expect(undoBtn(page)).toBeVisible();
    await changeBtn(b).click();
    await startedChip(b, CHIP_30).click();
    await expect.poll(() => startOf(b, kind)).toBe(T - 30 * MIN);
    await expect(main(page)).toContainText('Started 9:30 PM'); // A has repainted B's start; its Undo is still shown

    await inOneTask(page, [
      { act: 'click', el: optionalGroup(page).getByRole('button', { name: /^Daycare/ }) },
      { act: 'click', el: undoBtn(page) },
      { act: 'click', el: backBtn(page) },
    ]);
    await expect(homeBtn(page, 'Feed'), 'Back left the screen').toBeVisible();
    await expect(toast(page)).toContainText(LATE_TOAST);
    expect(await startOf(page, kind), "B's start is untouched").toBe(T - 30 * MIN);
    if (kind === 'feed') expect(segsOf(await entryOf(page, ID_FEED))[0]!.start).toBe(T - 30 * MIN);
  });
}

// ---------------------------------------------------------------- F-04.44 Switch is disabled while Stop is in flight

test('F-04.44 running feed: in one task Stop is clicked and Switch is then read and clicked: Switch is disabled, the click writes nothing, and Home shows the "stopped" toast, not the late toast', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'feed');
  const stopEl = await stopBtn(page).elementHandle();
  const switchEl = await switchBtn(page).elementHandle();
  const disabled = await page.evaluate(
    ([stop, sw]) => {
      (stop as HTMLButtonElement).click();
      const d = (sw as HTMLButtonElement).disabled;
      (sw as HTMLButtonElement).click(); // a click on a disabled button does nothing
      return d;
    },
    [stopEl, switchEl],
  );
  expect(disabled, 'Switch is disabled in the same task as the Stop tap').toBe(true);
  await expect(homeBtn(page, 'Feed')).toBeVisible();
  await expect(toast(page)).toContainText(/Breast feed stopped/);
  await expect(page.getByText(LATE_TOAST)).toHaveCount(0);
  await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
  const e = await entryOf(page, ID_FEED);
  expect(segsOf(e), 'the Switch changed nothing').toHaveLength(1);
  expect(segsOf(e)[0]).toMatchObject({ side: 'left', end: T });
  expect(e.localSeq, 'seed + stop').toBe(2);
});

test('F-04.44 running feed: a refused Stop (Ended typed before the start) re-enables Stop and Switch, stores nothing, and Switch then works', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'feed'); // started 9:40 PM
  const before = await entryOf(page, ID_FEED);
  await setTime(page, 'Ended', '2027-01-15T21:00'); // before the start
  const stopEl = await stopBtn(page).elementHandle();
  const switchEl = await switchBtn(page).elementHandle();
  const disabled = await page.evaluate(
    ([stop, sw]) => {
      (stop as HTMLButtonElement).click();
      return (sw as HTMLButtonElement).disabled;
    },
    [stopEl, switchEl],
  );
  expect(disabled, 'Switch is disabled while the refused Stop is in flight').toBe(true);
  await expect(stopBtn(page)).toBeEnabled(); // refused
  await expect(switchBtn(page), 'Switch is enabled again after the refusal').toBeEnabled();
  await expect(page).toHaveURL(new RegExp(`${route('feed')}$`));
  expect(await entryOf(page, ID_FEED)).toEqual(before);

  await switchBtn(page).click();
  await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(2);
  expect((await entryOf(page, ID_FEED)).running).toBe(1);
});

// ---------------------------------------------------------------- F-04.45 Stop and leaving retry a failed comment or settle

/** Types `text` in the comment box and blurs it with the next entries write failing: the comment is refused and says so. */
async function failedComment(page: Page, kind: 'sleep' | 'feed', text: string, stored = '') {
  const box = await openComment(page);
  await failNextEntryWrites(page, 1);
  await box.fill(text);
  await box.blur();
  await expect(saveFailedAlert(page)).toBeVisible();
  expect((await entryOf(page, idOf(kind))).comment, 'the refused comment was not stored').toBe(stored);
  expect(await injectedLeft(page), 'the blur used the injected failure').toBe(0);
  return box;
}

for (const kind of ['feed', 'sleep'] as const) {
  test(`F-04.45 (a) running ${kind}: a comment whose blur write failed, one more failure injected, then Stop: refused again with the error (the retry used the failure), nothing stored, the text still in the box, Stop enabled`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind);
    const box = await failedComment(page, kind, 'burped');
    await failNextEntryWrites(page, 1);
    await stopBtn(page).click();
    await expectStopRefused(page, kind);
    expect(await injectedLeft(page), "Stop's flush retried the comment (and used the failure)").toBe(0);
    expect((await entryOf(page, idOf(kind))).comment).toBe('');
    await expect(box).toHaveValue('burped');
  });

  test(`F-04.45 (b) running ${kind}: after (a), with storage recovered a second Stop stores the comment and stops the timer: exactly one stop, the comment written before end, the "stopped" toast, Home`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind);
    const from = await entryOf(page, idOf(kind));
    await startEntryPutLog(page);
    await failedComment(page, kind, 'burped');
    await failNextEntryWrites(page, 1);
    await stopBtn(page).click();
    await expectStopRefused(page, kind);
    await stopBtn(page).click(); // storage recovered
    await expect(homeBtn(page, kind === 'sleep' ? 'Sleep' : 'Feed')).toBeVisible();
    await expect(toast(page)).toContainText(/stopped ·/);
    await expect.poll(async () => (await entryOf(page, idOf(kind))).running).toBe(0);
    expect((await entryOf(page, idOf(kind))).comment, "Stop's retry stored the comment").toBe('burped');
    expect(await putsSince(page, from), 'the comment was written before end; one stop').toEqual(['comment:burped', 'stop']);
  });

  test(`F-04.45 (c) running ${kind}: right after the failed blur the comment box is cleared (the saved comment is empty) and Stop tapped: the FIRST Stop stops the timer, no comment write, no error line`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind);
    const from = await entryOf(page, idOf(kind));
    await startEntryPutLog(page);
    const box = await failedComment(page, kind, 'burped');
    await box.fill(''); // editing the field clears its remembered failure (decision 141)
    await stopBtn(page).click();
    await expect(homeBtn(page, kind === 'sleep' ? 'Sleep' : 'Feed'), 'the first Stop stops').toBeVisible();
    await expect.poll(async () => (await entryOf(page, idOf(kind))).running).toBe(0);
    await expect(saveFailedAlert(page)).toHaveCount(0);
    expect(await putsSince(page, from), 'no comment write at all').toEqual(['stop']);
    expect((await entryOf(page, idOf(kind))).comment).toBe('');
  });

  test(`F-04.45 (d)(i) running ${kind}: saved comment "a", "ab" typed and its blur write failed; the saved text "a" put back and Stop tapped: stopped at that tap, stored comment "a", no comment write`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { comment: 'a' });
    const from = await entryOf(page, idOf(kind));
    await startEntryPutLog(page);
    const box = await failedComment(page, kind, 'ab', 'a');
    await box.fill('a'); // the saved text again: nothing to retry
    await stopBtn(page).click();
    await expect(homeBtn(page, kind === 'sleep' ? 'Sleep' : 'Feed'), 'Stop proceeds').toBeVisible();
    await expect.poll(async () => (await entryOf(page, idOf(kind))).running).toBe(0);
    await expect(saveFailedAlert(page)).toHaveCount(0);
    expect((await entryOf(page, idOf(kind))).comment).toBe('a');
    expect(await putsSince(page, from), 'no comment write').toEqual(['stop']);
  });

  test(`F-04.45 (d)(ii) running ${kind}: saved comment "a", "ab" refused; Stop refused again; Back with the leaving retry failing (exactly one late toast); reopened, the box shows "a" and Stop stops with stored comment "a"`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { comment: 'a' });
    await failedComment(page, kind, 'ab', 'a');
    await failNextEntryWrites(page, 1);
    await stopBtn(page).click();
    await expectStopRefused(page, kind);
    await failNextEntryWrites(page, 1);
    await backBtn(page).click();
    await expect(homeBtn(page, 'Feed'), 'Back left the screen').toBeVisible();
    await expect(toast(page)).toContainText(LATE_TOAST);
    await expect(page.getByText(LATE_TOAST)).toHaveCount(1);
    expect(await injectedLeft(page), 'leaving tried the comment once more').toBe(0);
    expect((await entryOf(page, idOf(kind))).comment).toBe('a');

    await goTo(page, route(kind)); // reopen the entry
    await expect(stopBtn(page)).toBeVisible();
    const box = await openComment(page);
    await expect(box, 'the reopened box shows the stored comment').toHaveValue('a');
    await stopBtn(page).click();
    await expect(homeBtn(page, kind === 'sleep' ? 'Sleep' : 'Feed')).toBeVisible();
    await expect.poll(async () => (await entryOf(page, idOf(kind))).running).toBe(0);
    expect((await entryOf(page, idOf(kind))).comment).toBe('a');
  });

  test(`F-04.45 (e) running ${kind}: after (a), Back with storage recovered stores the typed comment and shows no toast`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind);
    await failedComment(page, kind, 'burped');
    await failNextEntryWrites(page, 1);
    await stopBtn(page).click();
    await expectStopRefused(page, kind);
    await backBtn(page).click(); // storage recovered: the leaving retry stores it
    await expect(homeBtn(page, 'Feed')).toBeVisible();
    await expect.poll(async () => (await entryOf(page, idOf(kind))).comment, { message: 'leaving retried the failed comment' }).toBe('burped');
    await expect(page.getByText(LATE_TOAST)).toHaveCount(0);
  });

  test(`F-04.45 (e) running ${kind}: after (a), Back with the leaving retry failing leaves the stored comment unchanged and shows exactly one late toast with Open (never unchanged and silent)`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind);
    await failedComment(page, kind, 'burped');
    await failNextEntryWrites(page, 1);
    await stopBtn(page).click();
    await expectStopRefused(page, kind);
    await failNextEntryWrites(page, 1);
    await backBtn(page).click();
    await expect(homeBtn(page, 'Feed')).toBeVisible();
    await expect(toast(page)).toContainText(LATE_TOAST);
    await expect(toast(page).getByRole('button', { name: 'Open' })).toBeVisible();
    await expect(page.getByText(LATE_TOAST)).toHaveCount(1);
    expect((await entryOf(page, idOf(kind))).comment).toBe('');
    expect(await injectedLeft(page), 'leaving made the one more try').toBe(0);
  });
}

test('F-04.45 running sleep, settle: a settle 20 blurred with a failed write stays in the box through a live update from another page (a rating set in page B); Stop with storage recovered stores settle 20 and stops', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep', { rating: null });
  const b = await secondTab(context, baseURL, route('sleep'));
  await expect(stopBtn(b)).toBeVisible();
  await failNextEntryWrites(page, 1);
  await settleBox(page).fill('20');
  await settleBox(page).blur();
  await expect(saveFailedAlert(page)).toBeVisible();
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).settleMinutes).toBeNull();

  await ratingBtn(b, 4).click(); // another page writes: page A gets a live update
  await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBe(4);
  await pressed(ratingBtn(page, 4), true); // the update reached page A and repainted it
  await expect(settleBox(page), 'the update did not reset the typed settle value').toHaveValue('20');

  await stopBtn(page).click();
  await expect(homeBtn(page, 'Sleep')).toBeVisible();
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).running).toBe(0);
  const d = sleepDetails(await entryOf(page, ID_SLEEP));
  expect(d.settleMinutes).toBe(20);
  expect(d.rating, "page B's rating was kept").toBe(4);
});

// ---------------------------------------------------------------- F-04.46 a Conflict on an input write is attempted once and does not refuse Stop

test('F-04.46 running feed: a comment typed, the entry soft-deleted by a raw write, then blur and Stop in one task: one late toast with Open, the comment attempted once (Stop does not resend it), Stop not refused over it, the screen ends on the edit form "This entry was deleted."', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'feed');
  await openComment(page);
  await startEntryTxCount(page);
  await inOneTask(
    page,
    [
      { act: 'type', el: commentBox(page), value: 'burped twice' },
      { act: 'blur', el: commentBox(page) },
      { act: 'click', el: stopBtn(page) },
    ],
    { id: ID_FEED, set: { deleted: 1 } },
  );
  await expect(page.getByText('This entry was deleted.')).toBeVisible();
  await expect(toast(page)).toContainText(LATE_TOAST);
  await expect(toast(page).getByRole('button', { name: 'Open' })).toBeVisible();
  await expect(page.getByText(LATE_TOAST)).toHaveCount(1);
  await expect(saveFailedAlert(page), 'Stop was not refused on the comment account').toHaveCount(0);
  await expect(stopBtn(page), 'the running screen is gone').toHaveCount(0);
  // 3 = the raw soft-delete + the one comment attempt + Stop's own stopTimer attempt (which meets the same conflict).
  // A resent comment would make it 4.
  expect(await entryTxCount(page)).toBe(3);
  const e = await entryOf(page, ID_FEED);
  expect(e.deleted).toBe(1);
  expect(e.end).toBeNull();
  expect(e.comment).toBe('');
});

test('F-04.46 running sleep: a settle 20 typed, the entry soft-deleted by a raw write, then blur and Stop in one task: one late toast with Open, the settle attempted once, Stop not refused over it, the edit form "This entry was deleted."', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep');
  await startEntryTxCount(page);
  await inOneTask(
    page,
    [
      { act: 'type', el: settleBox(page), value: '20' },
      { act: 'blur', el: settleBox(page) },
      { act: 'click', el: stopBtn(page) },
    ],
    { id: ID_SLEEP, set: { deleted: 1 } },
  );
  await expect(page.getByText('This entry was deleted.')).toBeVisible();
  await expect(toast(page)).toContainText(LATE_TOAST);
  await expect(toast(page).getByRole('button', { name: 'Open' })).toBeVisible();
  await expect(page.getByText(LATE_TOAST)).toHaveCount(1);
  await expect(saveFailedAlert(page)).toHaveCount(0);
  await expect(stopBtn(page)).toHaveCount(0);
  expect(await entryTxCount(page), 'raw soft-delete + one settle attempt + Stop\'s stopTimer attempt').toBe(3);
  const e = await entryOf(page, ID_SLEEP);
  expect(e.deleted).toBe(1);
  expect(e.end).toBeNull();
  expect(sleepDetails(e).settleMinutes).toBeNull();
});

// ---------------------------------------------------------------- F-19.16 the temporary default is applied only once it is set

for (const kind of ['sleep', 'feed'] as const) {
  test(`F-19.16 running ${kind}: Daycare chosen with "until I clear it" while setTempLocation fails: the entry is at Daycare, no default is stored, the error shows; the choice made again applies the default with no second entry write; a further tap writes nothing; a new diaper defaults to Daycare`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { place: 'Daycare' });
    const from = await entryOf(page, idOf(kind));
    await startEntryPutLog(page);
    await placeChip(page, 'Daycare').click();
    await expect.poll(async () => (await entryOf(page, idOf(kind))).location.name).toBe('Daycare');
    const box = optionalGroup(page).getByRole('checkbox', { name: /until I clear it/i });
    await expect(box).toBeVisible();

    await failNextSettingWrites(page, 1);
    // click(), not check(): the failed write repaints the field from storage (decision 141), so the box is un-ticked again
    // within milliseconds, and check() would fail on "did not change its state" when it reads the box after that repaint.
    await box.click();
    await expect(saveFailedAlert(page)).toBeVisible();
    await expect(box, 'the failed default un-ticked the box: the field shows what is stored').not.toBeChecked();
    expect(await injectedLeft(page, 'sharedSettings'), 'setTempLocation used the injected failure').toBe(0);
    expect((await entryOf(page, idOf(kind))).location.name).toBe('Daycare');
    expect(await tempLocation(page), 'no temporary default was stored').toBeNull();

    // The choice again, with "until I clear it" (the chip tap itself would clear the box; the failed write already un-ticked it, so the parent ticks it again).
    await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
    await box.check();
    await expect.poll(async () => (await tempLocation(page))?.name, { message: 'the retry applied the temporary default' }).toBe('Daycare');
    await placeChip(page, 'Daycare').click(); // one more tap
    await settled(page, kind);
    expect(await putsSince(page, from), 'the default retry and the extra tap wrote no second entry write').toEqual(['loc:Daycare', 'comment:barrier']);
    expect((await tempLocation(page))?.name).toBe('Daycare');

    await goTo(page, '#/log/diaper');
    await expect(main(page).getByRole('button', { name: /^Daycare/ }), 'a new diaper defaults to the temporary place').toHaveAttribute('aria-pressed', 'true');
  });
}

// ---------------------------------------------------------------- F-02.16 variant: a new Change lands before an Undo captured earlier

for (const kind of ['sleep', 'feed'] as const) {
  test(`F-02.16 running ${kind}: Change -15 min (saved, Undo shown), then a new Started time -30 min, and in the same task Undo and Back: the new Change lands first, the Undo's captured ifStart no longer matches, so the stored start is -30 min and exactly one late toast shows`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { age: 3 * HOUR });
    await expect(main(page)).toContainText('3:00:00');
    await changeBtn(page).click();
    await startedChip(page, CHIP_15).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 15 * MIN);
    await expect(undoBtn(page)).toBeVisible();

    await inOneTask(page, [
      { act: 'click', el: startedChip(page, CHIP_30) },
      { act: 'click', el: undoBtn(page) },
      { act: 'click', el: backBtn(page) },
    ]);
    await expect(homeBtn(page, 'Feed'), 'Back left the screen').toBeVisible();
    await expect(toast(page), 'the refused Undo is reported').toContainText(LATE_TOAST);
    await expect(page.getByText(LATE_TOAST)).toHaveCount(1);
    expect(await startOf(page, kind), 'the -30 min Change stands; the Undo did not overwrite it').toBe(T - 30 * MIN);
    if (kind === 'feed') expect(segsOf(await entryOf(page, ID_FEED))[0]!.start).toBe(T - 30 * MIN);
  });
}

// ---------------------------------------------------------------- F-02.17 Undo is one write per tap

const CHIP_5 = /^[-−]5 min/;
for (const kind of ['sleep', 'feed'] as const) {
  const startUndo = async (page: Page, context: BrowserContext, baseURL: string | undefined) => {
    await openRunning(page, context, baseURL, kind, { age: 3 * HOUR });
    await changeBtn(page).click();
    await startedChip(page, CHIP_15).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 15 * MIN);
    await expect(undoBtn(page)).toBeVisible();
  };

  test(`F-02.17 running ${kind}: Undo clicked twice in one task sends one write: the stored start is the original, no "changed on another screen" line, Undo hidden`, async ({ page, context, baseURL }) => {
    await startUndo(page, context, baseURL);
    await startEntryTxCount(page);
    await inOneTask(page, [
      { act: 'click', el: undoBtn(page) },
      { act: 'click', el: undoBtn(page) },
    ]);
    await expect.poll(() => startOf(page, kind)).toBe(T - 3 * HOUR);
    await expect(undoBtn(page)).toBeHidden();
    await settled(page, kind); // queued behind both clicks: when it is stored, any second Undo has been tried
    await expect(main(page)).not.toContainText(UNDO_REFUSED);
    expect(await entryTxCount(page), 'one Undo write + the barrier comment; a second Undo would be a third').toBe(2);
    expect(await startOf(page, kind)).toBe(T - 3 * HOUR);
  });

  test(`F-02.17 running ${kind}: an Undo whose write fails is disabled while in flight, then enabled and still shown with the error; a second tap with storage recovered restores the start`, async ({ page, context, baseURL }) => {
    await startUndo(page, context, baseURL);
    await failNextEntryWrites(page, 1);
    const undoEl = await undoBtn(page).elementHandle();
    const disabledInFlight = await page.evaluate((u) => {
      (u as HTMLButtonElement).click();
      return (u as HTMLButtonElement).disabled;
    }, undoEl);
    expect(disabledInFlight, 'Undo is disabled in the same task as its tap').toBe(true);
    await expect(saveFailedAlert(page)).toBeVisible();
    await expect(undoBtn(page), 'still shown after the failure').toBeVisible();
    await expect(undoBtn(page), 'enabled again after the failure').toBeEnabled();
    expect(await startOf(page, kind)).toBe(T - 15 * MIN);

    // With some fonts Undo lies where the -15 chip was tapped a moment ago; a parent reads the error first (ADR 0050).
    await page.waitForTimeout(450);
    await undoBtn(page).click(); // storage recovered
    await expect.poll(() => startOf(page, kind)).toBe(T - 3 * HOUR);
    await expect(undoBtn(page)).toBeHidden();
    await expect(main(page)).not.toContainText(UNDO_REFUSED);
  });

  test(`F-02.17 running ${kind}: after a successful Undo a new Change (-5 min, saved) shows Undo again and enabled, and tapping it restores the start`, async ({ page, context, baseURL }) => {
    await startUndo(page, context, baseURL);
    await undoBtn(page).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 3 * HOUR);
    await expect(undoBtn(page)).toBeHidden();

    await changeBtn(page).click();
    await startedChip(page, CHIP_5).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 5 * MIN);
    await expect(undoBtn(page), 'a new Change shows Undo again').toBeVisible();
    await expect(undoBtn(page), 'and enabled, not left disabled by the earlier tap').toBeEnabled();
    await undoBtn(page).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 3 * HOUR);
    await expect(main(page)).not.toContainText(UNDO_REFUSED);
  });
}
