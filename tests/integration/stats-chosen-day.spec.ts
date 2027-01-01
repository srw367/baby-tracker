// #315: one chosen day for a whole Stats tab (S-20.3 to S-20.12, S-19.1; design stats-and-charts.md 6.1 to 6.3, ADR 0088,
// wireframe charts/9-chosen-day-dark.html). Made-up entries and hand calculations: stats-support.ts (sleep) and
// stats-tabs-support.ts (feeds and diapers). The clock is fixed: Wed 30 December 2026, 12:00 in New York. 7 days are
// Thu 24 to Wed 30, column 0 to 6; Tue 29 (column 5) is the newest day before today.
//
// Markup the tests go by: in each chart `rect.chosen` (the band), `rect.chosen-line` (the line under the axis) and
// `text.chosen-day`; in each card `.day-line`; on the first card `.day-name` and the fold `details` "What is a full day?".
import { devices, expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { build } from 'vite';
import { eid } from '../fixtures/export-builders';
import { NAP_THU, NOW, WEEK, est, navLink, rangeButton, seedAll } from './stats-support';
import { TUE_LAST_WET, seed, seeded } from './stats-tabs-support';
import { btn, controlled, entryOf, fixClock, main, open } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

type Tab = 'sleep' | 'feeds' | 'diapers';
const TITLES: Record<Tab, string[]> = {
  sleep: ['Sleep per day', 'Longest stretch'],
  feeds: ['Feeds per day', 'Bottle per day', 'Nursing time per day', 'Average time between feeds'],
  diapers: ['Diapers per day', 'Wet per day', 'Dirty per day'],
};
const DAYS = ['Thu, Dec 24', 'Fri, Dec 25', 'Sat, Dec 26', 'Sun, Dec 27', 'Mon, Dec 28', 'Tue, Dec 29', 'Wed, Dec 30'];
const none = 'nothing logged';
/** Per tab and card, what each of the 7 days reads, without the day's name. */
const LINES: Record<Tab, string[][]> = {
  sleep: [
    WEEK.map((d) => d.line),
    ['10 h 0 min', '10 h 0 min', 'no sleep ended', '7 h 0 min', '10 h 0 min', '10 h 0 min', '10 h 0 min, so far'],
  ],
  feeds: [
    [
      '3 feeds: 1 breast, 2 bottle, 0 solids', '3 feeds: 1 breast, 2 bottle, 0 solids', none, '3 feeds: 1 breast, 2 bottle, 0 solids',
      '4 feeds: 1 breast, 2 bottle, 1 solids', '4 feeds: 2 breast, 2 bottle, 0 solids', '1 feed: 0 breast, 1 bottle, 0 solids, so far',
    ],
    ['8.0 oz', '10.0 oz', none, '12.0 oz', '8.0 oz', '8.0 oz', '3.0 oz, so far'],
    [
      '20 min: left 20 min, right 0 min', '30 min: left 0 min, right 30 min', none, '40 min: left 40 min, right 0 min',
      '30 min: left 30 min, right 0 min', '1 h 0 min: left 30 min, right 30 min', '0 min: left 0 min, right 0 min, so far',
    ],
    ['8 h 0 min', '8 h 0 min', none, '6 h 0 min', '6 h 0 min', '6 h 0 min', '12 h 0 min, so far'],
  ],
  diapers: [
    ['3 diapers', '3 diapers', none, '3 diapers', '5 diapers', '6 diapers', '1 diaper, so far'],
    ['3 wet', '3 wet', none, '3 wet', '4 wet', '6 wet', '1 wet, so far'],
    ['1 dirty', '0 dirty', none, '2 dirty', '1 dirty', '3 dirty', '0 dirty, so far'],
  ],
};

const card = (page: Page, title: string) => main(page).locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const chart = (page: Page, title: string) => card(page, title).getByRole('img', { name: new RegExp(`^${title}`) });
const dayLine = (page: Page, title: string) => card(page, title).locator('.day-line');
const tabButton = (page: Page, name: string) => main(page).getByRole('button', { name, exact: true });
const earlier = (page: Page) => main(page).getByRole('button', { name: 'Earlier day' });
const later = (page: Page) => main(page).getByRole('button', { name: 'Later day' });
const openDayButton = (page: Page) => main(page).getByRole('button', { name: 'Open day', exact: true });

/** Taps in the chart where column `i` of `n` is. */
async function tap(page: Page, title: string, i: number, n = 7) {
  const box = (await chart(page, title).boundingBox())!;
  await chart(page, title).click({ position: { x: 30 + ((box.width - 30) / n) * (i + 0.5), y: 60 } });
}

/**
 * The column that each chart of the tab marks with its line under the axis; -1 without one, or if the band or the bold
 * label is on another column, or if the band is not drawn before the grid and the bars.
 */
const marks = (page: Page, tab: Tab, n = 7) =>
  Promise.all(
    TITLES[tab].map((title) =>
      chart(page, title).evaluate((svg, n) => {
        const lines = svg.querySelectorAll<SVGGraphicsElement>('rect.chosen-line');
        const bands = svg.querySelectorAll<SVGGraphicsElement>('rect.chosen');
        if (lines.length !== 1 || bands.length !== 1) return -1;
        const column = (el: SVGGraphicsElement) => {
          const b = el.getBBox();
          return Math.floor((b.x + b.width / 2 - 30) / ((Number(svg.getAttribute('width')) - 30) / n));
        };
        const i = column(lines[0]!);
        if (column(bands[0]!) !== i) return -1;
        // A column without a label of its own has no bold one.
        const bold = [...svg.querySelectorAll('text.chosen-day')].map((t) => t.getAttribute('data-column'));
        const want = svg.querySelector(`text[data-column="${i}"]`) ? [String(i)] : [];
        if (bold.join() !== want.join()) return -1;
        const drawn = [...svg.querySelectorAll('line.grid, path.bar, rect.gap')];
        if (drawn.some((el) => !(bands[0]!.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))) return -1;
        return i;
      }, n),
    ),
  );

/** Every chart marks column `i`, and every card has the figure of `day`. */
async function shows(page: Page, tab: Tab, i: number, texts = LINES[tab].map((l) => l[i]!), day = DAYS[i]!) {
  await expect(card(page, TITLES[tab][0]!).locator('.day-name')).toHaveText(day);
  for (const [c, title] of TITLES[tab].entries()) {
    await expect(dayLine(page, title), title).toHaveText(c === 0 ? texts[c]! : `${day}: ${texts[c]}`);
  }
  await expect.poll(() => marks(page, tab)).toEqual(TITLES[tab].map(() => i));
}

async function openTab(page: Page, baseURL: string | undefined, tab: Tab, days: 7 | 30 = 7) {
  await open(page, baseURL, `#/stats/${tab}${days === 30 ? '/30' : ''}`);
  await expect(chart(page, TITLES[tab][0]!)).toBeVisible();
}

async function all(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await seeded(page, context, baseURL);
  await seedAll(page);
}

/** Deletes an entry on its edit screen in another page of the app: its live query brings it here, as a synced change. */
async function deleteElsewhere(page: Page, context: BrowserContext, baseURL: string | undefined, kind: string, id: string) {
  const other = await context.newPage();
  await open(other, baseURL, `#/log/${kind}/${id}`);
  await btn(other, 'Delete').click();
  await expect.poll(async () => (await entryOf(page, id)).deleted).toBe(1);
  await other.close();
  await page.bringToFront();
}

for (const tab of ['sleep', 'feeds', 'diapers'] as const) {
  test(`S-20.3 ${tab}: a tap, ‹ and › on the first card mark the same day in every chart, with its figures`, async ({ page, context, baseURL }) => {
    await all(page, context, baseURL);
    if (tab === 'diapers') {
      await controlled(page);
      await context.setOffline(true);
    }
    await openTab(page, baseURL, tab);
    await shows(page, tab, 5);
    await tap(page, TITLES[tab][0]!, 0);
    await shows(page, tab, 0);
    for (let i = 1; i < 7; i++) {
      await later(page).click();
      await shows(page, tab, i);
    }
    await earlier(page).click();
    await shows(page, tab, 5);
  });
}

test('S-20.4 the chosen day stays over a change of tab, 7 to 30 days, and Open day with Back', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  await openTab(page, baseURL, 'sleep');
  await earlier(page).click(); // Mon 28
  for (const [name, tab] of [['Feeds', 'feeds'], ['Diapers', 'diapers'], ['Sleep', 'sleep']] as const) {
    await tabButton(page, name).click();
    await shows(page, tab, 4);
  }
  await rangeButton(page, 30).click();
  await expect(main(page).locator('.day-name')).toHaveText('Mon, Dec 28');
  await expect.poll(() => marks(page, 'sleep', 30)).toEqual([27, 27]);
  await rangeButton(page, 7).click();
  await shows(page, 'sleep', 4);
  await openDayButton(page).click();
  await expect(page).toHaveURL(/#\/timeline\/2026-12-28$/);
  await page.goBack();
  await shows(page, 'sleep', 4);
});

test('S-20.4 after Open day the next opening of Stats has the day, by the bar too; after that it is forgotten', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  await openTab(page, baseURL, 'sleep');
  await earlier(page).click(); // Mon 28
  await openDayButton(page).click();
  await expect(page).toHaveURL(/#\/timeline\/2026-12-28$/);
  await navLink(page, 'Home').click();
  await navLink(page, 'Stats').click();
  await tabButton(page, 'Sleep').click();
  await shows(page, 'sleep', 4);
  await navLink(page, 'Home').click();
  await expect(btn(page, 'Diaper')).toBeVisible();
  await navLink(page, 'Stats').click();
  await tabButton(page, 'Sleep').click();
  await shows(page, 'sleep', 5);
});

test('S-20.4 a chosen day is forgotten when Stats is left by the bar, and when the app starts again', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  await openTab(page, baseURL, 'sleep');
  await earlier(page).click();
  await tabButton(page, 'Diapers').click();
  await shows(page, 'diapers', 4);
  await navLink(page, 'Timeline').click();
  await expect(btn(page, 'Previous day')).toBeVisible();
  await navLink(page, 'Stats').click();
  await tabButton(page, 'Sleep').click();
  await shows(page, 'sleep', 5);
  await earlier(page).click();
  await shows(page, 'sleep', 4);
  await page.reload();
  await shows(page, 'sleep', 5);
});

