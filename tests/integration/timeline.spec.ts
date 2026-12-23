import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  HOUR,
  ID_DIAPER,
  ID_SLEEP,
  MIN,
  NY,
  T,
  allEntries,
  btn,
  entryOf,
  fixClock,
  getAll,
  goTo,
  main,
  open,
  patchRaw,
  putRaw,
  seedBottle,
  seedDiaper,
  seedSleep,
  timers,
  toast,
  undoBtn,
} from './support';

// #11 timeline, edit, delete, undo and who logged it (docs/design/timeline.md 9, ADR 0028).
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only; names "Parent A" and "Parent B".
// Cases: F-11.25 to F-11.28, F-07.17, F-07.18, N-09.21 to N-09.24, F-09.8, F-09.9, D-11.14.
// Cut: F-11.24 (11,000-entry timing; slow to seed and timing-sensitive), see the report.
//
// SELECTOR ASSUMPTIONS (the design does not name them; the sw-engineer may adjust helpers in this file once):
//  - the timeline route is #/timeline (today) and #/timeline/YYYY-MM-DD; rows are <li> elements inside <main>, tapping a row
//    opens it; the day arrows are buttons named /previous day/i and /next day/i; the filter chips are buttons.
//  - a damaged row is an <li> containing "Can't be read"; tapping it shows buttons "Delete" and (when stoppable) "Stop".
//  - the Delete button on edit and running screens is named "Delete"; a running timer asks "Delete this running timer?"
//    with buttons "Delete" and "Cancel" (CONFIRM_DELETE = 'running'; the 'all' switch is a build-time constant, not tested here).
//  - Settings has a textbox named /this phone's name/i and a button "Save" next to it.
//  - toasts: "Diaper deleted", "Diaper updated", "Entry deleted", "Timer stopped", "Undone."; the Undo button is named "Undo".
test.use({ ...devices['iPhone 13'], timezoneId: NY });

const DAY = 24 * HOUR;
const rows = (page: Page) => main(page).locator('li');
const rowOf = (page: Page, text: string | RegExp) => rows(page).filter({ hasText: text });
const DAMAGED = /can.t be read/i;
const dayBtn = (page: Page, dir: 'previous' | 'next') => page.getByRole('button', { name: new RegExp(`${dir} day`, 'i') });
const hashOf = (page: Page) => new URL(page.url()).hash;
const deviceIdOf = async (page: Page) => (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((x) => x.key === 'deviceId')!.value;

/** A record written straight to the store with every field a diaper has; `over` may break it. */
async function seedRaw(page: Page, id: string, start: number, over: Record<string, unknown>) {
  await putRaw(page, 'entries', {
    id,
    kind: 'diaper',
    schemaVersion: SCHEMA_VERSION,
    createdBy: await deviceIdOf(page),
    createdAt: start,
    updatedAt: start,
    rev: null,
    deleted: 0,
    start,
    startZone: NY,
    end: null,
    endZone: null,
    running: 0,
    location: { placeId: 'home', name: 'Home' },
    comment: '',
    details: { type: 'wet' },
    dirty: 1,
    localSeq: 1,
    ...over,
  });
}
const ID_SOLIDS = '99999999-9999-4999-8999-999999999991';
const ID_D2 = '99999999-9999-4999-8999-999999999992';
const ID_BAD = '99999999-9999-4999-8999-999999999993';

test('F-11.25 the arrows change the day in the URL and the rows; next is disabled on today; Back returns to the earlier day', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { id: ID_DIAPER, start: T - 10 * MIN, type: 'wet' }); // today, 9:50 PM
  await seedDiaper(page, { id: ID_D2, start: T - DAY, type: 'dirty' }); // yesterday, 10:00 PM
  await goTo(page, '#/timeline');
  await expect(rowOf(page, 'Wet diaper')).toHaveCount(1);
  await expect(rowOf(page, /Dirty diaper/)).toHaveCount(0);
  await expect(dayBtn(page, 'next')).toBeDisabled();
  await dayBtn(page, 'previous').click();
  await expect.poll(() => hashOf(page)).toBe('#/timeline/2027-01-14');
  await expect(rowOf(page, /Dirty diaper/)).toHaveCount(1);
  await expect(rowOf(page, 'Wet diaper')).toHaveCount(0);
  await expect(dayBtn(page, 'next')).toBeEnabled();
  await page.goBack();
  await expect.poll(() => hashOf(page)).toBe('#/timeline');
  await expect(rowOf(page, 'Wet diaper')).toHaveCount(1);
});

