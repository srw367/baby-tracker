// #288 piece 3b: the Stats screen with the Sleep tab (S-01.12, S-01.14; design stats-and-charts.md 3, 5 and 6;
// wireframes charts/2-sleep-*.png). The made-up week and its hand calculation are in stats-support.ts.
import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { AVERAGE_7, NOW, WEEK, card, chart, est, navLink, openStats, perDay, rangeButton, rows, seeded, seen, solidNights } from './stats-support';
import { btn, controlled, fixClock, goTo, main, open, seedSleep } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

/** The line of the chosen day is a paragraph; 'nothing logged' is also in the legend and the table. */
const line = (page: Page, i: number) => expect(perDay(page).getByRole('paragraph').filter({ hasText: new RegExp(`^${WEEK[i]!.line}$`) })).toBeVisible();

test('S-01.12 Stats is the third item in the bar and opens Sleep with 7 days', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await open(page, baseURL);
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav.getByRole('link')).toHaveText(['Home', 'Timeline', 'Stats', 'Settings']);
  await navLink(page, 'Stats').click();
  await expect(main(page).getByRole('heading', { name: 'Stats', exact: true })).toBeVisible();
  await expect(navLink(page, 'Stats')).toHaveAttribute('aria-current', 'page');
  await expect(rangeButton(page, 7)).toHaveAttribute('aria-pressed', 'true');
  await expect(rangeButton(page, 30)).toHaveAttribute('aria-pressed', 'false');
  await expect(main(page).getByText('Dec 24 to 30 · Times in ET')).toBeVisible();
  await expect(chart(page)).toBeVisible();
  await expect(chart(page, 'Longest stretch')).toBeVisible();
});

test('S-01.12 no tab leads to a screen that is not built', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  const unbuilt = /^(Overview|Feeds|Diapers|Health|Outings)$/;
  for (const role of ['button', 'link', 'tab'] as const) await expect(main(page).getByRole(role, { name: unbuilt })).toHaveCount(0);
});

for (const hash of ['#/stats/sleep', '#/stats/nope', '#/stats/sleep/8', '#/stats/nope/30']) {
  test(`S-01.11 ${hash} shows Sleep with 7 days`, async ({ page, context, baseURL }) => {
    await seeded(page, context, baseURL);
    await openStats(page, baseURL, hash);
    await expect(rangeButton(page, 7)).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page)).toHaveCount(7);
  });
}

test('S-01.12 7 days: average, bars, legend, what is left out, and the longest stretch', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  await expect(perDay(page).getByText(AVERAGE_7, { exact: true })).toBeVisible();
  await expect(chart(page)).toHaveAttribute('aria-label', new RegExp(AVERAGE_7));
  expect(await solidNights(page)).toBe(5);
  await expect(perDay(page).getByRole('listitem')).toHaveText(['night', 'nap', 'not in the average', 'nothing logged']);
  await expect(perDay(page).getByText('Not in the average: today.', { exact: true })).toBeVisible();
  await expect(card(page, 'Longest stretch').getByText('Average 9 h 24 min · 5 full days', { exact: true })).toBeVisible();
});

test('S-01.12 the chosen day starts at yesterday; ‹ and › step through the days and stop at both ends', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  const earlier = perDay(page).getByRole('button', { name: 'Earlier day' });
  const later = perDay(page).getByRole('button', { name: 'Later day' });
  await expect(seen(page, 'Tue, Dec 29')).toBeVisible();
  await line(page, 5);

  await later.click();
  await expect(seen(page, 'Wed, Dec 30')).toBeVisible();
  await line(page, 6);
  await expect(later).toHaveAttribute('aria-disabled', 'true');
  await later.click({ force: true });
  await expect(seen(page, 'Wed, Dec 30')).toBeVisible();

  for (let i = 5; i >= 0; i--) {
    await earlier.click();
    await expect(seen(page, WEEK[i]!.day)).toBeVisible();
    await line(page, i);
  }
  await expect(earlier).toHaveAttribute('aria-disabled', 'true');
  await earlier.click({ force: true });
  await expect(seen(page, 'Thu, Dec 24')).toBeVisible();
});