test('S-20.5 30 to 7 days with an older day chosen shows the newest day before today; at 30 days it is there again', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  await openTab(page, baseURL, 'sleep', 30);
  for (let i = 0; i < 19; i++) await earlier(page).click(); // Tue 29 to Thu 10
  const name = main(page).locator('.day-name');
  await expect(name).toHaveText('Thu, Dec 10');
  await expect.poll(() => marks(page, 'sleep', 30)).toEqual([9, 9]);
  await rangeButton(page, 7).click();
  await shows(page, 'sleep', 5);
  await rangeButton(page, 30).click();
  await expect(name).toHaveText('Thu, Dec 10');
  await expect.poll(() => marks(page, 'sleep', 30)).toEqual([9, 9]);
  await expect(dayLine(page, 'Longest stretch')).toHaveText(/^Thu, Dec 10: /);
  // Another day chosen at 7 days takes its place.
  await rangeButton(page, 7).click();
  await tap(page, 'Sleep per day', 2);
  await rangeButton(page, 30).click();
  await expect(name).toHaveText('Sat, Dec 26');
});

test.describe('midnight', () => {
  /** A minute before midnight, on the Diapers tab. `before` presses of ‹ from Tue 29. */
  async function lateAtNight(page: Page, context: BrowserContext, baseURL: string | undefined, before: number) {
    await context.clock.install({ time: new Date(est('2026-12-30 23:59')) });
    await open(page, baseURL);
    await seed(page);
    await openTab(page, baseURL, 'diapers');
    for (let i = 0; i < before; i++) await earlier(page).click();
    await page.clock.fastForward('02:00');
    await expect(main(page).getByText('Dec 25 to 31 · Times in ET')).toBeVisible();
  }
  // In the range Dec 25 to 31, Wed 30 has only its 07:00 diaper: partly logged.
  const WED = ['1 diaper, partly logged', '1 wet, partly logged', '0 dirty, partly logged'];

  test('S-20.6 D-10 nothing chosen: the shown day moves on by one', async ({ page, context, baseURL }) => {
    await lateAtNight(page, context, baseURL, 0);
    await shows(page, 'diapers', 5, WED, 'Wed, Dec 30');
  });

  test('S-20.6 D-10 a chosen day stays', async ({ page, context, baseURL }) => {
    await lateAtNight(page, context, baseURL, 1);
    await shows(page, 'diapers', 3, ['5 diapers', '4 wet', '1 dirty'], 'Mon, Dec 28');
  });

  test('S-20.6 D-10 a chosen day that leaves the range gives way, and is there again at 30 days', async ({ page, context, baseURL }) => {
    await lateAtNight(page, context, baseURL, 5); // Thu 24
    await shows(page, 'diapers', 5, WED, 'Wed, Dec 30');
    await rangeButton(page, 30).click();
    await expect(main(page).locator('.day-name')).toHaveText('Thu, Dec 24');
  });
});

