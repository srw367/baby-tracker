// #158, "Outside today" on Home (S-13, D-10, D-11; design outings-and-growth.md 6 and 9.4). Written before the code.
// The arithmetic is in tests/unit/domain/time-outside.test.ts; here is what only the screen can show. Synthetic data only.
//
// Names the implementer must match (design 6 gives the words):
//  - Home: a region named "Outside today", the last card: after the Catch up button (PM, so that the quick buttons
//    stay where they are without it). One line: the text
//    "Outside today" and then the value alone, "None yet" or "<h> h <m> min" / "<m> min".
// No value is asserted for a whole number of hours or for under one minute: the design gives no wording for them.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { eid, stored, type Rec } from '../fixtures/export-builders';
import { fOuting } from '../fixtures/growth-outing';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { btn, fixClock, goTo, HOUR, MIN, open, putRaw, setNow, setTime, stopBtn, T, timers } from './support';

test.use({ timezoneId: 'America/New_York' }); // T = 2027-01-16T03:00Z = 10:00 PM EST on 15 Jan

const at = (iso: string): number => Date.parse(iso);
const card = (page: Page) => page.getByRole('region', { name: 'Outside today' });
const shows = (page: Page, value: string) => expect(card(page)).toHaveText(new RegExp(`^\\s*Outside today\\s*${value}\\s*$`));
const ready = (page: Page) => expect(page.locator('#app[data-state="ready"]')).toBeVisible();
const walk = (n: number, start: number, end: number, over: Rec = {}): Rec => stored(fOuting(n, 'walk', { start, end, ...over }));

async function start(page: Page, context: BrowserContext, baseURL: string | undefined, now = T) {
  await fixClock(context, now);
  await open(page, baseURL);
}
async function seed(page: Page, ...records: Rec[]) {
  for (const r of records) await putRaw(page, 'entries', r);
  await page.reload();
  await ready(page);
}
const outingScreen = async (page: Page, id: string) => {
  await goTo(page, `#/log/outing/${id}`);
  await expect(btn(page, 'Save')).toBeVisible();
};

test('S-13.23 without outings the card says None yet, on one line, after the Catch up button', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await shows(page, 'None yet');
  const label = (await card(page).getByText('Outside today', { exact: true }).boundingBox())!;
  const value = (await card(page).getByText('None yet', { exact: true }).boundingBox())!;
  expect(Math.abs(label.y + label.height / 2 - (value.y + value.height / 2))).toBeLessThanOrEqual(6);
  const catchUp = (await btn(page, 'Catch up').boundingBox())!;
  const outside = (await card(page).boundingBox())!;
  expect(outside.y).toBeGreaterThanOrEqual(catchUp.y + catchUp.height - 0.5);
});

test('S-13.23 the card is always there: the quick buttons sit in the same place with None yet and with a time', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await shows(page, 'None yet');
  const button = page.getByRole('region', { name: 'Quick log' }).getByRole('button', { name: 'Outing', exact: true });
  const before = { card: (await card(page).boundingBox())!, button: (await button.boundingBox())! };
  await seed(page, walk(1, T - 3 * HOUR, T - 100 * MIN)); // 80 min
  await shows(page, '1 h 20 min');
  expect((await card(page).boundingBox())!.height).toBeCloseTo(before.card.height, 0);
  expect((await button.boundingBox())!.y).toBeCloseTo(before.button.y, 0);
});

/** Where every quick button lies in the page, scrolled or not. */
const spots = (page: Page) =>
  page.locator('.quick [data-log-kind]').evaluateAll((all) =>
    all.map((el) => {
      const r = el.getBoundingClientRect();
      return [el.getAttribute('data-log-kind'), r.x, r.y + window.scrollY, r.width, r.height];
    }),
  );
/** The spots with the card on the page, then with it taken out: equal when the card moves no button. */
async function cardMovesNothing(page: Page) {
  await expect(card(page)).toBeVisible();
  const withCard = await spots(page);
  expect(withCard).toHaveLength(8);
  const box = page.locator('.outside-card'); // hidden, it has no role to be found by
  await box.evaluate((el) => ((el as HTMLElement).style.display = 'none'));
  expect(await spots(page)).toEqual(withCard);
  await box.evaluate((el) => ((el as HTMLElement).style.display = ''));
}

for (const [width, height] of [[320, 568], [375, 667], [390, 664], [390, 844]] as const) {
  test(`S-13.24 N-01.36 the card moves no quick button, with and without outings and a running timer (${width}x${height})`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height });
    await start(page, context, baseURL);
    await shows(page, 'None yet');
    await cardMovesNothing(page);
    const empty = await spots(page);

    await seed(page, walk(1, T - 3 * HOUR, T - 100 * MIN));
    await shows(page, '1 h 20 min');
    await cardMovesNothing(page);
    expect(await spots(page)).toEqual(empty);

    await seed(page, stored({ ...fOuting(2, 'walk'), start: T - 10 * MIN, end: null, endZone: null, running: 1 }));
    await expect(timers(page)).toContainText('Walk');
    await cardMovesNothing(page);
  });
}