test('S-01.12 a tap in the chart chooses the day, and Open day shows that day in the Timeline', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  for (const [label, i] of [['Thu', 0], ['Mon', 4]] as const) {
    // Above the day's label, in the middle of its column.
    const at = (await chart(page).locator('text', { hasText: new RegExp(`^${label}$`) }).boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y - 40);
    await expect(seen(page, WEEK[i]!.day)).toBeVisible();
    await line(page, i);
  }
  await perDay(page).getByRole('button', { name: 'Open day', exact: true }).click();
  await expect(page).toHaveURL(/#\/timeline\/2026-12-28$/);
  await expect(btn(page, 'Previous day')).toBeVisible();
  await expect(main(page).locator('li').filter({ hasText: /Nap/ })).toHaveCount(1);
});

test('S-01.12 the table says what the bars show, day by day', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  await perDay(page).getByText('Show as a table').click();
  await expect(rows(page)).toHaveCount(7);
  for (const [i, d] of WEEK.entries()) {
    await expect(rows(page).nth(i)).toBeVisible();
    await expect(rows(page).nth(i).locator('th')).toContainText(d.day);
    await expect(rows(page).nth(i).locator('td')).toHaveText(d.cells);
  }
  await expect(rows(page).nth(6).locator('th')).toContainText('so far');
  await card(page, 'Longest stretch').getByText('Show as a table').click();
  for (const [i, d] of WEEK.entries()) {
    await expect(rows(page, 'Longest stretch').nth(i).locator('td')).toHaveText([d.longest]);
  }
});

test('S-01.12 30 days: the range, the average, the bars, the days left out and 30 table rows', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  await rangeButton(page, 30).click();
  await expect(rangeButton(page, 30)).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/#\/stats\/sleep\/30$/);
  await expect(main(page).getByText('Dec 1 to 30 · Times in ET')).toBeVisible();
  await expect(perDay(page).getByText('Average 12 h 43 min · 6 full days', { exact: true })).toBeVisible();
  await expect(card(page, 'Longest stretch').getByText('Average 8 h 50 min · 6 full days', { exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(30);
  await expect(rows(page, 'Longest stretch')).toHaveCount(30);
  expect(await solidNights(page)).toBe(6);
  await expect(perDay(page).getByText('Not in the average: today, the first day, 1 partly logged day.', { exact: true })).toBeVisible();
  await rangeButton(page, 7).click();
  await expect(rows(page)).toHaveCount(7);
  await expect(perDay(page).getByText(AVERAGE_7, { exact: true })).toBeVisible();
});

test.describe('the phone in another zone', () => {
  test.use({ timezoneId: 'Asia/Tokyo' }); // there it is already Thu 31 December

  test('S-01.12 D-11 the days are the home zone days, and the screen says so', async ({ page, context, baseURL }) => {
    await seeded(page, context, baseURL);
    await openStats(page, baseURL);
    await expect(main(page).getByText('Dec 24 to 30 · Times in ET')).toBeVisible();
    await expect(seen(page, 'Tue, Dec 29')).toBeVisible();
    await line(page, 5);
    await expect(perDay(page).getByText(AVERAGE_7, { exact: true })).toBeVisible();
  });
});

test('S-01.12 D-10 on the spring forward night today counts 5 hours from midnight to 6 AM', async ({ page, context, baseURL }) => {
  // Sat 13 March 2027 20:00 EST to Sun 14 March 06:00 EDT; the clocks skip 2 to 3 AM.
  await fixClock(context, Date.parse('2027-03-14T12:00:00-04:00'));
  await open(page, baseURL);
  await seedSleep(page, { type: 'night', start: est('2027-03-13 20:00'), end: Date.parse('2027-03-14T06:00:00-04:00') });
  await openStats(page, baseURL);
  await expect(main(page).getByText('Mar 8 to 14 · Times in ET')).toBeVisible();
  await perDay(page).getByRole('button', { name: 'Later day' }).click();
  await expect(perDay(page).getByText('5 h 0 min: night 5 h 0 min, nap 0 min, so far', { exact: true })).toBeVisible();
});

test('S-01.12 an empty log: both charts say that nothing is logged and draw no average', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await openStats(page, baseURL);
  await expect(main(page).getByText('Dec 24 to 30 · Times in ET')).toBeVisible();
  for (const title of ['Sleep per day', 'Longest stretch'] as const) {
    await expect(card(page, title).getByText('No full day yet', { exact: true })).toBeVisible();
    await expect(card(page, title).getByText(/^Average /)).toHaveCount(0);
    await expect(rows(page, title)).toHaveCount(7);
  }
  await expect(perDay(page).getByText('nothing logged', { exact: true }).locator('visible=true').first()).toBeVisible();
  await rangeButton(page, 30).click();
  await expect(rows(page)).toHaveCount(30);
});

test('S-01.12 a failed read shows words and Try again, not a blank or half drawn screen', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await open(page, baseURL);
  await page.evaluate(() => {
    const proto = IDBIndex.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const restore: (() => void)[] = [];
    for (const name of ['get', 'getKey', 'getAll', 'getAllKeys', 'openCursor', 'openKeyCursor', 'count']) {
      const real = proto[name]!;
      proto[name] = function (this: IDBIndex, ...args: unknown[]) {
        if (this.name === 'start') throw new DOMException('test', 'DataError');
        return real.apply(this, args);
      };
      restore.push(() => (proto[name] = real));
    }
    (window as unknown as { mend: () => void }).mend = () => restore.forEach((r) => r());
  });
  await goTo(page, '#/stats');
  await expect(main(page).getByText("Stats couldn't be loaded")).toBeVisible();
  await expect(main(page).getByRole('img')).toHaveCount(0);
  await expect(navLink(page, 'Home')).toBeVisible();
  await page.evaluate(() => (window as unknown as { mend: () => void }).mend());
  await btn(page, 'Try again').click();
  await expect(chart(page)).toBeVisible();
  await expect(perDay(page).getByText(AVERAGE_7, { exact: true })).toBeVisible();
});