/** Every text put into a live region from now on. */
const listen = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { said: string[] };
    w.said = [];
    new MutationObserver((changes) => {
      for (const c of changes) {
        const at = c.target instanceof Element ? c.target : c.target.parentElement;
        const region = at?.closest('[aria-live]');
        if (region && c.addedNodes.length && region.textContent) w.said.push(region.textContent.replace(/\u00a0/g, ' '));
      }
    }).observe(document.querySelector('main')!, { childList: true, subtree: true });
  });
const said = (page: Page) => page.evaluate(() => (window as unknown as { said: string[] }).said);

test('S-20.7 a change from the other phone redraws the marks and lines, keeps the day and the focus, and says nothing', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openTab(page, baseURL, 'feeds');
  await earlier(page).click(); // Mon 28
  await shows(page, 'feeds', 4);
  await earlier(page).focus();
  await listen(page);
  await deleteElsewhere(page, context, baseURL, 'solids', eid(270)); // Monday's solids, 10:00
  // Monday: 07:00, 13:00 and 19:00 are left. From Sunday 19:00: 12 h, 6 h, 6 h = 8 h.
  await shows(page, 'feeds', 4, ['3 feeds: 1 breast, 2 bottle, 0 solids', '8.0 oz', '30 min: left 30 min, right 0 min', '8 h 0 min']);
  await expect(earlier(page)).toBeFocused();
  expect(await said(page)).toEqual([]);
});

