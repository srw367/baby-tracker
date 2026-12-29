import { test, expect, devices } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import {
  AFTER_FIRST_SWITCH,
  CHIP_15,
  CHIP_30,
  COULDNT_LOAD,
  FEED_URL,
  HOUR,
  ID_FEED,
  ID_SLEEP,
  LATE_TOAST,
  MIN,
  SLEEP_URL,
  T,
  UNDO_REFUSED,
  addPlaces,
  backBtn,
  btn,
  changeBtn,
  commentBox,
  deleteRaw,
  entryOf,
  fixClock,
  getAll,
  goTo,
  group,
  inOneTask,
  main,
  ofKind,
  open,
  openComment,
  optionalGroup,
  patchRaw,
  ratingBtn,
  saveBtn,
  segsOf,
  seedBreast,
  seedSleep,
  setNow,
  settleBox,
  skipBtn,
  sleepDetails,
  sleepType,
  startedChip,
  stopBtn,
  toast,
  undoBtn, setTime,
} from './support';

// #35 running-screen write races and hardening (ADR 0026; design entry-logging-ui 4.8, 6.5, 6.6, 10):
//   F-02.10 (widened to the running feed), F-02.11 to F-02.15, F-04.26, F-04.28 (in hardening.spec.ts), F-04.32 to F-04.40,
//   F-15.12, F-15.13 and P-09.S20. The V halves (F-02.13, F-02.15, F-04.26 V, F-04.29 to F-04.31, F-04.35, F-04.38, F-15.11)
//   are Vitest tests under tests/unit.
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
// Stored data is read and seeded with the raw IndexedDB API (no test hooks). A raw write does NOT notify the app's live
// queries (a screen that did not write is "not told"); a write made by the app in another page of the same context does.
//
// Timing rules: no fixed sleeps. Where a case needs a 600 ms settle debounce to be pending, the typing and the action that
// must find it pending are dispatched in ONE browser task (support.ts inOneTask), and a raw write that must land before the
// app's own transaction is started in that same task, first. Everything else waits on stored state or on the UI.
//
// SELECTOR ASSUMPTIONS: as sleep.spec.ts, feed.spec.ts and layout.spec.ts. In addition:
//  - the Undo-refused line is app text "The start was changed on another screen, so Undo was not applied." under the Started line;
//  - the late-write toast is role "status" text "A change to the running timer wasn't saved." with a button "Open";
//  - the second-ask card is <section aria-label="Put-down question">; after a refused write it shows the toast "This sleep was deleted.".
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const route = (kind: 'sleep' | 'feed') => `#/log/${kind}/${kind === 'sleep' ? ID_SLEEP : ID_FEED}`;
const homeBtn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const askCard = (page: Page) => page.locator('section[aria-label="Put-down question"]');
const rateRow = (page: Page) => page.getByRole('button', { name: /^Rate put-down/ });
const startNight = async (page: Page) => {
  await homeBtn(page, 'Sleep').click();
  await btn(page, 'Night').click();
  await expect(page).toHaveURL(SLEEP_URL);
};
const startFeed = async (page: Page, side: 'Left' | 'Right') => {
  await homeBtn(page, 'Feed').click();
  await btn(page, side).click();
  await expect(page).toHaveURL(FEED_URL);
};
const startOf = async (page: Page, kind: 'sleep' | 'feed') => (await entryOf(page, kind === 'sleep' ? ID_SLEEP : ID_FEED)).start;
const seg0Start = async (page: Page) => segsOf(await entryOf(page, ID_FEED))[0]!.start;

/** A running entry that started 3 h ago (7:00 PM EST), so a reset to Now or to 0:00 would be caught. */
async function openAged(page: Page, context: BrowserContext, baseURL: string | undefined, kind: 'sleep' | 'feed') {
  await fixClock(context);
  await open(page, baseURL);
  if (kind === 'sleep') await seedSleep(page, { id: ID_SLEEP, start: T - 3 * HOUR, type: 'night', rating: 3 });
  else await seedBreast(page, { id: ID_FEED, start: T - 3 * HOUR, side: 'left' });
  await goTo(page, route(kind));
  await expect(main(page)).toContainText('3:00:00');
}
/** A second page of the same context on the same route (a second tab). */
async function secondTab(context: BrowserContext, baseURL: string | undefined, hash: string) {
  const b = await context.newPage();
  await open(b, baseURL, hash);
  return b;
}

// ---------------------------------------------------------------- F-02.11 undo baseline (decision 118)

