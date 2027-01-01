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
import { build } from 'vite';
import { eid } from '../fixtures/export-builders';
import { AVERAGE_7, NAP_MON, NOW, est, navLink, rangeButton, seeded } from './stats-support';
import { seed as seedRest } from './stats-tabs-support';
import { btn, controlled, entryOf, fixClock, goTo, main, open, putRaw, seedBottle, seedSleep, seedSolids, setNow } from './support';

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
  expect(await line(2)).toMatch(/^Diapers 4\.0 a day Wet 3\.8 · Dirty 1\.4 5 full days /);
  await button(page, 'Sleep').click();
  await expect(main(page).getByText(AVERAGE_7, { exact: true })).toBeVisible();
  await button(page, 'Feeds').click();
  await expect(main(page).getByText('Average 3.4 · 5 full days', { exact: true })).toBeVisible();
  await button(page, 'Diapers').click();
  await expect(main(page).getByText('Average 4.0 · 5 full days', { exact: true })).toBeVisible();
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

// The clock (design 7.2): the Overview follows it also with nothing running.
/** 12:00, one made-up nap from 11:40 whose logged end, 12:04, is still to come. No timer. */
async function napAhead(page: Page, context: BrowserContext, baseURL: string | undefined, hash = '#/stats') {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seedSleep(page, { id: eid(900), type: 'nap', start: est('2026-12-30 11:40'), end: est('2026-12-30 12:04') });
  await open(page, baseURL, hash);
  await expect(main(page).getByRole('img').first()).toBeVisible();
}
const nowMinute = async (page: Page) => (await drawn(page))[0]!.now;
const todaySleep = async (page: Page) => plain(await rows(page).nth(0).locator('td').first().textContent());

test('S-04.4 with no timer the Overview follows the clock: now moves, and a sleep that has ended says its end', async ({ page, context, baseURL }) => {
  await napAhead(page, context, baseURL);
  expect(await nowMinute(page)).toBe(720);
  expect(await todaySleep(page)).toBe('11:40 AM to now');
  await setNow(context, est('2026-12-30 15:10'));
  await expect.poll(() => nowMinute(page)).toBe(910);
  expect(await todaySleep(page)).toBe('11:40 AM to 12:04 PM');
});

test('S-04.4 S-20 a redraw by the clock keeps focus, day, table, fold and scroll, and says nothing', async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await napAhead(page, context, baseURL);
  await button(page, 'Earlier day').click();
  await card(page).getByText('Show as a table').click();
  await averages(page).getByText('What is a full day?').click();
  await button(page, 'Earlier day').focus();
  await page.evaluate(() => window.scrollTo(0, 250));
  await page.evaluate(() => {
    const live = document.querySelector('[aria-live].sr-only')!;
    live.textContent = '';
    const w = window as unknown as { said: string[]; average: Element };
    w.said = [];
    w.average = document.querySelector('section.averages .average-row')!;
    new MutationObserver(() => live.textContent && w.said.push(live.textContent)).observe(live, { childList: true, characterData: true, subtree: true });
  });
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(0);
  await setNow(context, est('2026-12-30 15:10'));
  await expect.poll(() => nowMinute(page)).toBe(910);
  await expect(button(page, 'Earlier day')).toBeFocused();
  await expect(dayName(page)).toHaveText('Mon, Dec 28');
  await expect(card(page).locator('details.chart-table')).toHaveAttribute('open', '');
  await expect(averages(page).locator('details')).toHaveAttribute('open', '');
  expect(await page.evaluate(() => window.scrollY)).toBe(y);
  expect(await page.evaluate(() => (window as unknown as { said: string[] }).said)).toEqual([]);
  // Words that stay the same are left in place, so a screen reader does not lose its spot in them.
  expect(await page.evaluate(() => (window as unknown as { average: Element }).average.isConnected)).toBe(true);
});

