// #292 piece 6b: "How it went" and "By place" on the Sleep tab (S-15, S-16; S-08, S-19 to S-22, N-02; design
// stats-and-charts.md 4.6, 4.7, 6, 6.1, 7; drawings charts/2-sleep-*.png and 7-by-place-*.png; decision 443).
// Made-up sleeps and places, with their hand calculation: tests/fixtures/stats-places.ts. The clock is fixed:
// Wed 30 December 2026, 12:00 in New York. The 7 days are Thu 24 to Wed 30, column 0 to 6.
//
// Markup the tests go by, besides that of the other chart cards (`.chart-legend`, `.day-line`, `.chart-notes`,
// `details.chart-table`, `rect.chosen-line`, `rect.gap`, `path.bar`, `line.grid`):
// `.away` in the drawing, one sign above each night with sleep away; `table.home-away` and `.compare` (the sentence) in
// the card "How it went"; `table.by-place` in the card "By place"; `.behind` for the number behind a figure.
import { devices, expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { SCHEMA_VERSION } from '../../src/db/schema';
import { DEVICE_ID } from '../fixtures/builders';
import { eid } from '../fixtures/export-builders';
import { BLUE, HOME, MAPLE, NAPS, NIGHTS, type PlacedSleep } from '../fixtures/stats-places';
import { generateSynthetic } from '../support/synthetic-data';
import { NOW, est } from './stats-support';
import { STORE_DB, btn, entryOf, fixClock, main, open, putRaw, seedSleep } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const DAYS = ['Thu, Dec 24', 'Fri, Dec 25', 'Sat, Dec 26', 'Sun, Dec 27', 'Mon, Dec 28', 'Tue, Dec 29', 'Wed, Dec 30'];
const NIGHT_TEXTS = [
  '2 of 5', '2 of 5', '4 of 5, away from Home', '5 of 5, away from Home', '3 of 5, away from Home', '4 of 5', 'no put-down logged',
];
const NAP_TEXTS = ['2 of 5', '4 of 5', '2.5 of 5', '3 of 5', '3.5 of 5', '1 of 5', '4 of 5'];
const NIGHT_HOME_AWAY = [
  ['Home', '2.4|4 nights (5 entries)', '11 min|5 nights', '9 h 40 min|3 nights (4 entries)'],
  ['Away', '4.3|3 nights', '23 min|2 nights', '10 h 0 min|2 nights'],
];
const NIGHT_BY_PLACE = [
  NIGHT_HOME_AWAY[0]!,
  ['Blue Room', '4|2 nights', '23 min|2 nights', '9 h 0 min|1 night'],
  ['Maple Cottage', '5|1 night', '–', '11 h 0 min|1 night'],
];
const NAP_HOME_AWAY = [
  ['Home', '2.6|5 naps', '11 min|3 naps', '53 min|3 naps'],
  ['Away', '3.2|5 naps', '10 min|2 naps', '1 h 10 min|3 naps'],
];
const NAP_BY_PLACE = [
  NAP_HOME_AWAY[0]!,
  ['Blue Room', '3.8|4 naps', '10 min|2 naps', '1 h 30 min|2 naps'],
  ['Maple Cottage', '1|1 nap', '–', '30 min|1 nap'],
];
const SENTENCE_NIGHT = 'Away, put-down was 1.9 higher (4.3 from 3, Home 2.4 from 5).';
const SENTENCE_NAP = 'Away, put-down was 0.6 higher (3.2 from 5, Home 2.6 from 5).';

const card = (page: Page, title: string) => main(page).locator('section').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
const went = (page: Page) => card(page, 'How it went');
const byPlace = (page: Page) => card(page, 'By place');
const chart = (page: Page) => went(page).getByRole('img', { name: /^How it went/ });
const sentence = (page: Page) => went(page).locator('.compare');
const switchButton = (page: Page, name: 'Nights' | 'Naps') => went(page).getByRole('button', { name, exact: true });
const chartRows = (page: Page) => went(page).locator('details.chart-table tbody tr');

/** Each row of a table as [place, 'figure|what is behind it', …]. */
const grid = (page: Page, table: 'home-away' | 'by-place') =>
  main(page)
    .locator(`table.${table} tbody tr`)
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.children].map((cell) => {
          const clean = (s: string) => s.replace(/\u00a0/g, ' ').trim();
          const behind = cell.querySelector('.behind');
          const all = clean(cell.textContent ?? '');
          if (!behind || !clean(behind.textContent ?? '')) return all;
          const small = clean(behind.textContent!);
          return `${all.slice(0, all.length - small.length).trim()}|${small}`;
        }),
      ),
    );