test('F-11.26 tap a diaper row, edit Wet to Dirty, Save: back on the same timeline day with the change', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { id: ID_DIAPER, start: T - 10 * MIN, type: 'wet' });
  await goTo(page, '#/timeline/2027-01-15');
  await rowOf(page, 'Wet diaper').click();
  await expect.poll(() => hashOf(page)).toBe(`#/log/diaper/${ID_DIAPER}`);
  await btn(page, 'Dirty').click();
  await btn(page, 'Save').click();
  await expect(toast(page)).toContainText('Diaper updated');
  await expect.poll(() => hashOf(page)).toBe('#/timeline/2027-01-15');
  await expect(rowOf(page, /Dirty diaper/)).toHaveCount(1);
  await expect(rowOf(page, 'Wet diaper')).toHaveCount(0);
});

test('F-11.27 a damaged record is never hidden; its markup comment is literal text in a bdi; Delete removes the row; the toast has no Undo', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const markup = '<img src=x onerror="window.__pwned=1">';
  await seedRaw(page, ID_BAD, T - 20 * MIN, { details: null, comment: markup });
  await goTo(page, '#/timeline');
  const row = rowOf(page, DAMAGED);
  await expect(row).toHaveCount(1);
  await expect(row.locator('bdi', { hasText: markup })).toHaveCount(1);
  await expect(main(page).locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
  await row.click();
  await btn(page, 'Delete').click();
  await expect(toast(page)).toContainText('Entry deleted');
  await expect(undoBtn(page)).toHaveCount(0);
  await expect(rowOf(page, DAMAGED)).toHaveCount(0);
  const stored = await entryOf(page, ID_BAD);
  expect(stored.deleted).toBe(1);
  expect(stored.details).toBeNull(); // the damaged record is kept as it was, only flagged deleted (D-05)
  expect(await getAll(page, 'entries')).toHaveLength(1);
});

test('F-11.28 a damaged running sleep with a stale end offers Stop; after Stop the row is a normal sleep and the toast has no Undo', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  // running 1 but an end before the start: the only fault; end = now would be valid
  await seedRaw(page, ID_SLEEP, T - 2 * HOUR, {
    kind: 'sleep',
    details: { type: 'nap', rating: null, settleMinutes: null },
    running: 1,
    end: T - 3 * HOUR,
    endZone: NY,
  });
  await goTo(page, '#/timeline');
  await rowOf(page, DAMAGED).click();
  await btn(page, 'Stop').click();
  await expect(toast(page)).toContainText('Timer stopped');
  await expect(undoBtn(page)).toHaveCount(0);
  await expect(rowOf(page, DAMAGED)).toHaveCount(0);
  await expect(rowOf(page, 'Nap')).toHaveCount(1);
  const stored = await entryOf(page, ID_SLEEP);
  expect(stored.running).toBe(0);
  expect(stored.end).toBe(T);
});

test('F-07.17 Delete on the edit screen of a diaper, bottle, nap and solids: the row leaves the timeline, the toast says deleted with Undo, no confirm', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { id: ID_DIAPER, start: T - 10 * MIN });
  await seedBottle(page, { start: T - 40 * MIN });
  await seedSleep(page, { id: ID_SLEEP, start: T - 3 * HOUR, end: T - 2 * HOUR, type: 'nap' });
  await seedRaw(page, ID_SOLIDS, T - 70 * MIN, {
    kind: 'solids',
    details: { food: 'Banana', liking: null, reaction: 'none', amount: null, mixedWith: null },
  });
  await goTo(page, '#/timeline');
  await expect(rows(page)).toHaveCount(4);
  for (const [text, word] of [['Wet diaper', /Diaper deleted/], ['Bottle', /deleted/], ['Nap', /deleted/], ['Banana', /deleted/]] as const) {
    const before = await rows(page).count();
    await rowOf(page, text).click();
    await btn(page, 'Delete').click();
    await expect(page.getByText('Delete this running timer?')).toHaveCount(0); // finished entries delete at once
    await expect(toast(page)).toContainText(word);
    await expect(undoBtn(page)).toBeVisible();
    await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
    await expect(rows(page)).toHaveCount(before - 1);
  }
  expect((await allEntries(page)).filter((e) => e.deleted === 1)).toHaveLength(4);
  expect(await getAll(page, 'entries')).toHaveLength(4); // soft deletes only
});

