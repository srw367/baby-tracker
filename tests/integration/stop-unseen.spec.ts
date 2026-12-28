// #137: a running timer is never stopped by a tap the parent began before they could read which timer it is.
// The "already running" bar and a timer card that comes up on an open screen take no press until they have been read.
// The page clock is paused, so every gap between taps is exact whatever the machine load. Synthetic data only.
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import {
  FEED_URL, HOUR, ID_FEED, ID_SLEEP, MIN, SLEEP_URL, T,
  addCommentBtn, allEntries, backBtn, boxOf, btn, commentBox, deleteRaw, entryOf, goTo, main, open, openComment, patchRaw, seedBreast, seedSleep, segsOf, timers, toast, type Box,
} from './support';

test.use({ timezoneId: 'America/New_York' });

const VIEWPORTS = [{ width: 390, height: 664 }, { width: 375, height: 667 }, { width: 320, height: 568 }] as const;
const NEW_ID = '99999999-9999-4999-8999-999999999999';
const NEW_START = T - 10 * MIN;

type Kind = 'sleep' | 'feed';
const CHOICES = [
  { button: 'Nap', kind: 'sleep' },
  { button: 'Night', kind: 'sleep' },
  { button: 'Left', kind: 'feed' },
  { button: 'Right', kind: 'feed' },
] as const;
const oldId = (k: Kind) => (k === 'sleep' ? ID_SLEEP : ID_FEED);
const seed = (page: Page, k: Kind, id = oldId(k), start = T - HOUR) =>
  k === 'sleep' ? seedSleep(page, { id, start }) : seedBreast(page, { id, start });
const replaceBtn = (page: Page) => btn(page, 'Stop it and start new');
const openIt = (page: Page) => btn(page, 'Open it');
const waits = (el: Locator) => expect(el).toHaveAttribute('aria-disabled', 'true');
const ready = (el: Locator) => expect(el).not.toHaveAttribute('aria-disabled', 'true');

/** The page clock runs while screens load, then stands still until runFor. */
async function boot(page: Page, context: BrowserContext, baseURL: string | undefined, hash = '') {
  await context.clock.install({ time: new Date(T) });
  await open(page, baseURL, hash);
}
const pause = (page: Page) => page.clock.pauseAt(T + MIN);
const run = (page: Page, ms: number) => page.clock.runFor(ms);

/** Still the same one record, running and unwritten. Real time is given first, so a stop on its way would be seen. */
async function stillRunning(page: Page, id: string, count = 1) {
  await page.waitForTimeout(250);
  expect(await allEntries(page)).toHaveLength(count);
  expect(await entryOf(page, id)).toMatchObject({ running: 1, end: null, localSeq: 1 });
}

type How = 'mouse' | 'touch';
type Point = { x: number; y: number };
const tap = (page: Page, how: How, p: Point) => (how === 'mouse' ? page.mouse.click(p.x, p.y) : page.touchscreen.tap(p.x, p.y));
const centre = (b: Box): Point => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });
/** A spot on `from` where `to` will be: the worst place for a double tap. The centre of `from` when they do not meet. */
function overlap(from: Box, to: Box): Point {
  const x0 = Math.max(from.x, to.x), x1 = Math.min(from.x + from.width, to.x + to.width);
  const y0 = Math.max(from.y, to.y), y1 = Math.min(from.y + from.height, to.y + to.height);
  return x1 - x0 > 2 && y1 - y0 > 2 ? { x: (x0 + x1) / 2, y: (y0 + y1) / 2 } : centre(from);
}

/** Where a button lies with the page not scrolled: a bar that does not fit is scrolled into view a moment later. */
async function unscrolledBox(el: Locator, label: string): Promise<Box> {
  await expect(el, `${label} must be visible`).toBeVisible();
  return el.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.x, y: r.y + window.scrollY, width: r.width, height: r.height };
  });
}