test('S-04.4 the clock redraws the Overview at most once a minute', async ({ page, context, baseURL }) => {
  await napAhead(page, context, baseURL);
  const svg = await chart(page).elementHandle();
  await setNow(context, NOW + 50_000);
  await page.waitForTimeout(2500); // two ticks and more
  expect(await svg!.evaluate((e) => e.isConnected)).toBe(true);
  await setNow(context, NOW + 60_000);
  await expect.poll(() => nowMinute(page)).toBe(721);
});

test('S-04.4 another tab with nothing running is not redrawn by the clock', async ({ page, context, baseURL }) => {
  await napAhead(page, context, baseURL, '#/stats/sleep');
  const svg = await main(page).getByRole('img').first().elementHandle();
  await setNow(context, est('2026-12-30 15:10'));
  await page.waitForTimeout(2500);
  expect(await svg!.evaluate((e) => e.isConnected)).toBe(true);
});

// Solids beside a bottle (design 4.5): the open ring is around the filled dot, so both are seen.
for (const width of [320, 390]) {
  for (const days of [7, 30]) {
    test(`S-04.4 N-02 ${width} px, ${days} days: solids at a bottle's time, or 5 minutes from it, leave both marks seen`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: 700 });
      await fixClock(context, NOW);
      await open(page, baseURL);
      for (const [i, [day, bottle, solids]] of ([[29, '08:00', '08:00'], [28, '12:00', '12:05'], [27, '18:05', '18:00'], [26, '23:59', '23:59']] as const).entries()) {
        await seedBottle(page, { id: eid(910 + i), start: est(`2026-12-${day} ${bottle}`), oz: 4 });
        await seedSolids(page, { id: eid(920 + i), start: est(`2026-12-${day} ${solids}`), food: 'Zzfood' });
      }
      await openOverview(page, baseURL, days === 30 ? '#/stats/overview/30' : '#/stats');
      const got = await chart(page).evaluate((svg) =>
        [29, 28, 27, 26].map((day) => {
          const all = [...svg.querySelector(`g.row[data-day="2026-12-${day}"]`)!.querySelectorAll('circle.feed')];
          const ring = all.find((c) => c.classList.contains('solids'))!;
          const dot = all.find((c) => !c.classList.contains('solids'))!;
          const n = (e: Element, a: string) => Number(e.getAttribute(a));
          const stroke = parseFloat(getComputedStyle(ring).strokeWidth);
          return {
            // Clear card between the dot and the ring's line, all the way round.
            gap: n(ring, 'r') - stroke / 2 - n(dot, 'r') - Math.abs(n(ring, 'cx') - n(dot, 'cx')),
            whole: n(ring, 'cx') + n(ring, 'r') + stroke / 2 <= n(svg as Element, 'width'),
          };
        }),
      );
      for (const m of got) {
        expect(m.gap).toBeGreaterThan(0.2);
        expect(m.whole).toBe(true);
      }
    });
  }
}

// The small rules of the drawing.
test('S-04.4 a sleep of one minute is still seen', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seedSleep(page, { id: eid(930), type: 'nap', start: est('2026-12-29 10:00'), end: est('2026-12-29 10:01') });
  await openOverview(page, baseURL);
  const width = await chart(page).locator('g.row[data-day="2026-12-29"] rect.sleep').getAttribute('width');
  expect(Number(width)).toBeGreaterThanOrEqual(1.5);
});

