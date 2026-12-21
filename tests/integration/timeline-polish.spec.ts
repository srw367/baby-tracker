import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { HOUR, ID_SLEEP, MIN, btn, NY, T, boxOf, fixClock, getAll, goTo, main, open, putRaw, saveBtn, seedDiaper, seedSleep, seedSolids } from './support';

// #68 Timeline polish (docs/design/shell-layout-and-polish.md 5, 9; timeline.md 5.3, 5.9): newest first (F-11.45),
// opens at the top (F-11.46), the time on its own line (F-11.47), the cross-day range text (F-11.48).
// (The view-model order cases F-11.41 to F-11.44 are in tests/unit/ui/timeline-vm.test.ts.)
// WebKit, iPhone profile. Synthetic data only. Geometry is compared between rects, not against pixel text widths.
test.use({ ...devices['iPhone 13'], timezoneId: NY });

const DAY = 24 * HOUR;
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const rows = (page: Page) => main(page).locator('ul.timeline-list:not(.damaged-list) > li');
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const settleScroll = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const scrollEnd = async (page: Page) => {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await settleScroll(page);
};

test('F-11.45 a day with three entries lists the latest start first, on today and on a past day', async ({ page, context, baseURL }) => {
  await fixClock(context); // 10:00 PM on 15 Jan
  await open(page, baseURL);
  // today: wet 7 PM, both 8 PM, dirty 9 PM (hand-set); 14 Jan: the same wall times a day earlier
  await seedDiaper(page, { id: uid(1), start: T - 3 * HOUR, type: 'wet' });
  await seedDiaper(page, { id: uid(2), start: T - 2 * HOUR, type: 'both' });
  await seedDiaper(page, { id: uid(3), start: T - HOUR, type: 'dirty' });
  await seedDiaper(page, { id: uid(4), start: T - DAY - 3 * HOUR, type: 'wet' });
  await seedDiaper(page, { id: uid(5), start: T - DAY - 2 * HOUR, type: 'both' });
  await seedDiaper(page, { id: uid(6), start: T - DAY - HOUR, type: 'dirty' });
  for (const hash of ['#/timeline', '#/timeline/2027-01-14']) {
    await goTo(page, hash);
    await expect(rows(page)).toHaveCount(3);
    await expect(rows(page).nth(0)).toContainText('9:00 PM');
    await expect(rows(page).nth(0)).toContainText(/dirty/i);
    await expect(rows(page).nth(1)).toContainText('8:00 PM');
    await expect(rows(page).nth(2)).toContainText('7:00 PM');
    await expect(rows(page).nth(2)).toContainText(/wet/i);
  }
});

test.describe('F-11.46 the Timeline opens at the top', () => {
  test.use({ viewport: { width: 375, height: 520 } });

  async function seed(page: Page) {
    for (let i = 0; i < 25; i++) await seedDiaper(page, { id: uid(100 + i), start: T - (i + 1) * 5 * MIN }); // today, 9:55 PM down to 7:55 PM
    for (let i = 0; i < 3; i++) await seedDiaper(page, { id: uid(200 + i), start: T - DAY - (i + 1) * HOUR }); // 14 Jan
  }
  async function expectAtTop(page: Page, where: string) {
    await expect.poll(() => scrollY(page), { message: `${where}: scrollY` }).toBe(0);
    await expect(rows(page).first()).toBeVisible();
    const r = await boxOf(rows(page).first(), 'first row');
    const nb = await boxOf(nav(page), 'nav');
    expect(r.y, `${where}: first row top`).toBeGreaterThanOrEqual(0);
    expect(r.y + r.height, `${where}: first row bottom above the nav`).toBeLessThanOrEqual(nb.y + 0.5);
  }

  test('F-11.46 from a scrolled Home, tapping Timeline in the nav shows the first row at scrollY 0', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seed(page);
    await goTo(page, '#/');
    await scrollEnd(page);
    expect(await scrollY(page), 'Home was scrolled').toBeGreaterThan(0);
    await nav(page).getByRole('link', { name: 'Timeline', exact: true }).click();
    await expectAtTop(page, 'Home to Timeline');
  });

  test('F-11.46 from a scrolled Timeline, the previous-day and next-day arrows land at the top', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seed(page);
    await goTo(page, '#/timeline');
    await expect(rows(page)).toHaveCount(25);
    await scrollEnd(page);
    expect(await scrollY(page), 'Timeline was scrolled').toBeGreaterThan(0);
    await page.getByRole('button', { name: /previous day/i }).evaluate((el) => (el as HTMLElement).click()); // a tap on the arrow, wherever the page is
    await expect(rows(page)).toHaveCount(3);
    await expectAtTop(page, 'previous day');
    await scrollEnd(page);
    await page.getByRole('button', { name: /next day/i }).evaluate((el) => (el as HTMLElement).click());
    await expect(rows(page)).toHaveCount(25);
    await expectAtTop(page, 'next day');
  });

  test('F-11.46 after an edit Save the Timeline opens at the top, not at the edited row', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seed(page);
    await goTo(page, '#/timeline');
    await expect(rows(page)).toHaveCount(25);
    await scrollEnd(page);
    await rows(page).last().click();
    await expect(page).toHaveURL(/#\/log\/diaper\//);
    await btn(page, 'Dirty').click(); // a real change, as in F-11.26
    await saveBtn(page).click();
    await expect(page).toHaveURL(/#\/timeline(\/[\d-]+)?$/);
    await expect(rows(page)).toHaveCount(25);
    await expectAtTop(page, 'after Save');
  });

  test('F-11.46 a repaint from the minute tick does not scroll a Timeline the parent has scrolled', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seed(page);
    await goTo(page, '#/timeline');
    await expect(rows(page)).toHaveCount(25);
    await scrollEnd(page);
    const before = await scrollY(page);
    await page.clock.fastForward(61_000);
    await page.waitForTimeout(100);
    expect(await scrollY(page)).toBe(before);
  });
});

