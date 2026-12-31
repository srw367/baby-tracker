import { expect, test, devices } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { CHI, NY, sd, z } from '../fixtures/feed-sides';
import type { BreastSegment } from '../../src/domain/types';
import { ID_STOPPED_FEED, entryOf, expectTime, fixClock, goTo, group, main, open, openComment, patchRaw, saveBtn, seedBreast, segsOf, setTime, toast } from './support';

// #318 (F-03, F-07): a stopped breast feed whose sides all end where they start has no length logged.
// iPhone, WebKit, fixed clock, made-up feeds. 9:00 PM EST on 14 Jan 2027 = 2027-01-15T02:00Z; NOW is 10:00 AM on 15 Jan.
test.use({ ...devices['iPhone 13'], timezoneId: NY });

const NOW = Date.parse('2027-01-15T15:00:00Z');
const ID = ID_STOPPED_FEED;
const at = (iso: string) => Date.parse(iso);
const empty = (side: 'left' | 'right', t: number, zone = NY): BreastSegment => sd(side, t, t, zone, zone);

async function seed(page: Page, sides: BreastSegment[]) {
  const first = sides[0]!;
  const last = sides[sides.length - 1]!;
  await seedBreast(page, { id: ID, start: first.start, end: last.end });
  await patchRaw(page, ID, { startZone: first.startZone, endZone: last.endZone }, { segments: sides });
}
async function start(page: Page, context: BrowserContext, baseURL: string | undefined, sides: BreastSegment[]) {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seed(page, sides);
  await goTo(page, `#/log/feed/${ID}`);
  await expect(page.getByText('Edit feed')).toBeVisible();
}
const record = (page: Page) => entryOf(page, ID);
/** The pause lets a control that has moved under the last tap accept the next (ADR 0050). */
async function tapSave(page: Page) {
  await page.waitForTimeout(400);
  await saveBtn(page).click();
}
/** Save makes one write: these sides, with the entry times mirroring them. */
async function saveGives(page: Page, sides: BreastSegment[]) {
  const seq = (await record(page)).localSeq;
  await tapSave(page);
  await expect(toast(page)).toContainText('Feed updated');
  const e = await record(page);
  expect(segsOf(e)).toEqual(sides);
  const first = sides[0]!;
  const last = sides[sides.length - 1]!;
  expect(e).toMatchObject({ start: first.start, startZone: first.startZone, end: last.end, endZone: last.endZone, localSeq: seq + 1 });
}
async function setDay(page: Page, day: string) {
  const g = group(page, 'Start');
  await g.getByRole('button', { name: 'Other day…', exact: true }).click();
  await g.locator('input[type="date"]').fill(day);
}

test('F-07 F-03 the edit form says that no length is logged, never 0:00', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('left', z('02:00')), empty('right', z('02:00'))]);
  await expect(main(page).getByText('Left and right, no length logged')).toBeVisible();
  await expect(main(page)).not.toContainText('0:00');
});

for (const [name, local, to] of [
  ['a later', '2027-01-14T21:30', z('02:30')],
  ['an earlier', '2027-01-14T20:30', z('01:30')],
] as const) {
  test(`F-07 ${name} start moves the whole feed: End follows, every side moves, still no length`, async ({ page, context, baseURL }) => {
    await start(page, context, baseURL, [empty('left', z('02:00')), empty('right', z('02:00'))]);
    await setTime(page, 'Start', local);
    await expectTime(page, 'End', local);
    await expect(main(page).getByText('Left and right, no length logged')).toBeVisible();
    await saveGives(page, [empty('left', to), empty('right', to)]);
  });
}

test('F-07 changing only the day moves the whole feed, one side', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('right', z('02:00'))]);
  await setDay(page, '2027-01-13');
  await expectTime(page, 'End', '2027-01-13T21:00');
  await saveGives(page, [empty('right', at('2027-01-14T02:00:00Z'))]);
});