const heads = (page: Page, table: 'home-away' | 'by-place') =>
  main(page)
    .locator(`table.${table} thead tr > *`)
    .evaluateAll((cells) => cells.slice(1).map((c) => (c.textContent ?? '').trim()));
const tableTexts = (page: Page) => chartRows(page).evaluateAll((rows) => rows.map((r) => (r.children[1]!.textContent ?? '').replace(/\u00a0/g, ' ').trim()));

const AT = (wall: string) => est(wall);
async function place(page: Page, id: string, name: string) {
  await putRaw(page, 'places', {
    id, name, schemaVersion: SCHEMA_VERSION, createdBy: DEVICE_ID,
    createdAt: NOW - 86_400_000, updatedAt: NOW - 86_400_000, rev: null, deleted: 0, dirty: 1, localSeq: 1,
  });
}
async function seedRows(page: Page, rows: PlacedSleep[]) {
  for (const r of rows) {
    await seedSleep(page, {
      id: eid(r.n), type: r.type, start: AT(r.start), end: r.end === null ? null : AT(r.end), rating: r.rating, settle: r.settle, location: r.place,
    });
  }
}
async function seeded(page: Page, context: BrowserContext, baseURL: string | undefined, rows: PlacedSleep[] = [...NIGHTS, ...NAPS], names = [BLUE, MAPLE]) {
  await fixClock(context, NOW);
  await open(page, baseURL);
  for (const p of names) await place(page, p.placeId, p.name);
  await seedRows(page, rows);
}
async function openSleep(page: Page, baseURL: string | undefined, days: 7 | 30 = 7) {
  await open(page, baseURL, days === 30 ? '#/stats/sleep/30' : '#/stats/sleep');
  await expect(went(page)).toBeVisible();
  await expect(chart(page)).toBeVisible();
}
async function fresh(page: Page, context: BrowserContext, baseURL: string | undefined, rows?: PlacedSleep[]) {
  await seeded(page, context, baseURL, rows);
  await openSleep(page, baseURL);
}

test('S-15.3 S-16.5 the cards follow Longest stretch; Nights is pressed, with the scale, the average and the sentence', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  await expect(main(page).locator('section h2')).toHaveText(['Sleep per day', 'Longest stretch', 'How it went', 'By place']);
  await expect(switchButton(page, 'Nights')).toHaveAttribute('aria-pressed', 'true');
  await expect(switchButton(page, 'Naps')).toHaveAttribute('aria-pressed', 'false');
  await expect(went(page).getByText('1 went down easily, 5 very hard', { exact: true })).toBeVisible();
  await expect(went(page).getByText('Put-down per night: 3.1 of 5 · 8 entries in 6 nights', { exact: true })).toBeVisible();
  await expect(sentence(page)).toHaveText(SENTENCE_NIGHT);
  await expect(main(page)).not.toContainText(/\brat(ed|ing|ings)\b/i);
});

test('S-16.5 S-16.1 nights: Home and Away, and by place, with the number behind each figure', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  expect(await heads(page, 'home-away')).toEqual(['Put-down', 'To put down', "Whole night's sleep"]);
  expect(await grid(page, 'home-away')).toEqual(NIGHT_HOME_AWAY);
  expect(await heads(page, 'by-place')).toEqual(['Put-down', 'To put down', "Whole night's sleep"]);
  expect(await grid(page, 'by-place')).toEqual(NIGHT_BY_PLACE);
  await expect(went(page).getByText("Whole night's sleep leaves out 1 night with sleep at two places.", { exact: true })).toBeVisible();
});