test('S-20.8 a tap on a later chart changes nothing, and there is one Open day on the tab', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  for (const tab of ['sleep', 'feeds', 'diapers'] as const) {
    await openTab(page, baseURL, tab);
    await expect(openDayButton(page)).toHaveCount(1);
    await expect(main(page).getByRole('button', { name: /^(Earlier|Later) day$/ })).toHaveCount(2);
    for (const title of TITLES[tab].slice(1)) await tap(page, title, 0);
    await shows(page, tab, 5);
  }
});

for (const [tab, title] of [['feeds', 'Feeds per day'], ['diapers', 'Diapers per day']] as const) {
  test(`S-20.9 N-02 ${tab}: one live region, filled once per choice with the first card's words`, async ({ page, context, baseURL }) => {
    await seeded(page, context, baseURL);
    await openTab(page, baseURL, tab);
    await expect(main(page).locator('[aria-live]')).toHaveCount(1);
    await listen(page);
    await tap(page, title, 0);
    await later(page).click();
    await earlier(page).click();
    const words = (i: number) => `${DAYS[i]}: ${LINES[tab][0]![i]}`;
    expect(await said(page)).toEqual([words(0), words(1), words(0)]);
    await expect(main(page).locator('[aria-live]')).toHaveCount(1);
  });
}

