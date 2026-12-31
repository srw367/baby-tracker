// #143: the later taps of a quick burst never save, change, delete or stop through a control that was not there, was
// somewhere else or said something else when the burst began; steady taps do get through; normal use is not slowed.
// The page clock is paused, so every gap between taps is exact whatever the machine load. Synthetic data only.
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { sharePlatform } from '../../src/ui/files';
import { savedText } from '../../src/ui/view/export-vm';
import {
  HOUR, ID_DIAPER, ID_FEED, ID_SLEEP, MIN, T,
  addPlaces, allEntries, boxOf, btn, deleteRaw, entryOf, getAll, goTo, goToReady, main, ofKind, open, patchRaw, ratingBtn, seedBottle, seedBreast, seedSleep, segsOf, skipBtn, sleepDetails, timers, toast, undoBtn, type Box,
} from './support';
import { installShareStub, sharedFiles } from './transfer-support';

test.use({ timezoneId: 'America/New_York' });
test.describe.configure({ mode: 'parallel' }); // many short independent tests

const SMALL = { width: 320, height: 568 };
const MID = { width: 375, height: 667 };
const LARGE = { width: 390, height: 664 };
type How = 'mouse' | 'touch';
interface Env { viewport: { width: number; height: number }; how: How; wide: boolean }
/** Every screen size, mouse and touch, the normal font and a wide one (CI lays text out wider). */
const ENVS: Env[] = [LARGE, MID, SMALL].flatMap((viewport) => (['mouse', 'touch'] as const).flatMap((how) => [false, true].map((wide) => ({ viewport, how, wide }))));
const named = (e: Env) => `${e.viewport.width}x${e.viewport.height} ${e.how}${e.wide ? ' wide font' : ''}`;
/** The page time before taps 2, 3, ...: 2 to 5 taps, 0 to 300 ms apart. */
const RHYTHMS = [[100], [300, 300], [0, 150, 300], [300, 100, 200, 0]];

type Point = { x: number; y: number };
const tap = (page: Page, how: How, p: Point) => (how === 'mouse' ? page.mouse.click(p.x, p.y) : page.touchscreen.tap(p.x, p.y));
const centre = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
const on = (p: Point, b: Box) => p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
const at = async (el: Locator) => centre(await boxOf(el, 'button'));
/** A spot on `from` where `to` will be; the test would prove nothing without one. */
function overlap(from: Box, to: Box): Point {
  const x0 = Math.max(from.x, to.x), x1 = Math.min(from.x + from.width, to.x + to.width);
  const y0 = Math.max(from.y, to.y), y1 = Math.min(from.y + from.height, to.y + to.height);
  expect(x1 - x0 > 2 && y1 - y0 > 2, `${JSON.stringify(from)} and ${JSON.stringify(to)} must meet`).toBe(true);
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}
/** The part of a box that a finger can reach: the fixed nav covers the rest. */
async function aboveNav(page: Page, b: Box): Promise<Box> {
  const nav = await boxOf(page.locator('.nav'), 'nav');
  return { ...b, height: Math.min(b.height, nav.y - b.y) };
}
/** Scrolls so that `from` lies where `to` lay, as far as the page goes: fonts differ, so buttons need not meet unscrolled.
 * Only on a mounted screen (goToReady): before the mount `from` can match the old screen's button (#172). */
async function under(page: Page, from: Locator, to: Box): Promise<Box> {
  await from.evaluate((e, y) => window.scrollBy(0, e.getBoundingClientRect().y + e.getBoundingClientRect().height / 2 - y), centre(to).y);
  return boxOf(from, 'first button');
}