test('F-07 D-10 the day changed across the autumn clock change, in the entry\'s own zone: 9 PM stays 9 PM, both ends', async ({ page, context, baseURL }) => {
  // 2 Nov 2026 9:00 PM CST = 2026-11-03T03:00Z; 31 Oct 9:00 PM CDT = 2026-11-01T02:00Z.
  await start(page, context, baseURL, [empty('left', at('2026-11-03T03:00:00Z'), CHI)]);
  await setDay(page, '2026-10-31');
  await saveGives(page, [empty('left', at('2026-11-01T02:00:00Z'), CHI)]);
});

// Holds before the feature.
test('F-07 Save with nothing changed writes nothing', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('left', z('02:00')), empty('right', z('02:00'))]);
  const before = await record(page);
  await tapSave(page);
  await expect(page).not.toHaveURL(new RegExp(`#/log/feed/${ID}$`));
  expect(await record(page)).toEqual(before);
});

// Holds before the feature.
test('F-07 F-08 a comment alone gives the feed no length', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('left', z('02:00'))]);
  await openComment(page);
  await main(page).getByRole('textbox', { name: /comment/i }).fill('made-up note');
  await saveGives(page, [empty('left', z('02:00'))]);
});

// Holds before the feature.
test('F-07 an entered end stores a length, and a later change of Start keeps that end', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('left', z('02:00'))]);
  await setTime(page, 'End', '2027-01-14T21:15');
  await setTime(page, 'Start', '2027-01-14T20:50');
  await saveGives(page, [sd('left', z('01:50'), z('02:15'))]);
});

test('F-07 the feed moved and then given an end: the length runs from the new start', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('left', z('02:00')), empty('right', z('02:00'))]);
  await setTime(page, 'Start', '2027-01-14T21:30');
  await setTime(page, 'End', '2027-01-14T21:40');
  await saveGives(page, [empty('left', z('02:30')), sd('right', z('02:30'), z('02:40'))]);
});

test('F-07 F-15 the Timeline row of a feed with no length logged says so', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seed(page, [empty('left', z('02:00')), empty('right', z('02:00'))]);
  await goTo(page, '#/timeline/2027-01-14');
  await expect(main(page).locator('li', { hasText: 'Breast' })).toContainText('Breast, left and right, no length logged');
  await expect(main(page)).not.toContainText('L 0m');
});

test('F-07 an End entered before the Start is kept while the rest of the feed moves', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('left', z('02:00')), empty('right', z('02:00'))]);
  await setTime(page, 'End', '2027-01-14T21:40');
  await setTime(page, 'Start', '2027-01-14T21:30');
  await saveGives(page, [empty('left', z('02:30')), sd('right', z('02:30'), z('02:40'))]);
});

test('F-07 an End typed back to the old time after moving Start is a length', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('left', z('02:00'))]);
  await setTime(page, 'Start', '2027-01-14T20:30');
  await setTime(page, 'End', '2027-01-14T21:00');
  await saveGives(page, [sd('left', z('01:30'), z('02:00'))]);
});

test('F-07 Start set to Now moves the whole feed and it still has no length', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('left', z('02:00')), empty('right', z('02:00'))]);
  await group(page, 'Start').getByRole('button', { name: /^Now/ }).click();
  await expect(group(page, 'End').getByRole('button', { name: /^Now/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(main(page).getByText('Left and right, no length logged')).toBeVisible();
  await saveGives(page, [empty('left', NOW), empty('right', NOW)]);
});

test('S-13 Home shows 1 min of breast time for a feed under a minute (#320)', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seedBreast(page, { id: ID, start: NOW - 5_000, end: NOW - 2_000 });
  await goTo(page, '#/');
  await expect(page.locator('[data-feed="breast"]')).toHaveText(/^Breast11 min$/);
});

test('F-07 "Edit sides" names no end while no length is logged, and names the one that is entered', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL, [empty('left', z('02:00')), empty('right', z('02:00'))]);
  await main(page).getByRole('button', { name: 'Edit sides' }).click();
  await expect(main(page).getByRole('button', { name: 'Add switch' })).toBeVisible();
  await expect(main(page)).not.toContainText('ends ');
  await setTime(page, 'End', '2027-01-14T21:15');
  await expect(main(page)).toContainText('ends 9:15 PM');
});