test('S-16.5 S-15.1 Naps switches the chart, both tables and the sentence, and Nights switches back', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  await switchButton(page, 'Naps').click();
  await expect(switchButton(page, 'Naps')).toHaveAttribute('aria-pressed', 'true');
  await expect(switchButton(page, 'Nights')).toHaveAttribute('aria-pressed', 'false');
  await expect(switchButton(page, 'Naps')).toBeFocused();
  await expect(went(page).getByText('Put-down per day of naps: 2.9 of 5 · 10 entries in 7 days', { exact: true })).toBeVisible();
  await expect(sentence(page)).toHaveText(SENTENCE_NAP);
  expect(await heads(page, 'home-away')).toEqual(['Put-down', 'To put down', 'Nap length']);
  expect(await grid(page, 'home-away')).toEqual(NAP_HOME_AWAY);
  expect(await grid(page, 'by-place')).toEqual(NAP_BY_PLACE);
  expect(await tableTexts(page)).toEqual(NAP_TEXTS);
  await expect(chart(page).locator('.away')).toHaveCount(0);
  await expect(went(page)).not.toContainText('away from Home');
  await expect(went(page)).not.toContainText('two places');
  await switchButton(page, 'Nights').click();
  await expect(sentence(page)).toHaveText(SENTENCE_NIGHT);
  expect(await grid(page, 'by-place')).toEqual(NIGHT_BY_PLACE);
});

test('S-16.5 the switch is a target of 48 px', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  for (const name of ['Nights', 'Naps'] as const) expect((await switchButton(page, name).boundingBox())!.height).toBeGreaterThanOrEqual(48);
});

/** Where the signs and bars are, by column, and the value that each grid label stands for. */
const drawing = (page: Page) =>
  chart(page).evaluate((svg) => {
    const width = Number(svg.getAttribute('width'));
    const column = (b: DOMRect) => Math.floor((b.x + b.width / 2 - 30) / ((width - 30) / 7));
    const boxes = (selector: string) => [...svg.querySelectorAll<SVGGraphicsElement>(selector)].map((e) => e.getBBox());
    const lines = [...svg.querySelectorAll('line.grid')].map((g) => Number(g.getAttribute('y1')));
    const [zero, five] = [Math.max(...lines), Math.min(...lines)];
    const bars = boxes('path.bar');
    return {
      labels: [...svg.querySelectorAll('text:not([data-column])')].map((t) => t.textContent).filter((t) => /^\d+$/.test(t ?? '')).sort(),
      bars: bars.map((b) => [column(b), Math.round((b.height / (zero - five)) * 5 * 10) / 10]),
      signs: boxes('.away').map((b) => {
        const under = bars.find((bar) => column(bar) === column(b));
        return [column(b), b.width >= 6 && b.height >= 6 && b.y >= 0 && (!under || b.y + b.height <= under.y)];
      }),
      averageLines: svg.querySelectorAll('line.average').length,
    };
  });

test('S-15.3 N-02 the drawing: 0 to 5, a bar of each night at its value, a sign above each away night', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  expect(await drawing(page)).toEqual({
    labels: ['0', '1', '3', '5'],
    bars: [[0, 2], [1, 2], [2, 4], [3, 5], [4, 3], [5, 4]],
    signs: [[2, true], [3, true], [4, true]],
    averageLines: 0,
  });
  await expect(chart(page).locator('rect.gap')).toHaveCount(1);
  const key = went(page).locator('.chart-legend');
  await expect(key.getByText('away from Home')).toBeVisible();
  await expect(key.getByText('no put-down logged')).toBeVisible();
});

test('S-15.3 S-20 the table is equal to the drawing, and names the away nights', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  await went(page).getByText('Show as a table').click();
  await expect(went(page).locator('details.chart-table thead th')).toHaveText(['Day', 'Put-down']);
  await expect(chartRows(page)).toHaveCount(7);
  expect(await tableTexts(page)).toEqual(NIGHT_TEXTS);
  const inTable = (await tableTexts(page)).map((t, i) => [i, parseFloat(t)]).filter(([, v]) => !Number.isNaN(v));
  expect((await drawing(page)).bars).toEqual(inTable);
});

test('S-15.3 an away night without a put-down has its sign above the gap', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL, [NIGHTS[0]!, { ...NIGHTS[4]!, rating: null }]);
  expect((await drawing(page)).signs).toEqual([[3, true]]);
  await expect(went(page).locator('.chart-legend').getByText('away from Home')).toBeVisible();
});

