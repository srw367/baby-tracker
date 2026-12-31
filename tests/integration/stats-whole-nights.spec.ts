// #312 piece A2: the Sleep tab with whole nights (S-01.44, S-01.45; S-01, S-20, N-02; design
// whole-nights-and-nap-warning.md 1.3, 3 and 6). The made-up week and its hand calculation are in stats-support.ts.
import { devices, expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { AVERAGE_7, WEEK, card, chart, est, openStats, perDay, rows, seeded, seen } from './stats-support';
import { fixClock, main, open, seedSleep, setNow } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const ABOUT = "Each bar is the night that ended that morning plus that day's naps.";
const TONIGHT = "Night sleep that started after noon today counts for tomorrow.";
const WED = WEEK[6]!;

/** A raw write is not seen by the page: this makes it read again. */
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const later = (page: Page) => perDay(page).getByRole('button', { name: 'Later day' }).click({ force: true }); // off on the last day
const cells = (page: Page, i: number) => rows(page).nth(i).locator('td');
const said = (page: Page, text: string) => perDay(page).getByText(text, { exact: true }).locator('visible=true');

test('S-01.44 S-20 the line under the average, the key, a chosen day and the table say the same', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  await expect(said(page, ABOUT)).toBeVisible();
  await expect(said(page, AVERAGE_7)).toBeVisible();
  await expect(perDay(page).getByRole('listitem')).toHaveText(['night before', 'naps', 'not in the average']);
  await later(page);
  await expect(seen(page, WED.day)).toBeVisible();
  await expect(said(page, WED.line)).toBeVisible();
  await perDay(page).getByText('Show as a table').click();
  await expect(perDay(page).locator('thead th')).toHaveText(['Day', 'Total', 'Night before', 'Naps']);
  await expect(cells(page, 6)).toHaveText(WED.cells);
  await expect(perDay(page).getByText(TONIGHT)).toHaveCount(0);
  await expect(card(page, 'Longest stretch').getByText(ABOUT)).toHaveCount(0);
});

test('S-01.44 S-01 after bedtime the bar of today stays and the note appears; after midnight the new bar is there', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  await later(page);
  await expect(said(page, WED.line)).toBeVisible();
  await perDay(page).getByText('Show as a table').click();

  await setNow(context, est('2026-12-30 19:05'));
  await seedSleep(page, { type: 'night', start: est('2026-12-30 19:00') });
  await comeBack(page);
  await expect(said(page, TONIGHT)).toBeVisible();
  await expect(said(page, WED.line)).toBeVisible();
  await expect(cells(page, 6)).toHaveText(WED.cells);
  await expect(card(page, 'Longest stretch').getByText(TONIGHT)).toHaveCount(0);

  await setNow(context, est('2026-12-31 00:30'));
  await comeBack(page);
  await expect(main(page).getByText('Dec 25 to 31 · Times in ET')).toBeVisible();
  await expect(rows(page).nth(6).locator('th')).toContainText('Thu, Dec 31');
  await expect(cells(page, 6)).toHaveText(['5 h 30 min', '5 h 30 min', '0 min']); // 7 PM to half past midnight
  await expect(cells(page, 5)).toHaveText(WED.cells); // yesterday did not change
  await expect(perDay(page).getByText(TONIGHT)).toHaveCount(0);
  await later(page);
  await expect(said(page, '5 h 30 min: night before 5 h 30 min, naps 0 min, so far')).toBeVisible();
});

/** The page does not scroll sideways, and no words of the card stick out of it or of their cell. */
const sticksOut = (page: Page) =>
  perDay(page).evaluate((section) => {
    const out: string[] = [];
    const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (over > 0) out.push(`page ${over} px too wide`);
    const box = section.getBoundingClientRect();
    const walk = document.createTreeWalker(section, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const parent = node.parentElement!;
      if (parent.closest('caption, svg, .sr-only, [aria-live]') || !node.textContent!.trim()) continue;
      const within = (parent.closest('th, td') ?? section).getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(node);
      for (const r of words.getClientRects()) {
        if (r.width === 0) continue;
        if (r.right > Math.min(within.right, box.right) + 0.5 || r.left < within.left - 0.5) out.push(`sticks out: ${node.textContent}`);
      }
    }
    return out;
  });

/** A week with every new word on it: a day without a night, and a night for tomorrow. Today is Wed 30, 7:05 PM. */
async function everyWord(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await fixClock(context, est('2026-12-30 19:05'));
  await open(page, baseURL);
  await seedSleep(page, { type: 'nap', start: est('2026-12-26 13:00'), end: est('2026-12-26 14:00') });
  await seedSleep(page, { id: '00000000-0000-4000-8000-000000000902', type: 'night', start: est('2026-12-28 20:00'), end: est('2026-12-29 06:00') });
  await seedSleep(page, { id: '00000000-0000-4000-8000-000000000903', type: 'night', start: est('2026-12-30 19:00') });
  await openStats(page, baseURL);
}

for (const font of ['20px', '24px']) {
  test(`S-01.45 N-02 at 320 px with ${font} text the new words fit`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await everyWord(page, context, baseURL);
    await page.evaluate((f) => (document.documentElement.style.fontSize = document.body.style.fontSize = f), font);
    await perDay(page).getByText('Show as a table').click();
    await expect(said(page, ABOUT)).toBeVisible();
    await expect(said(page, TONIGHT)).toBeVisible();
    await expect(perDay(page).locator('tbody td', { hasText: 'none logged' }).first()).toBeVisible();
    await expect(perDay(page).getByRole('listitem').first()).toHaveText('night before');
    // The chosen day is Tue 29; step back to Sat 26, the day without a night.
    const earlier = perDay(page).getByRole('button', { name: 'Earlier day' });
    for (let i = 0; i < 3; i++) await earlier.click();
    await expect(perDay(page).locator('.day-line')).toContainText('no night logged');
    expect(await sticksOut(page)).toEqual([]);
  });
}

test('S-01.45 N-02 a bar over 24 h fits its axis', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await fixClock(context, est('2026-12-30 12:00'));
  await open(page, baseURL);
  // Noon to noon, 24 h, and a nap of 4 h that afternoon: 28 h in the bar of the 29th.
  await seedSleep(page, { type: 'night', start: est('2026-12-28 12:00'), end: est('2026-12-29 12:00') });
  await seedSleep(page, { id: '00000000-0000-4000-8000-000000000902', type: 'nap', start: est('2026-12-29 13:00'), end: est('2026-12-29 17:00') });
  await openStats(page, baseURL);
  await perDay(page).getByText('Show as a table').click();
  await expect(cells(page, 5)).toHaveText(['28 h 0 min', '24 h 0 min', '4 h 0 min']);
  const drawn = await chart(page).evaluate((svg) => {
    const box = svg.getBoundingClientRect();
    const labels = [...svg.querySelectorAll('text')].map((t) => t.textContent!.trim()).filter((t) => /^\d+h$/.test(t));
    const marks = [...svg.querySelectorAll('path')].map((p) => p.getBoundingClientRect()).filter((r) => r.height > 0);
    return {
      top: Math.max(...labels.map((t) => parseInt(t, 10))),
      marks: marks.length,
      above: marks.filter((r) => r.top < box.top - 0.5).length,
      below: marks.filter((r) => r.bottom > box.bottom + 0.5).length,
    };
  });
  expect(drawn.top).toBeGreaterThanOrEqual(28);
  expect(drawn.marks).toBeGreaterThan(0);
  expect([drawn.above, drawn.below]).toEqual([0, 0]);
  await expect(main(page).getByRole('img', { name: /^Sleep per day/ })).toBeVisible();
});