/** Today's row at `time`, with nothing logged at all. */
async function emptyToday(page: Page, context: BrowserContext, baseURL: string | undefined, time: string) {
  await fixClock(context, est(`2026-12-30 ${time}`));
  await openOverview(page, baseURL);
  return chart(page).evaluate((svg) => {
    const row = svg.querySelector('g.row[data-day="2026-12-30"]')!;
    const box = (e: Element) => {
      const b = (e as SVGGraphicsElement).getBBox();
      return { x: b.x, right: b.x + b.width, y: b.y, bottom: b.y + b.height };
    };
    const texts = [...row.querySelectorAll('text')];
    return {
      width: Number(svg.getAttribute('width')),
      line: Number(row.querySelector('line.now')!.getAttribute('x1')),
      top: Number(row.querySelector('line.now')!.getAttribute('y1')),
      dashedTo: Number(row.querySelector('line.no-sleep')!.getAttribute('x2')),
      now: box(texts.find((t) => t.textContent === 'now')!),
      words: box(texts.find((t) => t.textContent === 'no sleep logged')!),
    };
  });
}

test("S-04.4 today's dashed line stops at now", async ({ page, context, baseURL }) => {
  const m = await emptyToday(page, context, baseURL, '12:00');
  expect(m.dashedTo).toBe(m.line);
});

test('S-04.4 near midnight "now" stays whole, above today\'s row', async ({ page, context, baseURL }) => {
  const m = await emptyToday(page, context, baseURL, '23:30');
  expect(m.now.right).toBeLessThanOrEqual(m.width + 0.5);
  expect((m.now.y + m.now.bottom) / 2).toBeLessThan(m.top);
});

test('S-04.4 early in the day "no sleep logged" stands clear of the line of now and its word', async ({ page, context, baseURL }) => {
  const m = await emptyToday(page, context, baseURL, '02:00');
  expect(m.words.x).toBeGreaterThan(m.line);
  expect(m.words.x).toBeGreaterThanOrEqual(m.now.right);
});

for (const width of [320, 390]) {
  for (const days of [7, 30]) {
    test(`S-04.4 N-02 ${width} px, ${days} days: "no sleep logged" is not drawn over a feed of its day`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: 700 });
      await fixClock(context, NOW);
      await open(page, baseURL);
      await seedBottle(page, { id: eid(930), start: est('2026-12-29 02:00'), oz: 4 });
      await seedSolids(page, { id: eid(931), start: est('2026-12-29 04:00'), food: 'Zzfood' });
      await openOverview(page, baseURL, days === 30 ? '#/stats/overview/30' : '#/stats');
      const got = await chart(page).evaluate((svg) => {
        const row = svg.querySelector('g.row[data-day="2026-12-29"]')!;
        const behind = row.querySelector<SVGGraphicsElement>('rect.behind')!;
        const b = behind.getBBox();
        const feeds = [...row.querySelectorAll<SVGGraphicsElement>('circle.feed')];
        // Painted after a circle and over a part of it.
        const cut = feeds.filter((c) => {
          const f = c.getBBox();
          const after = c.compareDocumentPosition(behind) & Node.DOCUMENT_POSITION_FOLLOWING;
          return after && f.x < b.x + b.width && f.x + f.width > b.x && f.y < b.y + b.height && f.y + f.height > b.y;
        });
        return { feeds: feeds.length, cut: cut.length };
      });
      expect(got).toEqual({ feeds: 2, cut: 0 });
    });
  }
}

/** The pattern's drawing code on its own, so that every minute of a day can be drawn in the page. */
async function patternCode(): Promise<string> {
  const out = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, minify: false, lib: { entry: 'src/ui/charts/pattern.ts', formats: ['iife'], name: 'btPattern' } },
  });
  return [out].flat().flatMap((o) => ('output' in o ? o.output : [])).find((c) => c.type === 'chunk')!.code;
}