for (const kind of ['sleep', 'feed'] as const) {
  test(`F-02.11 undo baseline on the running ${kind}: Change, -15 min, close Change, Change again, -30 min, Undo restores the start from before the FIRST Change (zone kept); Undo then hides`, async ({ page, context, baseURL }) => {
    await openAged(page, context, baseURL, kind);
    await changeBtn(page).click();
    await startedChip(page, CHIP_15).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 15 * MIN);
    await expect(undoBtn(page)).toBeVisible();
    await changeBtn(page).click(); // close Change
    await expect(group(page, 'Started')).toHaveCount(0);
    await changeBtn(page).click(); // open it again: the baseline must not move
    await startedChip(page, CHIP_30).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 30 * MIN);
    await expect(undoBtn(page)).toBeVisible();
    await undoBtn(page).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 3 * HOUR); // not T - 15 min
    const e = await entryOf(page, kind === 'sleep' ? ID_SLEEP : ID_FEED);
    expect(e.startZone).toBe('America/New_York');
    expect(e.running).toBe(1);
    expect(e.end).toBeNull();
    if (kind === 'feed') expect(segsOf(e)[0]).toMatchObject({ start: T - 3 * HOUR, startZone: 'America/New_York', end: null });
    await expect(undoBtn(page)).toHaveCount(0);
    await expect(main(page)).toContainText('3:00:00');
  });

  test(`F-02.11 undo baseline on the running ${kind}, after leaving and coming back: Undo is hidden until a new change, and the new baseline is the start at that visit's first Change`, async ({ page, context, baseURL }) => {
    await openAged(page, context, baseURL, kind);
    await changeBtn(page).click();
    await startedChip(page, CHIP_15).click(); // visit 1: the start is now T - 15 min
    await expect.poll(() => startOf(page, kind)).toBe(T - 15 * MIN);
    await expect(undoBtn(page)).toBeVisible();
    await goTo(page, '#/'); // leave the screen (nothing asks: every control saved as you go)
    await expect(homeBtn(page, 'Feed')).toBeVisible();
    await goTo(page, route(kind)); // visit 2
    await expect(main(page)).toContainText('Started 9:45 PM');
    await expect(undoBtn(page)).toHaveCount(0);
    await changeBtn(page).click();
    await expect(group(page, 'Started')).toBeVisible();
    await expect(undoBtn(page), 'opening Change without a write shows no Undo').toHaveCount(0);
    await startedChip(page, CHIP_30).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 30 * MIN);
    await expect(undoBtn(page)).toBeVisible();
    await undoBtn(page).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 15 * MIN); // visit 2's baseline, not T - 3 h
    await expect(undoBtn(page)).toHaveCount(0);
  });
}

// ---------------------------------------------------------------- F-02.12 / F-02.14 compare-and-set Undo through the UI

for (const kind of ['sleep', 'feed'] as const) {
  test(`F-02.12 undo is compare-and-set on the running ${kind}: two pages; A moves -15 min, B moves -30 min, A taps Undo: nothing is written, A explains why, Undo hides, A shows B's start`, async ({ page, context, baseURL }) => {
    await openAged(page, context, baseURL, kind);
    const b = await secondTab(context, baseURL, route(kind));
    await expect(main(b)).toContainText('3:00:00');

    await changeBtn(page).click();
    await startedChip(page, CHIP_15).click();
    await expect.poll(() => startOf(page, kind)).toBe(T - 15 * MIN);
    await expect(undoBtn(page)).toBeVisible();

    await changeBtn(b).click();
    await startedChip(b, CHIP_30).click();
    await expect.poll(() => startOf(b, kind)).toBe(T - 30 * MIN);
    const seqAfterB = (await entryOf(page, kind === 'sleep' ? ID_SLEEP : ID_FEED)).localSeq;

    await undoBtn(page).click();
    await expect(page.getByText(UNDO_REFUSED)).toBeVisible();
    await expect(undoBtn(page)).toHaveCount(0);
    await expect(main(page)).toContainText('Started 9:30 PM'); // B's start (T - 30 min = 02:30Z = 9:30 PM EST)
    await expect(main(page)).toContainText(/running/); // still the running screen: no switch to the edit form
    const e = await entryOf(page, kind === 'sleep' ? ID_SLEEP : ID_FEED);
    expect(e.start).toBe(T - 30 * MIN);
    expect(e.localSeq, 'the refused Undo wrote nothing').toBe(seqAfterB);
    if (kind === 'feed') expect(segsOf(e)[0]!.start).toBe(T - 30 * MIN);
  });

  test(`F-02.14 no Undo without this visit's own write on the running ${kind}: A opens Change and writes nothing, B changes the start: A shows no Undo and B's start stays stored`, async ({ page, context, baseURL }) => {
    await openAged(page, context, baseURL, kind);
    const b = await secondTab(context, baseURL, route(kind));
    await expect(main(b)).toContainText('3:00:00');

    await changeBtn(page).click(); // A: Change opened, no write
    await expect(group(page, 'Started')).toBeVisible();
    await changeBtn(b).click();
    await startedChip(b, CHIP_15).click();
    await expect.poll(() => startOf(b, kind)).toBe(T - 15 * MIN);

    await expect(main(page), 'A repaints the stored start').toContainText('Started 9:45 PM');
    await expect(undoBtn(page)).toHaveCount(0);
    await expect(page.getByText(UNDO_REFUSED)).toHaveCount(0);
    expect(await startOf(page, kind)).toBe(T - 15 * MIN);
  });
}

