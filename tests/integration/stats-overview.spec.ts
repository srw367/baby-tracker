// #291 piece 5b: the Overview tab and the 24-hour pattern in the browser (S-04.4, S-20, S-21, S-22, N-02; design
// stats-and-charts.md 4.5, 5 and 6.1). Now is Wed 30 December 2026, 12:00 in New York. The made-up sleeps are in
// stats-support.ts, feeds and diapers in stats-tabs-support.ts. The pattern's rows from those, in clock minutes:
//
//   day     sleep                                   feeds (s = solids)
//   Wed 30  0-360, 540-630                          420
//   Tue 29  0-420, 540-660, 840-920, 1200-1440      420 600 960 1140
//   Mon 28  0-300, 720-960, 1260-1440               420 600s 780 1140
//   Sun 27  0-420, 720-780, 1140-1440               420 780 1140
//   Sat 26  none (the night before ends at 00:00)   none
//   Fri 25  0-360, 780-900, 1200-1440               420 780 1140
//   Thu 24  0-360, 780-960, 1200-1440               420 780 1140
import { devices, expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { eid } from '../fixtures/export-builders';
import { AVERAGE_7, NAP_MON, est, navLink, rangeButton, seeded } from './stats-support';
import { seed as seedRest } from './stats-tabs-support';
import { btn, controlled, entryOf, goTo, main, open, putRaw } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const DAYS = [30, 29, 28, 27, 26, 25, 24].map((d) => `2026-12-${d}`);
const BARS: [number, number][][] = [
  [[0, 360], [540, 630]],
  [[0, 420], [540, 660], [840, 920], [1200, 1440]],
  [[0, 300], [720, 960], [1260, 1440]],
  [[0, 420], [720, 780], [1140, 1440]],
  [],
  [[0, 360], [780, 900], [1200, 1440]],
  [[0, 360], [780, 960], [1200, 1440]],
];
const FEEDS = [['420'], ['420', '600', '960', '1140'], ['420', '600s', '780', '1140'], ['420', '780', '1140'], [], ['420', '780', '1140'], ['420', '780', '1140']];

const card = (page: Page) => main(page).locator('section').filter({ has: page.getByRole('heading', { name: '24 hours', exact: true }) });
const chart = (page: Page) => card(page).getByRole('img', { name: /^24 hours/ });
const averages = (page: Page) => main(page).locator('section.averages');
const dayName = (page: Page) => card(page).locator('.day-name');
const dayLine = (page: Page) => card(page).locator('.day-line');
const rows = (page: Page) => card(page).locator('tbody tr');
const button = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const plain = (s: string | null) => (s ?? '').replace(/[\u00a0\u202f]/g, ' ');

async function all(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await seeded(page, context, baseURL);
  await seedRest(page);
}
async function openOverview(page: Page, baseURL: string | undefined, hash = '#/stats') {
  await open(page, baseURL, hash);
  await expect(chart(page)).toBeVisible();
}
const start = async (page: Page, context: BrowserContext, baseURL: string | undefined) => {
  await all(page, context, baseURL);
  await openOverview(page, baseURL);
};

/** What each row draws, read back in clock minutes against the grid lines at 00, 06, 12, 18 and 24 h. */
const drawn = (page: Page) =>
  chart(page).evaluate((svg) => {
    const grid = [...svg.querySelectorAll('line.grid')].map((l) => Number(l.getAttribute('x1'))).sort((a, b) => a - b);
    const [x0, x1] = [grid[0]!, grid.at(-1)!];
    const minute = (x: number) => Math.round(((x - x0) / (x1 - x0)) * 1440);
    return [...svg.querySelectorAll<SVGGElement>('g.row')].map((g) => {
      const box = (el: Element) => (el as SVGGraphicsElement).getBBox();
      return {
        day: g.dataset.day!,
        label: g.querySelector('text.row-label')!.textContent,
        top: box(g).y,
        bars: [...g.querySelectorAll('rect.sleep')].map((r) => [minute(box(r).x), minute(box(r).x + box(r).width)]),
        feeds: [...g.querySelectorAll('circle.feed')].map((c) => `${minute(Number(c.getAttribute('cx')))}${c.classList.contains('solids') ? 's' : ''}`),
        none: g.querySelectorAll('line.no-sleep').length,
        now: g.querySelector('line.now') ? minute(Number(g.querySelector('line.now')!.getAttribute('x1'))) : null,
        words: g.textContent!,
        grid: grid.map(minute),
      };
    });
  });

test('S-21 S-04.4 Stats opens the Overview, the first of four tabs, with 7 days and the newest day before today', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  await open(page, baseURL);
  await navLink(page, 'Stats').click();
  await expect(page).toHaveURL(/#\/stats$/);
  await expect(main(page).getByRole('group', { name: 'Figures' }).getByRole('button')).toHaveText(['Overview', 'Sleep', 'Feeds', 'Diapers']);
  await expect(button(page, 'Overview')).toHaveAttribute('aria-pressed', 'true');
  await expect(rangeButton(page, 7)).toHaveAttribute('aria-pressed', 'true');
  await expect(main(page).getByText('Dec 24 to 30 · Times in ET')).toBeVisible();
  await expect(chart(page)).toBeVisible();
  await expect(dayName(page)).toHaveText('Tue, Dec 29');
  await expect(main(page).getByRole('img')).toHaveCount(1);
});

for (const hash of ['#/stats/nope', '#/stats/sleep/8', '#/stats/nope/30']) {
  test(`S-21 ${hash} shows the Overview with 7 days`, async ({ page, context, baseURL }) => {
    await all(page, context, baseURL);
    await openOverview(page, baseURL, hash);
    await expect(button(page, 'Overview')).toHaveAttribute('aria-pressed', 'true');
    await expect(rows(page)).toHaveCount(7);
  });
}

test('S-04.4 7 fixture days are drawn right: rows newest first, sleep, feeds, solids open, no sleep dashed, now', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  const got = await drawn(page);
  expect(got.map((r) => r.day)).toEqual(DAYS);
  expect(got.map((r) => r.label)).toEqual(['Wed', 'Tue', 'Mon', 'Sun', 'Sat', 'Fri', 'Thu']);
  expect(got.map((r) => r.top)).toEqual([...got.map((r) => r.top)].sort((a, b) => a - b));
  expect(got[0]!.grid).toEqual([0, 360, 720, 1080, 1440]);
  expect(got.map((r) => r.bars)).toEqual(BARS);
  expect(got.map((r) => r.feeds)).toEqual(FEEDS);
  expect(got.map((r) => r.none)).toEqual([0, 0, 0, 0, 1, 0, 0]);
  expect(got.map((r) => r.words.includes('no sleep logged'))).toEqual([false, false, false, false, true, false, false]);
  expect(got.map((r) => r.now)).toEqual([720, null, null, null, null, null, null]);
  expect(got[0]!.words).toContain('now');
  for (const hour of ['12 AM', '6 AM', '12 PM', '6 PM']) await expect(chart(page).getByText(hour, { exact: true })).toBeVisible();
});

