// #157, log an outing or a walk, what only a screen can show (design outings-and-growth.md 4, 6, 7.1, 9.2; F-14).
// The pure and storage cases (F-14.1, .5, .8, .9, .10, F-11.51, D-10.30, N-09.30) are in tests/unit. Synthetic data only.
//
// Accessible names the implementer must match (the design gives wording, not markup; as for sleep):
//  - Home, region "Quick log": button "Outing".
//  - Chooser (#/log/outing): group "Time"; buttons "Outing", "Walk / hike" (each starts at once) and "Past outing…";
//    group "Location". With one running: its card with "Stop" and "Open" instead of the two type buttons.
//  - Running (#/log/outing/<id>): group "Type" with "Outing" and "Walk / hike" (aria-pressed); "Change" opens the group
//    "Started"; group "Location"; group "Ended"; "Stop and save"; "Delete" (asks "Delete this running timer?").
//  - Past (#/log/outing/past): groups "Start", "End", "Type", "Location"; "Save". The toast says "logged".
//  - Edit (#/log/outing/<id>, stopped): groups "Start", "End", "Type", "Location"; "Save"; "Delete".
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { eid, stored, type Rec } from '../fixtures/export-builders';
import { fOuting, fRunningOuting } from '../fixtures/growth-outing';
import { expectBy } from './by-button';
import { abortNextWrites, hold } from './second-tab-support';
import {
  CHIP_15, CHIP_30, HOUR, ID_FEED, ID_SLEEP, MIN, T, UUID, addPlaces, btn, commentBox, entryOf, expectBefore, fixClock,
  getAll, goTo, goToReady, group, main, ofKind, open, openComment, patchRaw, putRaw, seedBreast, seedSleep, setNow, setTime,
  startedChip, stopBtn, timers, toast, undoBtn, writeUnseen, type Stored,
} from './support';

test.use({ timezoneId: 'America/New_York' });

const NY = 'America/New_York';
const CHI = 'America/Chicago';
const HOME = { placeId: 'home', name: 'Home' };
const CHANGED = 'The entry changed. Reopen it to review the current values.';
const RUN_URL = new RegExp(`#/log/outing/${UUID}$`);
const ID = eid(1);

const rows = (page: Page) => ofKind(page, 'outing');
const only = async (page: Page): Promise<Stored> => {
  await expect.poll(async () => (await rows(page)).length).toBe(1);
  return (await rows(page))[0]!;
};
const typeBtn = (page: Page, name: 'Outing' | 'Walk / hike') => group(page, 'Type').getByRole('button', { name, exact: true });
const save = (page: Page) => btn(page, 'Save');
const stopAndSave = (page: Page) => btn(page, 'Stop and save');
const quick = (page: Page) => main(page).getByRole('region', { name: 'Quick log' });
const homeOuting = (page: Page) => quick(page).getByRole('button', { name: 'Outing', exact: true });
const place = (page: Page, name: string) => group(page, 'Location').getByRole('button', { name, exact: true });
/** A control that came up where the last tap was takes no press until the burst is over (ADR 0050): the page's clock goes there. */
const pastBurst = (page: Page) => page.clock.runFor(BURST_WAIT_MS);
const running = (type = 'walk', over: Rec = {}): Rec => stored(fRunningOuting(1, type, over));
const done = (type = 'walk', over: Rec = {}): Rec => stored(fOuting(1, type, over)); // T - 2 h to T - 75 min