// ---------------------------------------------------------------- F-02.10 widened: a picker time on the running feed

test('F-02.10 running feed: Change then a picker time (9:00 PM EST) saves the new start at once: the first segment moves, the entry start follows, zone kept, still running; Undo restores the exact original', async ({ page, context, baseURL }) => {
  await openAged(page, context, baseURL, 'feed');
  await changeBtn(page).click();
  await setTime(page, 'Started', '2027-01-15T21:00'); // 02:00Z = T - 1 h
  await expect.poll(() => startOf(page, 'feed')).toBe(T - HOUR);
  const e = await entryOf(page, ID_FEED);
  expect(e.running).toBe(1);
  expect(e.startZone).toBe('America/New_York');
  expect(segsOf(e)).toHaveLength(1);
  expect(segsOf(e)[0]).toMatchObject({ side: 'left', start: T - HOUR, startZone: 'America/New_York', end: null });
  await expect(main(page)).toContainText('1:00:00');
  await undoBtn(page).click();
  await expect.poll(() => startOf(page, 'feed')).toBe(T - 3 * HOUR);
  expect(await seg0Start(page)).toBe(T - 3 * HOUR);
});

// ---------------------------------------------------------------- F-04.26 (P half): a start past the first switch

test('F-04.26 running feed: Left, Switch after 10 min, Change, a Started time after the switch shows "The start must be before the first side switch." under Started, writes nothing, and the control stays open', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBreast(page, { id: ID_FEED, start: T - 30 * MIN, side: 'left' });
  await goTo(page, route('feed'));
  await setNow(context, T - 20 * MIN); // the switch happens 10 min after the start: 9:40 PM EST
  await btn(page, /^Switch to Right/).click();
  await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(2);
  await setNow(context, T);
  const before = await entryOf(page, ID_FEED);
  expect(segsOf(before)[0]!.end).toBe(T - 20 * MIN);

  await changeBtn(page).click();
  await startedChip(page, CHIP_15).click(); // 9:45 PM: after the switch at 9:40 PM
  await expect(page.getByText(AFTER_FIRST_SWITCH)).toBeVisible();
  await expect(group(page, 'Started'), 'the control stays open').toBeVisible();
  await expect(page.getByText('Please check this field.')).toHaveCount(0);
  expect(await entryOf(page, ID_FEED)).toEqual(before); // nothing written
  // The Started-change Undo only: the toast's "Switched to Right" Undo is a different button (N-09).
  await expect(main(page).locator('.started-change').getByRole('button', { name: 'Undo', exact: true })).toHaveCount(0);

  await startedChip(page, /^[-−]1 h/).click(); // 9:00 PM: before the switch, so it saves, and the message goes
  await expect.poll(() => startOf(page, 'feed')).toBe(T - HOUR);
  await expect(page.getByText(AFTER_FIRST_SWITCH)).toHaveCount(0);
});

test('N-09.26 running feed screen: Switch shows "Switched to Right" with an Undo; Undo puts the feed back on Left', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBreast(page, { id: ID_FEED, start: T - 30 * MIN, side: 'left' });
  await goTo(page, route('feed'));
  await btn(page, /^Switch to Right/).click();
  await expect(toast(page)).toContainText('Switched to Right');
  await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(2);
  await toast(page).getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(toast(page)).not.toContainText('Switched to Right');
  await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(1);
  expect(segsOf(await entryOf(page, ID_FEED))[0]!.side).toBe('left');
});

test('F-04.26 a picker time after the first switch is refused with the same message and nothing is written', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBreast(page, { id: ID_FEED, start: T - 30 * MIN, side: 'left' });
  await goTo(page, route('feed'));
  await setNow(context, T - 20 * MIN);
  await btn(page, /^Switch to Right/).click();
  await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(2);
  await setNow(context, T);
  const before = await entryOf(page, ID_FEED);
  await changeBtn(page).click();
  await group(page, 'Started').locator('input[inputmode="numeric"]').fill('9:50'); await group(page, 'Started').locator('input[inputmode="numeric"]').press('Enter'); // 9:50 PM today (PM is the later not-future choice) = 02:50Z, after the switch at 02:40Z
  await expect(page.getByText(AFTER_FIRST_SWITCH)).toBeVisible();
  expect(await entryOf(page, ID_FEED)).toEqual(before);
});

// ---------------------------------------------------------------- F-04.32 one queue per screen