for (const width of [320, 390]) {
  for (const font of ['', '26px']) {
    test(`S-04.4 N-02 ${width} px${font && `, ${font} text`}: today's "no sleep logged" is whole and clear of now at every minute`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width, height: 700 });
      await fixClock(context, NOW);
      await openOverview(page, baseURL);
      if (font) await page.evaluate((f) => (document.documentElement.style.fontSize = document.body.style.fontSize = f), font);
      await page.evaluate(`${await patternCode()}; window.btPattern = btPattern;`);
      const bad = await chart(page).evaluate((real) => {
        type Draw = (vm: unknown, width: number, chosen: number) => SVGSVGElement;
        const draw = (window as unknown as { btPattern: { patternCard: { draw: Draw } } }).btPattern.patternCard.draw;
        const box = real.parentElement!;
        const found: string[] = [];
        for (const days of [7, 30]) {
          for (let now = 0; now < 1440; now++) {
            const rows = Array.from({ length: days }, (_, i) => ({ day: `d${i}`, label: days > 7 ? 'Wed 30' : 'Wed', bars: [], feeds: [], now: i ? null : now, text: '' }));
            const svg = draw({ title: '24 hours', rows }, box.clientWidth, 0);
            box.replaceChildren(svg);
            const row = svg.querySelector('g.row')!;
            const texts = [...row.querySelectorAll('text')];
            const words = texts.find((t) => t.textContent === 'no sleep logged')!.getBBox();
            const word = texts.find((t) => t.textContent === 'now')!.getBBox();
            const line = Number(row.querySelector('line.now')!.getAttribute('x1'));
            const grid = [...svg.querySelectorAll('line.grid')].map((l) => Number(l.getAttribute('x1')));
            const [left, right] = [grid[0]!, grid.at(-1)!];
            const end = words.x + words.width;
            const meet = words.x < word.x + word.width && end > word.x && words.y < word.y + word.height && words.y + words.height > word.y;
            const faults = [
              (words.x < left || end > right) && 'words outside the plot',
              words.x < line + 1 && end > line - 1 && 'words on the line',
              meet && 'words on "now"',
              (word.x < left || word.x + word.width > Number(svg.getAttribute('width')) + 0.5) && '"now" outside',
              word.x < line && word.x + word.width > line && word.y + word.height > 18 && '"now" on the line',
              word.x < Number(row.querySelector('line.no-sleep')!.getAttribute('x2')) && word.y + word.height > 18 && word.x < line && 'dashes through "now"',
            ].filter(Boolean);
            if (faults.length) found.push(`${days} days, minute ${now}: ${faults.join(', ')}`);
          }
        }
        return found;
      });
      expect({ count: bad.length, first: bad.slice(0, 5) }).toEqual({ count: 0, first: [] });
    });
  }
}

test('S-20 a click that the minute redraw falls into still chooses its day', async ({ page, context, baseURL }) => {
  await napAhead(page, context, baseURL);
  const svg = await chart(page).elementHandle();
  await chart(page).scrollIntoViewIfNeeded();
  const label = (await chart(page).locator('g.row[data-day="2026-12-26"] text.row-label').boundingBox())!;
  const box = (await chart(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, label.y + label.height / 2);
  await page.mouse.down();
  await setNow(context, NOW + 60_000);
  await expect.poll(() => svg!.evaluate((e) => e.isConnected)).toBe(false);
  await page.mouse.up();
  await expect(dayName(page)).toHaveText('Sat, Dec 26');
});

test('S-20 N-02 a tap anywhere on a row chooses its day: label, sleep, feed, words, line of now', async ({ page, context, baseURL }) => {
  await start(page, context, baseURL);
  const row = (day: number) => chart(page).locator(`g.row[data-day="2026-12-${day}"]`);
  const targets = [
    [row(28).locator('text.row-label'), 'Mon, Dec 28'],
    [row(27).locator('rect.sleep').first(), 'Sun, Dec 27'],
    [row(25).locator('circle.feed').first(), 'Fri, Dec 25'],
    [row(26).getByText('no sleep logged'), 'Sat, Dec 26'],
    [row(30).locator('text', { hasText: /^now$/ }), 'Wed, Dec 30'],
  ] as const;
  for (const [target, name] of targets) {
    await chart(page).scrollIntoViewIfNeeded();
    const b = (await target.boundingBox())!;
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    await expect(dayName(page)).toHaveText(name);
  }
});