async function start(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL);
}
/** Stores the record, then opens its screen: the running one, or the edit form of a stopped one. */
async function screenOf(page: Page, context: BrowserContext, baseURL: string | undefined, rec: Rec) {
  await start(page, context, baseURL);
  await putRaw(page, 'entries', rec);
  await goTo(page, `#/log/outing/${rec.id as string}`);
  await expect(rec.running === 1 ? stopAndSave(page) : save(page)).toBeVisible();
}
/** Home, Outing, a type: waits for the running screen. */
async function startOuting(page: Page, name: 'Outing' | 'Walk / hike') {
  await homeOuting(page).click(); // tap 1
  await expect(btn(page, name)).toBeVisible();
  await pastBurst(page);
  await btn(page, name).click(); // tap 2
  await expect(page).toHaveURL(RUN_URL);
  await expect(stopAndSave(page)).toBeVisible();
  await pastBurst(page);
}
/** Two presses at one spot while the store is held, so the second meets the screen before the first write has ended. */
async function doubleTapHeld(page: Page, name: string) {
  // The mouse presses a point of the viewport: a button below the fold (Save on these forms) is brought into view first.
  await btn(page, name).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const held = await hold(page, ['entries'], 'readwrite');
  const b = (await btn(page, name).boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await held.release();
}
/** The Past outing form with type and start filled in: 8:00 PM today, End left at Now. */
async function fillPast(page: Page, type: 'Outing' | 'Walk / hike' = 'Walk / hike') {
  await goTo(page, '#/log/outing/past');
  await setTime(page, 'Start', '2027-01-15T20:00');
  await typeBtn(page, type).click();
}

/** From any screen: the chooser, then Outing. */
async function startFromChooser(page: Page) {
  await goToReady(page, '#/log/outing'); // Home has an Outing button too (#331)
  await expect(btn(page, 'Outing')).toBeVisible();
  await pastBurst(page);
  await btn(page, 'Outing').click();
  await expect(page).toHaveURL(RUN_URL);
}

test.describe('F-14.2 two taps start an outing', () => {
  for (const [name, type] of [['Outing', 'outing'], ['Walk / hike', 'walk']] as const) {
    test(`F-14.2 N-03.10 Home, Outing, ${name}: two taps store a running ${type} at once, with now, Home and the phone zone`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await startOuting(page, name);
      const e = await only(page);
      expect(e).toMatchObject({ start: T, startZone: NY, end: null, endZone: null, running: 1, location: HOME, comment: '', deleted: 0 });
      expect(e.details).toStrictEqual({ type });
      expect(page.url()).toContain(e.id);
    });
  }

  test('F-14.2 F-04 the walk survives a reload: Home counts from the stored start', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await startOuting(page, 'Walk / hike');
    await setNow(context, T + 10 * MIN);
    await open(page, baseURL);
    await expect(timers(page)).toContainText('Walk');
    await expect(timers(page)).toContainText('10:00');
    expect((await only(page)).running).toBe(1);
  });

  test('F-14.2 an outing starts and stops with the phone offline', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await context.setOffline(true);
    await startOuting(page, 'Outing');
    await setNow(context, T + 20 * MIN);
    await stopAndSave(page).click();
    await expect.poll(async () => (await rows(page))[0]?.running).toBe(0);
    expect(await only(page)).toMatchObject({ start: T, end: T + 20 * MIN, endZone: NY });
  });

  test('F-14.2 F-06 the -15 min chip on the chooser starts the outing then', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await goTo(page, '#/log/outing');
    await group(page, 'Time').getByRole('button', { name: CHIP_15 }).click();
    await btn(page, 'Walk / hike').click();
    expect(await only(page)).toMatchObject({ start: T - 15 * MIN, running: 1 });
  });

  test('F-14.2 with a walk running the chooser shows its card (Stop, Open) instead of the two types', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await putRaw(page, 'entries', running());
    await goTo(page, '#/log/outing');
    await expect(main(page).getByText('Walk', { exact: true })).toBeVisible();
    await expect(btn(page, 'Stop')).toBeVisible();
    await expect(btn(page, 'Outing')).toHaveCount(0);
    await expect(btn(page, 'Walk / hike')).toHaveCount(0);
    await pastBurst(page);
    await btn(page, 'Open').click();
    await expect(page).toHaveURL(new RegExp(`#/log/outing/${ID}$`));
    await expect(stopAndSave(page)).toBeVisible();
  });

  test('F-14.5 a start refused because a walk runs already (another tab) shows its card instead of the two types', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    // Home has an Outing button too, so a visible one does not show that the chooser is up (#331).
    await goToReady(page, '#/log/outing');
    await expect(btn(page, 'Outing')).toBeVisible();
    // Written past the app's own store, and after the screen's live query has read: the screen has not seen it (#239).
    await writeUnseen(page, () => putRaw(page, 'entries', running()));
    await pastBurst(page);
    await btn(page, 'Outing').click();
    await expect(main(page).getByText('An outing is already running since 9:30 PM.', { exact: true })).toBeVisible();
    await expect(btn(page, 'Stop')).toBeVisible();
    await expect(btn(page, 'Open')).toBeVisible();
    await expect(btn(page, 'Outing')).toHaveCount(0);
    await expect(btn(page, 'Walk / hike')).toHaveCount(0);
    await expect(main(page).getByRole('button', { name: /Stop it and start/ })).toHaveCount(0);
    expect(await getAll(page, 'entries')).toHaveLength(1);
  });

  test('F-14.2 F-06 a start over 24 h old on the chooser is refused and nothing is saved', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await goTo(page, '#/log/outing');
    await setTime(page, 'Time', '2027-01-14T21:00');
    await pastBurst(page);
    await btn(page, 'Walk / hike').click();
    await expect(main(page).getByText('Use Past outing for older outings.').first()).toBeVisible();
    expect(await getAll(page, 'entries')).toEqual([]);
  });

  test('F-14.2 a double tap on Walk / hike starts exactly one walk, and it keeps running', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await goTo(page, '#/log/outing');
    await expect(btn(page, 'Walk / hike')).toBeVisible();
    await doubleTapHeld(page, 'Walk / hike');
    await expect(page).toHaveURL(RUN_URL);
    await expect(stopAndSave(page)).toBeVisible();
    expect(await only(page)).toMatchObject({ running: 1 });
    expect(await getAll(page, 'entries')).toHaveLength(1);
  });
});