for (const [width, height] of [[390, 664], [390, 844]] as const) {
  test(`N-01.37 N-03.11 Sleep is wholly on screen above the nav when Home opens (${width}x${height})`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width, height });
    await start(page, context, baseURL);
    await shows(page, 'None yet');
    const sleep = (await page.getByRole('region', { name: 'Quick log' }).getByRole('button', { name: 'Sleep', exact: true }).boundingBox())!;
    const nav = (await page.locator('.nav').boundingBox())!;
    expect(sleep.y + sleep.height).toBeLessThanOrEqual(nav.y + 0.5);
  });
}

test('S-13.23 overlapping outings count once; a deleted one and a damaged one are left out', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  // 7:00-8:00 PM and 7:30-8:20 PM make 7:00-8:20 = 80 min. The other two would add 40 and 30 min.
  await seed(
    page,
    walk(1, T - 3 * HOUR, T - 2 * HOUR),
    walk(2, T - 150 * MIN, T - 100 * MIN, { details: { type: 'outing' } }),
    walk(3, T - 90 * MIN, T - 50 * MIN, { deleted: 1 }),
    walk(4, T - 40 * MIN, T - 10 * MIN, { details: { type: 'run' } }),
  );
  await shows(page, '1 h 20 min');
});

test('S-13.23 F-04 starting, each minute and stopping update the card without a reload, offline', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await shows(page, 'None yet');
  await context.setOffline(true);
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));

  await goTo(page, '#/log/outing');
  await page.getByRole('group', { name: 'Time' }).getByRole('button', { name: /^[-−]15 min/ }).click();
  await page.clock.runFor(BURST_WAIT_MS);
  await setNow(context, T);
  await btn(page, 'Walk / hike').click();
  await expect(stopBtn(page)).toBeVisible();
  await goTo(page, '#/');
  await shows(page, '15 min');

  await setNow(context, T + MIN);
  await shows(page, '16 min');
  await setNow(context, T + 2 * MIN);
  await shows(page, '17 min');

  await page.clock.runFor(BURST_WAIT_MS);
  await setNow(context, T + 5 * MIN); // 15 + 5 = 20 min
  await timers(page).getByRole('button', { name: /^Stop/ }).click();
  await expect(timers(page).getByRole('button', { name: /^Stop/ })).toHaveCount(0);
  await shows(page, '20 min');
  await setNow(context, T + 30 * MIN);
  await expect(page.getByRole('region', { name: 'Right now' })).toBeVisible();
  await shows(page, '20 min'); // stopped: it no longer grows
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
});

test('S-13.23 F-07 editing the end of an outing and deleting it update the card', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await seed(page, walk(1, T - 2 * HOUR, T - 75 * MIN)); // 8:00-8:45 PM
  await shows(page, '45 min');

  await outingScreen(page, eid(1));
  await setTime(page, 'End', '2027-01-15T21:20'); // 8:00-9:20 PM = 80 min
  await page.clock.runFor(BURST_WAIT_MS);
  await btn(page, 'Save').click();
  await expect(page.getByRole('status')).toBeVisible();
  await goTo(page, '#/');
  await shows(page, '1 h 20 min');

  await outingScreen(page, eid(1));
  await page.clock.runFor(BURST_WAIT_MS);
  await btn(page, 'Delete').click();
  await expect(page.getByRole('status')).toContainText(/deleted/i);
  await goTo(page, '#/');
  await shows(page, 'None yet');
});

test('S-13.23 D-11 at home midnight, with Home open, only the new day\'s part of a running walk is shown', async ({ page, context, baseURL }) => {
  const before = at('2027-01-16T04:50:00Z'); // 11:50 PM EST on 15 Jan
  await start(page, context, baseURL, before);
  await seed(page, stored({ ...fOuting(1, 'walk'), start: at('2027-01-16T04:30:00Z'), end: null, endZone: null, running: 1 }));
  await shows(page, '20 min');
  await setNow(context, at('2027-01-16T05:10:00Z')); // 12:10 AM on 16 Jan
  await shows(page, '10 min');
});

test('S-13.23 D-11 at home midnight, with Home open, yesterday\'s outing is gone: None yet', async ({ page, context, baseURL }) => {
  const before = at('2027-01-16T04:50:00Z');
  await start(page, context, baseURL, before);
  await seed(page, walk(1, at('2027-01-16T04:00:00Z'), at('2027-01-16T04:30:00Z')));
  await shows(page, '30 min');
  await setNow(context, at('2027-01-16T05:10:00Z'));
  await shows(page, 'None yet');
});

test.describe('S-13.23 D-11 the phone is in Tokyo, the home zone is Eastern', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });
  test('S-13.23 D-11 the card adds up the Eastern day, not the phone day', async ({ page, context, baseURL }) => {
    // Now = 16 Jan 04:30Z = 11:30 PM EST on the 15th. The Tokyo day would begin at 15T15:00Z and miss the first walk.
    await start(page, context, baseURL, at('2027-01-16T04:30:00Z'));
    await seed(
      page,
      walk(1, at('2027-01-15T06:00:00Z'), at('2027-01-15T06:20:00Z')), // 1:00 AM EST on the 15th: 20 min
      walk(2, at('2027-01-16T01:00:00Z'), at('2027-01-16T01:45:00Z')), // 8:00 PM EST: 45 min
      walk(3, at('2027-01-15T04:00:00Z'), at('2027-01-15T04:30:00Z')), // 11 PM EST on the 14th: not today
    );
    await shows(page, '1 h 5 min');
  });
});
