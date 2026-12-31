import { test, expect, devices, type Page } from '@playwright/test';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import { btn, expectNewToast, fixClock, goTo, group, HOUR, main, MIN, ofKind, open, saveBtn, seedBottle, seedBreast, seedDiaper, seedSleep, seedSolids, setNow, stopBtn, T, toast, aimedTap } from './support';

// #10 / #23 / #65 Home: right now (F-05), last night and today's totals (S-13, ADR 0030), home-zone day (D-11).
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
//
// SELECTOR ASSUMPTIONS (accessible queries only; adapt with the PM if needed):
//  - Home has <section aria-label="Right now"> (role region) with three tiles whose text holds "Awake", "Last feed",
//    "Last diaper" and a value: "<h> h <m> min ago" / "<m> min ago", "None yet" when empty; while a sleep runs the Awake
//    tile reads "Asleep" and the elapsed time. The old "Time since last" section is gone.
//  - The night card shows "<h> h <m> m asleep" (e.g. "8 h 20 m asleep"), "woke N×", "longest <h> h <m> m", a bar with
//    role=img whose aria-label lists the times, and "No night sleep logged" when empty.
//  - Text "Naps today · N"; "Feeds · N" (breast + bottle + solids) with the bottle volume as "<n> oz";
//    "Diapers · N" with the pills "Wet N" and "Dirty N".
//  - A nap is started by Home > Sleep > Nap and stopped with the /^Stop/ button; a bottle is logged on #/log/feed/bottle
//    with "Amount (oz)", a milk button and Save; a diaper by Home > Diaper > Wet.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const ready = (page: Page) => expect(page.locator('#app[data-state="ready"]')).toBeVisible();
const now = (page: Page) => page.getByRole('region', { name: 'Right now' });

test('F-05.7 fixture: bottle 65 min ago, diaper 10 min ago, sleep ended 30 min ago show in the Right now tiles', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBottle(page, { start: T - 65 * MIN });
  await seedDiaper(page, { start: T - 10 * MIN });
  await seedSleep(page, { start: T - 3 * HOUR, end: T - 30 * MIN, type: 'nap' });
  await page.reload();
  await ready(page);
  await expect(page.getByText('Time since last')).toHaveCount(0);
  await expect(now(page).getByText('Awake')).toBeVisible();
  await expect(now(page).getByText('Last feed')).toBeVisible();
  await expect(now(page).getByText('Last diaper')).toBeVisible();
  await expect(now(page)).toContainText(/1 h\s*5 min/);
  await expect(now(page)).toContainText(/10 min/);
  await expect(now(page)).toContainText(/30 min/);
});

test('F-05.8 nothing logged: all three tiles say None yet and the night card says No night sleep logged; a running sleep makes Awake read Asleep', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await expect(now(page).getByText(/none yet/i)).toHaveCount(3);
  await expect(page.getByText('No night sleep logged')).toBeVisible();
  await seedSleep(page, { start: T - HOUR }); // running night
  await page.reload();
  await ready(page);
  await expect(now(page).getByText('Asleep')).toBeVisible();
  await expect(now(page).getByText('Awake')).toHaveCount(0);
});

test('S-13.7 logging a diaper, a bottle and a nap updates the cards at once, without a reload, and they match the stored day', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await expect(page.getByText('Diapers · 0')).toBeVisible();
  await expect(page.getByText('Feeds · 0')).toBeVisible();
  await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true)); // lost on a reload

  await btn(page, 'Diaper').click();
  await page.clock.runFor(BURST_WAIT_MS); // Home is longer than the screen: the next tap can land where this one was, and at once that is a double tap (ADR 0050).
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText(/logged/);
  await goTo(page, '#/');
  await expect(page.getByText('Diapers · 1')).toBeVisible();

  await goTo(page, '#/log/feed/bottle');
  await page.getByRole('textbox', { name: /amount/i }).fill('4');
  await btn(page, 'Formula').click();
  await expectNewToast(page, () => saveBtn(page).click(), /logged/);
  await goTo(page, '#/');
  await expect(page.getByText('Feeds · 1')).toBeVisible();
  await expect(page.getByText('4 oz')).toBeVisible();

  await btn(page, 'Sleep').click();
  await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
  await btn(page, 'Nap').click();
  await setNow(context, T + 30 * MIN);
  await stopBtn(page).click();
  await goTo(page, '#/');
  await expect(page.getByText('Naps today · 1')).toBeVisible();
  await expect(page.getByText(/30 min/).first()).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload)).toBe(true);
});

