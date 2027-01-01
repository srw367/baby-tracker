// #288 piece 3b: Stats reads again and redraws (S-01.15, S-01.16; design stats-and-charts.md 7.2). "A save" is this
// screen's own write (Undo from a toast). "An incoming sync" is a second page of the app writing to the same database,
// as in sync-running-refresh.spec.ts: the change reaches the first page through its live query, as a synced one does.
// The made-up week and its hand calculation are in stats-support.ts.
import { devices, expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';
import { AVERAGE_7, NAP_FRI, NAP_MON, NAP_THU, NOW, chart, est, navLink, openStats, perDay, rangeButton, rows, seeded, seen } from './stats-support';
import { eid } from '../fixtures/export-builders';
import { ID_DIAPER, btn, entryOf, goTo, main, open, seedDiaper, seedSleep, setNow, undoBtn } from './support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const MON_WITHOUT_NAP = '10 h 0 min: night before 10 h 0 min, naps 0 min';

/** Counts every new drawing of the sleep chart from now on. */
const countDraws = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { draws: number };
    w.draws = 0;
    new MutationObserver((changes) => {
      for (const c of changes) {
        for (const node of c.addedNodes) {
          if (!(node instanceof Element)) continue;
          const found = [node, ...node.querySelectorAll('svg')].filter((e) => e.getAttribute('aria-label')?.startsWith('Sleep per day'));
          w.draws += found.length;
        }
      }
    }).observe(document.querySelector('main')!, { childList: true, subtree: true });
  });
const draws = (page: Page) => page.evaluate(() => (window as unknown as { draws: number }).draws);

/** Another page of the app on an entry's edit screen, ready to delete it with one tap. */
async function editor(context: BrowserContext, baseURL: string | undefined, hash: string) {
  const other = await context.newPage();
  await open(other, baseURL, hash);
  await expect(btn(other, 'Delete')).toBeVisible();
  return other;
}

/** Deletes there with the clock stopped, and gives this page's live query the turns it needs, in milliseconds of page time. */
async function deleteThere(page: Page, other: Page, id: string) {
  await btn(other, 'Delete').evaluate((b) => (b as HTMLElement).click());
  await expect
    .poll(async () => {
      await page.clock.runFor(1);
      return (await entryOf(page, id)).deleted;
    })
    .toBe(1);
  for (let i = 0; i < 10; i++) await page.clock.runFor(1);
}

/** The clock stops, so only `runFor` lets a pause pass. */
const stopClock = async (page: Page) => page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);

test('S-01.15 two incoming changes inside the pause redraw once, after it, and keep the chosen day, scroll, table and focus', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL, { running: true });
  await openStats(page, baseURL);
  const thu = await editor(context, baseURL, `#/log/sleep/${NAP_THU}`);
  const mon = await editor(context, baseURL, `#/log/sleep/${NAP_MON}`);
  await page.bringToFront();

  const earlier = perDay(page).getByRole('button', { name: 'Earlier day' });
  await earlier.click(); // Tue to Mon
  await perDay(page).getByText('Show as a table').click();
  await expect(rows(page).first()).toBeVisible();
  await earlier.focus();
  await page.evaluate(() => window.scrollTo(0, 150));
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(0);
  await stopClock(page);
  await countDraws(page);

  await deleteThere(page, thu, NAP_THU);
  await page.clock.runFor(200);
  await deleteThere(page, mon, NAP_MON);
  expect(await draws(page), 'nothing is redrawn inside the pause').toBe(0);
  await expect(perDay(page).getByText(AVERAGE_7, { exact: true })).toBeVisible(); // the old chart stays

  let waited = 0;
  await expect
    .poll(
      async () => {
        await page.clock.runFor(100);
        waited += 100;
        return draws(page);
      },
      { intervals: [50], timeout: 15_000 },
    )
    .toBeGreaterThan(0);
  expect(waited, 'the redraw waits for 500 ms of quiet').toBeGreaterThanOrEqual(400);
  await page.clock.runFor(5000);
  expect(await draws(page), 'one redraw for both changes').toBe(1);

  // Thu loses 3 h, Mon 4 h: 2720 min over 4 days = 680 = 11 h 20 min.
  await expect(perDay(page).getByText('Average 11 h 20 min · 4 full days', { exact: true })).toBeVisible();
  await expect(perDay(page).getByText(MON_WITHOUT_NAP, { exact: true })).toBeVisible();
  await expect(rows(page).nth(0).locator('td')).toHaveText(['10 h 0 min', '10 h 0 min', '0 min']);
  await expect(rows(page).nth(0)).toBeVisible();
  await expect(earlier).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
});

test('S-01.15 a change that leaves the sleep figures as they are redraws nothing', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL, { running: true });
  await seedDiaper(page, { start: est('2026-12-29 08:00') });
  await openStats(page, baseURL);
  const diaper = await editor(context, baseURL, `#/log/diaper/${ID_DIAPER}`);
  await page.bringToFront();
  await stopClock(page);
  await countDraws(page);
  await deleteThere(page, diaper, ID_DIAPER);
  for (let i = 0; i < 30; i++) await page.clock.runFor(100);
  expect(await draws(page)).toBe(0);
});