/** The whole bar is on screen, clear of the fixed nav by the 8 px its scroll margin leaves. */
const barFits = (page: Page) =>
  page.evaluate(() => {
    const r = document.querySelector('.conflict-bar')!.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= document.querySelector('.nav')!.getBoundingClientRect().top - 8;
  });
/** A bar that does not fit is brought into view once the burst is over (400 ms with no press); its waits count from then. */
async function bringIn(page: Page): Promise<boolean> {
  if (await barFits(page)) return false;
  await run(page, 400);
  await expect.poll(() => barFits(page)).toBe(true);
  return true;
}

/** The stale chooser (the running timer was written behind its back), and where its button and then the bar's lie. */
async function stale(page: Page, context: BrowserContext, baseURL: string | undefined, kind: Kind, button: string) {
  await boot(page, context, baseURL, `#/log/${kind}`);
  await expect(btn(page, button)).toBeVisible();
  // Before each seed the clock is paused, so the screen's second read is already started and does not see it (#159).
  await page.clock.pauseAt(T + MIN / 2);
  await seed(page, kind);
  const first = await boxOf(btn(page, button), button);
  await btn(page, button).click();
  const bar = { replace: await unscrolledBox(replaceBtn(page), 'replace'), open: await unscrolledBox(openIt(page), 'open it') };
  // Again from a fresh screen, so the burst starts where a parent's would.
  await deleteRaw(page, oldId(kind));
  await page.clock.resume(); // no page can start on a paused clock
  await open(page, baseURL, `#/log/${kind}`);
  await expect(btn(page, button)).toBeVisible();
  await pause(page);
  await seed(page, kind);
  return { first, ...bar };
}

/**
 * Two to five taps on one spot, 0 to 300 ms apart. The first brings the bar; the second follows at once, the rest once the
 * bar is there. `gaps` are the page time before taps 3 to 5.
 */
async function burst(page: Page, how: How, p: Point, gaps: readonly number[]) {
  await tap(page, how, p);
  await tap(page, how, p);
  await expect(replaceBtn(page)).toBeVisible();
  for (const gap of gaps) {
    await run(page, gap);
    await tap(page, how, p);
  }
}
const GAPS: Record<How, number[]> = { touch: [100, 300, 300], mouse: [300, 0, 200] };