test.describe('F-14.3 while the outing runs', () => {
  test('F-14.3 F-06 F-08 F-16 change type, start, place and comment, Stop: the Timeline row shows them', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await addPlaces(page, baseURL, '#/', 'Test park');
    await startOuting(page, 'Outing');
    await typeBtn(page, 'Walk / hike').click();
    await expect.poll(async () => (await only(page)).details.type).toBe('walk');
    await expect(typeBtn(page, 'Walk / hike')).toHaveAttribute('aria-pressed', 'true');

    await setNow(context, T + 45 * MIN);
    await btn(page, 'Change').click();
    await pastBurst(page);
    await startedChip(page, CHIP_30).click();
    await expect.poll(async () => (await only(page)).start).toBe(T + 15 * MIN);
    await place(page, 'Test park').click();
    await expect.poll(async () => (await only(page)).location.name).toBe('Test park');
    await (await openComment(page)).fill('saw ducks');
    await commentBox(page).blur();
    await expect.poll(async () => (await only(page)).comment).toBe('saw ducks');
    expect((await only(page)).running).toBe(1);

    await pastBurst(page);
    await stopAndSave(page).click();
    await expect.poll(async () => (await only(page)).running).toBe(0);
    expect(await only(page)).toMatchObject({ start: T + 15 * MIN, end: T + 45 * MIN, endZone: NY, details: { type: 'walk' } });
    await expect(toast(page).filter({ hasText: 'Walk stopped' })).toBeVisible();

    await goTo(page, '#/timeline');
    const row = main(page).getByRole('button', { name: /Walk \u00b7 30m/ });
    await expect(row).toContainText('Test park');
    await expect(row).toContainText('saw ducks');
  });

  test('F-14.3 Location stands above Stop on the running screen', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, running());
    await expectBefore(group(page, 'Location'), 'Location', stopAndSave(page), 'Stop and save');
  });

  test('F-14.3 F-06 an Ended time before the start is refused and the walk keeps running', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, running()); // started 9:30 PM
    await setTime(page, 'Ended', '2027-01-15T21:00');
    await pastBurst(page);
    await stopAndSave(page).click();
    await expect(main(page).getByText('The end is before the start.').first()).toBeVisible();
    expect(await entryOf(page, ID)).toMatchObject({ running: 1, end: null });
  });

  test('F-14.3 a change made elsewhere meanwhile does not make Stop fail', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, running());
    await patchRaw(page, ID, { localSeq: 2, comment: 'from another tab' });
    await stopAndSave(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect(await entryOf(page, ID)).toMatchObject({ end: T, comment: 'from another tab' });
  });

  test('F-14.3 F-08 Stop tapped while a comment write is under way still stops, and both are kept', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, running());
    await openComment(page);
    const held = await hold(page, ['entries'], 'readwrite');
    await commentBox(page).fill('slow');
    await pastBurst(page);
    await stopAndSave(page).click();
    await setNow(context, T + 5 * MIN);
    await held.release();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect(await entryOf(page, ID)).toMatchObject({ end: T, comment: 'slow' }); // the end is the time of the tap
  });

  test('F-14.3 F-16 Stop tapped while a place write is under way still stops, and both are kept', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await addPlaces(page, baseURL, '#/', 'Test park');
    await putRaw(page, 'entries', running());
    await goTo(page, `#/log/outing/${ID}`);
    await expect(place(page, 'Test park')).toBeVisible();
    const held = await hold(page, ['entries'], 'readwrite');
    await place(page, 'Test park').click();
    await pastBurst(page);
    await stopAndSave(page).click();
    await held.release();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect((await entryOf(page, ID)).location.name).toBe('Test park');
  });

  test('F-14.3 a double tap on Stop stops once', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, running());
    await doubleTapHeld(page, 'Stop and save');
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    await expect(toast(page).filter({ hasText: 'Walk stopped' })).toBeVisible();
    expect(await entryOf(page, ID)).toMatchObject({ end: T, deleted: 0, localSeq: 2 });
    expect(await getAll(page, 'entries')).toHaveLength(1);
  });

  test('F-14.3 F-07 N-09 Delete on a running walk asks first, and Undo brings it back running', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, running());
    await btn(page, 'Delete').click();
    await expect(main(page).getByText('Delete this running timer?')).toBeVisible();
    expect((await entryOf(page, ID)).deleted).toBe(0);
    await pastBurst(page);
    await btn(page, 'Delete').click();
    await expect.poll(async () => (await entryOf(page, ID)).deleted).toBe(1);
    await pastBurst(page);
    await undoBtn(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).deleted).toBe(0);
    expect((await entryOf(page, ID)).running).toBe(1);
  });
});