test('S-20 S-15.3 the chosen day of the tab is marked here, with its words, and a tap in this chart does nothing', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  const line = went(page).locator('.day-line');
  const marked = () =>
    chart(page).evaluate((svg) => {
      const b = svg.querySelector<SVGGraphicsElement>('rect.chosen-line')!.getBBox();
      return Math.floor((b.x + b.width / 2 - 30) / ((Number(svg.getAttribute('width')) - 30) / 7));
    });
  await expect(line).toHaveText('Tue, Dec 29: 4 of 5');
  expect(await marked()).toBe(5);
  await main(page).getByRole('button', { name: 'Earlier day' }).click();
  await expect(line).toHaveText('Mon, Dec 28: 3 of 5, away from Home');
  expect(await marked()).toBe(4);
  await chart(page).click({ position: { x: 45, y: 60 } });
  await expect(line).toHaveText('Mon, Dec 28: 3 of 5, away from Home');
  await expect(main(page).getByRole('button', { name: 'Open day', exact: true })).toHaveCount(1);
  await switchButton(page, 'Naps').click();
  await expect(line).toHaveText('Mon, Dec 28: 3.5 of 5');
  expect(await marked()).toBe(4);
});

test('S-21 N-02 spoken words: the drawing is one image named by the card and its average; one live region on the tab', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  await expect(chart(page)).toHaveAccessibleName(/^How it went\. Put-down per night: 3\.1 of 5 · 8 entries in 6 nights$/);
  await expect(main(page).locator('[aria-live]')).toHaveCount(1);
  await expect(went(page).locator('[aria-live]')).toHaveCount(0);
  await switchButton(page, 'Naps').click();
  await expect(chart(page)).toHaveAccessibleName(/^How it went\. Put-down per day of naps: 2\.9 of 5/);
});

test('S-16.5 Naps stays over 30 days, and over a change of tab', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  await switchButton(page, 'Naps').click();
  await btn(page, '30 days').click();
  await expect(switchButton(page, 'Naps')).toHaveAttribute('aria-pressed', 'true');
  await expect(chartRows(page)).toHaveCount(30);
  await btn(page, 'Feeds').click();
  await expect(went(page)).toHaveCount(0);
  await expect(byPlace(page)).toHaveCount(0);
  await btn(page, 'Sleep').click();
  await expect(switchButton(page, 'Naps')).toHaveAttribute('aria-pressed', 'true');
});

test('S-15.1 S-16.1 30 days takes in the older nights', async ({ page, context, baseURL }) => {
  const old: PlacedSleep = { n: 900, type: 'night', start: '2026-12-10 20:00', end: '2026-12-11 06:00', rating: 1, settle: null, place: BLUE };
  await fresh(page, context, baseURL, [...NIGHTS, old]);
  await expect(went(page).getByText('Put-down per night: 3.1 of 5 · 8 entries in 6 nights', { exact: true })).toBeVisible();
  await btn(page, '30 days').click();
  await expect(went(page).getByText('Put-down per night: 2.9 of 5 · 9 entries in 7 nights', { exact: true })).toBeVisible();
});

test('S-16 S-08 a change from the other phone redraws the cards and keeps Naps, without a word', async ({ page, context, baseURL }) => {
  await fresh(page, context, baseURL);
  const remove = async (n: number) => {
    const other = await context.newPage();
    await open(other, baseURL, `#/log/sleep/${eid(n)}`);
    await btn(other, 'Delete').click();
    await expect.poll(async () => (await entryOf(page, eid(n))).deleted).toBe(1);
    await other.close();
    await page.bringToFront();
  };
  await remove(270); // the night of the 27th at Maple Cottage
  await expect(went(page).getByText('Put-down per night: 2.9 of 5 · 7 entries in 5 nights', { exact: true })).toBeVisible();
  await expect(sentence(page)).toHaveCount(0);
  expect((await grid(page, 'by-place')).map((r) => r[0])).toEqual(['Home', 'Blue Room']);
  expect((await drawing(page)).signs).toEqual([[2, true], [4, true]]);
  await switchButton(page, 'Naps').click();
  await remove(261); // the nap of the 26th at Maple Cottage
  await expect.poll(async () => (await grid(page, 'by-place')).map((r) => r[0])).toEqual(['Home', 'Blue Room']);
  await expect(switchButton(page, 'Naps')).toHaveAttribute('aria-pressed', 'true');
  await expect(main(page).locator('[aria-live]')).toHaveText('');
});

