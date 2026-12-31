// #290 piece 4b: the Feeds and Diapers tabs of Stats (S-02.6, S-03.2; design stats-and-charts.md 4.3, 4.4, 5 and 6;
// wireframes charts/3-feeds-light.png and 5-diapers-light.png). Made-up entries, worked out by hand below.
import { devices, expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { eid } from '../fixtures/export-builders';
import { NOW, est, navLink, rangeButton } from './stats-support';
import { btn, controlled, entryOf, fixClock, getAll, main, open, putRaw, seedBottle, seedBreast, seedDiaper, seedSolids } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

// Now is Wed 30 December 2026, 12:00 in New York. The 7 days are Thu 24 to Wed 30. Wed 23 is the first day.
// Full days: Thu 24, Fri 25, Sun 27, Mon 28, Tue 29 (5). Nothing on Sat 26.
//
// Feeds    bottles (oz)            nursing (min)                    solids  feeds  time between, mean of the day's pairs
//   23     19:00 4                                                             1
//   24     07:00 4, 19:00 4        13:00 L20                                   3    12 h, 6 h, 6 h          = 8 h
//   25     07:00 5, 19:00 5        13:00 R30                                   3    12 h, 6 h, 6 h          = 8 h
//   27     07:00 6, 19:00 6        13:00 L40                                   3    6 h, 6 h (26 is a gap)  = 6 h
//   28     07:00 4, 19:00 4        13:00 L30                        10:00      4    12 h, 3 h, 3 h, 6 h     = 6 h
//   29     07:00 4, 19:00 4        10:00 L30, 16:00 R30                        4    12 h, 3 h, 6 h, 3 h     = 6 h
//   30     07:00 3                                                             1    12 h
// Feeds 17 / 5 = 3.4. Bottle 46 / 5 = 9.2 oz = 272 ml. Nursing 180 / 5 = 36 min.
// Between, over the 16 pairs of the full days: 108 h / 16 = 6 h 45 min.
//
// Diapers (b = both)                                wet dirty
//   23  wet 19:00                                    1    0
//   24  wet 07, b 13, wet 19                         3    1
//   25  wet 07, 13, 19                               3    0
//   27  b 07, b 13, wet 19                           3    2
//   28  wet 07, 10, dirty 13, wet 16, 19             4    1
//   29  b 07, 13, 19, wet 20, 21, 22                 6    3
//   30  wet 07                                       1    0
// Wet 19 / 5 = 3.8. Dirty 7 / 5 = 1.4.

const BOTTLES: [day: number, time: string, oz: number][] = [
  [23, '19:00', 4],
  [24, '07:00', 4], [24, '19:00', 4],
  [25, '07:00', 5], [25, '19:00', 5],
  [27, '07:00', 6], [27, '19:00', 6],
  [28, '07:00', 4], [28, '19:00', 4],
  [29, '07:00', 4], [29, '19:00', 4],
  [30, '07:00', 3],
];
const NURSING: [day: number, side: 'left' | 'right', from: string, to: string][] = [
  [24, 'left', '13:00', '13:20'],
  [25, 'right', '13:00', '13:30'],
  [27, 'left', '13:00', '13:40'],
  [28, 'left', '13:00', '13:30'],
  [29, 'left', '10:00', '10:30'],
  [29, 'right', '16:00', '16:30'],
];
const DIAPERS: [day: number, times: string, type: 'wet' | 'dirty' | 'both'][] = [
  [23, '19:00', 'wet'],
  [24, '07:00 19:00', 'wet'], [24, '13:00', 'both'],
  [25, '07:00 13:00 19:00', 'wet'],
  [27, '07:00 13:00', 'both'], [27, '19:00', 'wet'],
  [28, '07:00 10:00 16:00 19:00', 'wet'], [28, '13:00', 'dirty'],
  [29, '07:00 13:00 19:00', 'both'], [29, '20:00 21:00 22:00', 'wet'],
  [30, '07:00', 'wet'],
];
const at = (day: number, time: string) => est(`2026-12-${day} ${time}`);
const TUE_MORNING_NURSING = eid(254); // Tue 29 10:00
const TUE_LAST_WET = eid(399); // Tue 29 22:00

async function seed(page: Page) {
  for (const [i, [day, time, oz]] of BOTTLES.entries()) await seedBottle(page, { id: eid(200 + i), start: at(day, time), oz });
  for (const [i, [day, side, from, to]] of NURSING.entries()) {
    await seedBreast(page, { id: eid(250 + i), start: at(day, from), end: at(day, to), side });
  }
  await seedSolids(page, { id: eid(270), start: at(28, '10:00'), food: 'Zzfood' });
  let n = 300;
  for (const [day, times, type] of DIAPERS) {
    for (const time of times.split(' ')) {
      await seedDiaper(page, { id: time === '22:00' ? TUE_LAST_WET : eid(n++), start: at(day, time), type });
    }
  }
}

async function seeded(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seed(page);
}

const FEED_TITLES = ['Feeds per day', 'Bottle per day', 'Nursing time per day', 'Average time between feeds'];
const DIAPER_TITLES = ['Wet per day', 'Dirty per day'];
const card = (page: Page, title: string) => main(page).locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const chart = (page: Page, title: string) => card(page, title).getByRole('img', { name: new RegExp(`^${title}`) });
const rows = (page: Page, title: string) => card(page, title).locator('tbody tr');
const says = (page: Page, title: string, text: string) => card(page, title).getByText(text, { exact: true }).locator('visible=true');
const dayLine = (page: Page, title: string) => card(page, title).locator('.day-line');
const tabButton = (page: Page, name: 'Sleep' | 'Feeds' | 'Diapers') => main(page).getByRole('button', { name, exact: true });
/** textContent with the non-breaking spaces of the day line and the day names made plain. */
const plain = (text: string | null) => text!.replace(/\u00a0/g, ' ');

async function openTab(page: Page, baseURL: string | undefined, tab: 'feeds' | 'diapers') {
  await open(page, baseURL, `#/stats/${tab}`);
  await expect(chart(page, tab === 'feeds' ? 'Feeds per day' : 'Wet per day')).toBeVisible();
}

/** The heights of the solid bars, left to right, in px. */
const solid = (page: Page, title: string) =>
  chart(page, title).evaluate((svg) =>
    [...svg.querySelectorAll<SVGPathElement>('path.bar:not(.hollow)')].map((p) => p.getBBox().height),
  );

/** The solid bars are in proportion to the values; a real zero is the short mark of 3 px. */
async function barsShow(page: Page, title: string, values: number[]) {
  const heights = await solid(page, title);
  expect(heights, title).toHaveLength(values.length);
  const top = values.indexOf(Math.max(...values));
  const scale = heights[top]! / values[top]!;
  for (const [i, v] of values.entries()) {
    if (v === 0) expect(heights[i], `${title}, bar ${i}`).toBeCloseTo(3, 0);
    else expect(Math.abs(heights[i]! - v * scale), `${title}, bar ${i}`).toBeLessThanOrEqual(1);
  }
}

async function tableSays(page: Page, title: string, expected: string[][]) {
  await card(page, title).getByText('Show as a table').click();
  await expect(rows(page, title)).toHaveCount(7);
  const days = ['Thu, Dec 24', 'Fri, Dec 25', 'Sat, Dec 26', 'Sun, Dec 27', 'Mon, Dec 28', 'Tue, Dec 29', 'Wed, Dec 30'];
  for (const [i, cells] of expected.entries()) {
    await expect(rows(page, title).nth(i).locator('td')).toHaveText(cells);
    expect(plain(await rows(page, title).nth(i).locator('th').textContent())).toContain(days[i]!);
  }
}

const gap = (cells: number) => Array<string>(cells).fill('nothing logged');

test('S-02.6 the tabs that exist are Sleep, Feeds and Diapers, in that order, with the open one pressed', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await open(page, baseURL, '#/stats');
  await expect(main(page).getByRole('button', { name: /^(Overview|Sleep|Feeds|Diapers|Health|Outings)$/ })).toHaveText(['Sleep', 'Feeds', 'Diapers']);
  await expect(tabButton(page, 'Sleep')).toHaveAttribute('aria-pressed', 'true');
  await expect(chart(page, 'Sleep per day')).toBeVisible();
  await tabButton(page, 'Feeds').click();
  await expect(page).toHaveURL(/#\/stats\/feeds$/);
  await expect(tabButton(page, 'Feeds')).toHaveAttribute('aria-pressed', 'true');
  await expect(tabButton(page, 'Sleep')).toHaveAttribute('aria-pressed', 'false');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(FEED_TITLES);
});

test('S-02.6 the Feeds tab: averages, bars, the chosen day with its split, and what is left out', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openTab(page, baseURL, 'feeds');
  await expect(main(page).getByText('Dec 24 to 30 · Times in ET')).toBeVisible();
  await expect(says(page, 'Feeds per day', 'Average 3.4 · 5 full days')).toBeVisible();
  await expect(says(page, 'Feeds per day', 'Breast, bottle and solids, each on its own')).toBeVisible();
  await expect(says(page, 'Bottle per day', 'Average 9.2 oz · 5 full days')).toBeVisible();
  await expect(says(page, 'Nursing time per day', 'Average 36 min · 5 full days')).toBeVisible();
  await expect(says(page, 'Average time between feeds', 'Average 6 h 45 min · 5 full days')).toBeVisible();
  await barsShow(page, 'Feeds per day', [3, 3, 3, 4, 4]);
  await barsShow(page, 'Bottle per day', [8, 10, 12, 8, 8]);
  await barsShow(page, 'Nursing time per day', [20, 30, 40, 30, 60]);
  await barsShow(page, 'Average time between feeds', [8, 8, 6, 6, 6]);
  for (const title of FEED_TITLES) {
    await expect(chart(page, title).locator('path.bar.hollow'), title).toHaveCount(1); // today
    await expect(chart(page, title).locator('rect.gap'), title).toHaveCount(1); // Saturday
    await expect(says(page, title, 'Not in the average: today.')).toBeVisible();
  }
  await expect(dayLine(page, 'Feeds per day')).toHaveText(/^4\sfeeds\b.*\b2\sbreast\b.*\b2\sbottle\b/);
  await expect(main(page)).not.toContainText('Zzfood');
});