test('F-04.32 running sleep: tap 3, Nap, type settle 20 and tap Stop and save without waiting: one stopped sleep with rating 3, type nap, settle 20, end set once, and no write after the stop', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startNight(page);
  const id = (await ofKind(page, 'sleep'))[0]!.id;
  await ratingBtn(page, 3).click();
  await sleepType(page, 'Nap').click();
  await settleBox(page).fill('20');
  await setNow(context, T + 5 * MIN);
  await stopBtn(page).click(); // no waiting for any of the writes above
  await expect(homeBtn(page, 'Sleep')).toBeVisible(); // Home
  await expect(toast(page)).toContainText(/stopped/i);
  await expect.poll(async () => (await entryOf(page, id)).running).toBe(0);
  const e = await entryOf(page, id);
  expect(sleepDetails(e)).toEqual({ type: 'nap', rating: 3, settleMinutes: 20 });
  expect(e.end).toBe(T + 5 * MIN);
  expect(e.endZone).toBe('America/New_York');
  expect(e.start).toBe(T);
  // create (1) + rating + type + settle + stop = 5 writes; a write landing after the stop would make it 6
  expect(e.localSeq).toBe(5);
  await goTo(page, '#/log/diaper'); // a UI round trip, then read again: still the same record
  await goTo(page, '#/');
  expect(await entryOf(page, id)).toEqual(e);
});

test('F-04.32 running feed: Change -15 min then Stop at once: the stored start is the -15 min value, the stop toast measures from it (15:00), and no write lands after the stop', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await startFeed(page, 'Left');
  const id = (await ofKind(page, 'feed'))[0]!.id;
  await changeBtn(page).click();
  await startedChip(page, CHIP_15).click();
  await stopBtn(page).click(); // at once
  await expect(homeBtn(page, 'Feed')).toBeVisible();
  await expect(toast(page)).toContainText('15:00');
  await expect.poll(async () => (await entryOf(page, id)).running).toBe(0);
  const e = await entryOf(page, id);
  expect(e.start).toBe(T - 15 * MIN);
  expect(segsOf(e)[0]).toMatchObject({ start: T - 15 * MIN, end: T });
  expect(e.end).toBe(T);
  expect(e.localSeq).toBe(3); // create + start change + stop
  await goTo(page, '#/log/diaper');
  await goTo(page, '#/');
  expect(await entryOf(page, id)).toEqual(e);
});

// ---------------------------------------------------------------- F-04.33 no stale overwrite

test('F-04.33 no stale overwrite: two pages on the same running night; B rates 5; A (opened earlier) sets settle 20: stored rating 5 and settle 20, and A shows rating 5 without a reload', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night' }); // unrated: the prompt is open
  await goTo(page, route('sleep'));
  await expect(ratingBtn(page, 5)).toBeVisible();
  const b = await secondTab(context, baseURL, route('sleep'));
  await expect(ratingBtn(b, 5)).toBeVisible();

  await ratingBtn(b, 5).click();
  await expect.poll(async () => sleepDetails(await entryOf(b, ID_SLEEP)).rating).toBe(5);

  await settleBox(page).fill('20'); // A still has its old copy (rating null) unless it repaints from the stored entry
  await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).settleMinutes).toBe(20);
  const d = sleepDetails(await entryOf(page, ID_SLEEP));
  expect(d).toEqual({ type: 'night', rating: 5, settleMinutes: 20 });
  await expect(ratingBtn(page, 5), 'A shows the stored rating without a reload').toHaveAttribute('aria-pressed', 'true');
});

test('F-04.33 no stale overwrite: B toggles Nap; A (still showing Night) rates 2: stored type nap and rating 2', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night' });
  await goTo(page, route('sleep'));
  await expect(ratingBtn(page, 2)).toBeVisible();
  const b = await secondTab(context, baseURL, route('sleep'));
  await expect(sleepType(b, 'Night')).toHaveAttribute('aria-pressed', 'true');

  await sleepType(b, 'Nap').click();
  await expect.poll(async () => sleepDetails(await entryOf(b, ID_SLEEP)).type).toBe('nap');
  await expect(sleepType(page, 'Nap'), 'A shows the stored type without a reload').toHaveAttribute('aria-pressed', 'true');

  if ((await rateRow(page).count()) > 0) await rateRow(page).click(); // a nap shows the collapsed row until it is tapped
  await ratingBtn(page, 2).click();
  await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBe(2);
  expect(sleepDetails(await entryOf(page, ID_SLEEP))).toEqual({ type: 'nap', rating: 2, settleMinutes: null });
});

// ---------------------------------------------------------------- F-15.12 the second rating ask patches one field

async function reachAsk(page: Page, context: BrowserContext) {
  await startNight(page);
  const id = (await ofKind(page, 'sleep'))[0]!.id;
  await skipBtn(page).click();
  await setNow(context, T + 30 * MIN);
  await stopBtn(page).click();
  await expect.poll(async () => (await entryOf(page, id)).running).toBe(0);
  await expect(askCard(page)).toBeVisible();
  return id;
}

