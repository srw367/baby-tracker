// #230 point 1 on the screens (sync-and-server.md 4.2): an entry written by a phone whose clock is ahead starts in this
// phone's future. Its edit form saves, its timer stops and switches, and a parent still cannot type a future time.
// Synthetic data only. The page clock is T = 2027-01-16T03:00Z (10:00 PM EST); AHEAD = T + 40 min (10:40 PM EST).
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { eid, fBottle, fBreast, fDiaper, fRunningSleep, fSleep, fSolids, stored, type Rec } from '../fixtures/export-builders';
import { fGrowth, fOuting, fRunningOuting } from '../fixtures/growth-outing';
import { medicine, temperature } from '../fixtures/phase-1b';
import {
  HOUR, MIN, T, btn, commentBox, entryOf, fixClock, goTo, main, open, openComment, putRaw, setTime, stopBtn, timers,
} from './support';

test.use({ timezoneId: 'America/New_York' });

const NY = 'America/New_York';
const AHEAD = T + 40 * MIN;
const ID = eid(1);
const stamped = { start: AHEAD, createdAt: AHEAD, updatedAt: AHEAD };
const sides = (start: number, end: number | null) => ({ method: 'breast', segments: [{ side: 'left', start, startZone: NY, end, endZone: end === null ? null : NY }] });
const aheadFeed = (): Rec => fDiaper(1, { kind: 'feed', running: 1, ...stamped, details: sides(AHEAD, null) });

/** Stores the record, then loads the app at `hash` (a raw write is not seen by a screen already open). */
async function seeded(page: Page, context: BrowserContext, baseURL: string | undefined, rec: Rec, hash: string) {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(rec));
  await open(page, baseURL, hash);
}

const FORMS: Array<[string, string, () => Rec]> = [
  ['diaper', 'diaper', () => fDiaper(1, stamped)],
  ['bottle', 'feed', () => fBottle(1, stamped)],
  ['solids', 'solids', () => fSolids(1, stamped)],
  ['stopped sleep', 'sleep', () => fSleep(1, { ...stamped, end: AHEAD + HOUR })],
  ['stopped breast feed', 'feed', () => fBreast(1, { ...stamped, end: AHEAD + 10 * MIN, details: sides(AHEAD, AHEAD + 10 * MIN) })],
  ['weight and height', 'growth', () => fGrowth(1, {}, stamped)],
  ['stopped walk', 'outing', () => fOuting(1, 'walk', stamped)],
  ['medicine', 'medicine', () => medicine(1, { medicineName: 'Tylenol', medicineProductId: null }, stamped)],
  ['temperature', 'temperature', () => temperature(1, {}, stamped)],
];

for (const [name, route, make] of FORMS) {
  test(`F-07.68 F-08 the edit form of a ${name} that lies 40 min ahead saves a comment and keeps its times`, async ({ page, context, baseURL }) => {
    const rec = make();
    await seeded(page, context, baseURL, rec, `#/log/${route}/${ID}`);
    await (await openComment(page)).fill('note');
    await page.clock.runFor(1000); // a Save that waits to be read
    await main(page).getByRole('button', { name: /^Save/ }).click();
    await expect.poll(async () => (await entryOf(page, ID)).comment).toBe('note');
    expect(await entryOf(page, ID)).toMatchObject({ start: rec.start, end: rec.end, createdAt: AHEAD, updatedAt: AHEAD });
  });
}

test('F-06.43 on an entry that lies ahead, a parent cannot type another future time; a past time is saved', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL, fDiaper(1, stamped), `#/log/diaper/${ID}`);
  await setTime(page, 'Time', '2027-01-15T23:30');
  await btn(page, 'Save').click();
  await expect(main(page).getByText('That time is in the future.').first()).toBeVisible();
  expect((await entryOf(page, ID)).start).toBe(AHEAD);
  await setTime(page, 'Time', '2027-01-15T21:00');
  await btn(page, 'Save').click();
  await expect.poll(async () => (await entryOf(page, ID)).start).toBe(Date.parse('2027-01-16T02:00:00Z'));
});

for (const [name, route, make] of [
  ['sleep', 'sleep', () => fRunningSleep(1, stamped)],
  ['walk', 'outing', () => fRunningOuting(1, 'walk', stamped)],
  ['breast feed', 'feed', aheadFeed],
] as Array<[string, string, () => Rec]>) {
  test(`F-04.65 the running screen stops a ${name} that started 40 min ahead: end = start`, async ({ page, context, baseURL }) => {
    await seeded(page, context, baseURL, make(), `#/log/${route}/${ID}`);
    await stopBtn(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect(await entryOf(page, ID)).toMatchObject({ start: AHEAD, end: AHEAD, updatedAt: AHEAD });
  });

  test(`F-04.66 the Home card stops a ${name} that started 40 min ahead: end = start`, async ({ page, context, baseURL }) => {
    await seeded(page, context, baseURL, make(), '#/');
    await expect(timers(page).getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
    await page.clock.runFor(1000);
    await timers(page).getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect(await entryOf(page, ID)).toMatchObject({ start: AHEAD, end: AHEAD });
  });
}

const segments = async (page: Page) => ((await entryOf(page, ID)).details as { segments: Array<{ side: string; start: number; end: number | null }> }).segments;

for (const [where, hash, scope] of [
  ['running screen', `#/log/feed/${ID}`, main],
  ['Home card', '#/', timers],
] as Array<[string, string, typeof main]>) {
  test(`F-04.67 Switch on the ${where} of a feed that started ahead starts the right side at the left's start`, async ({ page, context, baseURL }) => {
    await seeded(page, context, baseURL, aheadFeed(), hash);
    const sw = scope(page).getByRole('button', { name: 'Switch to Right', exact: true });
    await expect(sw).toBeVisible();
    await page.clock.runFor(1000);
    await sw.click();
    await expect.poll(async () => (await segments(page)).length).toBe(2);
    expect(await segments(page)).toMatchObject([
      { side: 'left', start: AHEAD, end: AHEAD },
      { side: 'right', start: AHEAD, end: null },
    ]);
    await goTo(page, `#/log/feed/${ID}`);
    await stopBtn(page).click();
    await expect.poll(async () => (await entryOf(page, ID)).running).toBe(0);
    expect((await entryOf(page, ID)).end).toBe(AHEAD);
  });
}

test('F-04.68 the comment on the running screen of a sleep that started ahead is saved', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL, fRunningSleep(1, stamped), `#/log/sleep/${ID}`);
  await (await openComment(page)).fill('note');
  await commentBox(page).blur();
  await expect.poll(async () => (await entryOf(page, ID)).comment).toBe('note');
});