async function boot(page: Page, context: BrowserContext, baseURL: string | undefined, env: Pick<Env, 'viewport' | 'wide'>, hash = '') {
  await page.setViewportSize(env.viewport);
  if (env.wide) {
    // A constructed sheet: the app's CSP (style-src 'self') refuses an added <style> and stays as it is. The letter
    // spacing makes text wide where Verdana is not installed (Linux CI).
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
      const s = new CSSStyleSheet();
      s.replaceSync('* { font-family: Verdana, "DejaVu Sans", sans-serif !important; letter-spacing: 0.05em !important }');
      document.adoptedStyleSheets = [s];
    }));
  }
  await context.clock.install({ time: new Date(T) });
  await open(page, baseURL, hash);
  if (env.wide) {
    const used = await page.evaluate(() => [getComputedStyle(document.body).fontFamily, parseFloat(getComputedStyle(document.body).letterSpacing)] as const);
    expect(used[0]).toContain('Verdana');
    expect(used[1], 'the wide font is in use').toBeGreaterThan(0.5);
  }
}
const pause = (page: Page) => page.clock.pauseAt(T + MIN);
const run = (page: Page, ms: number) => page.clock.runFor(ms);
/** Waits for something that may need the page's timers, moving the paused clock as little as possible. */
const until = (page: Page, cond: () => Promise<boolean>) =>
  expect.poll(async () => {
    if (await cond()) return true;
    await run(page, 1);
    return false;
  }, { intervals: [20, 20, 50, 100] }).toBe(true);
/** Time for a write that should not have happened to show up. */
const settle = (page: Page) => page.waitForTimeout(150);

/** Tap, wait for what the tap brings, then the rest of the burst on the same spot. */
async function burst(page: Page, how: How, p: Point, gaps: readonly number[], arrived: () => Promise<unknown>) {
  await tap(page, how, p);
  await arrived();
  for (const gap of gaps) {
    await run(page, gap);
    await tap(page, how, p);
  }
}

const sides = async (page: Page, id: string) => segsOf(await entryOf(page, id)).map((s) => s.side);

