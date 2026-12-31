// #288 piece 3b: the Stats screen with the Sleep tab (S-01.12, S-01.14; design stats-and-charts.md 3, 5 and 6;
// wireframes charts/2-sleep-*.png). The made-up week and its hand calculation are in stats-support.ts.
import { devices, expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { AVERAGE_7, NOW, WEEK, card, chart, est, navLink, openStats, perDay, rangeButton, rows, seeded, seen, solidNights } from './stats-support';
import { btn, controlled, fixClock, goTo, main, open, seedSleep } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

/** The line of the chosen day is a paragraph; 'nothing logged' is also in the legend and the table. */
const line = (page: Page, i: number) =>
  // \s: a duration on this line has non-breaking spaces, and a pattern does not take them for spaces by itself.
  expect(perDay(page).getByRole('paragraph').filter({ hasText: new RegExp(`^${WEEK[i]!.line.replaceAll(' ', '\\s')}$`) })).toBeVisible();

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
  const unbuilt = /^(Overview|Health|Outings)$/; // Feeds and Diapers are built (#290)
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
  expect(await solidNights(page)).toBe(4);
  await expect(perDay(page).getByRole('listitem')).toHaveText(['night before', 'naps', 'not in the average']); // no empty bar
  await expect(perDay(page).getByText('Not in the average: today, 2 partly logged days.', { exact: true })).toBeVisible();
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
  await expect(perDay(page).getByText('Average 13 h 5 min · 4 full days', { exact: true })).toBeVisible();
  await expect(card(page, 'Longest stretch').getByText('Average 8 h 50 min · 6 full days', { exact: true })).toBeVisible();
  await expect(rows(page)).toHaveCount(30);
  await expect(rows(page, 'Longest stretch')).toHaveCount(30);
  expect(await solidNights(page)).toBe(4);
  await expect(perDay(page).getByText('Not in the average: today, the first day, 4 partly logged days.', { exact: true })).toBeVisible();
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

test('S-01.12 D-10 on the spring forward night today counts the whole night of 9 hours', async ({ page, context, baseURL }) => {
  // Sat 13 March 2027 20:00 EST to Sun 14 March 06:00 EDT; the clocks skip 2 to 3 AM.
  await fixClock(context, Date.parse('2027-03-14T12:00:00-04:00'));
  await open(page, baseURL);
  await seedSleep(page, { type: 'night', start: est('2027-03-13 20:00'), end: Date.parse('2027-03-14T06:00:00-04:00') });
  await openStats(page, baseURL);
  await expect(main(page).getByText('Mar 8 to 14 · Times in ET')).toBeVisible();
  await perDay(page).getByRole('button', { name: 'Later day' }).click();
  await expect(perDay(page).getByText('9 h 0 min: night before 9 h 0 min, naps 0 min, so far', { exact: true })).toBeVisible();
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
  await expect(perDay(page).getByText('no sleep counted', { exact: true }).locator('visible=true').first()).toBeVisible();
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

test('S-01.12 an entry that cannot be read is left out, and the screen says so', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await seedSleep(page, { type: 'nap', start: est('2026-12-29 17:00'), end: est('2026-12-29 17:30'), rating: 9 }); // 1 to 5
  await openStats(page, baseURL);
  await expect(perDay(page).getByText("1 entry can't be read and is left out.", { exact: true })).toBeVisible();
  await expect(perDay(page).getByText(AVERAGE_7, { exact: true })).toBeVisible();
});

const spoken = (page: Page) => perDay(page).locator('[aria-live="polite"]');

test('S-01.13 N-02 the chosen day is announced when the parent changes it, and not before', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  await expect(spoken(page)).toHaveCount(1);
  expect(await spoken(page).textContent()).toBe('');
  await perDay(page).getByRole('button', { name: 'Earlier day' }).click();
  expect(await spoken(page).textContent()).toBe(`Mon, Dec 28: ${WEEK[4]!.line}`);
});

test('S-01.14 the durations of the chosen day line do not break; the spoken text and the table keep plain spaces', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  const dayLine = perDay(page).locator('.day-line');
  const NB = '\u00a0';
  expect(await dayLine.textContent()).toBe(
    `13${NB}h${NB}20${NB}min: night before 10${NB}h${NB}0${NB}min, naps 3${NB}h${NB}20${NB}min`,
  );
  await perDay(page).getByRole('button', { name: 'Later day' }).click();
  expect(await spoken(page).textContent()).toBe(`Wed, Dec 30: ${WEEK[6]!.line}`);
  expect(await rows(page).nth(5).locator('td').first().textContent()).toBe('13 h 20 min');
  expect(await card(page, 'Longest stretch').locator('tbody td').first().textContent()).toBe('10 h 0 min');
});