test('S-13.8 a second bottle adds to the card while Home stays open: 4 oz + 3 oz = 7 oz; the diaper card does not change', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBottle(page, { start: T - 2 * HOUR, oz: 4 });
  await seedDiaper(page, { start: T - 10 * MIN, type: 'both' });
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(page.getByText('4 oz')).toBeVisible();
  await expect(page.getByText('Diapers · 1')).toBeVisible();
  await goTo(page, '#/log/feed/bottle');
  await page.getByRole('textbox', { name: /amount/i }).fill('3');
  await btn(page, 'Formula').click();
  await expectNewToast(page, () => saveBtn(page).click(), /logged/); // committed, or leaving asks to discard
  await goTo(page, '#/');
  await expect(page.getByText('7 oz')).toBeVisible();
  await expect(page.getByText('Feeds · 2')).toBeVisible();
  await expect(page.getByText('Diapers · 1')).toBeVisible();
});

// Fixture (EST, UTC-5), now = 2027-01-15T20:00Z = 15:00 EST. Last night window = [14 Jan 16:00, 15 Jan 12:00) = [21:00Z, 17:00Z).
//   night sleeps 01:00-04:00Z (3 h), 06:00-09:30Z (3 h 30), 10:30-12:20Z (1 h 50) = 8 h 20 m, woke 2x, longest 3 h 30, first 8:00 PM.
//   naps today 17:30-18:30Z (1 h) and 19:00-19:30Z (30 min) = 2 naps; Awake = since 19:30Z = 30 min.
//   feeds: bottle 18:55Z (4 oz), breast 16:00Z, solids 17:00Z = 3; last feed 65 min ago. diapers: wet, dirty, both = 3, Wet 2, Dirty 2.
const NOW15 = Date.parse('2027-01-15T20:00:00Z');
const z = (iso: string) => Date.parse(`2027-01-15T${iso}:00Z`);
async function seedDay(page: Page) {
  const id = (n: number) => `0000000${n}-0000-4000-8000-000000000000`;
  await seedSleep(page, { id: id(1), start: z('01:00'), end: z('04:00'), type: 'night' });
  await seedSleep(page, { id: id(2), start: z('06:00'), end: z('09:30'), type: 'night' });
  await seedSleep(page, { id: id(3), start: z('10:30'), end: z('12:20'), type: 'night' });
  await seedSleep(page, { id: id(4), start: z('17:30'), end: z('18:30'), type: 'nap' });
  await seedSleep(page, { id: id(5), start: z('19:00'), end: z('19:30'), type: 'nap' });
  await seedBottle(page, { id: id(6), start: z('18:55'), oz: 4 });
  await seedBreast(page, { id: id(7), start: z('16:00'), end: z('16:10') });
  await seedSolids(page, { id: id(8), start: z('17:00') });
  await seedDiaper(page, { id: id(9), start: z('19:50'), type: 'wet' });
  await seedDiaper(page, { id: '0000000a-0000-4000-8000-000000000000', start: z('15:00'), type: 'dirty' });
  await seedDiaper(page, { id: '0000000b-0000-4000-8000-000000000000', start: z('14:00'), type: 'both' });
}