for (const viewport of VIEWPORTS) {
  test.describe(`${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    for (const how of ['mouse', 'touch'] as const) {
      for (const c of CHOICES) {
        test(`F-04 ${c.button} on a stale screen, quick ${how} taps: the running ${c.kind} is not stopped; a tap after the wait replaces it`, async ({ page, context, baseURL }) => {
          const at = await stale(page, context, baseURL, c.kind, c.button);
          await burst(page, how, overlap(at.first, at.replace), GAPS[how]);
          await stillRunning(page, oldId(c.kind));
          // Left to wait (#143): 800 ms from a scroll into view; else 400 ms from the last tap, the bar being 500 ms old.
          const left = (await bringIn(page)) ? 800 : 400;
          await waits(replaceBtn(page));
          await run(page, left - 1);
          await waits(replaceBtn(page));
          await run(page, 1);
          await ready(replaceBtn(page));
          await tap(page, how, centre(await boxOf(replaceBtn(page), 'replace')));
          await expect.poll(async () => (await allEntries(page)).length).toBe(2);
          expect(await entryOf(page, oldId(c.kind))).toMatchObject({ running: 0 });
          const added = (await allEntries(page)).find((e) => e.id !== oldId(c.kind))!;
          expect(added).toMatchObject({ running: 1, kind: c.kind });
          if (c.kind === 'sleep') expect(added.details).toMatchObject({ type: c.button.toLowerCase() });
          else expect(segsOf(added).map((s) => s.side)).toEqual([c.button.toLowerCase()]);
        });
      }

      for (const kind of ['sleep', 'feed'] as const) {
        test(`F-04 ${kind} bar redrawn for another timer, quick ${how} taps: the new ${kind} is not stopped; a tap after the wait replaces it`, async ({ page, context, baseURL }) => {
          const button = kind === 'sleep' ? 'Nap' : 'Left';
          await boot(page, context, baseURL, `#/log/${kind}`);
          await expect(btn(page, button)).toBeVisible();
          await page.clock.pauseAt(T + MIN / 2); // as in stale(): the second read does not see the seed (#163)
          await seed(page, kind);
          await btn(page, button).click();
          await expect(replaceBtn(page)).toBeVisible();
          await pause(page);
          await run(page, 800);
          await ready(replaceBtn(page));
          // Another tab: the timer this bar shows is stopped and a new one runs. The screen is not told.
          await patchRaw(page, oldId(kind), { running: 0, end: T - 20 * MIN, endZone: 'America/New_York' }, kind === 'feed' ? { segments: [{ side: 'left', start: T - HOUR, startZone: 'America/New_York', end: T - 20 * MIN, endZone: 'America/New_York' }] } : undefined);
          await seed(page, kind, NEW_ID, NEW_START);
          const p = centre(await boxOf(replaceBtn(page), 'replace'));
          await tap(page, how, p);
          await expect(page.getByText(`A different ${kind} is already running since 9:50 PM.`)).toBeVisible();
          for (const gap of [0, ...GAPS[how]]) {
            await run(page, gap);
            await tap(page, how, p);
          }
          await stillRunning(page, NEW_ID, 2);
          await bringIn(page);
          await run(page, 800);
          await ready(replaceBtn(page));
          await tap(page, how, centre(await boxOf(replaceBtn(page), 'replace')));
          await expect.poll(async () => (await allEntries(page)).length).toBe(3);
          expect(await entryOf(page, NEW_ID)).toMatchObject({ running: 0 });
        });
      }

      for (const c of CHOICES) {
        test(`F-04 ${c.button}, quick ${how} taps over Open it: the screen is not left; Open it works once the taps stop`, async ({ page, context, baseURL }) => {
          const at = await stale(page, context, baseURL, c.kind, c.button);
          await burst(page, how, overlap(at.first, at.open), GAPS[how]);
          await page.waitForTimeout(250);
          await expect(page).toHaveURL(new RegExp(`#/log/${c.kind}$`));
          await stillRunning(page, oldId(c.kind));
          const scrolled = await bringIn(page);
          await run(page, 400);
          await ready(openIt(page));
          // Stop it and start new also needs to be 800 ms up (#143), which it is by now unless the scroll started it again.
          await (scrolled ? waits : ready)(replaceBtn(page));
          await tap(page, how, centre(await boxOf(openIt(page), 'open it')));
          await expect(page).toHaveURL(c.kind === 'sleep' ? SLEEP_URL : FEED_URL);
          await stillRunning(page, oldId(c.kind));
        });
      }
    }
  });
}

// Large text on a small phone (or wider fonts, as on the CI machine): the bar comes up partly under the nav.
test.describe('320x568 with large text', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  for (const how of ['mouse', 'touch'] as const) {
    for (const c of [CHOICES[0], CHOICES[2]]) {
      test(`F-04 ${c.button}, ${how}: the bar is brought into view only after the burst, and its waits count from then`, async ({ page, context, baseURL }) => {
        await page.addInitScript(() => document.addEventListener('DOMContentLoaded', () => (document.body.style.fontSize = '20px')));
        const at = await stale(page, context, baseURL, c.kind, c.button);
        await burst(page, how, centre(at.first), GAPS[how]);
        const scrolled = () => page.evaluate(() => window.scrollY);
        expect(await barFits(page)).toBe(false); // otherwise this screen tests nothing
        await run(page, 399);
        expect(await scrolled()).toBe(0); // nothing moves under the finger while the taps may go on
        await run(page, 1);
        await expect.poll(() => barFits(page)).toBe(true);
        await run(page, 399);
        await waits(openIt(page));
        await run(page, 1);
        await ready(openIt(page));
        await run(page, 399);
        await waits(replaceBtn(page));
        await run(page, 1);
        await ready(replaceBtn(page));
        await stillRunning(page, oldId(c.kind));
        await tap(page, how, centre(await boxOf(replaceBtn(page), 'replace')));
        await expect.poll(async () => (await allEntries(page)).length).toBe(2);
        expect(await entryOf(page, oldId(c.kind))).toMatchObject({ running: 0 });
      });
    }
  }
});