test.describe('F-07 the delete message names the type as stored now', () => {
  for (const [from, to, said] of [['Outing', 'Walk / hike', 'Walk deleted'], ['Walk / hike', 'Outing', 'Outing deleted']] as const) {
    test(`F-07 F-14 start ${from}, change to ${to}, Delete: "${said}"`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await startOuting(page, from);
      await typeBtn(page, to).click();
      await expect.poll(async () => (await only(page)).details.type).toBe(to === 'Outing' ? 'outing' : 'walk');
      await pastBurst(page);
      await btn(page, 'Delete').click();
      await expect(main(page).getByText('Delete this running timer?')).toBeVisible();
      await pastBurst(page);
      await btn(page, 'Delete').click();
      await expect(toast(page)).toContainText(said);
    });
  }

  test('F-07 F-14 on the edit screen a type tapped but not saved is not the one the delete message names', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, done('walk'));
    await typeBtn(page, 'Outing').click();
    await pastBurst(page);
    await btn(page, 'Delete').click();
    await expect(toast(page)).toContainText('Walk deleted');
  });
});

test.describe('F-14.3 what is typed when Stop is tapped', () => {
  // A tap on Stop leaves the box first (hold-press.ts), so a blur write goes ahead of the stop. When that one fails, only
  // Stop's own flush saves what was typed.
  test('F-14.3 F-08 type a comment, tap Stop at once: the comment is stored', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, running());
    await (await openComment(page)).fill('typed last');
    await stopAndSave(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect((await entryOf(page, ID)).comment).toBe('typed last');
  });

  test('F-14.3 F-08 the comment write of that tap fails: Stop writes it again, stores it and stops', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, running());
    await (await openComment(page)).fill('typed last');
    await abortNextWrites(page, 'entries');
    await stopAndSave(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect((await entryOf(page, ID)).comment).toBe('typed last');
  });

  test('F-14.3 F-16 type a new place, Use, Stop at once: the place is stored', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, running());
    await btn(page, '+ New').click();
    await main(page).getByRole('textbox', { name: 'New place' }).fill('Test library');
    await btn(page, 'Use').click();
    await stopAndSave(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect((await entryOf(page, ID)).location.name).toBe('Test library');
  });
});