test.describe('the findings', () => {
  ENVS.forEach((env, i) => {
    const gaps = RHYTHMS[i % RHYTHMS.length]!;
    const side = i % 2 === 0 ? 'Left' : 'Right';

    test(`F-04 ${named(env)}: quick taps on ${side} start the feed on that side and do not switch it`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL, env, '#/log/feed');
      await seedBreast(page, { start: T - HOUR });
      await goToReady(page, `#/log/feed/${ID_FEED}`);
      const target = await boxOf(btn(page, 'Switch to Right'), 'Switch');
      await deleteRaw(page, ID_FEED);
      await goToReady(page, '#/log/feed');
      const p = overlap(await under(page, btn(page, side), target), target);
      await pause(page);
      const other = side === 'Left' ? 'Right' : 'Left';
      await burst(page, env.how, p, gaps, () => expect(btn(page, `Switch to ${other}`)).toBeVisible());
      await settle(page);
      expect(on(p, await boxOf(btn(page, `Switch to ${other}`), 'Switch'))).toBe(true);
      const [feed] = await ofKind(page, 'feed');
      expect(segsOf(feed!).map((s) => s.side)).toEqual([side.toLowerCase()]);
      expect(feed).toMatchObject({ running: 1, localSeq: 1 });
      await run(page, 400);
      await tap(page, env.how, await at(btn(page, `Switch to ${other}`)));
      await expect.poll(() => sides(page, feed!.id)).toEqual([side.toLowerCase(), other.toLowerCase()]);
    });

    // Nap: the "Rate put-down" row, which a second tap opens and a third rates. Night: Skip.
    const type = i % 2 === 0 ? 'Nap' : 'Night';
    test(`F-15 ${named(env)}: quick taps on ${type} start the sleep and leave the rating alone`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL, env, '#/log/sleep');
      await seedSleep(page, { start: T - HOUR, type: type === 'Nap' ? 'nap' : 'night' });
      await goToReady(page, `#/log/sleep/${ID_SLEEP}`);
      const openRow = btn(page, 'Rate put-down (optional)');
      const target = await boxOf(type === 'Nap' ? openRow : skipBtn(page), type);
      let column: number | undefined;
      if (type === 'Nap') {
        await openRow.click();
        column = (await at(ratingBtn(page, 4))).x;
      }
      await deleteRaw(page, ID_SLEEP);
      await goToReady(page, '#/log/sleep');
      const spot = overlap(await under(page, btn(page, type), target), target);
      const p = { x: column ?? spot.x, y: spot.y };
      await pause(page);
      const shown = () => (type === 'Nap' ? openRow : skipBtn(page));
      await burst(page, env.how, p, type === 'Nap' ? [...gaps, 100] : gaps, () => expect(shown()).toBeVisible());
      await settle(page);
      await expect(shown()).toBeVisible(); // not opened, not skipped
      expect(on(p, await boxOf(shown(), type))).toBe(true);
      const [sleep] = await ofKind(page, 'sleep');
      expect(sleepDetails(sleep!).rating).toBeNull();
      expect(sleep).toMatchObject({ running: 1, localSeq: 1 });
      await run(page, 400);
      if (type === 'Nap') await tap(page, env.how, await at(openRow));
      await tap(page, env.how, await at(ratingBtn(page, 4)));
      await expect.poll(async () => sleepDetails(await entryOf(page, sleep!.id)).rating).toBe(4);
    });

    test(`F-15 ${named(env)}: quick taps on a night's Stop at Home leave the put-down question unanswered`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL, env);
      await seedSleep(page, { start: T - HOUR, type: 'night' });
      await page.reload();
      const stop = timers(page).getByRole('button', { name: 'Stop', exact: true });
      await stop.click();
      const target = await boxOf(ratingBtn(page, 1), 'rating 1');
      await deleteRaw(page, ID_SLEEP);
      await seedSleep(page, { start: T - HOUR, type: 'night' });
      await page.reload();
      await expect(stop).toBeVisible();
      const p = overlap(await boxOf(stop, 'Stop'), target);
      await pause(page);
      await burst(page, env.how, p, gaps, () => expect(ratingBtn(page, 1)).toBeVisible());
      await settle(page);
      await expect(ratingBtn(page, 1)).toBeVisible();
      expect(sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBeNull();
      await run(page, 400);
      await tap(page, env.how, await at(ratingBtn(page, 4)));
      await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBe(4);
    });

    // The running screen and Home's card in turn.
    const card = i % 2 === 1;
    test(`F-04 ${named(env)}: quick taps on Switch ${card ? 'on the card' : 'on the running screen'} switch once; ${card ? 'Stop does not wait' : 'Switch works after a pause'}`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL, env);
      await seedBreast(page, { start: T - HOUR });
      if (card) await page.reload();
      else await goToReady(page, `#/log/feed/${ID_FEED}`); // Home's card has a Switch of its own (#173)
      const sw = btn(page, 'Switch to Right');
      await expect(sw).toBeVisible();
      const p = await at(sw);
      await pause(page);
      // Later taps than the first gap, so that the label has changed under them.
      await burst(page, env.how, p, [100, ...gaps], () => until(page, async () => (await btn(page, 'Switch to Left').count()) === 1));
      await settle(page);
      expect(await sides(page, ID_FEED)).toEqual(['left', 'right']);
      if (card) {
        await tap(page, env.how, await at(btn(page, 'Stop')));
        await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
      } else {
        await run(page, 400);
        await tap(page, env.how, await at(btn(page, 'Switch to Left')));
        await expect.poll(() => sides(page, ID_FEED)).toEqual(['left', 'right', 'left']);
      }
    });
  });
});