test.describe('the wait itself', () => {
  test.use({ viewport: { width: 390, height: 664 } });

  const bar = async (page: Page, context: BrowserContext, baseURL: string | undefined) => {
    await boot(page, context, baseURL, '#/log/sleep');
    await expect(btn(page, 'Nap')).toBeVisible();
    await pause(page); // before the seed, so the screen's second read does not see it (#163)
    await seed(page, 'sleep');
    await btn(page, 'Nap').click();
    await expect(replaceBtn(page)).toBeVisible();
    await waits(replaceBtn(page));
  };
  const replaced = async (page: Page) => {
    await expect.poll(async () => (await allEntries(page)).length).toBe(2);
    expect(await entryOf(page, ID_SLEEP)).toMatchObject({ running: 0 });
  };

  test('F-04 Stop it and start new looks disabled until the wait is over', async ({ page, context, baseURL }) => {
    await bar(page, context, baseURL);
    await expect(replaceBtn(page)).toHaveCSS('opacity', '0.5');
    await expect(openIt(page)).toHaveCSS('opacity', '1');
    await expect(replaceBtn(page)).toBeDisabled(); // as assistive technology reads it
    await run(page, 800);
    await expect(replaceBtn(page)).toBeEnabled();
    await expect(replaceBtn(page)).toHaveCSS('opacity', '1');
  });

  test('F-04 a press late in the wait holds it for 400 ms after that press', async ({ page, context, baseURL }) => {
    await bar(page, context, baseURL);
    await run(page, 700);
    await main(page).getByRole('heading', { name: 'Sleep' }).click();
    await run(page, 399);
    await waits(replaceBtn(page));
    await run(page, 1);
    await ready(replaceBtn(page));
  });

  test('F-04 a press early in the wait does not add to it, and Open it waits only 400 ms', async ({ page, context, baseURL }) => {
    await bar(page, context, baseURL);
    await run(page, 100);
    await main(page).getByRole('heading', { name: 'Sleep' }).click();
    await run(page, 399);
    await waits(openIt(page));
    await run(page, 1);
    await ready(openIt(page));
    await run(page, 299);
    await waits(replaceBtn(page));
    await run(page, 1);
    await ready(replaceBtn(page));
  });

  test('F-04 a press begun before the wait is over does not count when released after it', async ({ page, context, baseURL }) => {
    await bar(page, context, baseURL);
    const p = centre(await boxOf(replaceBtn(page), 'replace'));
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    await run(page, 900);
    await ready(replaceBtn(page));
    await page.mouse.up();
    await stillRunning(page, ID_SLEEP);
    await page.mouse.click(p.x, p.y);
    await replaced(page);
  });

  test('F-04 a press that turns into a scroll does not cost the next click that has no press', async ({ page, context, baseURL }) => {
    await bar(page, context, baseURL);
    await replaceBtn(page).dispatchEvent('pointerdown');
    await replaceBtn(page).dispatchEvent('pointercancel');
    await run(page, 800);
    await ready(replaceBtn(page));
    await replaceBtn(page).evaluate((b: HTMLElement) => b.click()); // no pointer or key event first, as VoiceOver may
    await replaced(page);
  });

  for (const key of ['Enter', ' '] as const) {
    test(`F-04 keyboard ${key === ' ' ? 'Space' : key}: refused during the wait and when held across it, taken after`, async ({ page, context, baseURL }) => {
      await bar(page, context, baseURL);
      await replaceBtn(page).focus();
      await page.keyboard.press(key);
      await page.keyboard.down(key);
      await run(page, 900);
      await page.keyboard.down(key); // the key repeats
      await page.keyboard.up(key);
      await stillRunning(page, ID_SLEEP);
      await run(page, 800);
      await ready(replaceBtn(page));
      await page.keyboard.press(key);
      await replaced(page);
    });
  }
});