test.describe('S-15 S-16 empty states', () => {
  const dashes = [['Home', '–', '–', '–'], ['Away', '–', '–', '–']];

  test('S-16.1 no sleep at all: dashes, no sentence and no By place card', async ({ page, context, baseURL }) => {
    await fresh(page, context, baseURL, []);
    await expect(went(page).getByText('Put-down per night: none logged', { exact: true })).toBeVisible();
    expect(await grid(page, 'home-away')).toEqual(dashes);
    await expect(sentence(page)).toHaveCount(0);
    await expect(byPlace(page)).toBeHidden();
    expect((await drawing(page)).bars).toEqual([]);
  });

  test('S-15.1 sleep without a put-down: none logged, gaps, and the other figures stay', async ({ page, context, baseURL }) => {
    await fresh(page, context, baseURL, NIGHTS.map((r) => ({ ...r, rating: null })));
    await expect(went(page).getByText('Put-down per night: none logged', { exact: true })).toBeVisible();
    expect((await grid(page, 'home-away'))[0]).toEqual(['Home', '–', '11 min|5 nights', '9 h 40 min|3 nights (4 entries)']);
    await expect(sentence(page)).toHaveCount(0);
    expect((await drawing(page)).bars).toEqual([]);
  });

  test('S-16.1 only Home: Away is dashes, By place has Home alone, and no away sign or word', async ({ page, context, baseURL }) => {
    await fresh(page, context, baseURL, NIGHTS.filter((r) => r.place === HOME));
    expect((await grid(page, 'home-away'))[1]).toEqual(dashes[1]);
    expect((await grid(page, 'by-place')).map((r) => r[0])).toEqual(['Home']);
    await expect(sentence(page)).toHaveCount(0);
    await expect(chart(page).locator('.away')).toHaveCount(0);
    await expect(went(page).locator('.chart-legend')).not.toContainText('away from Home');
  });

  test('S-16.3 no whole night: the night’s sleep is a dash, the put-downs are there', async ({ page, context, baseURL }) => {
    const evening: PlacedSleep = { n: 901, type: 'night', start: '2026-12-28 20:00', end: '2026-12-28 23:00', rating: 2, settle: 9, place: HOME };
    await fresh(page, context, baseURL, [evening]);
    expect((await grid(page, 'home-away'))[0]).toEqual(['Home', '2|1 night', '9 min|1 night', '–']);
    await expect(went(page)).not.toContainText('two places');
  });
});

// The phone is in Chicago and the home zone is Eastern, so noon comes at 11:00 on this phone.
test.describe('S-16.3 D-11 last night counts from noon of the home zone', () => {
  test.use({ timezoneId: 'America/Chicago' });
  const BEFORE = '9 h 30 min|2 nights (3 entries)';
  const AFTER = '9 h 40 min|3 nights (4 entries)';
  const homeLength = async (page: Page) => (await grid(page, 'home-away'))[0]![3];

  async function openAtNoonEve(page: Page, context: BrowserContext, baseURL: string | undefined) {
    await context.clock.install({ time: new Date(AT('2026-12-30 11:50')) });
    await open(page, baseURL);
    for (const p of [BLUE, MAPLE]) await place(page, p.placeId, p.name);
    // Without the running nap: a timer would redraw the tab every minute by itself.
    await seedRows(page, [...NIGHTS, ...NAPS.filter((r) => r.end !== null)]);
    await openSleep(page, baseURL);
    await page.clock.pauseAt(new Date(AT('2026-12-30 11:59')));
    expect(await homeLength(page)).toBe(BEFORE);
  }

  test('S-16.3 S-01.15 an open Sleep tab redraws at noon and keeps Nights, focus, chosen day, table and scroll', async ({ page, context, baseURL }) => {
    await openAtNoonEve(page, context, baseURL);
    await main(page).getByRole('button', { name: 'Earlier day' }).click();
    await went(page).getByText('Show as a table').click();
    await switchButton(page, 'Nights').click(); // has the focus from here
    await page.evaluate(() => window.scrollTo(0, 300));
    const scrolled = await page.evaluate(() => window.scrollY);
    expect(scrolled).toBeGreaterThan(0);

    await page.clock.runFor(58_000);
    expect(await homeLength(page), 'not before noon').toBe(BEFORE);
    await page.clock.runFor(3_000);
    expect(await homeLength(page)).toBe(AFTER);

    await expect(switchButton(page, 'Nights')).toHaveAttribute('aria-pressed', 'true');
    await expect(switchButton(page, 'Nights')).toBeFocused();
    await expect(went(page).locator('.day-line')).toHaveText('Mon, Dec 28: 3 of 5, away from Home');
    await expect(chartRows(page).first()).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  test('S-16.3 S-01.15 with Naps pressed over noon, Nights has last night', async ({ page, context, baseURL }) => {
    await openAtNoonEve(page, context, baseURL);
    await switchButton(page, 'Naps').click();
    await page.clock.runFor(61_000);
    await expect(switchButton(page, 'Naps')).toHaveAttribute('aria-pressed', 'true');
    await switchButton(page, 'Nights').click();
    expect(await homeLength(page)).toBe(AFTER);
  });

  test('S-16.3 S-01.15 a phone that wakes after noon has last night', async ({ page, context, baseURL }) => {
    await openAtNoonEve(page, context, baseURL);
    const show = (state: 'hidden' | 'visible') =>
      page.evaluate((to) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => to });
        document.dispatchEvent(new Event('visibilitychange'));
      }, state);
    await show('hidden');
    await page.clock.fastForward('04:03:00'); // 16:02
    await show('visible');
    await page.clock.resume();
    await expect.poll(() => homeLength(page)).toBe(AFTER);
  });
});