test.describe('the wait to read: 800 ms since it came up or moved, and 400 ms since the last press', () => {
  const env = { viewport: LARGE, wide: false };
  const waits = (el: Locator) => expect(el).toHaveAttribute('aria-disabled', 'true');
  const ready = (el: Locator) => expect(el).not.toHaveAttribute('aria-disabled', 'true');
  const card = (page: Page, kind: 'sleep' | 'feed') => main(page).locator('.timer-card').filter({ has: page.locator(`a[href^="#/log/${kind}/"]`) });
  const stopOf = (c: Locator) => c.getByRole('button', { name: 'Stop', exact: true });

  for (const how of ['mouse', 'touch'] as const) {
    test(`F-04 ${how}: a quick burst does not get through Stop it and start new, steady taps 0.7 s apart do`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL, env, '#/log/sleep');
      await expect(btn(page, 'Nap')).toBeVisible();
      await pause(page); // before the seed, so the screen's second read does not see it (#163)
      await seedSleep(page, { start: T - HOUR });
      await btn(page, 'Nap').click();
      const replace = btn(page, 'Stop it and start new');
      await expect(replace).toBeVisible();
      const p = await at(replace);
      for (let n = 0; n < 4; n += 1) {
        await run(page, 300);
        await tap(page, how, p);
      }
      await settle(page);
      expect(await allEntries(page)).toHaveLength(1);
      await run(page, 700);
      await tap(page, how, p);
      await expect.poll(async () => (await allEntries(page)).length).toBe(2);
    });

    test(`F-04 ${how}: steady taps 0.7 s apart on a waiting card's Stop stop the timer at the second`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL, env);
      await seedSleep(page, { start: T - 2 * HOUR, type: 'night' });
      await seedBreast(page, { start: T - HOUR });
      await page.reload();
      await expect(main(page).locator('.timer-card')).toHaveCount(2);
      await pause(page);
      await stopOf(card(page, 'sleep')).click();
      await until(page, async () => (await main(page).locator('.timer-card').count()) === 1);
      await run(page, 400);
      await skipBtn(page).click(); // the question goes and the feed's card moves up
      const stop = stopOf(card(page, 'feed'));
      await waits(stop);
      const p = await at(stop);
      await run(page, 700);
      await tap(page, how, p);
      await settle(page);
      expect(await entryOf(page, ID_FEED)).toMatchObject({ running: 1 });
      await run(page, 700);
      await tap(page, how, p);
      await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
    });
  }

  // ---- cards moved by the place banner, the update banner, a refusal and the conflict bar's scroll
  async function twoCards(page: Page, context: BrowserContext, baseURL: string | undefined) {
    await boot(page, context, baseURL, env);
    await seedSleep(page, { start: T - 2 * HOUR, type: 'nap' });
    await seedBreast(page, { start: T - HOUR });
    await page.reload();
    await expect(main(page).locator('.timer-card')).toHaveCount(2);
  }
  /** The card moved: it waits, takes no tap, and is ready 800 ms later. */
  async function movedCard(page: Page, stop: Locator, id: string) {
    await waits(stop);
    await tap(page, 'touch', await at(stop));
    await settle(page);
    expect(await entryOf(page, id)).toMatchObject({ running: 1 });
    await run(page, 700); // the card moved within a few ms of the tap above
    await waits(stop);
    await run(page, 100);
    await ready(stop);
  }

  test('F-04 a card that a refusal above it moves waits to be read', async ({ page, context, baseURL }) => {
    await twoCards(page, context, baseURL);
    await pause(page);
    await patchRaw(page, ID_SLEEP, { running: 0, end: T - 20 * MIN, endZone: 'America/New_York' });
    await stopOf(card(page, 'sleep')).click();
    await expect(card(page, 'sleep').getByRole('alert')).toBeVisible();
    await movedCard(page, stopOf(card(page, 'feed')), ID_FEED);
  });

  test('F-04 a card that the place banner moves as it goes waits to be read', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, env);
    await addPlaces(page, baseURL, '#/settings', 'Gran');
    await main(page).locator('.place').filter({ hasText: 'Gran' }).getByRole('button', { name: 'Use as default' }).click();
    await seedBreast(page, { start: T - HOUR });
    await goTo(page, '#/');
    await page.reload();
    const stop = stopOf(card(page, 'feed'));
    const clearPlace = page.getByRole('button', { name: 'Clear', exact: true });
    await expect(clearPlace).toBeVisible();
    await expect(stop).toBeVisible();
    await run(page, 800);
    await pause(page);
    await ready(stop);
    await clearPlace.click();
    await until(page, async () => (await clearPlace.count()) === 0);
    await movedCard(page, stop, ID_FEED);
  });

  test('F-04 a card that the update banner moves waits to be read', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, env);
    await seedBreast(page, { start: T - HOUR });
    // Only a page that boots under a controller offers an update (ADR 0014), so the first worker must have claimed this
    // one before the reload; a reload while it is still installing gives no banner, ever.
    await page.evaluate(() => new Promise<void>((claimed) => {
      const sw = navigator.serviceWorker;
      if (sw.controller) claimed();
      else sw.addEventListener('controllerchange', () => claimed(), { once: true });
    }));
    await page.reload(); // controlled, as on any later launch (pwa-shell.spec.ts)
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller), 'page must start controlled').toBe(true);
    const stop = stopOf(card(page, 'feed'));
    await expect(stop).toBeVisible();
    await pause(page);
    await ready(stop);
    // A waiting worker, as a new deploy looks to the page (pwa-shell.spec.ts simulateUpdate).
    await page.evaluate(async () => {
      const reg = (await navigator.serviceWorker.getRegistration())!;
      await navigator.serviceWorker.register(new URL('sw.js?v=2', reg.scope).href, { scope: reg.scope });
    });
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    await movedCard(page, stop, ID_FEED);
  });

  test('F-04 a card that the conflict bar\'s scroll moves waits again from that scroll', async ({ page, context, baseURL }) => {
    await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (document.body.style.fontSize = '20px')));
    await boot(page, context, baseURL, { viewport: SMALL, wide: false }, '#/log/sleep');
    await expect(btn(page, 'Nap')).toBeVisible();
    // Paused around the seed, so the screen's second read does not see it (#163); the other tab needs a running clock.
    await page.clock.pauseAt(T + MIN / 2);
    await seedSleep(page, { start: T - HOUR });
    await page.clock.resume();
    const other = await context.newPage();
    await open(other, baseURL, `#/log/sleep/${ID_SLEEP}`);
    await page.bringToFront();
    await pause(page);
    const now = () => page.evaluate(() => performance.now());
    await btn(page, 'Nap').click();
    await expect(btn(page, 'Stop it and start new')).toBeVisible();
    const shownAt = await now();
    // A write through the app in another tab tells this screen, and the running sleep's card comes up above the bar.
    await other.getByRole('button', { name: 'Night', exact: true }).click();
    await other.getByRole('button', { name: 'Nap', exact: true }).click();
    const stop = stopOf(card(page, 'sleep'));
    await until(page, async () => (await stop.count()) === 1);
    const cameAt = await now();
    expect(cameAt - shownAt).toBeLessThan(300); // the card is up before the burst is over
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await run(page, shownAt + 400 - cameAt);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await run(page, 799);
    await waits(stop);
    await run(page, 1);
    await ready(stop);
  });
});