test('S-02.6 the Feeds tables say what the bars show, with the gap named', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openTab(page, baseURL, 'feeds');
  await tableSays(page, 'Feeds per day', [
    ['3', '1', '2', '0'], ['3', '1', '2', '0'], gap(4), ['3', '1', '2', '0'], ['4', '1', '2', '1'], ['4', '2', '2', '0'], ['1', '0', '1', '0'],
  ]);
  await tableSays(page, 'Bottle per day', [['8.0 oz'], ['10.0 oz'], gap(1), ['12.0 oz'], ['8.0 oz'], ['8.0 oz'], ['3.0 oz']]);
  await tableSays(page, 'Nursing time per day', [
    ['20 min', '20 min', '0 min'],
    ['30 min', '0 min', '30 min'],
    gap(3),
    ['40 min', '40 min', '0 min'],
    ['30 min', '30 min', '0 min'],
    ['1 h 0 min', '30 min', '30 min'],
    ['0 min', '0 min', '0 min'],
  ]);
  await tableSays(page, 'Average time between feeds', [
    ['8 h 0 min'], ['8 h 0 min'], gap(1), ['6 h 0 min'], ['6 h 0 min'], ['6 h 0 min'], ['12 h 0 min'],
  ]);
});

test('S-02.6 F-13 the Feeds tab with metric units shows the bottle in ml', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await putRaw(page, 'deviceMeta', { key: 'units', value: 'metric' });
  await openTab(page, baseURL, 'feeds');
  await expect(card(page, 'Bottle per day').getByText(/^Average 272 m[lL] · 5 full days$/)).toBeVisible();
  await card(page, 'Bottle per day').getByText('Show as a table').click();
  await expect(rows(page, 'Bottle per day').locator('td')).toHaveText([/^237 ml$/i, /^296 ml$/i, 'nothing logged', /^355 ml$/i, /^237 ml$/i, /^237 ml$/i, /^89 ml$/i]);
  await expect(card(page, 'Bottle per day')).not.toContainText(/\d oz/);
});