/** The line, the band and the card of one chart: contrasts, size and place. */
const look = (page: Page, title: string) =>
  chart(page, title).evaluate((svg) => {
    const luminance = (colour: string) => {
      const [r, g, b] = colour.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
        const c = Number(v) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi! + 0.05) / (lo! + 0.05);
    };
    const line = svg.querySelector<SVGGraphicsElement>('rect.chosen-line')!;
    const b = line.getBBox();
    const fill = getComputedStyle(line).fill;
    const baseline = Math.max(...[...svg.querySelectorAll('line.grid')].map((g) => Number(g.getAttribute('y1'))));
    return {
      onCard: contrast(fill, getComputedStyle(svg.closest('section')!).backgroundColor),
      onBand: contrast(fill, getComputedStyle(svg.querySelector('rect.chosen')!).fill),
      width: b.width,
      height: b.height,
      left: b.x,
      right: Number(svg.getAttribute('width')) - (b.x + b.width),
      below: b.y - baseline,
      bottom: Number(svg.getAttribute('height')) - (b.y + b.height),
    };
  });

async function lineIsGood(page: Page, where: string) {
  for (const title of TITLES.diapers) {
    const got = await look(page, title);
    const name = `${title}, ${where}: ${JSON.stringify(got)}`;
    expect(got.onCard, name).toBeGreaterThanOrEqual(3);
    expect(got.onBand, name).toBeGreaterThanOrEqual(3);
    expect(got.width, name).toBeGreaterThanOrEqual(8);
    expect(got.height, name).toBeCloseTo(3, 0);
    expect(got.left, name).toBeGreaterThanOrEqual(29.5);
    expect(got.right, name).toBeGreaterThanOrEqual(-0.5);
    expect(got.below, name).toBeGreaterThanOrEqual(0);
    expect(got.bottom, name).toBeGreaterThanOrEqual(0);
  }
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(scheme, () => {
    test.use({ colorScheme: scheme });

    test(`S-20.10 N-02 ${scheme}: the line is clear, 8 px wide or more and inside the plot on every kind of day; no style attribute`, async ({ page, context, baseURL }) => {
      await seeded(page, context, baseURL);
      await openTab(page, baseURL, 'diapers');
      // First day of the range, Friday (a real zero for dirty), Saturday (a gap), Tuesday, Wednesday (hollow, the last).
      for (const i of [0, 1, 2, 5, 6]) {
        await tap(page, 'Diapers per day', i);
        await expect.poll(() => marks(page, 'diapers')).toEqual([i, i, i]);
        await lineIsGood(page, DAYS[i]!);
        await expect(chart(page, 'Dirty per day').locator('text.chosen-day')).toHaveText(DAYS[i]!.slice(0, 3));
      }
      await expect(main(page).locator('[style]')).toHaveCount(0);
      await page.setViewportSize({ width: 320, height: 700 });
      await rangeButton(page, 30).click();
      for (const i of [0, 29]) {
        await tap(page, 'Diapers per day', i, 30);
        await expect.poll(() => marks(page, 'diapers', 30)).toEqual([i, i, i]);
        await lineIsGood(page, `30 days, column ${i}`);
      }
      await expect(main(page).locator('[style]')).toHaveCount(0);
    });
  });
}

test("S-20.12 N-02 a later card's day line does not break inside a duration, on opening and after a choice", async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  await openTab(page, baseURL, 'sleep');
  // textContent, because toHaveText reads a no-break space as a space.
  const raw = () => dayLine(page, 'Longest stretch').evaluate((e) => e.textContent!);
  const whole = async () => {
    const text = await raw();
    expect(text).toMatch(/\d\u00a0(h\u00a0\d+\u00a0)?min/);
    expect(text).not.toMatch(/\d+ h \d+ min|\d+ min/);
  };
  await whole(); // Tue 29
  await earlier(page).click(); // Mon 28
  await shows(page, 'sleep', 4);
  await whole();
});