test('F-15.12 the second ask patches one field: another page saved settle 30 and Nap meanwhile; tapping 4 stores rating 4 and keeps settle 30 and nap; a double tap is one write', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const id = await reachAsk(page, context);

  const b = await secondTab(context, baseURL, `#/log/sleep/${id}`);
  await expect(b.getByText('Edit sleep')).toBeVisible();
  await sleepType(b, 'Nap').click();
  await settleBox(b).fill('30');
  await saveBtn(b).click();
  await expect(toast(b)).toContainText('Sleep updated');
  const before = await entryOf(page, id);
  expect(sleepDetails(before)).toEqual({ type: 'nap', rating: null, settleMinutes: 30 });

  await askCard(page).getByRole('button', { name: /^4/ }).dblclick(); // a double tap
  await expect(askCard(page)).toBeHidden();
  await expect.poll(async () => sleepDetails(await entryOf(page, id)).rating).toBe(4);
  const after = await entryOf(page, id);
  expect(sleepDetails(after)).toEqual({ type: 'nap', rating: 4, settleMinutes: 30 }); // nothing from page B is lost
  expect(after.localSeq, 'exactly one write for the rating').toBe(before.localSeq + 1);
  expect(after.end).toBe(before.end);
});

test('F-15.12 the second ask on a sleep that was soft-deleted meanwhile (ConflictError): tapping 4 closes the card, shows "This sleep was deleted." and writes nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const id = await reachAsk(page, context);
  const b = await secondTab(context, baseURL, '#/');
  await patchRaw(b, id, { deleted: 1 });
  const before = await entryOf(page, id);
  await askCard(page).getByRole('button', { name: /^4/ }).click();
  await expect(askCard(page)).toBeHidden();
  await expect(toast(page)).toContainText('This sleep was deleted.');
  expect(await entryOf(page, id)).toEqual(before);
});

test('F-15.12 the second ask on a sleep that is gone from the store (NotFoundError): tapping 4 closes the card, shows "This sleep was deleted." and writes nothing', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const id = await reachAsk(page, context);
  await deleteRaw(page, id);
  expect((await getAll(page, 'entries')).some((e) => (e as { id: string }).id === id)).toBe(false);
  await askCard(page).getByRole('button', { name: /^4/ }).click();
  await expect(askCard(page)).toBeHidden();
  await expect(toast(page)).toContainText('This sleep was deleted.');
  expect((await getAll(page, 'entries')).some((e) => (e as { id: string }).id === id), 'nothing was written back').toBe(false);
});

// ---------------------------------------------------------------- F-15.13 the stopped-sleep edit form refuses a changed entry (#230)

test('F-15.13 the edit form of a stopped night (rating 2) changes the type to Nap while another page set the rating to 4: Save says the entry changed and writes nothing; the other page\'s entry stays as saved', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const id = '66666666-6666-4666-8666-666666666666';
  await seedSleep(page, { id, start: T - 5 * HOUR, end: T - 3 * HOUR, type: 'night', rating: 2, settle: 10, comment: 'kept' });
  await goTo(page, `#/log/sleep/${id}`);
  await expect(page.getByText('Edit sleep')).toBeVisible();
  await expect(sleepType(page, 'Night')).toHaveAttribute('aria-pressed', 'true');

  const b = await secondTab(context, baseURL, `#/log/sleep/${id}`);
  await expect(b.getByText('Edit sleep')).toBeVisible();
  if ((await rateRow(b).count()) > 0) await rateRow(b).click();
  await ratingBtn(b, 4).click();
  await saveBtn(b).click();
  await expect(toast(b)).toContainText('Sleep updated');
  expect(sleepDetails(await entryOf(b, id)).rating).toBe(4);

  const theirs = await entryOf(b, id);
  expect(sleepDetails(theirs)).toEqual({ type: 'night', rating: 4, settleMinutes: 10 });
  expect(theirs.comment).toBe('kept');
  expect(theirs.start).toBe(T - 5 * HOUR);
  expect(theirs.end).toBe(T - 3 * HOUR);

  await sleepType(page, 'Nap').click(); // A's form was read before page B saved
  await saveBtn(page).click();
  await expect(page.getByText('The entry changed. Reopen it to review the current values.', { exact: true }).filter({ visible: true }).first()).toBeVisible();
  expect(await entryOf(page, id)).toEqual(theirs);
});

// ---------------------------------------------------------------- F-04.34 late results after leaving

test('F-04.34 running sleep: a settle typed (save pending), the entry is soft-deleted by a raw write and Back is clicked in the same task: Home stays on screen, one toast "A change to the running timer wasn\'t saved." with Open, no edit form over Home; Open goes to the running route', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3 });
  await goTo(page, route('sleep'));
  await expect(settleBox(page)).toBeVisible();
  await inOneTask(
    page,
    [
      { act: 'type', el: settleBox(page), value: '20', focus: false },
      { act: 'click', el: backBtn(page) },
    ],
    { id: ID_SLEEP, set: { deleted: 1 } },
  );
  await expect(toast(page)).toContainText(LATE_TOAST);
  await expect(toast(page).getByRole('button', { name: 'Open' })).toBeVisible();
  await expect(homeBtn(page, 'Sleep'), 'Home stays on screen').toBeVisible();
  await expect(page.getByText('This entry was deleted.')).toHaveCount(0);
  await expect(page.getByText('Edit sleep')).toHaveCount(0);
  await expect(page.getByText(LATE_TOAST)).toHaveCount(1); // one toast, not one per failed write
  await toast(page).getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(new RegExp(`#/log/sleep/${ID_SLEEP}$`));
});