test('S-03.2 the Diapers tab: averages, bars, the chosen day, and the line about wet and dirty', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openTab(page, baseURL, 'diapers');
  await expect(tabButton(page, 'Diapers')).toHaveAttribute('aria-pressed', 'true');
  await expect(main(page).getByRole('heading', { level: 2 })).toHaveText(DIAPER_TITLES);
  await expect(says(page, 'Wet per day', 'Average 3.8 · 5 full days')).toBeVisible();
  await expect(says(page, 'Dirty per day', 'Average 1.4 · 5 full days')).toBeVisible();
  await barsShow(page, 'Wet per day', [3, 3, 3, 4, 6]);
  await barsShow(page, 'Dirty per day', [1, 0, 2, 1, 3]); // Friday is a real zero
  for (const title of DIAPER_TITLES) {
    await expect(chart(page, title).locator('path.bar.hollow'), title).toHaveCount(1);
    await expect(chart(page, title).locator('rect.gap'), title).toHaveCount(1);
    await expect(says(page, title, 'Not in the average: today.')).toBeVisible();
  }
  await expect(dayLine(page, 'Wet per day')).toHaveText('6 wet, 3 dirty');
  await expect(main(page).getByText('A diaper that is wet and dirty counts in both charts.', { exact: true })).toBeVisible();
});