test('F-07.18 Delete on a running sleep asks first; Cancel keeps it; confirm removes the card from Home and Undo brings it back', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 30 * MIN, type: 'night' });
  await goTo(page, `#/log/sleep/${ID_SLEEP}`);
  await btn(page, 'Delete').click();
  await expect(page.getByText('Delete this running timer?')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Delete this running timer?')).toHaveCount(0);
  expect((await entryOf(page, ID_SLEEP)).deleted).toBe(0);

  await btn(page, 'Delete').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click(); // the confirm button
  await expect(toast(page)).toContainText(/deleted/);
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).deleted).toBe(1);
  await goTo(page, '#/');
  await expect(timers(page).getByRole('button', { name: /^Stop/ })).toHaveCount(0);
  await goTo(page, '#/timeline');
  await expect(rowOf(page, 'Night sleep')).toHaveCount(0);

  // Undo in the toast of the delete (still shown): the toast is global, so go back to Home first and use it there.
  await expect(undoBtn(page)).toBeVisible();
  await undoBtn(page).click();
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).deleted).toBe(0);
  const back = await entryOf(page, ID_SLEEP);
  expect(back.running).toBe(1);
  expect(back.start).toBe(T - 30 * MIN);
  await goTo(page, '#/');
  await expect(timers(page).getByRole('button', { name: /^Stop/ })).toHaveCount(1);
});

test('N-09.21 the Undo button is in the toast of a logged diaper, the toast lasts 8 s (not 6), and tapping Undo hides it', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/log/diaper');
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  await expect(undoBtn(page)).toBeVisible();
  await context.clock.runFor(7000);
  await expect(undoBtn(page)).toBeVisible(); // past the 6 s of a plain toast
  await context.clock.runFor(1500);
  await expect(undoBtn(page)).toHaveCount(0); // gone by 8.5 s

  await goTo(page, '#/log/diaper');
  await btn(page, 'Dirty').click();
  await expect(undoBtn(page)).toBeVisible();
  await undoBtn(page).click();
  await expect(undoBtn(page)).toHaveCount(0); // hidden at once: no double tap
  await expect(toast(page)).toContainText('Undone.');
});

test('N-09.22 Undo restores the timeline after a create (quick diaper), an edit (Wet to Dirty) and a delete', async ({ page, context, baseURL }) => {
  await fixClock(context);
  // create
  await open(page, baseURL, '#/log/diaper');
  await btn(page, 'Wet').click();
  await expect(undoBtn(page)).toBeVisible();
  await undoBtn(page).click();
  await expect.poll(async () => (await allEntries(page)).filter((e) => e.deleted === 0).length).toBe(0);
  await goTo(page, '#/timeline');
  await expect(main(page)).toContainText('Nothing logged on this day.');

  // edit
  await seedDiaper(page, { id: ID_DIAPER, start: T - 10 * MIN, type: 'wet' });
  await goTo(page, `#/log/diaper/${ID_DIAPER}`);
  await btn(page, 'Dirty').click();
  await btn(page, 'Save').click();
  await expect(toast(page)).toContainText('Diaper updated');
  await undoBtn(page).click();
  await expect.poll(async () => (await entryOf(page, ID_DIAPER)).details.type).toBe('wet');
  await goTo(page, '#/timeline');
  await expect(rowOf(page, 'Wet diaper')).toHaveCount(1);

  // delete
  await rowOf(page, 'Wet diaper').click();
  await btn(page, 'Delete').click();
  await expect(rowOf(page, 'Wet diaper')).toHaveCount(0);
  await undoBtn(page).click();
  await expect(rowOf(page, 'Wet diaper')).toHaveCount(1);
  expect((await entryOf(page, ID_DIAPER)).deleted).toBe(0);
});

test('N-09.23 stop from the Home card, then Undo: the timer card is running again with the same start', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: ID_SLEEP, start: T - 30 * MIN, type: 'nap' });
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await timers(page).getByRole('button', { name: /^Stop/ }).click();
  await expect(toast(page)).toContainText(/stopped/);
  await expect(timers(page).getByRole('button', { name: /^Stop/ })).toHaveCount(0);
  await undoBtn(page).click();
  await expect(timers(page).getByRole('button', { name: /^Stop/ })).toHaveCount(1);
  const s = await entryOf(page, ID_SLEEP);
  expect(s.running).toBe(1);
  expect(s.end).toBeNull();
  expect(s.start).toBe(T - 30 * MIN);
});

test('N-09.24 two pages: edit in A, change the same entry in B, tap Undo in A: refused with the changed-since text and B keeps its change', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { id: ID_DIAPER, start: T - 10 * MIN, type: 'wet' });
  await goTo(page, `#/log/diaper/${ID_DIAPER}`);
  await btn(page, 'Dirty').click();
  await btn(page, 'Save').click();
  await expect(undoBtn(page)).toBeVisible();

  const other = await context.newPage();
  await open(other, baseURL);
  const seq = (await entryOf(other, ID_DIAPER)).localSeq;
  await patchRaw(other, ID_DIAPER, { comment: 'from page B', localSeq: seq + 1 });

  await undoBtn(page).click();
  await expect(toast(page)).toContainText('This entry was changed since, so Undo was not applied.');
  const s = await entryOf(page, ID_DIAPER);
  expect(s.comment).toBe('from page B');
  expect(s.details.type).toBe('dirty');
  await other.close();
});