test('S-01.15 a save from this screen (Undo) redraws once and keeps the chosen day', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await open(page, baseURL, `#/log/sleep/${NAP_MON}`);
  await btn(page, 'Delete').click();
  await expect(undoBtn(page)).toBeVisible();
  await goTo(page, '#/stats/sleep'); // the toast stays; the bar opens the Overview
  await perDay(page).getByRole('button', { name: 'Earlier day' }).click(); // Tue to Mon
  await expect(perDay(page).getByText(MON_WITHOUT_NAP, { exact: true })).toBeVisible();
  await countDraws(page);
  await undoBtn(page).click();
  await expect(perDay(page).getByText('14 h 0 min: night before 10 h 0 min, naps 4 h 0 min', { exact: true })).toBeVisible();
  await expect(seen(page, 'Mon, Dec 28')).toBeVisible();
  expect(await draws(page)).toBe(1);
});

test('S-01.15 nothing is read or redrawn for Stats once it is left', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL, { running: true });
  await openStats(page, baseURL);
  const thu = await editor(context, baseURL, `#/log/sleep/${NAP_THU}`);
  const mon = await editor(context, baseURL, `#/log/sleep/${NAP_MON}`);
  await page.bringToFront();
  // Reads of entries by their start, which is how a range is read (design 7.1).
  await page.evaluate(() => {
    const w = window as unknown as { reads: number };
    w.reads = 0;
    const proto = IDBIndex.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    for (const name of ['getAll', 'getAllKeys', 'openCursor', 'openKeyCursor']) {
      const real = proto[name]!;
      proto[name] = function (this: IDBIndex, ...args: unknown[]) {
        if (this.name === 'start') w.reads++;
        return real.apply(this, args);
      };
    }
  });
  const reads = () => page.evaluate(() => (window as unknown as { reads: number }).reads);
  await stopClock(page);
  await deleteThere(page, thu, NAP_THU);
  expect(await reads(), 'while Stats is open a change is read').toBeGreaterThan(0);
  await page.clock.resume();

  await goTo(page, '#/log/diaper');
  await expect(main(page).getByRole('heading', { name: 'Stats', exact: true })).toHaveCount(0);
  await stopClock(page);
  await countDraws(page);
  await page.evaluate(() => ((window as unknown as { reads: number }).reads = 0));
  await deleteThere(page, mon, NAP_MON);
  for (let i = 0; i < 30; i++) await page.clock.runFor(100);
  expect(await reads()).toBe(0);
  expect(await draws(page)).toBe(0);
  await expect(main(page).getByRole('img')).toHaveCount(0);
});

test('S-01.15 while a sleep timer runs the figures move on', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL, { running: true });
  await seedSleep(page, { type: 'nap', start: NOW - 3_600_000 }); // running since 11:00
  await openStats(page, baseURL);
  await perDay(page).getByRole('button', { name: 'Later day' }).click(); // today
  await expect(perDay(page).getByText('12 h 30 min: night before 10 h 0 min, naps 2 h 30 min, so far', { exact: true })).toBeVisible();
  await page.clock.fastForward('10:00');
  await expect(perDay(page).getByText('12 h 40 min: night before 10 h 0 min, naps 2 h 40 min, so far', { exact: true })).toBeVisible();
});

test('S-01.15 steady saves cannot hold the redraw back for more than 2 s', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL, { running: true });
  await openStats(page, baseURL);
  // One editor per nap, each ready to delete: six changes, 400 ms apart, so there is never 500 ms of quiet.
  const naps = [NAP_THU, NAP_FRI, eid(103), NAP_MON, eid(105), eid(106)];
  const editors: Page[] = [];
  for (const id of naps) editors.push(await editor(context, baseURL, `#/log/sleep/${id}`));
  await page.bringToFront();
  await stopClock(page);
  await countDraws(page);
  const start = await page.evaluate(() => Date.now());
  const since = async () => (await page.evaluate(() => Date.now())) - start;

  for (const [i, id] of naps.entries()) {
    await deleteThere(page, editors[i]!, id);
    if (i === naps.length - 1) break;
    // Up to the next change, 400 ms after this one.
    await page.clock.runFor(Math.max(0, (i + 1) * 400 - (await since())));
    if ((i + 1) * 400 < 1900) expect(await draws(page), 'held back while changes keep coming').toBe(0);
  }
  await page.clock.runFor(Math.max(0, 2150 - (await since())));
  expect(await since(), 'the last change is less than 500 ms old').toBeLessThan(2400);
  expect(await draws(page), 'drawn 2 s after the first change').toBe(1);
});

/** Counts the reads of entries by their start, which is how a range is read (design 7.1). */
async function countReads(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { reads: number };
    w.reads = 0;
    const proto = IDBIndex.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    for (const name of ['getAll', 'getAllKeys', 'openCursor', 'openKeyCursor']) {
      const real = proto[name]!;
      proto[name] = function (this: IDBIndex, ...args: unknown[]) {
        if (this.name === 'start') w.reads++;
        return real.apply(this, args);
      };
    }
  });
  return () => page.evaluate(() => (window as unknown as { reads: number }).reads);
}

