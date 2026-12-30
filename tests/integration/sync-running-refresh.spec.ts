// #230 point 5 (ADR 0026 rule 11): a running screen shows a place, comment or detail that changed elsewhere when nothing
// typed is waiting, and never touches what is being typed. "Elsewhere" is a second page of the same app, so the change
// reaches the first through its live query, as a synced change will. Synthetic data only.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { eid, fPlace, fRunningBreast, fRunningSleep, stored, type Rec } from '../fixtures/export-builders';
import { fRunningOuting } from '../fixtures/growth-outing';
import {
  CHIP_15, HOUR, T, addCommentBtn, changeBtn, commentBox, entryOf, failNextEntryWrites, fixClock, goTo, group, main, open,
  openComment, putRaw, ratingBtn, saveFailedAlert, settleBox, sleepType, startedChip, stopBtn,
} from './support';

test.use({ timezoneId: 'America/New_York' });

const ID = eid(1);
const PARK = eid(5);
const HOME = { placeId: 'home', name: 'Home' };
const S = T - HOUR;
const KINDS: Array<[string, string, (over: Rec) => Rec]> = [
  ['sleep', 'sleep', (over) => fRunningSleep(1, { start: S, details: { type: 'night', rating: 3, settleMinutes: null }, ...over })],
  ['breast feed', 'feed', (over) => fRunningBreast(1, { createdAt: S, updatedAt: S, ...over })],
  ['walk', 'outing', (over) => fRunningOuting(1, 'walk', { start: S, createdAt: S, updatedAt: S, ...over })],
];
const sleep = KINDS[0]!;

/** Both pages on the running screen of the same entry: `page` is this phone's screen, `b` is where the change is made. */
async function both(page: Page, context: BrowserContext, baseURL: string | undefined, [, route, make]: (typeof KINDS)[number], over: Rec = {}) {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'places', stored(fPlace(PARK, 'Park')));
  await putRaw(page, 'entries', stored(make(over)));
  await open(page, baseURL, `#/log/${route}/${ID}`);
  await expect(stopBtn(page)).toBeVisible();
  const b = await context.newPage();
  await open(b, baseURL, `#/log/${route}/${ID}`);
  await expect(stopBtn(b)).toBeVisible();
  return b;
}
const place = (p: Page, name: string) => group(p, 'Location').getByRole('button', { name, exact: true });
const commentValue = (p: Page) => p.locator('textarea[aria-label="Comment"]').inputValue();
async function commentThere(b: Page, text: string) {
  await (await openComment(b)).fill(text);
  await commentBox(b).blur();
  await expect.poll(async () => (await entryOf(b, ID)).comment).toBe(text);
}
async function placeThere(b: Page, name: string) {
  await place(b, name).click();
  await expect.poll(async () => (await entryOf(b, ID)).location.name).toBe(name);
}
/** A change the running screen already follows: once it shows on `page`, the live update carrying the earlier ones has arrived. */
async function arrived(page: Page, b: Page) {
  await changeBtn(b).click();
  await startedChip(b, CHIP_15).click();
  await expect(main(page)).toContainText('Started 9:45 PM');
}

for (const kind of KINDS) {
  const [name] = kind;
  test(`F-08.10 D-04 the running ${name} shows a comment added elsewhere`, async ({ page, context, baseURL }) => {
    const b = await both(page, context, baseURL, kind);
    await commentThere(b, 'from elsewhere');
    await expect(commentBox(page)).toHaveValue('from elsewhere');
  });

  test(`F-16.75 D-04 the running ${name} shows a place changed elsewhere, and the old place can be tapped back`, async ({ page, context, baseURL }) => {
    const b = await both(page, context, baseURL, kind);
    await placeThere(b, 'Park');
    await expect(place(page, 'Park')).toHaveAttribute('aria-pressed', 'true');
    await expect(place(page, 'Home')).toHaveAttribute('aria-pressed', 'false');
    await place(page, 'Home').click();
    await expect.poll(async () => (await entryOf(page, ID)).location).toEqual(HOME);
  });
}

test('F-08.11 a comment cleared elsewhere is cleared on the running screen', async ({ page, context, baseURL }) => {
  const b = await both(page, context, baseURL, sleep, { comment: 'old' });
  await commentBox(b).fill('');
  await commentBox(b).blur();
  await expect.poll(async () => (await entryOf(b, ID)).comment).toBe('');
  await expect.poll(() => commentValue(page)).toBe('');
});