// ---- the running timer's card on the Feed, Sleep and Home screens
test.describe('timer card', () => {
  test.use({ viewport: { width: 390, height: 664 } });
  const card = (page: Page) => main(page).locator('.timer-card');
  const cardBtn = (page: Page, name: string) => card(page).getByRole('button', { name, exact: true });

  /**
   * Before a write behind a card's back. The Feed and Sleep screens draw the card from a first read, then their live query
   * reads again a moment later; if that read saw the write, the card would rightly change before the tap (#159). Pausing
   * the clock runs what is due, so that read starts before the write, and nothing reads again. Home has one read only.
   */
  const holdCard = async (page: Page, hash: string) => {
    if (hash !== '') await pause(page);
  };

  for (const where of [{ name: 'Sleep', hash: '#/log/sleep' }, { name: 'Home', hash: '' }] as const) {
    test(`F-04 ${where.name}: a timer that was on screen all along stops at once`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL);
      await seed(page, 'sleep');
      await goTo(page, where.hash);
      await page.reload();
      await expect(cardBtn(page, 'Stop')).toBeVisible();
      await pause(page);
      await ready(cardBtn(page, 'Stop'));
      await cardBtn(page, 'Stop').tap();
      await expect.poll(async () => (await entryOf(page, ID_SLEEP)).running).toBe(0);
    });

    test(`F-04 ${where.name}: the card of a timer stopped behind its back says so when Stop is tapped`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL);
      await seed(page, 'sleep');
      await goTo(page, where.hash);
      await page.reload();
      await expect(cardBtn(page, 'Stop')).toBeVisible();
      await holdCard(page, where.hash);
      await patchRaw(page, ID_SLEEP, { running: 0, end: T - 20 * MIN, endZone: 'America/New_York' });
      await cardBtn(page, 'Stop').tap();
      await expect(card(page).getByRole('alert')).toHaveText('This timer is no longer running.');
      expect(await entryOf(page, ID_SLEEP)).toMatchObject({ end: T - 20 * MIN, localSeq: 1 });
    });

    test(`F-04 ${where.name}: Switch on a card whose feed was already switched stores nothing and says so`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL);
      await seed(page, 'feed');
      await goTo(page, where.name === 'Home' ? '' : '#/log/feed');
      await page.reload();
      await expect(cardBtn(page, 'Switch to Right')).toBeVisible();
      await holdCard(page, where.name === 'Home' ? '' : '#/log/feed');
      const zone = 'America/New_York';
      await patchRaw(page, ID_FEED, {}, { segments: [
        { side: 'left', start: T - HOUR, startZone: zone, end: T - MIN, endZone: zone },
        { side: 'right', start: T - MIN, startZone: zone, end: null, endZone: null },
      ] });
      await cardBtn(page, 'Switch to Right').tap();
      await expect(toast(page)).toContainText('Already on Right');
      const e = await entryOf(page, ID_FEED);
      expect(e.localSeq).toBe(1);
      expect(segsOf(e).map((s) => s.side)).toEqual(['left', 'right']);
    });
  }

  /** Another tab stops the old sleep, starts a new one and then writes to it, which is what tells the other screens. */
  async function otherTabReplaces(page: Page, other: Page) {
    await patchRaw(other, ID_SLEEP, { running: 0, end: T - 20 * MIN, endZone: 'America/New_York' });
    await seed(other, 'sleep', NEW_ID, NEW_START);
    await goTo(other, `#/log/sleep/${NEW_ID}`);
    // The clock is stopped for both tabs, and the comment box shows only once the places are read, which takes a timer (#189).
    await expect
      .poll(async () => {
        await run(other, 1);
        return addCommentBtn(other).or(commentBox(other)).isVisible();
      })
      .toBe(true);
    await (await openComment(other)).fill('theirs');
    await commentBox(other).blur();
    await expect.poll(async () => (await entryOf(other, NEW_ID)).comment).toBe('theirs');
    await page.bringToFront();
  }
  /** The second tab is opened while the clock still runs (no page can start on a paused one), then the clock stops. */
  async function secondTab(page: Page, context: BrowserContext, baseURL: string | undefined) {
    const other = await context.newPage();
    await open(other, baseURL);
    await page.bringToFront();
    await pause(page);
    return other;
  }
  const showsNew = (page: Page) =>
    expect
      .poll(async () => {
        await run(page, 1);
        return card(page).getByRole('link').getAttribute('href');
      })
      .toBe(`#/log/sleep/${NEW_ID}`);

  for (const how of ['mouse', 'touch'] as const) {
    test(`F-04 Sleep: a card changed to another timer takes no quick ${how} taps, then acts on the timer it shows`, async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL);
      await seed(page, 'sleep');
      await goTo(page, '#/log/sleep');
      await expect(cardBtn(page, 'Stop')).toBeVisible();
      await otherTabReplaces(page, await secondTab(page, context, baseURL));
      await showsNew(page);
      await waits(cardBtn(page, 'Stop'));
      const p = centre(await boxOf(cardBtn(page, 'Stop'), 'Stop'));
      for (const gap of [0, 0, 150, 300, 300]) {
        await run(page, gap);
        await tap(page, how, p);
      }
      await page.waitForTimeout(250);
      expect(await entryOf(page, NEW_ID)).toMatchObject({ running: 1, end: null, comment: 'theirs' });
      await run(page, 800);
      await ready(cardBtn(page, 'Stop'));
      await tap(page, how, centre(await boxOf(cardBtn(page, 'Stop'), 'Stop')));
      await expect.poll(async () => (await entryOf(page, NEW_ID)).running).toBe(0);
    });
  }

  test('F-04 Home: a card changed to another timer takes no press until it has been read, and Open goes to that timer', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL);
    await seed(page, 'sleep');
    await page.reload();
    await expect(cardBtn(page, 'Stop')).toBeVisible();
    await otherTabReplaces(page, await secondTab(page, context, baseURL));
    await showsNew(page);
    await expect(timers(page).locator('.timer-card')).toHaveCount(1);
    await waits(cardBtn(page, 'Stop'));
    await run(page, 800);
    await cardBtn(page, 'Stop').tap();
    await expect.poll(async () => (await entryOf(page, NEW_ID)).running).toBe(0);
  });

  test('F-04 Home: after Switch the card of the same feed stops without a wait', async ({ page, context, baseURL }) => {
    await boot(page, context, baseURL);
    await seed(page, 'feed');
    await page.reload();
    await expect(cardBtn(page, 'Switch to Right')).toBeVisible();
    await pause(page);
    await cardBtn(page, 'Switch to Right').tap();
    await expect
      .poll(async () => {
        await run(page, 1);
        return cardBtn(page, 'Switch to Left').count();
      })
      .toBe(1);
    await ready(cardBtn(page, 'Stop'));
    await cardBtn(page, 'Stop').tap();
    await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
  });
});

