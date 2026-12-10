import { test, expect, devices } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import {
  CHIP_15,
  CHIP_30,
  HOUR,
  ID_FEED,
  ID_SLEEP,
  LATE_TOAST,
  MIN,
  T,
  addPlaces,
  backBtn,
  btn,
  changeBtn,
  commentBox,
  entryOf,
  entryTxCount,
  failNextEntryWrites,
  fixClock,
  goTo,
  group,
  inOneTask,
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
  startEntryTxCount,
  startedChip,
  stopBtn,
  toast,
  undoBtn,
} from './support';

// #40 running-screen edge cases after #34/#35 (design entry-logging-ui 10, "Decisions for #40"; ADR 0026):
//   F-04.41 (Stop refuses over a failed input write), F-04.42 (a failed location write is retried by the same chip),
//   F-04.43 (one late toast and one attempt when the entry goes away while a write is pending), F-02.16 (Undo before Back
//   is never silent), F-04.44 (Switch is disabled while Stop is in flight). F-04.39 is tightened in running-writes.spec.ts;
//   F-15.14 is a Vitest test (tests/unit/ui/rating-ask.test.ts).
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
//
// Timing rules as running-writes.spec.ts: no fixed sleeps. A failure is injected with support.ts failNextEntryWrites (the next
// `put` on `entries` is rejected once); a real tap is Playwright `click()` on the focused field, so the blur happens first.
// Counting uses support.ts startEntryTxCount (write attempts on `entries`: entry loads inside read-write transactions, this page).
//
// SELECTOR ASSUMPTIONS: as running-writes.spec.ts. In addition:
//  - a refused write shows "Couldn't save. Your entry is still here; try again." as a role=alert line on the running screen;
//  - after a refused Stop the Stop button is enabled again and the screen stays on `#/log/<kind>/<id>`.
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
/** A running night (rating 3, so no prompt; 2 h old) or a running left feed (20 min old), open on its screen. `age` overrides the age. */
async function openRunning(page: Page, context: BrowserContext, baseURL: string | undefined, kind: 'sleep' | 'feed', o: { place?: string; rating?: number | null; age?: number } = {}) {
  await fixClock(context);
  if (o.place) await addPlaces(page, baseURL, '#/', o.place);
  else await open(page, baseURL);
  if (kind === 'sleep') await seedSleep(page, { id: ID_SLEEP, start: T - (o.age ?? 2 * HOUR), type: 'night', rating: o.rating === undefined ? 3 : o.rating });
  else await seedBreast(page, { id: ID_FEED, start: T - (o.age ?? 20 * MIN), side: 'left' });
  await goTo(page, route(kind));
  await expect(stopBtn(page), 'the running screen has finished mounting').toBeVisible();
}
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

// ---------------------------------------------------------------- F-04.41 Stop refuses over a failed input write

test('F-04.41 running sleep, a real tap: a settle 20 typed in the focused box, then a real click on Stop (the blur queues the write first) and that write fails: Stop does not stop, the error shows, Stop is enabled again; a second Stop works', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep');
  await failNextEntryWrites(page, 1);
  await settleBox(page).fill('20'); // focuses the box and types
  await stopBtn(page).click(); // a real tap: mousedown moves the focus (blur flushes the settle) before the click
  await expectStopRefused(page, 'sleep');
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).settleMinutes, 'the refused settle write stored nothing').toBeNull();
  await expectSecondStopWorks(page, 'sleep');
});

test('F-04.41 running sleep: a Nap tap whose write failed, then Stop: Stop does not stop over the failed type write; a second Stop works', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep');
  await failNextEntryWrites(page, 1);
  await sleepType(page, 'Nap').click();
  await expect(saveFailedAlert(page)).toBeVisible(); // the type write has failed and said so
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).type).toBe('night');
  await stopBtn(page).click();
  await expectStopRefused(page, 'sleep');
  await expectSecondStopWorks(page, 'sleep');
});

test('F-04.41 running sleep: a rating tap (4) whose write failed, then Stop: Stop does not stop over the failed rating write; a second Stop works', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'sleep', { rating: null }); // an unrated night shows the five buttons
  await failNextEntryWrites(page, 1);
  await ratingBtn(page, 4).click();
  await expect(saveFailedAlert(page)).toBeVisible();
  expect(sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBeNull();
  await stopBtn(page).click();
  await expectStopRefused(page, 'sleep');
  await expectSecondStopWorks(page, 'sleep');
});

test('F-04.41 running feed: a place chip tap (Daycare) whose write failed, then Stop: Stop does not stop over the failed location write; a second Stop works', async ({ page, context, baseURL }) => {
  await openRunning(page, context, baseURL, 'feed', { place: 'Daycare' });
  await failNextEntryWrites(page, 1);
  await optionalGroup(page).getByRole('button', { name: /^Daycare/ }).click();
  await expect(saveFailedAlert(page)).toBeVisible();
  expect((await entryOf(page, ID_FEED)).location.name).toBe('Home');
  await stopBtn(page).click();
  await expectStopRefused(page, 'feed');
  await expectSecondStopWorks(page, 'feed');
});

// ---------------------------------------------------------------- F-04.42 a failed location write is retried by the same chip

for (const kind of ['sleep', 'feed'] as const) {
  test(`F-04.42 running ${kind}: a place chip tap whose write fails leaves the stored place unchanged and shows the error; tapping the same chip again stores that place`, async ({ page, context, baseURL }) => {
    await openRunning(page, context, baseURL, kind, { place: 'Daycare' });
    const chip = optionalGroup(page).getByRole('button', { name: /^Daycare/ });
    await failNextEntryWrites(page, 1);
    await chip.click();
    await expect(saveFailedAlert(page)).toBeVisible();
    const failed = await entryOf(page, idOf(kind));
    expect(failed.location.name, 'the refused write stored nothing').toBe('Home');
    expect(failed.localSeq).toBe(1);

    await chip.click(); // the same chip again: a retry, not "already saved"
    await expect.poll(async () => (await entryOf(page, idOf(kind))).location.name).toBe('Daycare');
    const e = await entryOf(page, idOf(kind));
    expect(e.localSeq, 'one successful write after the seed').toBe(2);
    await expect(page).toHaveURL(new RegExp(`${route(kind)}$`));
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
  await group(page, 'Ended').locator('input[type="datetime-local"]').fill('2027-01-15T21:00'); // before the start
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
