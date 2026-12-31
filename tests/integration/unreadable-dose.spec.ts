// #294: Home says so when a medicine record of the last 24 hours can't be read and may be a later dose than the one on the
// tile. Records are damaged with a raw write (`details: null`), as in phase-1b-temperature.spec.ts. Synthetic data only.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { stored } from '../fixtures/export-builders';
import { medicine, product, PRODUCT_LABEL, temperature } from '../fixtures/phase-1b';
import { HOUR, MIN, T, btn, fixClock, getAll, main, open, patchRaw, putRaw } from './support';

test.use({ timezoneId: 'America/New_York' });

const LINE = "A medicine entry can't be read. A later dose may be missing.";
const DAY = 24 * HOUR;
const COMMENT = 'Made-up comment';
type Rec = Record<string, unknown>;

const line = (page: Page) => main(page).getByText(LINE, { exact: true });
const shownLine = (page: Page) => line(page).filter({ visible: true });
const lastMedicine = (page: Page) => main(page).getByText('Last medicine', { exact: true });
const dose = (start: number, over: Rec = {}) => medicine(711, {}, { start, ...over });
const damaged = (start: number, over: Rec = {}) => medicine(713, {}, { start, details: null, comment: COMMENT, ...over });

async function home(page: Page, context: BrowserContext, baseURL: string | undefined, ...records: Rec[]) {
  await fixClock(context);
  await open(page, baseURL);
  await putRaw(page, 'sharedSettings', stored(product()));
  for (const rec of records) await putRaw(page, 'entries', stored(rec));
  await page.reload();
}

/** The line is read with the care tiles: after them and before the night card, in the reading order and on the screen. */
async function expectWithTiles(page: Page) {
  await expect(line(page)).toBeVisible();
  const placed = await line(page).evaluate((el) => {
    const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) && !a.contains(b);
    const top = el.getBoundingClientRect().top;
    const above = [...document.querySelectorAll('main section[aria-label="Right now"], main section[aria-label="Recent care"] .tile')]
      .filter((e) => (e as HTMLElement).offsetParent !== null);
    const night = document.querySelector('main .night-card')!;
    return {
      hidden: el.closest('[aria-hidden="true"]') !== null,
      afterTiles: above.every((e) => before(e, el) && e.getBoundingClientRect().bottom <= top + 0.5),
      beforeNight: before(el, night) && el.getBoundingClientRect().bottom <= night.getBoundingClientRect().top + 0.5,
    };
  });
  expect(placed).toEqual({ hidden: false, afterTiles: true, beforeNight: true });
}

test('S-18 F-20 #294 an unreadable dose 1 h ago: Home keeps the 5 h dose on the tile and says a later one may be missing', async ({ page, context, baseURL }) => {
  await home(page, context, baseURL, dose(T - 5 * HOUR), damaged(T - HOUR));
  await expect(lastMedicine(page)).toBeVisible();
  await expect(main(page).getByText(/5 h 0 min ago/)).toBeVisible();
  await expectWithTiles(page);
  await expect(main(page).getByText(COMMENT)).toHaveCount(0);
  const row = (await getAll(page, 'entries')).find((r) => r.id === damaged(T).id);
  expect(row).toEqual(stored(damaged(T - HOUR)));
});

test('S-18 F-20 #294 with no dose to show, the line stands alone where the care tiles are', async ({ page, context, baseURL }) => {
  await home(page, context, baseURL, damaged(T - HOUR));
  await expectWithTiles(page);
  await expect(lastMedicine(page).filter({ visible: true })).toHaveCount(0);
  await expect(main(page).getByText(PRODUCT_LABEL)).toHaveCount(0);
  await expect(main(page).getByText(COMMENT)).toHaveCount(0);
});

const QUIET: [string, Rec[]][] = [
  ['readable doses only', []],
  ['an unreadable dose older than the one shown', [damaged(T - 6 * HOUR)]],
  ['a deleted unreadable dose', [damaged(T - HOUR, { deleted: 1 })]],
  ['an unreadable dose ahead of the clock', [damaged(T + HOUR)]],
  ['an unreadable dose 24 h old', [damaged(T - DAY)]],
  ['an unreadable temperature', [temperature(712, {}, { start: T - HOUR, details: null })]],
];
for (const [name, records] of QUIET) {
  test(`S-18 F-20 #294 no line with ${name}`, async ({ page, context, baseURL }) => {
    await home(page, context, baseURL, dose(T - 5 * HOUR), ...records);
    await expect(lastMedicine(page)).toBeVisible(); // Home has read its data
    await expect(shownLine(page)).toHaveCount(0);
  });
}

test('S-18 F-20 #294 no line on a Home with no entries', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await expect(main(page).getByText('No night sleep logged')).toBeVisible(); // unseen until the data is read
  await expect(btn(page, 'Meds')).toBeVisible();
  await expect(shownLine(page)).toHaveCount(0);
});

test('S-18 F-20 #294 the line goes when the unreadable record is deleted', async ({ page, context, baseURL }) => {
  await home(page, context, baseURL, dose(T - 5 * HOUR), damaged(T - HOUR));
  await expect(line(page)).toBeVisible();
  await patchRaw(page, damaged(T).id as string, { deleted: 1 });
  await page.reload();
  await expect(lastMedicine(page)).toBeVisible();
  await expect(shownLine(page)).toHaveCount(0);
});

test('S-18 F-20 #294 the line goes when the record can be read, and the tile then shows that dose', async ({ page, context, baseURL }) => {
  await home(page, context, baseURL, dose(T - 5 * HOUR), damaged(T - HOUR));
  await expect(line(page)).toBeVisible();
  await patchRaw(page, damaged(T).id as string, { details: dose(T).details });
  await page.reload();
  await expect(main(page).getByText(/1 h 0 min ago/)).toBeVisible();
  await expect(shownLine(page)).toHaveCount(0);
});

test('S-18 F-20 #294 the line goes on its own at 24 elapsed hours, on the night the clocks spring forward', async ({ page, context, baseURL }) => {
  // 04:30 EDT on 14 Mar 2027. The record was at 03:30 EST the day before, 24 elapsed hours less 200 ms.
  const now = Date.UTC(2027, 2, 14, 8, 30);
  await context.clock.install({ time: now - MIN }); // Dexie's first live query finishes before time is frozen
  await open(page, baseURL);
  await putRaw(page, 'entries', stored(damaged(now - DAY + 200)));
  await page.reload();
  await expect(line(page)).toBeVisible();
  await context.clock.pauseAt(now);
  await context.clock.runFor(199);
  await expect(line(page)).toBeVisible();
  await context.clock.runFor(1);
  await expect(shownLine(page)).toHaveCount(0);
});