test('S-20.11 S-08 30 days and 4 cards: a choice reads nothing from the database and is drawn in under 100 ms', async ({ page, context, baseURL }) => {
  await fixClock(context, NOW);
  await open(page, baseURL);
  await seed(page);
  await openTab(page, baseURL, 'feeds', 30);
  await page.evaluate(() => {
    const w = window as unknown as { reads: number };
    w.reads = 0;
    for (const proto of [IDBIndex.prototype, IDBObjectStore.prototype] as unknown as Record<string, (...a: unknown[]) => unknown>[]) {
      for (const name of ['get', 'getAll', 'getAllKeys', 'count', 'openCursor', 'openKeyCursor']) {
        const real = proto[name]!;
        proto[name] = function (this: unknown, ...args: unknown[]) {
          w.reads += 1;
          return real.apply(this, args);
        };
      }
    }
  });
  const times = await page.evaluate(async () => {
    const button = document.querySelector<HTMLElement>('main [aria-label="Earlier day"]')!;
    // An event's time stamp: the test's clock does not touch it, as it may performance.now().
    const now = () => new Event('t').timeStamp;
    const out: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = now();
      button.click();
      document.querySelector('main')!.getBoundingClientRect(); // layout
      out.push(now() - t0);
    }
    return out;
  });
  await expect.poll(() => marks(page, 'feeds', 30)).toEqual([25, 25, 25, 25]); // Sat 26
  expect(await page.evaluate(() => (window as unknown as { reads: number }).reads)).toBe(0);
  expect([...times].sort((a, b) => a - b)[1]).toBeLessThan(100);
});

// The screen has no range of 92 days before piece 10, so the chart parts are bundled and drawn by themselves.
test('S-20.11 S-08 92 columns and 4 cards: marking a day is drawn in under 100 ms, with a line 8 px wide', async ({ page }) => {
  const built = await build({
    configFile: false,
    logLevel: 'silent',
    build: { write: false, minify: false, lib: { entry: 'src/ui/charts/frame.ts', formats: ['iife'], name: 'charts' } },
  });
  const code = (built as unknown as { output: { code: string }[] }[])[0]!.output[0]!.code;
  // Without the viewport tag WebKit lays the page out 980 px wide, where 92 columns never need the least width of the line.
  await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main></main>');
  expect(await page.evaluate(() => document.documentElement.clientWidth)).toBeLessThanOrEqual(430);
  await page.addScriptTag({ content: code });
  const got = await page.evaluate(async () => {
    type Frame = { el: HTMLElement; show(vm: unknown, day: string): void; mark(day: string): void };
    const { chartFrame } = (window as unknown as { charts: { chartFrame(chooser?: object): Frame } }).charts;
    const columns = Array.from({ length: 92 }, (_, i) => ({
      day: new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10),
      state: 'counted',
      parts: [(i % 9) * 3_600_000, 3_600_000],
      text: `day ${i}`,
    }));
    const vm = { title: 'T', unit: 'time', columns, series: ['a', 'b'], average: null, notes: [], table: { head: ['Day'], rows: [] } };
    const frames = [chartFrame({ choose: () => {}, open: () => {} }), chartFrame(), chartFrame(), chartFrame()];
    for (const f of frames) {
      document.querySelector('main')!.append(f.el);
      f.show(vm, columns[90]!.day);
    }
    const times: number[] = [];
    for (const i of [10, 20, 30]) {
      const t0 = performance.now();
      for (const f of frames) f.mark(columns[i]!.day);
      for (const f of frames) f.el.getBoundingClientRect();
      times.push(performance.now() - t0);
    }
    const lines = frames.map((f) => f.el.querySelector<SVGGraphicsElement>('rect.chosen-line')?.getBBox().width ?? 0);
    return { median: times.sort((a, b) => a - b)[1]!, lines, text: frames.map((f) => f.el.querySelector('.day-line')?.textContent ?? '') };
  });
  expect(got.median).toBeLessThan(100);
  for (const width of got.lines) expect(width).toBeGreaterThanOrEqual(8);
  for (const text of got.text) expect(text).toContain('day 30');
});