// ---- the sweep: other controls that save, change or delete and can come up under a tapping finger
test.describe('the sweep', () => {
  const nothingNew = async (page: Page, n: number) => {
    await settle(page);
    expect((await allEntries(page)).filter((e) => e.deleted === 0)).toHaveLength(n);
  };

  const CHOOSERS = [
    { env: ENVS[0]!, quick: 'Sleep', target: 'Night', hash: '#/log/sleep', req: 'F-02', adds: 'sleep' },
    { env: ENVS[5]!, quick: 'Feed', target: 'Left', hash: '#/log/feed', req: 'F-01', adds: 'feed' },
    { env: ENVS[7]!, quick: 'Diaper', target: 'Both', hash: '#/log/diaper', req: 'F-03', adds: 'diaper' },
    { env: ENVS[2]!, quick: 'Feed', target: /^Repeat last bottle/, hash: '#/log/feed', req: 'F-01', adds: 'bottle' },
  ] as const;
  // Diaper is not run at 320x568: there Both opens wholly or almost wholly under the nav, so no tap can reach both.
  for (const c of CHOOSERS) {
    test(`${c.req} ${named(c.env)}: quick taps on Home's ${c.quick} do not save through ${String(c.target)} on the screen that opens`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL, c.env);
      if (c.adds === 'bottle') await seedBottle(page, { start: T - 3 * HOUR });
      await goToReady(page, c.hash);
      const target = await boxOf(btn(page, c.target), 'target');
      await goToReady(page, '#/');
      const quick = main(page).locator(`[data-log-kind="${c.quick.toLowerCase()}"]`);
      await expect(quick).toBeVisible();
      await pause(page);
      const p = overlap(await under(page, quick, target), await aboveNav(page, target));
      await burst(page, c.env.how, p, RHYTHMS[2]!, () => expect(btn(page, c.target)).toBeVisible());
      await nothingNew(page, c.adds === 'bottle' ? 1 : 0);
      await run(page, 400);
      await tap(page, c.env.how, await at(btn(page, c.target)));
      await expect.poll(async () => (await allEntries(page)).length).toBe(c.adds === 'bottle' ? 2 : 1);
    });
  }

  for (const c of [{ env: ENVS[10]!, hash: '#/log/diaper', button: 'Both' }, { env: ENVS[1]!, hash: '#/log/feed/bottle', button: 'Save' }] as const) {
    test(`N-09 ${named(c.env)}: quick taps on ${c.button} do not reach the toast's Undo`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL, c.env);
      await seedBottle(page, { start: T - 3 * HOUR }); // the bottle form is filled in from it
      await goTo(page, c.hash);
      await btn(page, c.button).click();
      const target = await boxOf(undoBtn(page), 'Undo');
      await goToReady(page, c.hash);
      const before = (await allEntries(page)).length;
      const save = btn(page, c.button);
      await expect(save).toBeVisible();
      await pause(page);
      await run(page, 9000); // the measuring toast is gone
      const p = overlap(await under(page, save, target), target);
      await burst(page, c.env.how, p, RHYTHMS[1]!, () => expect(undoBtn(page)).toBeVisible());
      await nothingNew(page, before + 1);
      await run(page, 400);
      await tap(page, c.env.how, await at(undoBtn(page)));
      await nothingNew(page, before);
    });
  }

  test('N-09 a double tap on Undo does not reach the Stop that the toast covered', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, { viewport: LARGE, wide: false });
    await seedBreast(page, { start: T - HOUR });
    await goToReady(page, `#/log/feed/${ID_FEED}`);
    await expect(btn(page, 'Switch to Right')).toBeVisible();
    await pause(page);
    await btn(page, 'Switch to Right').click();
    await until(page, async () => (await undoBtn(page).count()) === 1);
    await run(page, 400);
    const p = overlap(await boxOf(undoBtn(page), 'Undo'), await boxOf(btn(page, 'Stop'), 'Stop'));
    await burst(page, 'touch', p, [200, 200], () => expect(toast(page)).toContainText('Undone'));
    await settle(page);
    expect(await entryOf(page, ID_FEED)).toMatchObject({ running: 1 });
    expect(await sides(page, ID_FEED)).toEqual(['left']);
  });

  // The banner's Clear writes a setting, and so does the Undo it brings up: that Undo is not one that only opens a screen.
  test("F-19 a burst does not reach the Undo of Clear that came up during it", async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, { viewport: LARGE, wide: false });
    await addPlaces(page, baseURL, '#/settings', 'Gran');
    await main(page).locator('.place').filter({ hasText: 'Gran' }).getByRole('button', { name: 'Use as default' }).click();
    await goTo(page, '#/');
    const clearPlace = page.getByRole('button', { name: 'Clear', exact: true });
    const undo = toast(page).getByRole('button', { name: 'Undo' });
    const stored = async () => (await getAll<{ key: string; value: { name: string } | null }>(page, 'sharedSettings')).find((x) => x.key === 'tempLocation')?.value?.name ?? null;
    await pause(page);
    await run(page, 9000); // any earlier toast is gone
    await clearPlace.click();
    await until(page, async () => (await undo.count()) === 1);
    const p = await at(undo);
    await run(page, 500);
    await undo.click();
    await until(page, async () => (await clearPlace.count()) === 1);
    await run(page, 9000);
    await page.evaluate(() => { // blank page under the spot, whatever the font
      document.querySelector('main')!.style.paddingBottom = '600px';
      window.scrollTo(0, document.body.scrollHeight);
    });
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button, a, label, input') ?? null, p), 'nothing to tap there yet').toBeNull();
    await tap(page, 'touch', p); // the burst begins with no toast
    await run(page, 100);
    await clearPlace.evaluate((b: HTMLElement) => b.click());
    await until(page, async () => (await undo.count()) === 1);
    await run(page, 100);
    expect(on(p, await boxOf(undo, 'Undo'))).toBe(true);
    await tap(page, 'touch', p);
    await settle(page);
    expect(await stored()).toBeNull();
    await run(page, 400);
    await tap(page, 'touch', p);
    await expect.poll(stored).toBe('Gran');
  });

  test('F-07 quick taps on a running timer\'s Delete do not reach its confirmation', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, { viewport: MID, wide: false });
    await seedSleep(page, { start: T - HOUR });
    await goTo(page, `#/log/sleep/${ID_SLEEP}`);
    const del = btn(page, 'Delete');
    await del.scrollIntoViewIfNeeded();
    const first = await boxOf(del, 'Delete');
    await del.click();
    const target = await boxOf(del, 'confirm');
    await run(page, 500);
    await btn(page, 'Cancel').click();
    await pause(page);
    const p = overlap(await boxOf(del, 'Delete'), target);
    expect(on(p, first)).toBe(true);
    await burst(page, 'touch', p, [100, 300], () => expect(btn(page, 'Cancel')).toBeVisible());
    await settle(page);
    expect(await entryOf(page, ID_SLEEP)).toMatchObject({ deleted: 0 });
    await run(page, 400);
    await tap(page, 'touch', p);
    await expect.poll(async () => (await entryOf(page, ID_SLEEP)).deleted).toBe(1);
  });

  test('F-22 quick taps on a catch-up row\'s remove button remove one row', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, { viewport: LARGE, wide: false }, '#/catch-up');
    await btn(page, '+ Diaper').click();
    await btn(page, '+ Diaper').click();
    const remove = btn(page, 'Remove this row').first();
    await page.evaluate(() => window.scrollTo(0, 0)); // unscrolled, so that the page cannot slide back as a row goes
    await pause(page);
    const p = await at(remove);
    await burst(page, 'touch', p, [150], () => expect(main(page).locator('.catch-row')).toHaveCount(1)); // a third tap would add a row
    expect(on(p, await boxOf(btn(page, 'Remove this row'), 'the other row'))).toBe(true);
    await settle(page);
    await expect(main(page).locator('.catch-row')).toHaveCount(1);
  });

  test('F-16 quick taps on a place\'s Remove do not confirm it', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, { viewport: LARGE, wide: false }); // here the confirmation's Remove lands on Remove
    await addPlaces(page, baseURL, '#/settings', 'Gran');
    const row = main(page).locator('.place').filter({ hasText: 'Gran' });
    const remove = row.getByRole('button', { name: 'Remove', exact: true });
    await remove.scrollIntoViewIfNeeded();
    await remove.click();
    const target = await boxOf(remove, 'confirm');
    await run(page, 500); // Cancel came up under that click
    await row.getByRole('button', { name: 'Cancel' }).click();
    await pause(page);
    const p = overlap(await boxOf(remove, 'Remove'), target);
    await burst(page, 'touch', p, [300], () => expect(row.getByRole('button', { name: 'Cancel' })).toBeVisible());
    expect(on(p, await boxOf(remove, 'confirm'))).toBe(true);
    await settle(page);
    expect((await getAll<{ name: string; deleted: number }>(page, 'places')).find((x) => x.name === 'Gran')).toMatchObject({ deleted: 0 });
  });

  test('D-09 quick taps on Export do not reach "Save file"', async ({ page, context, baseURL }) => {
    // "Save file" shares on Apple devices and downloads elsewhere (ADR 0063): both ways out are counted.
    await installShareStub(page, 'share');
    const downloads: string[] = [];
    page.on('download', (d) => downloads.push(d.suggestedFilename()));
    await boot(page, context, baseURL, { viewport: LARGE, wide: false }, '#/settings');
    const platform = sharePlatform(await page.evaluate(() => navigator.userAgent));
    const files = async () => [(await sharedFiles(page)).length, downloads.length];
    const exportBtn = btn(page, 'Export backup (JSON)');
    await exportBtn.click();
    const save = btn(page, 'Save file');
    const target = await boxOf(save, 'Save file');
    await run(page, 500);
    await btn(page, 'Cancel').click();
    await pause(page);
    const p = overlap(await under(page, exportBtn, target), target);
    await burst(page, 'touch', p, [100, 300], () => expect(save).toBeVisible());
    expect(on(p, await boxOf(save, 'Save file'))).toBe(true);
    await settle(page);
    expect(await files()).toEqual([0, 0]);
    // A share or download is asynchronous: a deliberate Save must then give exactly one file, so no tap of the burst had made one.
    await run(page, 500);
    await save.click();
    await run(page, 500);
    await until(page, () => main(page).getByText(savedText(platform, 'json'), { exact: true }).isVisible());
    await expect.poll(files).toEqual(platform === 'apple' ? [1, 0] : [0, 1]);
  });
});