const ID_BAD = '99999999-9999-4999-8999-999999999993';
async function seedDamaged(page: Page, start: number) {
  const deviceId = (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((x) => x.key === 'deviceId')!.value;
  await putRaw(page, 'entries', {
    id: ID_BAD,
    kind: 'diaper',
    schemaVersion: SCHEMA_VERSION,
    createdBy: deviceId,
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
    details: null,
    dirty: 1,
    localSeq: 1,
  });
}

test.describe('F-11.47 the time or range is on its own line above the title', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('F-11.47 every row kind: time above the title, same left edge, the main column spans the row; a 6 h range is on one line', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: uid(1), start: T - 8 * HOUR, end: T - 2 * HOUR, type: 'night', rating: 4, settle: 10, comment: 'a longer comment so the row has a fourth line' }); // 2:00 PM to 8:00 PM, 6 h
    await seedSleep(page, { id: ID_SLEEP, start: T - 30 * MIN, type: 'nap' }); // running
    await seedDiaper(page, { id: uid(2), start: T - 3 * HOUR });
    await seedSolids(page, { id: uid(3), start: T - 4 * HOUR, food: 'Banana' });
    await seedDamaged(page, T - 5 * HOUR);
    await goTo(page, '#/timeline');
    const all = main(page).locator('li.timeline-row');
    await expect(all).toHaveCount(5);
    for (let i = 0; i < 5; i++) {
      const li = all.nth(i);
      const label = `row ${i}: ${(await li.innerText()).replace(/\s+/g, ' ').slice(0, 40)}`;
      const time = li.locator('.row-time');
      const title = li.locator('.row-title');
      const tb = await boxOf(time, `${label} time`);
      const hb = await boxOf(title, `${label} title`);
      expect(tb.y + tb.height, `${label}: time bottom <= title top`).toBeLessThanOrEqual(hb.y + 0.5);
      expect(Math.abs(tb.x - hb.x), `${label}: same left edge`).toBeLessThanOrEqual(0.5);
      const bb = await boxOf(li.locator('.row-btn'), `${label} button`);
      const mb = await boxOf(li.locator('.row-main'), `${label} main`);
      expect(mb.width, `${label}: main column spans the button less its padding`).toBeGreaterThanOrEqual(bb.width - 32 - 0.5);
      // one line: all client rects of the text share one top
      const lines = await time.evaluate((el) => {
        const r = document.createRange();
        r.selectNodeContents(el);
        return new Set(Array.from(r.getClientRects()).map((c) => Math.round(c.top))).size;
      });
      if ((await time.innerText()).includes('–')) expect(lines, `${label}: the range is on one line`).toBe(1);
    }
  });
});

test('F-11.48 a sleep from Dec 10 7:44 PM to Dec 11 1:46 AM viewed on Dec 11 reads "Dec 10 7:44 PM – 1:46 AM"', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  // 7:44 PM EST on 10 Dec 2026 = 2026-12-11T00:44Z; 1:46 AM EST on 11 Dec = 06:46Z (EST is UTC-5, hand-calculated)
  await seedSleep(page, { start: Date.parse('2026-12-11T00:44:00Z'), end: Date.parse('2026-12-11T06:46:00Z'), type: 'night' });
  await goTo(page, '#/timeline/2026-12-11');
  await expect(main(page).locator('li.timeline-row')).toHaveCount(1);
  await expect(main(page).locator('.row-time')).toHaveText('Dec 10 7:44 PM – 1:46 AM');
  // and on the 10th the end carries the date instead
  await goTo(page, '#/timeline/2026-12-10');
  await expect(main(page).locator('.row-time')).toHaveText(/^7:44 PM – Dec 11 1:46 AM$/);
});