test('S-04.4 N-02 the key names every mark, and solids differ by shape, not color', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await expect(card(page).locator('.chart-legend li')).toHaveText(['asleep', 'breast or bottle', 'solids']);
  const fill = (cls: string) => chart(page).locator(cls).first().evaluate((e) => getComputedStyle(e).fill);
  expect(await fill('circle.feed.solids')).toBe('none');
  expect(await fill('circle.feed:not(.solids)')).not.toBe('none');
  const dash = await chart(page).locator('line.no-sleep').evaluate((e) => getComputedStyle(e).strokeDasharray);
  expect(dash).not.toBe('none');
});

test('S-04.4 the table is equal to the drawing', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await card(page).getByText('Show as a table').click();
  await expect(card(page).locator('thead th')).toHaveText(['Day', 'Asleep', 'Feeds']);
  await expect(rows(page)).toHaveCount(7);
  const clock = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m % 1440 < 720 ? 'AM' : 'PM'}`;
  for (const [i, bars] of BARS.entries()) {
    const cells = await rows(page).nth(i).locator('td').evaluateAll((tds) => tds.map((td) => (td as HTMLElement).textContent));
    const feeds = FEEDS[i]!.map((f) => clock(Number.parseInt(f)) + (f.endsWith('s') ? ' solids' : ''));
    expect(plain(cells[0]!).split('\n'), DAYS[i]).toEqual(bars.length ? bars.map(([a, b]) => `${clock(a)} to ${clock(b)}`) : ['no sleep logged']);
    expect(plain(cells[1]!).split('\n'), DAYS[i]).toEqual(feeds.length ? feeds : ['none logged']);
  }
  expect(plain(await rows(page).nth(0).locator('th').textContent())).toBe('Wed, Dec 30\nso far');
  // The lines of a cell are shown one under the other.
  expect(await rows(page).nth(1).locator('td').first().evaluate((td) => getComputedStyle(td).whiteSpace)).toMatch(/pre/);
});

test('S-04.4 30 days fit: 30 rows labelled with weekday and day', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await rangeButton(page, 30).click();
  await expect(page).toHaveURL(/#\/stats\/overview\/30$/);
  await expect(chart(page).locator('g.row')).toHaveCount(30);
  const got = await drawn(page);
  expect([got[0]!.label, got[1]!.label, got[29]!.label]).toEqual(['Wed 30', 'Tue 29', 'Tue 1']);
  await expect(rows(page)).toHaveCount(30);
  await rangeButton(page, 7).click();
  await expect(chart(page).locator('g.row')).toHaveCount(7);
});

test('S-19 the averages card says the same as the other tabs', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  const line = async (i: number) => plain(await averages(page).locator('.average-row').nth(i).innerText()).replace(/\s+/g, ' ');
  await expect(averages(page).locator('.average-row')).toHaveCount(3);
  expect(await line(0)).toMatch(/^Sleep 13 h 5 min a day 4 full days Not in the average: /);
  expect(await line(1)).toMatch(/^Feeds 3\.4 a day 5 full days /);
  expect(await line(2)).toMatch(/^Diapers Wet 3\.8 · Dirty 1\.4 a day 5 full days /);
  await button(page, 'Sleep').click();
  await expect(main(page).getByText(AVERAGE_7, { exact: true })).toBeVisible();
  await button(page, 'Feeds').click();
  await expect(main(page).getByText('Average 3.4 · 5 full days', { exact: true })).toBeVisible();
  await button(page, 'Diapers').click();
  await expect(main(page).getByText('Average 3.8 · 5 full days', { exact: true })).toBeVisible();
});

test('S-19 "What is a full day?" is on the averages card, closed at first', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  const fold = averages(page).locator('details');
  await expect(fold).not.toHaveAttribute('open');
  await fold.getByText('What is a full day?').click();
  await expect(fold.getByText(/^Averages use full days only/)).toBeVisible();
  await expect(main(page).getByText('What is a full day?')).toHaveCount(1);
});

test('S-20 a day is chosen by ‹ ›, and by a tap on the nearest row, with its line said once', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  const spoken = card(page).locator('[aria-live]');
  await expect(dayName(page)).toHaveText('Tue, Dec 29');
  await expect(dayLine(page)).toHaveText('4 sleeps, 4 feeds');
  await expect(spoken).toHaveText('');
  // By the keyboard: WebKit gives a clicked button no focus, so only a focused one shows that the focus is kept.
  await button(page, 'Earlier day').focus();
  await page.keyboard.press('Enter');
  await expect(dayName(page)).toHaveText('Mon, Dec 28');
  await expect(dayLine(page)).toHaveText('3 sleeps, 4 feeds');
  await expect(spoken).toHaveText('Mon, Dec 28: 3 sleeps, 4 feeds');
  await expect(button(page, 'Earlier day')).toBeFocused();
  await button(page, 'Later day').click();
  await button(page, 'Later day').click();
  await expect(dayName(page)).toHaveText('Wed, Dec 30');
  await expect(dayLine(page)).toHaveText('2 sleeps, 1 feed, so far');
  await expect(button(page, 'Later day')).toHaveAttribute('aria-disabled', 'true');

  // A tap just above the middle of Saturday's row, at its far right where nothing is drawn.
  const sat = await chart(page).locator('g.row[data-day="2026-12-26"] text.row-label').boundingBox();
  const box = (await chart(page).boundingBox())!;
  await page.mouse.click(box.x + box.width - 4, sat!.y + sat!.height / 2 - 3);
  await expect(dayName(page)).toHaveText('Sat, Dec 26');
  await expect(dayLine(page)).toHaveText('no sleep logged, no feeds logged');
  await expect(main(page).getByRole('button', { name: 'Open day', exact: true })).toHaveCount(1);
});

for (const scheme of ['light', 'dark'] as const) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });

    test(`S-20 N-02 ${scheme}: the chosen row has a band, an upright line and a bold label`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await button(page, 'Earlier day').click();
      const mark = await chart(page).evaluate((svg) => {
        const box = (q: string) => (svg.querySelector(q) as SVGGraphicsElement).getBBox();
        const row = box('g.row[data-day="2026-12-28"] rect.sleep');
        const line = box('rect.chosen-line');
        const band = box('rect.chosen');
        return {
          lines: svg.querySelectorAll('rect.chosen-line').length,
          upright: line.width === 3 && line.height >= 8,
          beside: line.y < row.y + row.height && line.y + line.height > row.y && line.x + line.width <= Number(svg.querySelector('line.grid')!.getAttribute('x1')),
          band: band.y <= row.y && band.y + band.height >= row.y + row.height,
          bold: svg.querySelector('text.chosen-day')?.textContent,
        };
      });
      expect(mark).toEqual({ lines: 1, upright: true, beside: true, band: true, bold: 'Mon' });
    });

    test(`S-21 N-02 ${scheme}: sleep, feeds and the mark have 3:1 on the card`, async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      const ratios = await chart(page).evaluate((svg) => {
        const rgb = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number);
        const lum = (c: string) => {
          const [r, g, b] = rgb(c).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        const behind = lum(getComputedStyle(svg.closest('section')!).backgroundColor);
        const ratio = (c: string) => (Math.max(lum(c), behind) + 0.05) / (Math.min(lum(c), behind) + 0.05);
        const style = (q: string) => getComputedStyle(svg.querySelector(q)!);
        return [style('rect.sleep').fill, style('circle.feed:not(.solids)').fill, style('circle.feed.solids').stroke, style('rect.chosen-line').fill].map(ratio);
      });
      for (const r of ratios) expect(r).toBeGreaterThanOrEqual(3);
    });
  });
}

test('S-20 the chosen day holds between Overview and Sleep, and Open day with Back keeps it', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await button(page, 'Earlier day').click();
  await button(page, 'Sleep').click();
  await expect(main(page).locator('.day-name')).toHaveText('Mon, Dec 28');
  await button(page, 'Overview').click();
  await expect(page).toHaveURL(/#\/stats(\/overview)?$/);
  await expect(dayName(page)).toHaveText('Mon, Dec 28');
  await main(page).getByRole('button', { name: 'Open day', exact: true }).click();
  await expect(page).toHaveURL(/#\/timeline\/2026-12-28$/);
  await page.goBack();
  await expect(dayName(page)).toHaveText('Mon, Dec 28');
});

for (const from of ['#/stats/sleep/30', '#/stats/overview/30']) {
  test(`S-20.4 S-21 Stats tapped in the bar on ${from} gives Overview, 7 days, the newest day before today`, async ({ page, context, baseURL }) => {
    await all(page, context, baseURL);
    await open(page, baseURL, from);
    await button(page, 'Earlier day').click();
    await navLink(page, 'Stats').click();
    await expect(page).toHaveURL(/#\/stats$/);
    await expect(button(page, 'Overview')).toHaveAttribute('aria-pressed', 'true');
    await expect(rangeButton(page, 7)).toHaveAttribute('aria-pressed', 'true');
    await expect(dayName(page)).toHaveText('Tue, Dec 29');
  });
}

test('S-04.4 an empty log: every row says no sleep logged and the averages say no full day', async ({ page, context, baseURL }) => {
  await context.clock.setFixedTime(new Date(est('2026-12-30 12:00')));
  await openOverview(page, baseURL);
  await expect(chart(page).locator('line.no-sleep')).toHaveCount(7);
  await expect(chart(page).getByText('no sleep logged', { exact: true })).toHaveCount(7);
  await expect(averages(page).getByText('No full day yet')).toHaveCount(3);
  await expect(card(page).locator('.chart-legend li')).toHaveCount(0);
});

test('S-22 an entry that can\'t be read is said on the Overview', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  const nap = await entryOf(page, NAP_MON);
  await putRaw(page, 'entries', { ...nap, id: eid(999), details: { type: 'zzz', rating: null, settleMinutes: null } });
  await openOverview(page, baseURL);
  await expect(averages(page).getByText("1 entry can't be read and is left out.")).toBeVisible();
});

test('S-04.4 a read that fails shows words and Try again, and nothing half drawn', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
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
  await expect(main(page).getByRole('alert')).toHaveText("Stats couldn't be loaded");
  await expect(main(page).getByRole('img')).toHaveCount(0);
  await expect(averages(page)).toHaveCount(0);
  await page.evaluate(() => (window as unknown as { mend: () => void }).mend());
  await btn(page, 'Try again').click();
  await expect(chart(page)).toBeVisible();
  await expect(averages(page)).toBeVisible();
});

test('S-04.4 a change from another page redraws the pattern and averages and keeps the day, saying nothing', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await button(page, 'Earlier day').click();
  await page.evaluate(() => (document.querySelector('[aria-live].sr-only')!.textContent = ''));
  const other = await context.newPage();
  await open(other, baseURL, `#/log/sleep/${NAP_MON}`);
  await btn(other, 'Delete').click();
  await page.bringToFront();
  await expect(dayLine(page)).toHaveText('2 sleeps, 4 feeds');
  await expect(chart(page).locator('g.row[data-day="2026-12-28"] rect.sleep')).toHaveCount(2);
  await expect(averages(page).getByText('12 h 5 min a day')).toBeVisible(); // (3140 - 240) / 4 = 725 min
  await expect(dayName(page)).toHaveText('Mon, Dec 28');
  await expect(card(page).locator('[aria-live]')).toHaveText('');
});