test('S-13.12 Home shows right-now tiles, last night with wake-ups and bar, naps, feeds with solids, diapers with wet and dirty', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW15);
  await open(page, baseURL);
  await seedDay(page);
  await page.reload();
  await ready(page);
  await expect(now(page)).toContainText(/30 min/); // Awake
  await expect(now(page)).toContainText(/1 h\s*5 min/); // Last feed
  await expect(now(page)).toContainText(/10 min/); // Last diaper
  await expect(page.getByText(/Last night/)).toBeVisible();
  await expect(page.getByText('8 h 20 m asleep')).toBeVisible();
  await expect(page.getByText('woke 2×')).toBeVisible();
  await expect(page.getByText(/longest 3 h 30 m/)).toBeVisible();
  await expect(page.getByRole('img', { name: /8:00/ })).toBeVisible();
  await expect(page.getByText('Naps today · 2')).toBeVisible();
  await expect(page.getByText('Feeds · 3')).toBeVisible();
  await expect(page.getByText('4 oz')).toBeVisible();
  await expect(page.getByText('Diapers · 3')).toBeVisible();
  await expect(page.getByText('Wet 2')).toBeVisible();
  await expect(page.getByText('Dirty 2')).toBeVisible();
  for (const [name, sel] of [['Last night', '.night-bar'], ['Feeds', '.tiles3'], ['Diapers', '.pills']] as [string, string][]) {
    const card = page.locator('section.stats-card').filter({ has: page.locator(sel) }).first();
    const head = (await card.locator('.card-title').boundingBox())!;
    const body = (await card.locator(sel).boundingBox())!;
    const box = (await card.boundingBox())!;
    expect(head.y + head.height, name + ' heading above content').toBeLessThanOrEqual(body.y + 0.5);
    if (sel === '.night-bar') expect(body.width).toBeGreaterThanOrEqual(box.width * 0.8);
  }
});

test('S-13.55 last night includes a night sleep from 4:30 PM yesterday (#285)', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW15);
  await open(page, baseURL);
  // 14 Jan 16:30-20:00 EST (21:30Z-01:00Z) and 15 Jan 01:00-04:00 EST: 6 h 30 m, woke once.
  await seedSleep(page, { id: '00000001-0000-4000-8000-000000000000', start: Date.parse('2027-01-14T21:30:00Z'), end: z('01:00'), type: 'night' });
  await seedSleep(page, { id: '00000002-0000-4000-8000-000000000000', start: z('06:00'), end: z('09:00'), type: 'night' });
  await page.reload();
  await ready(page);
  await expect(page.getByText('6 h 30 m asleep')).toBeVisible();
  await expect(page.getByText('woke 1×')).toBeVisible();
  await expect(page.getByRole('img', { name: /4:30 PM/ })).toBeVisible();
});

test('S-13.30 N-02 each Feeds box has two lines, name with its bold count then the detail, read in that order, at 390 px and at 320 px with room to spare; with larger text nothing overflows', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  for (let i = 0; i < 12; i++) await seedBreast(page, { id: `00000000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`, start: T - (i + 2) * MIN, end: T - (i + 1) * MIN });
  await seedBottle(page, { start: T - HOUR });
  await seedSolids(page, { start: T - HOUR });
  for (const [width, font] of [[390, ''], [320, ''], [320, '20px']] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.reload();
    await ready(page);
    await page.evaluate((f) => (document.body.style.fontSize = f), font);
    for (const [key, text] of [['breast', /^Breast12\d+ min$/], ['bottle', /^Bottle14 oz$/], ['solids', /^Solids1\d{1,2}:\d\d [AP]M$/]] as const) {
      const box = page.locator(`[data-feed="${key}"]`);
      await expect(box).toHaveText(text); // DOM order: name, count, detail
      const [name, count, detail] = await box.locator(':scope > span').all();
      if (!font) { // with larger text a box may wrap
        const [n, c, d] = [(await name!.boundingBox())!, (await count!.boundingBox())!, (await detail!.boundingBox())!];
        expect(c.x, `${key} count beside name ${width}`).toBeGreaterThan(n.x + n.width);
        expect(c.y).toBeLessThan(n.y + n.height);
        expect(d.y, `${key} detail below ${width}`).toBeGreaterThanOrEqual(c.y + c.height - 1);
        // Room to spare: both lines still fit with text 8% wider (Linux fonts are wider than some).
        const spare = await box.evaluate((el) => {
          const css = getComputedStyle(el);
          const room = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
          const [a, b, sub] = Array.from(el.children, (child) => {
            const range = document.createRange();
            range.selectNodeContents(child);
            return { width: range.getBoundingClientRect().width, lines: range.getClientRects().length };
          });
          return { first: room - (a!.width + b!.width) * 1.08 - parseFloat(css.columnGap), second: room - sub!.width * 1.08, lines: sub!.lines };
        });
        expect(spare.first, `${key} first line ${width}`).toBeGreaterThanOrEqual(0);
        expect(spare.second, `${key} detail ${width}`).toBeGreaterThanOrEqual(0);
        expect(spare.lines).toBe(1);
      }
      expect(Number(await count!.evaluate((e) => getComputedStyle(e).fontWeight))).toBeGreaterThanOrEqual(600);
      expect(await box.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});

test.describe('N-02.9 dark mode', () => {
  test('N-02.9 in dark mode a Right now tile background is rgb(18, 27, 37)', async ({ page, context, baseURL }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await fixClock(context, NOW15);
    await open(page, baseURL);
    await ready(page);
    const bg = await now(page).getByText('Awake').evaluate((el) => {
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor;
        if (c !== 'rgba(0, 0, 0, 0)' && c !== 'transparent') return c;
      }
      return '';
    });
    expect(bg).toBe('rgb(18, 27, 37)');
  });
});

test.describe('D-11.6 / #23 the phone is in Tokyo, the home zone is Eastern', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });
  // Now = 2027-01-16T04:30Z = 23:30 EST on 15 Jan = 13:30 JST on 16 Jan. The Eastern day is [01-15T05:00Z, 01-16T05:00Z).
  test('D-11.6 at 23:30 Eastern, today counts the Eastern day: a diaper at 01:00Z on the 16th counts, one at 04:00Z on the 15th (Eastern 14th) does not', async ({ page, context, baseURL }) => {
    const now = Date.parse('2027-01-16T04:30:00Z');
    await fixClock(context, now);
    await open(page, baseURL);
    await seedDiaper(page, { id: '44444444-4444-4444-8444-444444444441', start: Date.parse('2027-01-16T01:00:00Z') });
    await seedDiaper(page, { id: '44444444-4444-4444-8444-444444444442', start: Date.parse('2027-01-15T04:00:00Z') });
    await seedBottle(page, { start: Date.parse('2027-01-15T06:00:00Z'), oz: 5 }); // 01:00 EST on the 15th: in today
    await page.reload();
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    await expect(page.getByText('Diapers · 1')).toBeVisible();
    await expect(page.getByText('5 oz')).toBeVisible();
    // The Tokyo day would be [01-15T15:00Z, ...): it would show 0 diapers and 0 oz.
  });
});