test('S-01.13 N-02 the longest stretch names its dashed box when it shows one, and has no legend otherwise', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  const legend = card(page, 'Longest stretch').getByRole('list');
  await expect(legend.getByRole('listitem')).toHaveText(['nothing logged, or no sleep ended']);
  await expect(legend.locator('.swatch.gap')).toHaveCount(1);
  await seedSleep(page, { type: 'nap', start: est('2026-12-26 13:00'), end: est('2026-12-26 14:00') }); // the one empty day
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // read again: a raw write is not seen
  await expect(legend).toBeHidden();
});

test('S-01.13 30 days: each run of days without a bar is one dashed box, in both charts', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL, '#/stats/sleep/30');
  // Sleep per day has bars on Dec 1, 10, 11 and 24 to 30: the gaps are 2 to 9 and 12 to 23.
  await expect(chart(page).locator('rect.gap')).toHaveCount(2);
  // No sleep ended on the 23rd: here the gaps are 2 to 9, 11 to 23 and 26.
  await expect(chart(page, 'Longest stretch').locator('rect.gap')).toHaveCount(3);
  await expect(rows(page)).toHaveCount(30);
});

/** What sticks out: the page, the table beyond the card's padding, or words beyond their cell. */
const overflows = (page: Page, title: 'Sleep per day' | 'Longest stretch') =>
  card(page, title).evaluate((section) => {
    const out: string[] = [];
    const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    if (over > 0) out.push(`page ${over} px too wide`);
    const style = getComputedStyle(section);
    const box = section.getBoundingClientRect();
    const right = box.right - parseFloat(style.borderRightWidth) - parseFloat(style.paddingRight);
    const table = section.querySelector('table')!.getBoundingClientRect();
    if (table.right > right + 0.5) out.push(`table ${(table.right - right).toFixed(1)} px past the padding`);
    for (const cell of section.querySelectorAll('th, td:not(:empty)')) {
      if (cell.closest('caption')) continue;
      const edge = cell.getBoundingClientRect();
      const words = document.createRange();
      words.selectNodeContents(cell);
      for (const r of words.getClientRects()) {
        if (r.right > edge.right + 0.5 || r.left < edge.left - 0.5) out.push(`cut: ${cell.textContent}`);
      }
    }
    return out;
  });

for (const font of ['20px', '24px']) {
  test(`S-01.14 N-02 at 320 px with ${font} text and the tables open: nothing sticks out`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await seeded(page, context, baseURL);
    await openStats(page, baseURL);
    await page.evaluate((f) => (document.documentElement.style.fontSize = document.body.style.fontSize = f), font);
    for (const days of [7, 30] as const) {
      await rangeButton(page, days).click();
      await expect(rows(page)).toHaveCount(days);
      for (const title of ['Sleep per day', 'Longest stretch'] as const) {
        const summary = card(page, title).getByText('Show as a table');
        await summary.click();
        await expect(rows(page, title).first()).toBeVisible();
        expect(await overflows(page, title), `${days} days, ${title}`).toEqual([]);
        await summary.click();
      }
    }
  });
}