test('S-03.2 the Diapers tables say what the bars show, with the gap named and the zero apart from it', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openTab(page, baseURL, 'diapers');
  await tableSays(page, 'Wet per day', [['3'], ['3'], gap(1), ['3'], ['4'], ['6'], ['1']]);
  await tableSays(page, 'Dirty per day', [['1'], ['0'], gap(1), ['2'], ['1'], ['3'], ['0']]);
});

for (const [id, tab, first, chosen] of [
  ['S-02.6', 'feeds', 'Feeds per day', /^3\sfeeds\b/],
  ['S-03.2', 'diapers', 'Wet per day', /^3\swet, 0\sdirty$/],
] as const) {
  test(`${id} a chosen day on the ${tab} tab opens in the Timeline`, async ({ page, context, baseURL }) => {
    await seeded(page, context, baseURL);
    await openTab(page, baseURL, tab);
    const fri = (await chart(page, first).locator('text', { hasText: /^Fri$/ }).boundingBox())!;
    await page.mouse.click(fri.x + fri.width / 2, fri.y - 40);
    await expect(says(page, first, 'Fri, Dec 25')).toBeVisible();
    await expect(dayLine(page, first)).toHaveText(chosen);
    await card(page, first).getByRole('button', { name: 'Open day', exact: true }).click();
    await expect(page).toHaveURL(/#\/timeline\/2026-12-25$/);
    await expect(btn(page, 'Previous day')).toBeVisible();
  });
}

test('S-02.6 changing tab keeps the range and the focus, and Back leaves Stats in one step', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await open(page, baseURL);
  await navLink(page, 'Stats').click();
  await rangeButton(page, 30).click();
  await expect(page).toHaveURL(/#\/stats\/sleep\/30$/);
  for (const [name, hash, title] of [
    ['Feeds', 'feeds', 'Feeds per day'],
    ['Diapers', 'diapers', 'Wet per day'],
    ['Sleep', 'sleep', 'Sleep per day'],
    ['Feeds', 'feeds', 'Feeds per day'],
  ] as const) {
    await tabButton(page, name).click();
    await expect(page).toHaveURL(new RegExp(`#/stats/${hash}/30$`));
    await expect(rows(page, title)).toHaveCount(30);
    await expect(rangeButton(page, 30)).toHaveAttribute('aria-pressed', 'true');
    await expect(tabButton(page, name)).toBeFocused();
  }
  await expect(main(page).getByText('Dec 1 to 30 · Times in ET')).toBeVisible();
  await expect(says(page, 'Feeds per day', 'Average 3.4 · 5 full days')).toBeVisible();
  await expect(says(page, 'Feeds per day', 'Not in the average: today, the first day.')).toBeVisible();
  await rangeButton(page, 7).click();
  await expect(page).toHaveURL(/#\/stats\/feeds$/);
  await expect(tabButton(page, 'Feeds')).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(navLink(page, 'Home')).toHaveAttribute('aria-current', 'page');
});

for (const tab of ['feeds', 'diapers'] as const) {
  const id = tab === 'feeds' ? 'S-02.6' : 'S-03.2';
  test(`${id} an empty log on the ${tab} tab: every chart says so and draws no average`, async ({ page, context, baseURL }) => {
    await fixClock(context, NOW);
    await openTab(page, baseURL, tab);
    for (const title of tab === 'feeds' ? FEED_TITLES : DIAPER_TITLES) {
      await expect(says(page, title, 'No full day yet')).toBeVisible();
      await expect(card(page, title).getByText(/^Average \d/)).toHaveCount(0);
      await expect(rows(page, title)).toHaveCount(7);
      await expect(chart(page, title).locator('path.bar')).toHaveCount(0);
    }
  });

  test(`${id} the ${tab} tab works offline`, async ({ page, context, baseURL }) => {
    await seeded(page, context, baseURL);
    await controlled(page);
    await context.setOffline(true);
    await openTab(page, baseURL, tab);
    await rangeButton(page, 30).click();
    await expect(rows(page, tab === 'feeds' ? 'Feeds per day' : 'Wet per day')).toHaveCount(30);
  });

  for (const font of ['', '20px']) {
    test(`${id} S-21 the ${tab} tab at 320 px${font ? ' with large text' : ''}: no side scrolling and targets of at least 48 px`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width: 320, height: 700 });
      await seeded(page, context, baseURL);
      await openTab(page, baseURL, tab);
      await page.evaluate((f) => (document.documentElement.style.fontSize = document.body.style.fontSize = f), font);
      const titles = tab === 'feeds' ? FEED_TITLES : DIAPER_TITLES;
      for (const days of [7, 30] as const) {
        await rangeButton(page, days).click();
        await expect(rows(page, titles[0]!)).toHaveCount(days);
        for (const summary of await main(page).locator('summary').all()) await summary.click();
        await expect(rows(page, titles.at(-1)!).first()).toBeVisible();
        const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(over, `side scrolling, ${days} days`).toBeLessThanOrEqual(0);
        const controls = page.locator('main button, main a, main summary, nav a').locator('visible=true');
        expect(await controls.count()).toBeGreaterThanOrEqual(10);
        for (const el of await controls.all()) {
          const box = (await el.boundingBox())!;
          const name = `${days} days: ${(await el.getAttribute('aria-label')) ?? (await el.textContent())}`;
          expect(box.height, name).toBeGreaterThanOrEqual(47.5);
          expect(box.width, name).toBeGreaterThanOrEqual(47.5);
          expect(box.x + box.width, name).toBeLessThanOrEqual(320.5);
        }
        // Cells of an open table may not stick out of their card.
        const out = await main(page).locator('section').evaluateAll((sections) =>
          sections.flatMap((s) => {
            const right = s.getBoundingClientRect().right;
            return [...s.querySelectorAll('table, th, td')].filter((c) => !c.closest('caption') && c.getBoundingClientRect().right > right + 0.5).map((c) => c.textContent);
          }),
        );
        expect(out, `${days} days`).toEqual([]);
        for (const summary of await main(page).locator('summary').all()) await summary.click();
      }
    });
  }
}