test.describe('F-14.4 a past outing', () => {
  test('F-14.4 the chooser opens the past form: no type chosen, End on Now, and start and type are required', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await goTo(page, '#/log/outing');
    await btn(page, /^Past outing/).click();
    await expect(page).toHaveURL(/#\/log\/outing\/past$/);
    for (const name of ['Outing', 'Walk / hike'] as const) await expect(typeBtn(page, name)).toHaveAttribute('aria-pressed', 'false');
    await expect(group(page, 'End').getByRole('button', { name: /^Now/ })).toHaveAttribute('aria-pressed', 'true');
    await pastBurst(page);
    await save(page).click();
    await expect(main(page).getByText('Set when the outing started.').first()).toBeVisible();
    await expect(main(page).getByText('Choose outing or walk.').first()).toBeVisible();
    expect(await getAll(page, 'entries')).toEqual([]);
  });

  test('F-14.4 F-06 Start, End at Now and a type, Save: one stopped outing with both zones', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await fillPast(page);
    await pastBurst(page);
    await save(page).click();
    await expect(toast(page).filter({ hasText: 'logged' })).toBeVisible();
    const e = await only(page);
    expect(e).toMatchObject({ start: T - 2 * HOUR, startZone: NY, end: T, endZone: NY, running: 0, location: HOME });
    expect(e.details).toStrictEqual({ type: 'walk' });
  });

  test('F-14.4 D-10 a past outing over home midnight keeps its UTC times and shows 1h 15m', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await goTo(page, '#/log/outing/past');
    await setTime(page, 'Start', '2027-01-14T23:30');
    await setTime(page, 'End', '2027-01-15T00:45');
    await typeBtn(page, 'Outing').click();
    await pastBurst(page);
    await save(page).click();
    expect(await only(page)).toMatchObject({ start: Date.parse('2027-01-15T04:30:00Z'), end: Date.parse('2027-01-15T05:45:00Z') });
    await expect(page).not.toHaveURL(/#\/log\//);
    await goTo(page, '#/timeline');
    await expect(main(page).getByRole('button', { name: /Outing \u00b7 1h 15m/ })).toBeVisible();
  });

  for (const [what, from, to, text] of [
    ['an end before the start', '2027-01-15T20:00', '2027-01-15T19:00', 'The end is before the start.'],
    ['more than 24 h', '2027-01-14T19:00', '2027-01-15T20:00', "That's over 24 hours. Check the start and end."],
  ] as const) {
    test(`F-14.4 ${what} is refused and nothing is saved`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/outing/past');
      await setTime(page, 'Start', from);
      await setTime(page, 'End', to);
      await typeBtn(page, 'Outing').click();
      await pastBurst(page);
      await save(page).click();
      await expect(main(page).getByText(text).first()).toBeVisible();
      expect(await getAll(page, 'entries')).toEqual([]);
    });
  }

  test('F-14.4 F-16 a typed new place is saved with the outing', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await fillPast(page);
    await btn(page, '+ New').click();
    await main(page).getByRole('textbox', { name: 'New place' }).fill('Test library');
    await btn(page, 'Use').click();
    await pastBurst(page);
    await save(page).click();
    expect((await only(page)).location.name).toBe('Test library');
    await expect.poll(async () => (await getAll<{ name: string }>(page, 'places')).map((p) => p.name)).toContain('Test library');
  });

  test('F-14.4 F-16 F-08 a saved place and a comment are stored', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await addPlaces(page, baseURL, '#/', 'Test park');
    await fillPast(page, 'Outing');
    await place(page, 'Test park').click();
    await (await openComment(page)).fill('picnic');
    await pastBurst(page);
    await save(page).click();
    const e = await only(page);
    expect(e.location.name).toBe('Test park');
    expect(e.location.placeId).not.toBeNull();
    expect(e.comment).toBe('picnic');
  });

  test('F-14.4 Location stands above Save on the past form', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await goTo(page, '#/log/outing/past');
    await expectBefore(group(page, 'Location'), 'Location', save(page), 'Save');
  });

  test('F-14.4 a double tap on Save stores exactly one past outing', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await fillPast(page);
    await pastBurst(page);
    await doubleTapHeld(page, 'Save');
    await expect(toast(page).filter({ hasText: 'logged' })).toBeVisible();
    await only(page);
    expect(await getAll(page, 'entries')).toHaveLength(1);
  });
});