/** Stats opened from Home while reading the range fails; `window.mend()` lets it work again. */
async function failedStats(page: Page, context: BrowserContext, baseURL: string | undefined) {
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
  await expect(main(page).getByRole('alert')).toBeVisible();
}
const mend = (page: Page) => page.evaluate(() => (window as unknown as { mend: () => void }).mend());
/** Marks the message on the screen; a later failed read puts a new one there. */
const markAlert = (page: Page) => main(page).getByRole('alert').evaluate((p) => p.setAttribute('data-old', ''));
const newAlert = (page: Page) => expect(main(page).locator('[role="alert"]:not([data-old])')).toBeVisible();
const heading = (page: Page) => main(page).getByRole('heading', { level: 1, name: 'Stats' });
const comeBack = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('S-01.12 N-02 Try again keeps the focus when the read fails again, and moves it to the heading when it works', async ({ page, context, baseURL }) => {
  await failedStats(page, context, baseURL);
  await btn(page, 'Try again').focus();
  await markAlert(page);
  await page.keyboard.press('Enter');
  await newAlert(page);
  await expect(btn(page, 'Try again')).toBeFocused();
  await mend(page);
  await page.keyboard.press('Enter');
  await expect(chart(page)).toBeVisible();
  await expect(heading(page)).toBeFocused();
  await expect(heading(page)).toHaveAttribute('tabindex', '-1');
});

test('S-01.12 N-02 Try again by a tap, which leaves no focus in WebKit, still ends on the heading', async ({ page, context, baseURL }) => {
  await failedStats(page, context, baseURL);
  await mend(page);
  await btn(page, 'Try again').click();
  await expect(chart(page)).toBeVisible();
  await expect(heading(page)).toBeFocused();
});

test('S-01.12 N-02 a read the parent did not ask for never moves the focus', async ({ page, context, baseURL }) => {
  await failedStats(page, context, baseURL);
  await navLink(page, 'Home').focus();
  await markAlert(page);
  await comeBack(page);
  await newAlert(page);
  await expect(navLink(page, 'Home')).toBeFocused();
  await btn(page, 'Try again').focus(); // focused, but not pressed
  await markAlert(page);
  await comeBack(page);
  await newAlert(page);
  await expect(btn(page, 'Try again')).toBeFocused();
  await navLink(page, 'Home').focus();
  await mend(page);
  await comeBack(page);
  await expect(chart(page)).toBeVisible();
  await expect(navLink(page, 'Home')).toBeFocused();
});

test('S-01.12 N-02 Try again by a tap keeps the focus on it when the read fails again', async ({ page, context, baseURL }) => {
  await failedStats(page, context, baseURL);
  await markAlert(page);
  await btn(page, 'Try again').click();
  await newAlert(page);
  await expect(btn(page, 'Try again')).toBeFocused();
});

test('S-01.12 N-02 a parent who moves on before Try again answers keeps their place, whether the read fails or works', async ({ page, context, baseURL }) => {
  await failedStats(page, context, baseURL);
  const home = (await navLink(page, 'Home').elementHandle())!;
  // In one step, so that the focus has moved before the read can answer.
  const pressAndMoveOn = () =>
    btn(page, 'Try again').evaluate((again, link) => {
      const button = again as HTMLElement;
      button.focus();
      button.click();
      (link as HTMLElement).focus();
    }, home);
  await markAlert(page);
  await pressAndMoveOn();
  await newAlert(page);
  await expect(navLink(page, 'Home')).toBeFocused();
  await mend(page);
  await pressAndMoveOn();
  await expect(chart(page)).toBeVisible();
  await expect(navLink(page, 'Home')).toBeFocused();
});

test('S-01.12 N-02 a read the parent did not ask for leaves nothing focused, before and after a press of Try again', async ({ page, context, baseURL }) => {
  await failedStats(page, context, baseURL);
  await expect(page.locator('body')).toBeFocused(); // the first read
  await markAlert(page);
  await btn(page, 'Try again').click();
  await newAlert(page);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await markAlert(page);
  await comeBack(page);
  await newAlert(page);
  await expect(page.locator('body')).toBeFocused();
  await mend(page);
  await comeBack(page);
  await expect(chart(page)).toBeVisible();
  await expect(page.locator('body')).toBeFocused();
});