test('S-01.15 once Stats is left, coming back to the app reads nothing and subscribes to nothing', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL, { running: true });
  await openStats(page, baseURL);
  const thu = await editor(context, baseURL, `#/log/sleep/${NAP_THU}`);
  await page.bringToFront();
  await goTo(page, '#/log/diaper');
  await expect(main(page).getByRole('heading', { name: 'Stats', exact: true })).toHaveCount(0);
  const reads = await countReads(page);
  await stopClock(page);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  for (let i = 0; i < 10; i++) await page.clock.runFor(100);
  expect(await reads(), 'no read on coming back').toBe(0);
  await deleteThere(page, thu, NAP_THU);
  for (let i = 0; i < 30; i++) await page.clock.runFor(100);
  expect(await reads(), 'no subscription was made').toBe(0);
});

test('S-01.15 leaving Stats stops watching the width of all charts', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await open(page, baseURL);
  await page.evaluate(() => {
    const watching = new Set<ResizeObserver>();
    (window as unknown as { watching: () => number }).watching = () => watching.size;
    const { observe, disconnect } = ResizeObserver.prototype;
    ResizeObserver.prototype.observe = function (this: ResizeObserver, target, options) {
      if (target.classList.contains('chart-box')) watching.add(this);
      observe.call(this, target, options);
    };
    ResizeObserver.prototype.disconnect = function (this: ResizeObserver) {
      watching.delete(this);
      disconnect.call(this);
    };
  });
  const watching = () => page.evaluate(() => (window as unknown as { watching: () => number }).watching());
  await goTo(page, '#/stats/sleep');
  await expect(chart(page)).toBeVisible();
  expect(await watching()).toBe(3); // sleep per day, longest stretch and how it went
  await navLink(page, 'Home').click();
  await expect(btn(page, 'Diaper')).toBeVisible();
  expect(await watching()).toBe(0);
});

test('S-01.15 an entry a few minutes ahead joins the figures when the clock reaches it', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL, { running: true });
  // Finished, no timer: only its start is ahead of the clock.
  await seedSleep(page, { type: 'nap', start: NOW + 2 * 60_000, end: NOW + 5 * 60_000 });
  await openStats(page, baseURL);
  await perDay(page).getByRole('button', { name: 'Later day' }).click(); // today
  await expect(perDay(page).getByText('11 h 30 min: night before 10 h 0 min, naps 1 h 30 min, so far', { exact: true })).toBeVisible();
  await page.clock.fastForward('10:00');
  await expect(perDay(page).getByText('11 h 33 min: night before 10 h 0 min, naps 1 h 33 min, so far', { exact: true })).toBeVisible();
});

for (const [days, before, after] of [
  [7, 'Dec 24 to 30', 'Dec 25 to 31'],
  [30, 'Dec 1 to 30', 'Dec 2 to 31'],
] as const) {
  test(`S-01.16 midnight moves the range of ${days} days`, async ({ page, context, baseURL }) => {
    await context.clock.install({ time: new Date(est('2026-12-30 23:59')) });
    await openStats(page, baseURL, days === 7 ? '#/stats/sleep' : '#/stats/sleep/30');
    await expect(main(page).getByText(`${before} · Times in ET`)).toBeVisible();
    await page.clock.fastForward('02:00');
    await expect(main(page).getByText(`${after} · Times in ET`)).toBeVisible();
    await expect(rows(page)).toHaveCount(days);
    await expect(rows(page).last().locator('th')).toContainText('Thu, Dec 31');
  });
}

test('S-01.16 coming back to the app days later moves the range, over the new year', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await openStats(page, baseURL);
  await setNow(context, est('2027-01-02 08:00'));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(main(page).getByText(/Dec 27.*Jan 2.*Times in ET/)).toBeVisible();
  await expect(rows(page).last().locator('th')).toContainText('Sat, Jan 2');
  await expect(chart(page)).toBeVisible();
});

test('S-01.16 Back leaves Stats in one step, also after changing the range, and focus stays on the pressed button', async ({ page, context, baseURL }) => {
  await seeded(page, context, baseURL);
  await open(page, baseURL);
  await navLink(page, 'Stats').click();
  await main(page).getByRole('button', { name: 'Sleep', exact: true }).click();
  await expect(chart(page)).toBeVisible();
  const entries = await page.evaluate(() => history.length);
  for (const days of [30, 7, 30] as const) {
    await rangeButton(page, days).click();
    await expect(rows(page)).toHaveCount(days);
    await expect(rangeButton(page, days)).toBeFocused();
    await expect(rangeButton(page, days)).toHaveAttribute('aria-pressed', 'true');
  }
  expect(await page.evaluate(() => history.length)).toBe(entries);
  await page.goBack();
  await expect(btn(page, 'Diaper')).toBeVisible();
  await expect(navLink(page, 'Home')).toHaveAttribute('aria-current', 'page');
});