test('S-01.12 Stats works offline', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await controlled(page);
  await context.setOffline(true);
  await openStats(page, baseURL);
  await expect(perDay(page).getByText(AVERAGE_7, { exact: true })).toBeVisible();
  await rangeButton(page, 30).click();
  await expect(rows(page)).toHaveCount(30);
});

/** Nothing wider than the screen, and every control at least 48 px each way. */
async function fits(page: Page, width: number, where: string) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, `side scrolling, ${where}`).toBeLessThanOrEqual(0);
  const controls = page.locator('main button, main a, main summary, nav a').locator('visible=true');
  expect(await controls.count(), where).toBeGreaterThanOrEqual(10);
  for (const el of await controls.all()) {
    const box = (await el.boundingBox())!;
    const name = `${where}: ${(await el.getAttribute('aria-label')) ?? (await el.textContent())}`;
    expect(box.height, name).toBeGreaterThanOrEqual(47.5);
    expect(box.width, name).toBeGreaterThanOrEqual(47.5);
    expect(box.x + box.width, name).toBeLessThanOrEqual(width + 0.5);
  }
}

for (const width of [320, 375, 412]) {
  for (const font of ['', '20px']) {
    test(`S-01.14 N-02 at ${width} px${font ? ' with large text' : ''}: no side scrolling and targets of at least 48 px`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: 700 });
      await seeded(page, context, baseURL);
      await openStats(page, baseURL);
      await page.evaluate((f) => (document.documentElement.style.fontSize = document.body.style.fontSize = f), font);
      for (const days of [7, 30] as const) {
        await rangeButton(page, days).click();
        await expect(rows(page)).toHaveCount(days);
        await fits(page, width, `${days} days`);
        for (const title of ['Sleep per day', 'Longest stretch'] as const) {
          const summary = card(page, title).getByText('Show as a table');
          await summary.click();
          await expect(rows(page, title).first()).toBeVisible();
          await fits(page, width, `${days} days, ${title} table`);
          await summary.click();
        }
      }
    });
  }
}