test('F-04.34 running sleep with no conflict: a settle typed then Back (same task) is stored and nothing is shown', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3 });
  await goTo(page, route('sleep'));
  await expect(settleBox(page)).toBeVisible();
  await inOneTask(page, [
    { act: 'type', el: settleBox(page), value: '25', focus: false },
    { act: 'click', el: backBtn(page) },
  ]);
  await expect(homeBtn(page, 'Sleep')).toBeVisible();
  await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).settleMinutes).toBe(25);
  await expect(page.getByText(LATE_TOAST)).toHaveCount(0);
  await expect(page.getByText('Edit sleep')).toHaveCount(0);
  await expect(page.getByText('This entry was deleted.')).toHaveCount(0);
});

test('F-04.34 running feed: a comment typed (not blurred), the entry soft-deleted by a raw write and Back clicked in the same task: Home stays, one toast with Open, no edit form over Home', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBreast(page, { id: ID_FEED, start: T - 20 * MIN, side: 'left' });
  await goTo(page, route('feed'));
  await expect(stopBtn(page), 'the running screen has finished mounting').toBeVisible();
  await openComment(page);
  await inOneTask(
    page,
    [
      { act: 'type', el: commentBox(page), value: 'burped twice' },
      { act: 'click', el: backBtn(page) },
    ],
    { id: ID_FEED, set: { deleted: 1 } },
  );
  await expect(toast(page)).toContainText(LATE_TOAST);
  await expect(toast(page).getByRole('button', { name: 'Open' })).toBeVisible();
  await expect(homeBtn(page, 'Feed'), 'Home stays on screen').toBeVisible();
  await expect(page.getByText('This entry was deleted.')).toHaveCount(0);
  await expect(page.getByText('Edit feed')).toHaveCount(0);
  await expect(page.getByText(LATE_TOAST)).toHaveCount(1);
  await toast(page).getByRole('button', { name: 'Open' }).click();
  await expect(page).toHaveURL(new RegExp(`#/log/feed/${ID_FEED}$`));
});

test('F-04.34 running feed with no conflict: a comment typed then Back (same task) is stored and nothing is shown', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBreast(page, { id: ID_FEED, start: T - 20 * MIN, side: 'left' });
  await goTo(page, route('feed'));
  await expect(stopBtn(page), 'the running screen has finished mounting').toBeVisible();
  await openComment(page);
  await inOneTask(page, [
    { act: 'type', el: commentBox(page), value: 'burped twice' },
    { act: 'click', el: backBtn(page) },
  ]);
  await expect(homeBtn(page, 'Feed')).toBeVisible();
  await expect.poll(async () => (await entryOf(page, ID_FEED)).comment).toBe('burped twice');
  await expect(page.getByText(LATE_TOAST)).toHaveCount(0);
  await expect(page.getByText('Edit feed')).toHaveCount(0);
});

// ---------------------------------------------------------------- F-04.36 switching to the edit form keeps input

test('F-04.36 page A on the running sleep has an unblurred comment and a pending settle 20; page B stops it: A shows the edit form and the stored entry has the comment and settle 20, with exactly one stop (end set once, by B)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3 });
  await goTo(page, route('sleep'));
  await expect(stopBtn(page), 'the running screen has finished mounting').toBeVisible();
  await openComment(page);
  const b = await secondTab(context, baseURL, route('sleep'));
  await expect(stopBtn(b)).toBeVisible();
  await setNow(context, T + 5 * MIN); // B's stop will be stamped T + 5 min

  await inOneTask(page, [
    { act: 'type', el: settleBox(page), value: '20', focus: false }, // pending: inside the 600 ms
    { act: 'type', el: commentBox(page), value: 'typed, not blurred' },
  ]);
  await stopBtn(b).click(); // page B stops the sleep
  await expect(page.getByText('Edit sleep'), 'A switches to the edit form').toBeVisible();
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).comment).toBe('typed, not blurred');
  await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).settleMinutes).toBe(20);
  const e = await entryOf(page, ID_SLEEP);
  expect(e.running).toBe(0);
  expect(e.end).toBe(T + 5 * MIN); // B's stop; A never stopped it
  expect(e.start).toBe(T - 2 * HOUR);
  expect(sleepDetails(e)).toEqual({ type: 'night', rating: 3, settleMinutes: 20 });
});

// ---------------------------------------------------------------- F-04.37 synchronous queueing

test('F-04.37 a saved place chip tap and Stop and save in the same task: the stopped entry has that place and there is exactly one stop', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await addPlaces(page, baseURL, '#/', 'Daycare');
  await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3 });
  await goTo(page, route('sleep'));
  const chip = optionalGroup(page).getByRole('button', { name: /^Daycare/ });
  await expect(chip).toBeVisible();
  await inOneTask(page, [
    { act: 'click', el: chip },
    { act: 'click', el: stopBtn(page) },
  ]);
  await expect(homeBtn(page, 'Sleep')).toBeVisible();
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).running).toBe(0);
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).location.name).toBe('Daycare');
  const e = await entryOf(page, ID_SLEEP);
  expect(e.end).toBe(T);
  expect(e.localSeq, 'seed (1) + location + stop').toBe(3);
});