// ---- normal use is not slowed
test.describe('normal use', () => {
  [ENVS[1]!, ENVS[2]!, ENVS[5]!, ENVS[6]!, ENVS[9]!, ENVS[11]!].forEach((env, i) => {
    const type = i % 2 === 0 ? 'Wet' : 'Dirty';
    test(`N-01 ${named(env)}: a diaper is 2 taps, ${type} 250 ms after Diaper`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL, env);
      const quick = main(page).locator('[data-log-kind="diaper"]');
      await expect(quick).toBeVisible();
      await pause(page);
      await quick.evaluate((e) => e.scrollIntoView({ block: 'end' }));
      await page.evaluate(() => window.scrollBy(0, document.querySelector('.nav')!.getBoundingClientRect().height + 8));
      const first = await at(quick);
      await tap(page, env.how, first);
      await expect(btn(page, type)).toBeVisible();
      // Where the button lies under the first tap (some fonts at 320x568), 250 ms cannot be told from a double tap and
      // is ignored by design (ADR 0050): there the parent's second tap comes after the burst.
      const second = await at(btn(page, type));
      const sameSpot = Math.abs(second.x - first.x) <= 24 && Math.abs(second.y - first.y) <= 24;
      await run(page, sameSpot ? 400 : 250);
      await tap(page, env.how, second);
      await expect.poll(async () => (await ofKind(page, 'diaper')).length).toBe(1);
    });
  });

  test('F-13 five quick taps on a stepper count five', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, { viewport: LARGE, wide: false });
    await seedBottle(page, { start: T - 3 * HOUR }); // the box starts filled in
    await goTo(page, '#/log/feed/bottle');
    const box = main(page).getByRole('textbox', { name: /^Amount/ });
    const more = btn(page, /^More: Amount/);
    await expect(more).toBeVisible();
    await pause(page);
    const before = await box.inputValue();
    await more.click();
    const step = Number(await box.inputValue()) - Number(before);
    expect(step).toBeGreaterThan(0);
    const p = await at(more);
    for (let n = 0; n < 4; n += 1) {
      await run(page, 100);
      await tap(page, 'touch', p);
    }
    expect(Number(await box.inputValue())).toBeCloseTo(Number(before) + 5 * step);
  });

  test('S-13 quick taps on the timeline\'s Previous day go back a day each', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, { viewport: LARGE, wide: false }, '#/timeline');
    const prev = btn(page, 'Previous day');
    await expect(prev).toBeVisible();
    await pause(page);
    const p = await at(prev);
    for (const [day, title] of [['2027-01-14', 'Yesterday'], ['2027-01-13', 'Wed, Jan 13'], ['2027-01-12', 'Tue, Jan 12']] as const) {
      await run(page, 200);
      await tap(page, 'touch', p);
      await expect(page).toHaveURL(new RegExp(`#/timeline/${day}$`));
      // The new day has loaded. Its title, not any title: the hash changes before the new screen is up, and until then
      // the old screen's title is still there (Chromium, #249).
      await until(page, async () => (await main(page).locator('.day-title').textContent()) === title);
    }
  });

  test('F-15 a rating tapped 150 ms after another is taken', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL, { viewport: SMALL, wide: true });
    await seedSleep(page, { start: T - HOUR, type: 'night' });
    await goTo(page, `#/log/sleep/${ID_SLEEP}`);
    await expect(ratingBtn(page, 2)).toBeVisible();
    await pause(page);
    await tap(page, 'touch', await at(ratingBtn(page, 2)));
    await run(page, 150);
    await tap(page, 'touch', await at(ratingBtn(page, 4)));
    await expect.poll(async () => sleepDetails(await entryOf(page, ID_SLEEP)).rating).toBe(4);
  });
});

test('F-04 a click with no press of its own, as an assistive technology sends, is never ignored', async ({ page, context, baseURL }) => {
  await boot(page, context, baseURL, { viewport: LARGE, wide: false }, '#/log/feed');
  await expect(btn(page, 'Left')).toBeVisible();
  await pause(page);
  await btn(page, 'Left').click();
  await expect(btn(page, 'Switch to Right')).toBeVisible();
  await btn(page, 'Switch to Right').evaluate((b: HTMLElement) => b.click());
  await expect.poll(async () => (await ofKind(page, 'feed')).map((e) => segsOf(e).length)).toEqual([2]);
});