test.describe('F-14.4 F-07 editing a stopped outing', () => {
  test('F-07 N-09 the Timeline row opens it; type, end, place and comment save as one change that one Undo takes back', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await addPlaces(page, baseURL, '#/', 'Test park');
    await putRaw(page, 'entries', done());
    await goTo(page, '#/timeline');
    await main(page).getByRole('button', { name: /Walk \u00b7 45m/ }).click();
    await expect(page).toHaveURL(new RegExp(`#/log/outing/${ID}$`));
    await expect(typeBtn(page, 'Walk / hike')).toHaveAttribute('aria-pressed', 'true');
    await typeBtn(page, 'Outing').click();
    await setTime(page, 'End', '2027-01-15T21:00');
    await place(page, 'Test park').click();
    await (await openComment(page)).fill('edited');
    await pastBurst(page);
    await save(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).localSeq).toBe(2);
    expect(await entryOf(page, ID)).toMatchObject({
      start: T - 2 * HOUR, end: T - HOUR, details: { type: 'outing' }, comment: 'edited', location: { name: 'Test park' },
    });
    await pastBurst(page);
    await undoBtn(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).comment).toBe('');
    expect(await entryOf(page, ID)).toMatchObject({ end: T - 75 * MIN, details: { type: 'walk' }, location: HOME });
  });

  test('F-07 D-10 an edit keeps the zone of each end', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, done('walk', { startZone: CHI }));
    await (await openComment(page)).fill('note');
    await pastBurst(page);
    await save(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).localSeq).toBe(2);
    expect(await entryOf(page, ID)).toMatchObject({ start: T - 2 * HOUR, startZone: CHI, end: T - 75 * MIN, endZone: NY });
  });

  for (const [what, to, text] of [
    ['an end before the start', '2027-01-15T19:00', 'The end is before the start.'],
    ['an end in the future', '2027-01-15T23:30', 'That time is in the future.'],
  ] as const) {
    test(`F-07 ${what} is refused on the edit screen`, async ({ page, context, baseURL }) => {
      await screenOf(page, context, baseURL, done());
      await setTime(page, 'End', to);
      await pastBurst(page);
      await save(page).click();
      await expect(main(page).getByText(text).first()).toBeVisible();
      expect((await entryOf(page, ID)).localSeq).toBe(1);
    });
  }

  test('F-07 a double tap on Save changes the outing once', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, done());
    await typeBtn(page, 'Outing').click();
    await pastBurst(page);
    await doubleTapHeld(page, 'Save');
    await expect(toast(page)).toBeVisible();
    await expect.poll(async () => (await entryOf(page, ID)).details.type).toBe('outing');
    expect((await entryOf(page, ID)).localSeq).toBe(2);
    expect(await getAll(page, 'entries')).toHaveLength(1);
  });

  test('F-07 Save on a stale edit screen changes nothing and says so', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, done());
    await patchRaw(page, ID, { localSeq: 2, comment: 'changed in another tab' });
    await typeBtn(page, 'Outing').click();
    await pastBurst(page);
    await save(page).click();
    await expectBy(page, 'Save', CHANGED);
    expect(await entryOf(page, ID)).toMatchObject({ localSeq: 2, comment: 'changed in another tab', details: { type: 'walk' } });
  });

  test('F-07 Delete on a stale edit screen deletes nothing and says so', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, done());
    await patchRaw(page, ID, { localSeq: 2, comment: 'changed in another tab' });
    await btn(page, 'Delete').click();
    await expect(main(page).getByText(CHANGED, { exact: true })).toBeVisible();
    expect(await entryOf(page, ID)).toMatchObject({ localSeq: 2, deleted: 0 });
  });

  test('F-07 N-09 Delete keeps the record as deleted, and Undo brings it back', async ({ page, context, baseURL }) => {
    await screenOf(page, context, baseURL, done());
    await btn(page, 'Delete').click();
    await expect.poll(async () => (await entryOf(page, ID)).deleted).toBe(1);
    await pastBurst(page);
    await undoBtn(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).deleted).toBe(0);
  });
});