test('S-04.4 N-02 at 320 px with 26 px text nothing runs out, and the drawing keeps readable text', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await start(page, context, baseURL);
  await page.evaluate(() => (document.documentElement.style.fontSize = document.body.style.fontSize = '26px'));
  await rangeButton(page, 30).click();
  await expect(chart(page).locator('g.row')).toHaveCount(30);
  await card(page).getByText('Show as a table').click();
  await averages(page).getByText('What is a full day?').click();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  const out = await main(page).evaluate((m) =>
    [...m.querySelectorAll('section *')]
      .filter((e) => e.getBoundingClientRect().width > 0 && !e.closest('.sr-only') && e.getBoundingClientRect().right > e.closest('section')!.getBoundingClientRect().right + 0.5)
      .map((e) => e.tagName + ' ' + e.textContent),
  );
  expect(out).toEqual([]);
  const small = await chart(page).evaluate((svg) => [...svg.querySelectorAll('text')].filter((t) => parseFloat(getComputedStyle(t).fontSize) < 12).length);
  expect(small).toBe(0);
  const overlaps = await chart(page).evaluate((svg) => {
    const left = Number(svg.querySelector('line.grid')!.getAttribute('x1'));
    return [...svg.querySelectorAll<SVGGraphicsElement>('text.row-label')].filter((t) => t.getBBox().x + t.getBBox().width > left || t.getBBox().x < 0).length;
  });
  expect(overlaps).toBe(0);
});

test('S-04.4 N-02 no inline style on the Overview, which the home build\'s CSP would block', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  await button(page, 'Earlier day').click();
  await expect(main(page).locator('[style]')).toHaveCount(0);
  await expect(chart(page).locator('[style]')).toHaveCount(0);
});

test('S-04.4 the Overview works offline', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  await controlled(page);
  await context.setOffline(true);
  await page.reload();
  await goTo(page, '#/stats');
  await expect(chart(page).locator('g.row')).toHaveCount(7);
});