// #274 / ADR 0079: now = 15:00 EST (NOW15). Naps 1:00-2:00 and 1:30-2:30 PM = 18:00-19:00Z and 18:30-19:30Z: 90 min, one nap.
test('S-13.46 two overlapping naps show as one nap with its merged time on Home', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW15);
  await open(page, baseURL);
  await seedSleep(page, { id: '00000001-0000-4000-8000-000000000000', start: z('18:00'), end: z('19:00'), type: 'nap' });
  await seedSleep(page, { id: '00000002-0000-4000-8000-000000000000', start: z('18:30'), end: z('19:30'), type: 'nap' });
  await page.reload();
  await ready(page);
  await expect(page.locator('.naps-row')).toContainText('Naps today · 1');
  await expect(page.locator('.naps-row')).toContainText(/1 h\s*30 min/);
});

// ADR 0085: bottle at 8 PM, now 10 PM (T). Solids are logged through the form, then deleted in the Timeline; offline throughout.
test('F-05.21 solids logged after a bottle reset Last feed on Home; deleting them brings the bottle time back', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await seedBottle(page, { start: T - 2 * HOUR });
  await page.reload();
  await ready(page);
  const lastFeedTile = page.locator('[data-now="feed"]');
  await expect(lastFeedTile).toContainText(/2 h\s*0 min ago/);
  await context.setOffline(true);

  await goTo(page, '#/log/solids');
  await main(page).getByRole('textbox', { name: /food/i }).fill('Pear');
  await group(page, /like/i).getByRole('button', { name: '4', exact: true }).click();
  await group(page, /eat/i).getByRole('button', { name: '3', exact: true }).click();
  await expectNewToast(page, () => aimedTap(saveBtn(page)), /logged/);
  await goTo(page, '#/');
  await expect(lastFeedTile).toHaveText(/Last feed\s*0 min ago/);

  await goTo(page, '#/timeline');
  await main(page).locator('li').filter({ hasText: 'Pear' }).click();
  await btn(page, 'Delete').click();
  await expect.poll(async () => (await ofKind(page, 'solids')).length).toBe(0);
  await goTo(page, '#/');
  await expect(lastFeedTile).toContainText(/2 h\s*0 min ago/);
});