test('S-22 an entry that can’t be read is in no figure, and the tab says it once', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await seedSleep(page, { id: eid(999), type: 'night', start: AT('2026-12-26 21:00'), end: AT('2026-12-26 22:00'), rating: 9, settle: 5, location: MAPLE });
  await openSleep(page, baseURL);
  expect(await grid(page, 'home-away')).toEqual(NIGHT_HOME_AWAY);
  await expect(main(page).getByText("1 entry can't be read and is left out.")).toHaveCount(1);
});

const MARKUP = '<img src=x onerror="window.pwned=1">';
const LONG = `Zz${'quilt'.repeat(15)}`; // 77 letters with no space; a place name has at most 80

test('S-16.5 N-02 P-09 place names are shown as text', async ({ page, context, baseURL }) => {
  const odd = { placeId: MAPLE.placeId, name: MARKUP };
  await seeded(page, context, baseURL, [{ ...NIGHTS[4]!, place: odd }], [odd]);
  await openSleep(page, baseURL);
  expect((await grid(page, 'by-place')).map((r) => r[0])).toEqual([MARKUP]);
  await expect(main(page).locator('img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { pwned?: number }).pwned)).toBeUndefined();
});

for (const font of ['', '26px']) {
  test(`S-16.5 N-02 at 320 px${font ? ' with 26 px text' : ''} long place names wrap and everything stays in its card`, async ({ page, context, baseURL }) => {
    const long = { placeId: MAPLE.placeId, name: LONG };
    const words = { placeId: BLUE.placeId, name: 'The yellow room at the far end of the made up hall' };
    await page.setViewportSize({ width: 320, height: 700 });
    const rows = [...NIGHTS, ...NAPS].map((r) => ({ ...r, place: r.place === MAPLE ? long : r.place === BLUE ? words : r.place }));
    await seeded(page, context, baseURL, rows, [long, words]);
    await openSleep(page, baseURL);
    if (font) await page.evaluate((f) => (document.documentElement.style.fontSize = document.body.style.fontSize = f), font);
    await expect(byPlace(page).getByText(LONG)).toBeVisible();
    await went(page).getByText('Show as a table').click();
    for (const which of ['Nights', 'Naps'] as const) {
      await switchButton(page, which).click();
      const bad = await page.evaluate(() => {
        const out: string[] = [];
        if (document.documentElement.scrollWidth > innerWidth) out.push(`page ${document.documentElement.scrollWidth}`);
        for (const section of document.querySelectorAll('main section')) {
          const edge = section.getBoundingClientRect();
          for (const el of section.querySelectorAll<HTMLElement>('h2, p, li, th, td, button, .behind, svg')) {
            if (el.closest('.sr-only') || el.classList.contains('sr-only')) continue;
            const b = el.getBoundingClientRect();
            if (b.width === 0) continue;
            const spills = el instanceof HTMLElement && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1;
            if (b.left < edge.left - 0.5 || b.right > edge.right + 0.5 || spills) out.push(`${el.tagName} ${el.textContent?.slice(0, 30)}`);
          }
        }
        return out;
      });
      expect(bad, which).toEqual([]);
    }
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`S-21 N-02 ${scheme}: the words are at least 4.5:1 with their card and the away sign 3:1`, async ({ page, context, baseURL }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await fresh(page, context, baseURL);
    const got = await page.evaluate(() => {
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
      const least = (selector: string, paint: 'color' | 'fill') => {
        const all = [...document.querySelectorAll(selector)].map((e) =>
          contrast(getComputedStyle(e)[paint], getComputedStyle(e.closest('section')!).backgroundColor),
        );
        return all.length ? Math.min(...all) : 0;
      };
      return {
        words: least('table.home-away th, table.home-away td, table.by-place td, .behind, .compare, .chart-legend li', 'color'),
        sign: least('svg .away', 'fill'),
      };
    });
    expect(got.words).toBeGreaterThanOrEqual(4.5);
    expect(got.sign).toBeGreaterThanOrEqual(3);
  });
}

test('S-21 P-09 the cards have no inline style and break no rule of the page’s content policy', async ({ page, context, baseURL }) => {
  await context.addInitScript(() => {
    const w = window as unknown as { broken: string[] };
    w.broken = [];
    document.addEventListener('securitypolicyviolation', (e) => w.broken.push(e.violatedDirective));
  });
  await fresh(page, context, baseURL);
  await switchButton(page, 'Naps').click();
  await expect(sentence(page)).toHaveText(SENTENCE_NAP);
  await expect(main(page).locator('[style], style')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { broken: string[] }).broken)).toEqual([]);
});

// The clock is real, so the made-up data ends 12 hours before now (as stats-speed.spec.ts).
test('S-08.2 S-16.5 with 2 years of data the Sleep tab with its places is drawn in under 1 s at 30 days', async ({ page, baseURL }) => {
  test.setTimeout(120_000);
  await open(page, baseURL);
  const { entries, places } = generateSynthetic(Date.now() - 12 * 3_600_000);
  expect(entries.length).toBeGreaterThan(14_000);
  for (const [store, records] of [['places', places.filter((p) => p.id !== 'home')], ['entries', entries]] as const) {
    for (let i = 0; i < records.length; i += 2000) {
      await page.evaluate(
        ([db, s, r]) =>
          new Promise<void>((resolve, reject) => {
            const req = indexedDB.open(db as string);
            req.onerror = () => reject(new Error('open failed'));
            req.onsuccess = () => {
              const tx = req.result.transaction(s as string, 'readwrite');
              for (const x of r as object[]) tx.objectStore(s as string).put(x);
              tx.oncomplete = () => {
                req.result.close();
                resolve();
              };
              tx.onerror = () => reject(new Error('write failed'));
            };
          }),
        [STORE_DB, store, records.slice(i, i + 2000)] as [string, string, unknown[]],
      );
    }
  }
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    await open(page, baseURL, '#/stats/sleep');
    await expect(went(page)).toBeVisible();
    times.push(
      await page.evaluate(
        () =>
          new Promise<number>((resolve, reject) => {
            const button = [...document.querySelectorAll<HTMLElement>('main button')].find((b) => b.textContent === '30 days')!;
            const view = document.querySelector('main')!;
            const done = () => view.querySelectorAll('details.chart-table tbody tr').length === 90 && view.querySelector('table.by-place tbody tr') !== null;
            const limit = setTimeout(() => reject(new Error('the tab was not drawn in 15 s')), 15_000);
            const t0 = performance.now();
            const observer = new MutationObserver(() => {
              if (!done()) return;
              observer.disconnect();
              clearTimeout(limit);
              requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - t0)));
            });
            observer.observe(view, { childList: true, subtree: true });
            button.click();
          }),
      ),
    );
  }
  expect([...times].sort((a, b) => a - b)[1]).toBeLessThan(1000);
});