test.describe('F-14.6 an outing beside the other timers', () => {
  test('F-14.6 outing, nap and feed run together; stopping each leaves the others running; the nap is not flagged', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await seedSleep(page, { start: T - HOUR, type: 'nap' });
    await seedBreast(page, { start: T - 10 * MIN });
    await startOuting(page, 'Walk / hike');
    const outingId = (await only(page)).id;
    const runningIds = async () => (await getAll<Stored>(page, 'entries')).filter((e) => e.running === 1).map((e) => e.id).sort();
    expect(await runningIds()).toEqual([ID_SLEEP, ID_FEED, outingId].sort());

    await setNow(context, T + 5 * MIN);
    await stopAndSave(page).click();
    await expect.poll(runningIds).toEqual([ID_SLEEP, ID_FEED].sort());
    await expect(page).toHaveURL(/#\/$/);

    await startFromChooser(page);
    const second = (await rows(page)).find((e) => e.running === 1)!.id;
    await goTo(page, `#/log/sleep/${ID_SLEEP}`);
    await expect(stopBtn(page)).toBeVisible();
    await pastBurst(page);
    await stopBtn(page).click();
    await expect.poll(runningIds).toEqual([ID_FEED, second].sort());
    await expect(page).toHaveURL(/#\/$/);

    await goTo(page, `#/log/feed/${ID_FEED}`);
    await expect(btn(page, 'Stop')).toBeVisible();
    await pastBurst(page);
    await btn(page, 'Stop').click();
    await expect.poll(runningIds).toEqual([second]);
    await expect(page).toHaveURL(/#\/$/);

    await goTo(page, '#/timeline');
    await expect(main(page).getByRole('button', { name: /Nap/ })).toBeVisible();
    await expect(main(page).getByText('Overlaps another sleep')).toHaveCount(0);
  });
});

test.describe('F-14.7 the timer card', () => {
  test('F-14.7 an outing started on screen is titled Outing on Home, and its Stop toast says Outing', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await startOuting(page, 'Outing');
    await goTo(page, '#/');
    await expect(timers(page)).toContainText('Outing');
    await pastBurst(page);
    await setNow(context, T + 10 * MIN);
    await timers(page).getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(toast(page).filter({ hasText: 'Outing stopped' })).toBeVisible();
  });

  test('F-14.7 after 24 h the card asks for the end time, and the running screen takes it', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await putRaw(page, 'entries', running('walk', { start: T - 25 * HOUR })); // 9:00 PM on 14 Jan
    await open(page, baseURL);
    await expect(timers(page)).toContainText('Running over 24 h. Set the end time.');
    await pastBurst(page);
    await timers(page).getByRole('button', { name: 'Set the end time' }).click();
    await expect(page).toHaveURL(new RegExp(`#/log/outing/${ID}$`));
    await setTime(page, 'Ended', '2027-01-15T20:00'); // 23 h after the start
    await pastBurst(page);
    await stopAndSave(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect((await entryOf(page, ID)).end).toBe(T - 2 * HOUR);
  });
});

test.describe('F-16.30 the place of an outing', () => {
  test('F-16.30 the default is Home, and the Timeline row does not say it', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await startOuting(page, 'Walk / hike');
    expect((await only(page)).location).toEqual(HOME);
    await setNow(context, T + 45 * MIN);
    await stopAndSave(page).click();
    await expect(page).toHaveURL(/#\/$/);
    await goTo(page, '#/timeline');
    const row = main(page).getByRole('button', { name: /Walk \u00b7 45m/ });
    await expect(row).toBeVisible();
    await expect(row).not.toContainText('Home');
  });

  test('F-16.30 F-19 the temporary default is the place of a new outing', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await putRaw(page, 'sharedSettings', {
      key: 'tempLocation', value: { placeId: null, name: 'Test cabin' }, schemaVersion: 4, updatedAt: T - HOUR, rev: null, dirty: 1, localSeq: 1,
    });
    await startOuting(page, 'Outing');
    expect((await only(page)).location).toEqual({ placeId: null, name: 'Test cabin' });
  });

  test('F-16.30 a place picked for an outing does not change the default for other entries', async ({ page, context, baseURL }) => {
    await start(page, context, baseURL);
    await addPlaces(page, baseURL, '#/log/outing', 'Test park');
    await place(page, 'Test park').click();
    await btn(page, 'Walk / hike').click();
    expect((await only(page)).location.name).toBe('Test park');
    await expect(page).toHaveURL(RUN_URL);
    await goTo(page, '#/log/diaper');
    await pastBurst(page);
    await btn(page, 'Wet').click();
    await expect.poll(async () => (await ofKind(page, 'diaper')).length).toBe(1);
    expect((await ofKind(page, 'diaper'))[0]!.location).toEqual(HOME);
  });
});