test('F-08.12 after the screen shows the new comment, typing the old one again saves it', async ({ page, context, baseURL }) => {
  const b = await both(page, context, baseURL, sleep, { comment: 'old' });
  await commentThere(b, 'new');
  await expect(commentBox(page)).toHaveValue('new');
  await commentBox(page).fill('old');
  await commentBox(page).blur();
  await expect.poll(async () => (await entryOf(page, ID)).comment).toBe('old');
});

test('F-08.13 D-07 leaving or stopping after a change elsewhere never writes the old values back', async ({ page, context, baseURL }) => {
  const b = await both(page, context, baseURL, sleep, { comment: 'old' });
  await commentThere(b, 'new');
  await placeThere(b, 'Park');
  await arrived(page, b);
  await stopBtn(page).click();
  await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
  await goTo(page, '#/timeline');
  expect(await entryOf(page, ID)).toMatchObject({ comment: 'new', location: { placeId: PARK, name: 'Park' } });
});

test('F-08.14 D-07 a comment being typed is not replaced, and it is saved on leaving the box', async ({ page, context, baseURL }) => {
  const b = await both(page, context, baseURL, sleep);
  await (await openComment(page)).fill('typing here');
  await commentThere(b, 'from elsewhere');
  await arrived(page, b);
  await expect(commentBox(page)).toHaveValue('typing here');
  await expect(commentBox(page)).toBeFocused();
  await commentBox(page).blur();
  await expect.poll(async () => (await entryOf(page, ID)).comment).toBe('typing here');
});

test('F-08.15 D-07 a typed comment that failed to save is still waiting: a change elsewhere does not replace it', async ({ page, context, baseURL }) => {
  const b = await both(page, context, baseURL, sleep);
  await (await openComment(page)).fill('not stored yet');
  await failNextEntryWrites(page, 1);
  await commentBox(page).blur();
  await expect(saveFailedAlert(page).first()).toBeVisible();
  await commentThere(b, 'from elsewhere');
  await arrived(page, b);
  await expect(commentBox(page)).toHaveValue('not stored yet');
});

test('F-16.76 a new place name typed and not yet taken stays in its box when the place changes elsewhere', async ({ page, context, baseURL }) => {
  const b = await both(page, context, baseURL, sleep);
  await place(page, '+ New').click();
  await main(page).getByRole('textbox', { name: 'New place' }).fill('Garden');
  await placeThere(b, 'Park');
  await arrived(page, b);
  await expect(main(page).getByRole('textbox', { name: 'New place' })).toHaveValue('Garden');
});

test('F-16.77 an open, still empty new place box stays open and focused when the place changes elsewhere', async ({ page, context, baseURL }) => {
  const b = await both(page, context, baseURL, sleep);
  const box = main(page).getByRole('textbox', { name: 'New place' });
  await place(page, '+ New').click();
  await expect(box).toBeFocused();
  await placeThere(b, 'Park');
  await arrived(page, b);
  await expect(place(page, 'Park')).toHaveAttribute('aria-pressed', 'true'); // the list behind the box follows
  await expect(box).toBeVisible();
  await expect(box).toBeFocused();
  await box.fill('Garden');
  await group(page, 'Location').getByRole('button', { name: 'Use', exact: true }).click();
  await expect.poll(async () => (await entryOf(page, ID)).location.name).toBe('Garden');
  await expect(box).toBeHidden();
});

test('F-15.20 D-04 the running sleep shows the type, rating and time to put down changed elsewhere', async ({ page, context, baseURL }) => {
  const b = await both(page, context, baseURL, sleep);
  await ratingBtn(b, 5).click();
  await settleBox(b).fill('20');
  await settleBox(b).blur();
  await sleepType(b, 'Nap').click();
  await expect(sleepType(page, 'Nap')).toHaveAttribute('aria-pressed', 'true');
  await expect(ratingBtn(page, 5)).toHaveAttribute('aria-pressed', 'true');
  await expect(settleBox(page)).toHaveValue('20');
});

test('F-15.21 a time to put down being typed is not replaced by a change elsewhere', async ({ page, context, baseURL }) => {
  const b = await both(page, context, baseURL, sleep);
  await settleBox(page).fill('15');
  await expect.poll(async () => (await entryOf(page, ID)).details.settleMinutes).toBe(15);
  await settleBox(page).focus();
  await settleBox(b).fill('40');
  await settleBox(b).blur();
  await arrived(page, b);
  await expect(settleBox(page)).toHaveValue('15');
  await expect(addCommentBtn(page)).toBeVisible();
});