// ---- a card that moves, or lands under the finger as its screen opens, waits too (#141)
test.describe('timer card under the finger', () => {
  const cards = (page: Page) => main(page).locator('.timer-card');
  const cardOf = (page: Page, id: string, kind: Kind) => cards(page).filter({ has: page.locator(`a[href="#/log/${kind}/${id}"]`) });
  const inCard = (card: Locator, name: string) => card.getByRole('button', { name, exact: true });
  const untouchedFeed = async (page: Page) => {
    await page.waitForTimeout(250);
    const e = await entryOf(page, ID_FEED);
    expect(e).toMatchObject({ running: 1, localSeq: 1 });
    expect(segsOf(e).map((s) => s.side)).toEqual(['left']);
  };
  /** Home with a sleep and a breast feed running; the one that started first is on top. */
  async function home(page: Page, context: BrowserContext, baseURL: string | undefined, top: Kind, type: 'nap' | 'night' = 'nap') {
    await boot(page, context, baseURL);
    await seedSleep(page, { id: ID_SLEEP, start: T - (top === 'sleep' ? 2 : 1) * HOUR, type });
    await seedBreast(page, { id: ID_FEED, start: T - (top === 'feed' ? 2 : 1) * HOUR });
    await page.reload();
    await expect(cards(page)).toHaveCount(2);
    await pause(page);
    return { sleep: cardOf(page, ID_SLEEP, 'sleep'), feed: cardOf(page, ID_FEED, 'feed') };
  }
  const oneCard = (page: Page) =>
    expect
      .poll(async () => {
        await run(page, 1);
        return cards(page).count();
      })
      .toBe(1);

  test.describe('390x664', () => {
    test.use({ viewport: { width: 390, height: 664 } });

    for (const how of ['mouse', 'touch'] as const) {
      test(`F-04 Home, quick ${how} taps on a sleep's Stop: the feed card that takes its place is not switched or stopped`, async ({ page, context, baseURL }) => {
        const { sleep, feed } = await home(page, context, baseURL, 'sleep');
        const stop = await boxOf(inCard(sleep, 'Stop'), 'Stop');
        const sw = await boxOf(inCard(feed, 'Switch to Right'), 'Switch');
        const up = (await boxOf(feed, 'feed card')).y - (await boxOf(sleep, 'sleep card')).y;
        const p = overlap(stop, { ...sw, y: sw.y - up });
        await tap(page, how, p);
        await oneCard(page);
        const moved = await boxOf(inCard(feed, 'Switch to Right'), 'Switch');
        expect(p.y >= moved.y && p.y <= moved.y + moved.height).toBe(true); // otherwise this tests nothing
        for (const gap of [0, ...GAPS[how]]) {
          await run(page, gap);
          await tap(page, how, p);
        }
        await untouchedFeed(page);
        await waits(inCard(feed, 'Switch to Right'));
        await waits(inCard(feed, 'Stop'));
        await run(page, 399); // the card moved 500 ms or more ago: 400 ms from the last tap is left (#143)
        await waits(inCard(feed, 'Switch to Right'));
        await run(page, 1);
        await ready(inCard(feed, 'Switch to Right'));
        await ready(inCard(feed, 'Stop'));
        await tap(page, how, centre(await boxOf(inCard(feed, 'Stop'), 'Stop')));
        await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
      });
    }

    test('F-04 Home: a card that stays put while the one below goes takes Switch and Stop at the first tap', async ({ page, context, baseURL }) => {
      const { sleep, feed } = await home(page, context, baseURL, 'feed');
      await inCard(sleep, 'Stop').tap();
      await oneCard(page);
      await ready(inCard(feed, 'Switch to Right'));
      await ready(inCard(feed, 'Stop'));
      await inCard(feed, 'Stop').tap();
      await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
    });

    test('F-04 Home: the card that moves up when the put-down question goes waits to be read', async ({ page, context, baseURL }) => {
      const { sleep, feed } = await home(page, context, baseURL, 'sleep', 'night');
      await inCard(sleep, 'Stop').tap();
      await oneCard(page);
      await run(page, 800);
      await ready(inCard(feed, 'Stop'));
      await page.getByRole('button', { name: 'Skip', exact: true }).tap();
      await waits(inCard(feed, 'Switch to Right'));
      await waits(inCard(feed, 'Stop'));
      await run(page, 800);
      await ready(inCard(feed, 'Stop'));
    });

    test('F-04 Home opened by Back: the card under that tap waits, and a second tap stays on Home', async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL);
      await seed(page, 'sleep');
      await goTo(page, '#/log/sleep');
      await page.reload();
      await expect(cards(page)).toHaveCount(1);
      const back = await boxOf(backBtn(page), 'Back');
      await goTo(page, '#/');
      await expect(timers(page).locator('.timer-card')).toHaveCount(1);
      const link = await boxOf(timers(page).getByRole('link'), 'card');
      await goTo(page, '#/log/sleep');
      await expect(backBtn(page)).toBeVisible();
      await pause(page);
      const p = overlap(back, link);
      await page.touchscreen.tap(p.x, p.y);
      await oneCard(page);
      await page.touchscreen.tap(p.x, p.y);
      await page.waitForTimeout(250);
      await expect(timers(page).locator('.timer-card')).toHaveCount(1);
      await waits(inCard(cards(page), 'Stop'));
      await run(page, 800);
      await ready(inCard(cards(page), 'Stop'));
    });

    test('F-04 Feed opened by a tap away from the card: Switch and Stop work at the first tap', async ({ page, context, baseURL }) => {
      await boot(page, context, baseURL);
      await seed(page, 'feed');
      await page.reload();
      await expect(cards(page)).toHaveCount(1);
      await pause(page);
      const feedButton = main(page).locator('[data-log-kind="feed"]');
      await feedButton.tap(); // near the bottom of the screen; the Feed screen's card is at the top
      await expect(page).toHaveURL(/#\/log\/feed$/);
      await ready(inCard(cards(page), 'Switch to Right'));
      await ready(inCard(cards(page), 'Stop'));
      await inCard(cards(page), 'Stop').tap();
      await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
    });
  });

  test.describe('320x568', () => {
    test.use({ viewport: { width: 320, height: 568 } });

    for (const how of ['mouse', 'touch'] as const) {
      test(`F-04 quick ${how} taps on Home's Feed: Switch and Stop on the screen that opens under them wait`, async ({ page, context, baseURL }) => {
        await boot(page, context, baseURL);
        await seed(page, 'feed');
        await goTo(page, '#/log/feed');
        await page.reload();
        const sw = await boxOf(inCard(cards(page), 'Switch to Right'), 'Switch');
        await goTo(page, '');
        await expect(timers(page).locator('.timer-card')).toHaveCount(1);
        await pause(page);
        const feedButton = main(page).locator('[data-log-kind="feed"]');
        // Scrolled so that the Feed button lies where Switch will be.
        await feedButton.evaluate((b, y) => window.scrollBy(0, b.getBoundingClientRect().y + b.getBoundingClientRect().height / 2 - y), centre(sw).y);
        const from = await boxOf(feedButton, 'Feed');
        const p = overlap(from, sw);
        expect(p.y >= from.y && p.y <= from.y + from.height && p.y >= sw.y && p.y <= sw.y + sw.height).toBe(true);
        await tap(page, how, p);
        await expect(page).toHaveURL(/#\/log\/feed$/);
        await expect(inCard(cards(page), 'Switch to Right')).toBeVisible();
        for (const gap of [0, ...GAPS[how]]) {
          await run(page, gap);
          await tap(page, how, p);
        }
        await untouchedFeed(page);
        await waits(inCard(cards(page), 'Switch to Right'));
        await waits(inCard(cards(page), 'Stop'));
        await run(page, 800);
        await ready(inCard(cards(page), 'Switch to Right'));
        await tap(page, how, centre(await boxOf(inCard(cards(page), 'Stop'), 'Stop')));
        await expect.poll(async () => (await entryOf(page, ID_FEED)).running).toBe(0);
      });
    }
  });
});