/** Deletes an entry on its edit screen in another page of the app. */
async function deleteElsewhere(page: Page, context: BrowserContext, baseURL: string | undefined, kind: 'feed' | 'diaper', id: string) {
  const other = await context.newPage();
  await open(other, baseURL, `#/log/${kind}/${id}`);
  await btn(other, 'Delete').click();
  await expect.poll(async () => (await entryOf(page, id)).deleted).toBe(1);
  await other.close();
  await page.bringToFront();
}

test('S-02.6 an incoming change redraws the open Feeds tab and keeps the chosen day and the open table', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openTab(page, baseURL, 'feeds');
  await card(page, 'Feeds per day').getByText('Show as a table').click();
  await expect(dayLine(page, 'Feeds per day')).toHaveText(/^4\sfeeds\b/);
  await deleteElsewhere(page, context, baseURL, 'feed', TUE_MORNING_NURSING);
  // Tuesday stays a full day. 16 feeds / 5 = 3.2; nursing 150 / 5 = 30 min.
  await expect(says(page, 'Feeds per day', 'Average 3.2 · 5 full days')).toBeVisible();
  await expect(says(page, 'Nursing time per day', 'Average 30 min · 5 full days')).toBeVisible();
  await expect(dayLine(page, 'Feeds per day')).toHaveText(/^3\sfeeds\b/);
  await expect(card(page, 'Feeds per day').locator('.day-name')).toHaveText('Tue, Dec 29'); // the open table names it too
  await expect(rows(page, 'Feeds per day').nth(5)).toBeVisible();
  await expect(tabButton(page, 'Feeds')).toHaveAttribute('aria-pressed', 'true');
});