const FIRST = "Averages use full days only, so that missing entries don't change them. Today, the first day and days with nothing logged are never full.";
const LAST = 'Other days are partly logged. Their bars are hollow.';
const FULL_DAY: Record<Tab, string[]> = {
  sleep: [
    FIRST,
    'Sleep per day: a day is full when its night is logged, with sleep between 4 PM and midnight the evening before and between midnight and 6 AM, and something is logged after 4 PM on the day itself. A nap that runs past midnight makes the day partly logged, because it may be a night.',
    'Longest stretch: a day is full with sleep between midnight and 6 AM and between 4 PM and midnight.',
    LAST,
  ],
  feeds: [FIRST, 'A day is full when a feed starts in each of these: 6 AM to noon, noon to 6 PM, and 6 PM to midnight. Breast, bottle and solids all count. A part with less than 2 hours awake needs none.', LAST],
  diapers: [FIRST, 'A day is full when a diaper is logged in each of these: 6 AM to noon, noon to 6 PM, and 6 PM to midnight. A part with less than 2 hours awake needs none.', LAST],
};
const fold = (page: Page) => main(page).locator('details').filter({ has: page.locator('summary', { hasText: 'What is a full day?' }) });

for (const [tab, kind, id] of [['sleep', 'sleep', NAP_THU], ['feeds', 'solids', eid(270)], ['diapers', 'diaper', TUE_LAST_WET]] as const) {
  test(`S-19.1 ${tab}: "What is a full day?" on the first card, closed at first, and it stays open over a redraw`, async ({ page, context, baseURL }) => {
    await all(page, context, baseURL);
    await openTab(page, baseURL, tab);
    await expect(fold(page)).toHaveCount(1);
    const first = card(page, TITLES[tab][0]!);
    await expect(first.locator('summary')).toHaveText(['What is a full day?', 'Show as a table']);
    await expect(fold(page)).not.toHaveAttribute('open', /.*/);
    await expect(fold(page).locator('p').first()).toBeHidden();
    await fold(page).locator('summary').click();
    await expect(fold(page).locator('p')).toHaveText(FULL_DAY[tab]);
    await expect(fold(page).locator('p').last()).toBeVisible();
    const table = first.locator('tbody');
    const before = await table.textContent();
    await deleteElsewhere(page, context, baseURL, kind, id);
    await expect.poll(() => table.textContent()).not.toBe(before); // drawn again
    await expect(fold(page)).toHaveAttribute('open', '');
    await later(page).click();
    await expect(fold(page)).toHaveAttribute('open', '');
    await expect(fold(page).locator('p')).toHaveText(FULL_DAY[tab]);
  });
}

for (const tab of ['sleep', 'feeds', 'diapers'] as const) {
  test(`S-20.12 N-02 ${tab} at 320 px with large text: the lines and the open fold fit`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    await all(page, context, baseURL);
    await openTab(page, baseURL, tab);
    await page.evaluate(() => (document.documentElement.style.fontSize = document.body.style.fontSize = '24px'));
    await expect(fold(page)).toHaveCount(1);
    await fold(page).locator('summary').click();
    await expect(fold(page).locator('p').last()).toBeVisible();
    for (const title of TITLES[tab]) await expect(dayLine(page, title)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const out = await main(page).locator('section').evaluateAll((sections) =>
      sections.flatMap((s) => {
        const right = s.getBoundingClientRect().right;
        return [...s.querySelectorAll('.day-line, details p, summary')]
          .filter((e) => e.getBoundingClientRect().right > right + 0.5 || e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.textContent);
      }),
    );
    expect(out).toEqual([]);
    expect((await fold(page).locator('summary').boundingBox())!.height).toBeGreaterThanOrEqual(47.5);
  });
}

test('S-20.4 Stats tapped in the bar while Stats is open at #/stats forgets the chosen day, without a reload (#316)', async ({ page, context, baseURL }) => {
  await all(page, context, baseURL);
  await open(page, baseURL, '#/stats');
  const name = main(page).locator('.day-name');
  await expect(name).toHaveText(DAYS[5]!);
  await page.evaluate(() => ((window as unknown as { same: boolean }).same = true));
  await earlier(page).click();
  await expect(name).toHaveText(DAYS[4]!);
  await navLink(page, 'Stats').click();
  await expect(name).toHaveText(DAYS[5]!);
  await expect(page).toHaveURL(/#\/stats$/);
  expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true);
});