test('F-04.37 a "+ New" place name (Park) and Stop and save in the same task: the new place exists and is on the stopped entry', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3 });
  await goTo(page, route('sleep'));
  await optionalGroup(page).getByRole('button', { name: '+ New' }).click();
  await optionalGroup(page).getByRole('textbox', { name: 'New place' }).fill('Park');
  await inOneTask(page, [
    { act: 'click', el: optionalGroup(page).getByRole('button', { name: 'Use' }) },
    { act: 'click', el: stopBtn(page) },
  ]);
  await expect(homeBtn(page, 'Sleep')).toBeVisible();
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).running).toBe(0);
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).location.name).toBe('Park');
  const places = (await getAll<{ id: string; name: string; deleted: number }>(page, 'places')).filter((p) => p.name === 'Park' && p.deleted === 0);
  expect(places).toHaveLength(1);
  expect((await entryOf(page, ID_SLEEP)).location.placeId).toBe(places[0]!.id);
});

// ---------------------------------------------------------------- F-04.39 Stop with a refused flush

test('F-04.39 a pending settle 20 is refused by validation (the stored type was made invalid by a raw write in the same task) and Stop is clicked: stopTimer is never called, an error shows, no "stopped" toast, the app does not go Home', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3 });
  await goTo(page, route('sleep'));
  await expect(settleBox(page)).toBeVisible();
  await inOneTask(
    page,
    [
      { act: 'type', el: settleBox(page), value: '20' }, // focused, as typing does (tightened in #40: was focus:false)
      { act: 'click', el: stopBtn(page) },
    ],
    { id: ID_SLEEP, details: { type: 'bad' } },
  );
  // #40: the error is a visible, non-empty alert on the running screen itself; the loose "or Couldn't load this entry." is gone.
  await expect(main(page).getByRole('alert').filter({ hasText: /\S/ }).first(), 'an error is shown on the running screen').toBeVisible();
  await expect(page.getByText(COULDNT_LOAD), 'the screen stays the running screen').toHaveCount(0);
  await expect(stopBtn(page), 'Stop is enabled again').toBeEnabled();
  await expect(page).toHaveURL(new RegExp(`#/log/sleep/${ID_SLEEP}$`)); // not Home
  await expect(page.getByText(/stopped ·/)).toHaveCount(0);
  const e = await entryOf(page, ID_SLEEP);
  expect(e.running, 'stopTimer was never called').toBe(1);
  expect(e.end).toBeNull();
  expect(e.endZone).toBeNull();
  expect((e.details as { type: string }).type).toBe('bad'); // the refused patch changed nothing
  expect(e.localSeq).toBe(1);
});

// ---------------------------------------------------------------- F-04.40 flush when the app goes away

for (const how of ['pagehide', 'hidden'] as const) {
  const event = how === 'pagehide' ? 'pagehide' : 'visibilitychange with visibilityState "hidden"';
  test(`F-04.40 running sleep, ${event}: a pending settle 20 and an unblurred comment are stored without a blur or Back; the timer keeps running`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3 });
    await goTo(page, route('sleep'));
    await expect(stopBtn(page), 'the running screen has finished mounting').toBeVisible();
    await openComment(page);
    await inOneTask(page, [
      { act: 'type', el: settleBox(page), value: '20', focus: false },
      { act: 'type', el: commentBox(page), value: 'in my pocket' },
      { act: how },
    ]);
    await expect.poll(async () => (await entryOf(page, ID_SLEEP)).comment).toBe('in my pocket');
    await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).settleMinutes).toBe(20);
    const e = await entryOf(page, ID_SLEEP);
    expect(e.running).toBe(1);
    expect(e.end).toBeNull();
    await expect(page).toHaveURL(new RegExp(`#/log/sleep/${ID_SLEEP}$`));
  });

  test(`F-04.40 running feed, ${event}: an unblurred comment is stored without a blur or Back; the timer keeps running`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBreast(page, { id: ID_FEED, start: T - 20 * MIN, side: 'left' });
    await goTo(page, route('feed'));
    await expect(stopBtn(page), 'the running screen has finished mounting').toBeVisible();
    await openComment(page);
    await inOneTask(page, [
      { act: 'type', el: commentBox(page), value: 'in my pocket' },
      { act: how },
    ]);
    await expect.poll(async () => (await entryOf(page, ID_FEED)).comment).toBe('in my pocket');
    const e = await entryOf(page, ID_FEED);
    expect(e.running).toBe(1);
    expect(e.end).toBeNull();
  });
}

// ---------------------------------------------------------------- P-09.S20 error and status texts never carry user text