test('S-03.2 an incoming change redraws the open Diapers tab and keeps the chosen day', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openTab(page, baseURL, 'diapers');
  await card(page, 'Wet per day').getByRole('button', { name: 'Earlier day' }).click(); // Mon 28
  await expect(dayLine(page, 'Wet per day')).toHaveText('4 wet, 1 dirty');
  await deleteElsewhere(page, context, baseURL, 'diaper', TUE_LAST_WET);
  // 18 wet / 5 = 3.6.
  await expect(says(page, 'Wet per day', 'Average 3.6 · 5 full days')).toBeVisible();
  await expect(says(page, 'Wet per day', 'Mon, Dec 28')).toBeVisible();
  await expect(tabButton(page, 'Diapers')).toHaveAttribute('aria-pressed', 'true');
});

for (const [id, tab, first] of [
  ['S-02.6', 'feeds', 'Feeds per day'],
  ['S-03.2', 'diapers', 'Wet per day'],
] as const) {
  test(`${id} the first card of the ${tab} tab explains its marks, in Sleep's words`, async ({ page, context, baseURL }) => {
    await seeded(page, context, baseURL);
    await openTab(page, baseURL, tab);
    await expect(card(page, first).getByRole('listitem')).toHaveText(['not in the average', 'nothing logged']);
    // Saturday's dashed box of the time between feeds means something else, so that card has a key of its own.
    const own = tab === 'feeds' ? ['no time between feeds to show'] : [];
    if (own.length) await expect(card(page, 'Average time between feeds').getByRole('listitem')).toHaveText(own);
    await expect(main(page).getByRole('listitem')).toHaveCount(2 + own.length);
  });
}