test('F-09.8 entries from two named phones and one unnamed phone show Parent A, Parent B and Other phone', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const C = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  for (const [key, name] of [[A, 'Parent A'], [B, 'Parent B']] as const) {
    await putRaw(page, 'sharedSettings', { key: `parentName:${key}`, value: name, schemaVersion: SCHEMA_VERSION, updatedAt: T, rev: null, dirty: 1, localSeq: 1 });
  }
  await seedRaw(page, ID_DIAPER, T - 30 * MIN, { createdBy: A, details: { type: 'wet' } });
  await seedRaw(page, ID_D2, T - 20 * MIN, { createdBy: B, details: { type: 'dirty' } });
  await seedRaw(page, ID_BAD, T - 10 * MIN, { createdBy: C, details: { type: 'both' } });
  await goTo(page, '#/timeline');
  await expect(rowOf(page, 'Wet diaper')).toContainText('Parent A');
  await expect(rowOf(page, /Dirty diaper/)).toContainText('Parent B');
  await expect(rowOf(page, 'Wet + dirty diaper')).toContainText('Other phone');
  await expect(rowOf(page, 'Parent A').locator('bdi', { hasText: 'Parent A' })).toHaveCount(1); // a name is user text, in a bdi
});

test('F-09.9 Settings: set "This phone\'s name" and this phone rows show it; saving it empty goes back to "This phone"', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedDiaper(page, { id: ID_DIAPER, start: T - 10 * MIN });
  await goTo(page, '#/timeline');
  await expect(rowOf(page, 'Wet diaper')).toContainText('This phone');
  await goTo(page, '#/settings');
  const field = page.getByRole('textbox', { name: /this phone.s name/i });
  await field.fill('Parent A');
  await btn(page, 'Save').click();
  await goTo(page, '#/timeline');
  await expect(rowOf(page, 'Wet diaper')).toContainText('Parent A');
  await goTo(page, '#/settings');
  await field.fill('');
  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await btn(page, 'Save').click();
  await goTo(page, '#/timeline');
  await expect(rowOf(page, 'Wet diaper')).toContainText('This phone');
  expect((await getAll<{ key: string; value: unknown }>(page, 'sharedSettings')).find((s) => s.key.startsWith('parentName:'))?.value).toBeNull();
});

test.describe('D-11.14 home zone Eastern, phone in Chicago', () => {
  test.use({ timezoneId: 'America/Chicago' });
  test('D-11.14 an entry logged at 11:30 PM CST is on the next Eastern day, with its local time', async ({ page, context, baseURL }) => {
    // 2027-01-16T05:30Z = 11:30 PM CST on the 15th = 12:30 AM EST on the 16th
    await fixClock(context, Date.parse('2027-01-16T05:30:00Z'));
    await open(page, baseURL, '#/log/diaper');
    await btn(page, 'Wet').click();
    await expect(toast(page)).toContainText(/logged/);
    await goTo(page, '#/timeline/2027-01-16');
    const row = rowOf(page, 'Wet diaper');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('12:30 AM');
    await expect(row).toContainText('11:30 PM CST');
    await goTo(page, '#/timeline/2027-01-15');
    await expect(main(page)).toContainText('Nothing logged on this day.');
  });
});

test('F-11.40 two overlapping sleeps both show "Overlaps another sleep"; a separate sleep does not', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { id: '88888888-8888-4888-8888-000000000001', start: T - 6 * HOUR, end: T - 4 * HOUR, type: 'nap' });
  await seedSleep(page, { id: '88888888-8888-4888-8888-000000000002', start: T - 5 * HOUR, end: T - 3 * HOUR, type: 'nap' });
  await seedSleep(page, { id: '88888888-8888-4888-8888-000000000003', start: T - 2 * HOUR, end: T - HOUR, type: 'nap' });
  await goTo(page, '#/timeline');
  await expect(rows(page).filter({ hasText: /Nap|Sleep/ })).toHaveCount(3);
  await expect(main(page).getByText('Overlaps another sleep')).toHaveCount(2);
  await expect(rows(page).filter({ hasText: 'Overlaps another sleep' })).toHaveCount(2);
});