test.describe('N-01.35 the Home buttons', () => {
  for (const [width, height] of [[320, 568], [375, 667], [390, 664]] as const) {
    test(`N-01.35 Outing and Growth are at least 72 px tall, side by side, one line each and reachable above the nav (${width}x${height})`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height });
      await start(page, context, baseURL);
      const outing = homeOuting(page);
      const growth = quick(page).getByRole('button', { name: 'Growth', exact: true });
      await outing.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const a = (await outing.boundingBox())!;
      const b = (await growth.boundingBox())!;
      const nav = (await page.locator('.nav').boundingBox())!;
      for (const box of [a, b]) {
        expect(box.height).toBeGreaterThanOrEqual(72 - 0.5);
        expect(box.y + box.height).toBeLessThanOrEqual(nav.y + 0.5);
      }
      expect(a.y).toBeCloseTo(b.y, 0);
      expect(a.width).toBeCloseTo(b.width, 0);
      expect(a.x + a.width).toBeLessThanOrEqual(b.x);
      for (const button of [outing, growth]) {
        expect(await button.evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top))).size;
        }), 'lines of text').toBe(1);
      }
      const temp = (await quick(page).getByRole('button', { name: 'Temp', exact: true }).boundingBox())!;
      expect(a.y).toBeGreaterThanOrEqual(temp.y + temp.height);
    });
  }
});