test('S-02.9 a hollow bar on a later card that the first card does not have is explained there', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  let n = 500;
  await seedBottle(page, { id: eid(n++), start: at(23, '19:00') });
  for (const day of [24, 25, 26, 27, 28, 29]) {
    for (const time of ['07:00', '13:00', '19:00']) await seedBottle(page, { id: eid(n++), start: at(day, time) });
  }
  await seedBreast(page, { id: eid(n++), start: at(29, '23:40'), end: at(30, '00:20'), side: 'left' });
  // Today a feed begun yesterday runs into the day, and none has started.
  await openTab(page, baseURL, 'feeds');
  await expect(card(page, 'Feeds per day').getByRole('listitem')).toHaveText(['nothing logged']);
  await expect(chart(page, 'Nursing time per day').locator('path.bar.hollow')).toHaveCount(1);
  await expect(card(page, 'Nursing time per day').getByRole('listitem')).toHaveText(['not in the average']);
  await expect(card(page, 'Average time between feeds').getByRole('listitem')).toHaveText(['no time between feeds to show']);
});

test('S-02.6 F-13 changing the units while the Feeds tab is open redraws the bottle in ml', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openTab(page, baseURL, 'feeds');
  await expect(says(page, 'Bottle per day', 'Average 9.2 oz · 5 full days')).toBeVisible();
  const other = await context.newPage();
  await open(other, baseURL, '#/settings');
  await other.getByRole('radiogroup').and(other.locator('[data-ready="true"]')).getByRole('radio', { name: /metric/i }).check();
  await expect.poll(async () => (await getAll<{ key: string; value: string }>(page, 'deviceMeta')).find((m) => m.key === 'units')?.value).toBe('metric');
  await other.close();
  await page.bringToFront();
  await expect(card(page, 'Bottle per day').getByText(/^Average 272 m[lL] · 5 full days$/)).toBeVisible();
  await expect(card(page, 'Bottle per day')).not.toContainText(/\d oz/);
});

test.describe('dark mode', () => {
  test.use({ colorScheme: 'dark' });

  for (const [id, tab, titles] of [
    ['S-02.6', 'feeds', FEED_TITLES],
    ['S-03.2', 'diapers', DIAPER_TITLES],
  ] as const) {
    test(`${id} S-21 the ${tab} tab in dark mode: marks at least 3:1 and text 4.5:1 with its card`, async ({ page, context, baseURL }) => {
      await seeded(page, context, baseURL);
      await openTab(page, baseURL, tab);
      for (const title of titles) {
        const seen = await card(page, title).evaluate((section) => {
          const style = (el: Element) => getComputedStyle(el);
          return {
            card: style(section).backgroundColor,
            solid: [...section.querySelectorAll('path.bar:not(.hollow)')].map((el) => style(el).fill),
            hollow: [...section.querySelectorAll('path.bar.hollow')].map((el) => style(el).stroke),
            gaps: [...section.querySelectorAll('rect.gap')].map((el) => style(el).stroke),
            text: [...section.querySelectorAll('h2, svg text, .chart-average, .chart-legend li, .chart-notes p, summary')]
              .filter((el) => el.getClientRects().length > 0)
              .map((el) => (el instanceof SVGElement ? style(el).fill : style(el).color)),
          };
        });
        expect(luminance(seen.card), `${title}: the card is dark`).toBeLessThan(0.05);
        for (const [what, colours, least] of [['solid', seen.solid, 3], ['hollow', seen.hollow, 3], ['gaps', seen.gaps, 3], ['text', seen.text, 4.5]] as const) {
          expect(colours.length, `${title}, ${what}`).toBeGreaterThan(0);
          for (const c of colours) expect(contrast(c, seen.card), `${title}, ${what} ${c}`).toBeGreaterThanOrEqual(least);
        }
      }
    });
  }
});

function luminance(rgb: string): number {
  const [r, g, b] = rgb.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}