test.describe('P-09.S20 error and status texts never carry user text', () => {
  const IMG = '<img src=x onerror=alert(1)>';
  const PLACE = { placeId: null, name: IMG };
  const FRAGMENTS = ['img', 'onerror', 'alert', '<', '>'];

  async function watch(page: Page, context: BrowserContext) {
    const dialogs: string[] = [];
    page.on('dialog', (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await context.addInitScript(() => {
      (window as unknown as { __csp: string[] }).__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => (window as unknown as { __csp: string[] }).__csp.push(e.violatedDirective));
    });
    return dialogs;
  }
  async function clean(page: Page, dialogs: string[], texts: string[]) {
    for (const t of texts) for (const f of FRAGMENTS) expect(t.toLowerCase(), `status text "${t}" must not contain "${f}"`).not.toContain(f);
    expect(await page.locator('#app img').count(), 'no img element anywhere').toBe(0);
    expect(dialogs).toEqual([]);
    expect(await page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? [])).toEqual([]);
  }

  test('P-09.S20 the late-write toast (F-04.34 set-up) carries only app text; no img element, no dialog, no CSP violation', async ({ page, context, baseURL }) => {
    const dialogs = await watch(page, context);
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3, comment: IMG, location: PLACE });
    await goTo(page, route('sleep'));
    await inOneTask(
      page,
      [
        { act: 'type', el: settleBox(page), value: '20', focus: false },
        { act: 'click', el: backBtn(page) },
      ],
      { id: ID_SLEEP, set: { deleted: 1 } },
    );
    await expect(toast(page)).toContainText(LATE_TOAST);
    const text = await toast(page).innerText();
    expect(text.replace('Open', '').trim()).toBe(LATE_TOAST);
    await clean(page, dialogs, [text]);
  });

  for (const kind of ['sleep', 'feed'] as const) {
    test(`P-09.S20 the refused Undo line on the running ${kind} (F-02.12 set-up) is exactly the app text; no img element, no dialog, no CSP violation`, async ({ page, context, baseURL }) => {
      const dialogs = await watch(page, context);
      await fixClock(context);
      await open(page, baseURL);
      if (kind === 'sleep') await seedSleep(page, { id: ID_SLEEP, start: T - 3 * HOUR, type: 'night', rating: 3, comment: IMG, location: PLACE });
      else await seedBreast(page, { id: ID_FEED, start: T - 3 * HOUR, side: 'left', comment: IMG, location: PLACE });
      await goTo(page, route(kind));
      await expect(main(page)).toContainText('3:00:00');
      const b = await secondTab(context, baseURL, route(kind));
      await changeBtn(page).click();
      await startedChip(page, CHIP_15).click();
      await expect.poll(() => startOf(page, kind)).toBe(T - 15 * MIN);
      await changeBtn(b).click();
      await startedChip(b, CHIP_30).click();
      await expect.poll(() => startOf(b, kind)).toBe(T - 30 * MIN);
      await undoBtn(page).click();
      const line = page.getByText(UNDO_REFUSED);
      await expect(line).toBeVisible();
      await expect(line).toHaveText(UNDO_REFUSED);
      await clean(page, dialogs, [await line.innerText()]);
    });
  }

  test('P-09.S20 the "Couldn\'t load this entry." screen for a damaged copy of the entry is exactly the app text and a Home button; no img element, no dialog, no CSP violation', async ({ page, context, baseURL }) => {
    const dialogs = await watch(page, context);
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3, comment: IMG, location: PLACE });
    await patchRaw(page, ID_SLEEP, { details: null }); // a damaged copy: same comment and place, unreadable details
    await goTo(page, route('sleep'));
    const line = page.getByText(COULDNT_LOAD);
    await expect(line).toBeVisible();
    await expect(line).toHaveText(COULDNT_LOAD);
    await expect(btn(page, 'Home')).toBeVisible();
    const mainText = await main(page).innerText();
    await clean(page, dialogs, [await line.innerText(), mainText]);
    expect((await entryOf(page, ID_SLEEP)).comment, 'the record is untouched').toBe(IMG);
  });

  test('P-09.S20 the after-first-switch message (F-04.26 set-up) is exactly the app text; no img element, no dialog, no CSP violation', async ({ page, context, baseURL }) => {
    const dialogs = await watch(page, context);
    await fixClock(context);
    await open(page, baseURL);
    await seedBreast(page, { id: ID_FEED, start: T - 30 * MIN, side: 'left', comment: IMG, location: PLACE });
    await goTo(page, route('feed'));
    await setNow(context, T - 20 * MIN);
    await btn(page, /^Switch to Right/).click();
    await expect.poll(async () => segsOf(await entryOf(page, ID_FEED)).length).toBe(2);
    await setNow(context, T);
    await changeBtn(page).click();
    await startedChip(page, CHIP_15).click();
    const line = page.getByText(AFTER_FIRST_SWITCH);
    await expect(line).toBeVisible();
    await expect(line).toHaveText(AFTER_FIRST_SWITCH);
    await clean(page, dialogs, [await line.innerText()]);
  });
});
