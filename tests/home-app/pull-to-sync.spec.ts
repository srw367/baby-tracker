// D-13 (issue #306): pulling down at the top of Home, Timeline or Stats syncs at once. The home build against the real
// local server, on webkit-iphone-13 and chromium-android. The interface is named in tests/unit/ui/pull-to-sync.test.ts.
// Made-up data only.
//
// SELECTOR ASSUMPTIONS: the line at the top is one element with class "pull-line"; its text is exactly the words; with
// nothing to say it is absent or hidden. The result is (also) in an element with role="status".
//
// WHAT THESE CAN'T PROVE: the touches are events made by the page (WebKit in Playwright has no real touch). They show
// what the app does with touch events, not what iOS or Android send, whether a real drag scrolls or bounces the page, or
// whether Android's pull to reload stays away (headless Chrome has none). One Chromium case drives real touches through
// the DevTools protocol. A pull has to be tried on both phones.
import type { Page } from '@playwright/test';
import {
  CODE_A, NOT_CONNECTED, T, T0, btn, connect, diaper, eid, expect, main, open, seed, setNow, synced, test, type Server,
} from './support';

// The service worker is kept out: once it controls a page, WebKit does not always let `page.route` hold a request.
test.use({ serviceWorkers: 'block' });

const PULL = 'Pull down to sync';
const READY = 'Let go to sync';
const SYNCING = 'Syncing\u2026';
const DONE = 'Synced just now';
const SCREENS = [['Home', '#/'], ['Timeline', '#/timeline'], ['Stats', '#/stats']] as const;

const line = (page: Page) => page.locator('.pull-line');

type Finger = [id: number, x: number, y: number];
/**
 * One touch event at the element under the first finger's start, as a browser sends it: `touches` are the fingers now
 * down. False when a listener prevented the default.
 */
function touch(page: Page, type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel', down: Finger[], lifted: Finger[] = []) {
  return page.evaluate(
    ([type, down, lifted]) => {
      const w = window as unknown as { __touched?: Element };
      if (type === 'touchstart' && down.length === 1) w.__touched = document.elementFromPoint(down[0]![1], down[0]![2]) ?? document.body;
      const target = w.__touched ?? document.body;
      const plain = ([identifier, x, y]: Finger) => ({ identifier, target, clientX: x, clientY: y, pageX: x + scrollX, pageY: y + scrollY });
      const changed = lifted.length ? lifted : down;
      let event: Event;
      try {
        const real = (f: Finger) => new Touch(plain(f));
        event = new TouchEvent(type, { bubbles: true, cancelable: true, touches: down.map(real), targetTouches: down.map(real), changedTouches: changed.map(real) });
      } catch {
        // WebKit on a desktop can't make a Touch: the same fields on a plain event.
        event = new Event(type, { bubbles: true, cancelable: true });
        const list = down.map(plain);
        Object.defineProperties(event, { touches: { value: list }, targetTouches: { value: list }, changedTouches: { value: changed.map(plain) } });
      }
      return target.dispatchEvent(event);
    },
    [type, down, lifted] as const,
  );
}

const X = 190;
const Y = 300;
const put = (page: Page) => touch(page, 'touchstart', [[1, X, Y]]);
const to = (page: Page, dy: number) => touch(page, 'touchmove', [[1, X, Y + dy]]);
const lift = (page: Page, dy: number) => touch(page, 'touchend', [], [[1, X, Y + dy]]);
/** A whole pull, past the mark. */
async function pull(page: Page) {
  await put(page);
  for (const dy of [20, 60, 110]) await to(page, dy);
  await lift(page, 110);
}

/** The sync requests of this page from now on. */
function requests(page: Page) {
  const seen: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/sync')) seen.push(r.url());
  });
  return seen;
}

/** Holds every sync request until `release`. */
async function hold(page: Page) {
  let release!: () => void;
  const gate = new Promise<void>((done) => (release = done));
  await page.route('**/api/sync', async (route) => {
    await gate;
    await route.continue();
  });
  return { release };
}

/** A connected phone on `hash`, its own sync on open done. The list counts from then on. */
async function ready(server: Server, page: Page, hash = '#/') {
  await connect(server, page, 'iphone', CODE_A);
  const sent = requests(page);
  await open(page, server.url, hash);
  await expect.poll(() => sent.length, { message: 'the sync on open' }).toBeGreaterThan(0);
  await quiet(page, sent);
  sent.length = 0;
  return sent;
}

/** No new request for 700 ms. */
async function quiet(page: Page, sent: string[]) {
  let n = -1;
  while (n !== sent.length) {
    n = sent.length;
    await page.waitForTimeout(700);
  }
}

/** The pull works here: the control that keeps a "does nothing" case from passing for want of the feature. */
async function works(page: Page) {
  await put(page);
  await to(page, 40);
  await expect(line(page)).toHaveText(PULL);
  await touch(page, 'touchcancel', [], [[1, X, Y + 40]]);
  await expect(line(page)).toBeHidden();
}

/** A full pull that shows nothing and sends nothing. */
async function nothing(page: Page, sent: string[], where: string) {
  const before = sent.length;
  await put(page);
  await to(page, 40);
  await to(page, 110);
  await expect(line(page), `${where}: no line`).toBeHidden();
  await lift(page, 110);
  await page.waitForTimeout(500);
  await expect(line(page), `${where}: no line`).toBeHidden();
  expect(sent.length, `${where}: no request`).toBe(before);
}

for (const [name, hash] of SCREENS) {
  test(`D-13.14 ${name}: pull, let go, syncing, synced; one request; the line goes after about 2 s`, async ({ server, newPhone }) => {
    const { page } = await newPhone();
    const sent = await ready(server, page, hash);
    const held = await hold(page);
    await put(page);
    await to(page, 40);
    await expect(line(page)).toHaveText(PULL);
    await to(page, 110);
    await expect(line(page)).toHaveText(READY);
    expect(sent).toHaveLength(0); // nothing before letting go
    await lift(page, 110);
    await expect(line(page)).toHaveText(SYNCING);
    await expect.poll(() => sent.length).toBe(1);
    held.release();
    await expect(line(page)).toHaveText(DONE);
    await page.waitForTimeout(1_000);
    await expect(line(page)).toBeVisible();
    await expect(line(page)).toBeHidden({ timeout: 3_000 });
    expect(sent).toHaveLength(1);
  });
}

test('D-13.15 nothing happens: let go before the mark, moved back up, a second finger, touchcancel', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  const sent = await ready(server, page);
  const shows = async (words: string) => expect(line(page)).toHaveText(words);
  const gone = async () => expect(line(page)).toBeHidden();

  await put(page);
  await to(page, 60);
  await shows(PULL);
  await lift(page, 60);
  await gone();

  await put(page);
  await to(page, 110);
  await shows(READY);
  await to(page, 40);
  await expect(line(page).getByText(READY)).toHaveCount(0);
  await to(page, 0);
  await gone();
  await lift(page, 0);

  await put(page);
  await to(page, 110);
  await shows(READY);
  await touch(page, 'touchstart', [[1, X, Y + 110], [2, X + 60, Y]], [[2, X + 60, Y]]);
  await gone();
  await touch(page, 'touchend', [[1, X, Y + 110]], [[2, X + 60, Y]]);
  await to(page, 150);
  await gone();
  await lift(page, 150);

  await put(page);
  await to(page, 110);
  await shows(READY);
  await touch(page, 'touchcancel', [], [[1, X, Y + 110]]);
  await gone();

  await page.waitForTimeout(500);
  expect(sent).toHaveLength(0);
  await pull(page); // and the next one still works
  await expect.poll(() => sent.length).toBe(1);
});

test('D-13.16 not on a form, catch-up, Settings, import or the events to check', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  const sent = await ready(server, page);
  await works(page);
  for (const hash of ['#/log/diaper', '#/log/feed', '#/log/sleep', '#/catch-up', '#/settings', '#/settings/import', '#/twice']) {
    await open(page, server.url, hash);
    await quiet(page, sent); // the reload's own sync
    await nothing(page, sent, hash);
  }
});

test('D-13.17 not while a dialog is open or a text field has the focus', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  const sent = await ready(server, page);
  await works(page);

  await page.evaluate(() => {
    const d = document.createElement('dialog');
    d.id = 'made-up';
    d.textContent = 'A dialog';
    document.body.append(d);
    d.showModal();
  });
  await nothing(page, sent, 'dialog');
  await page.evaluate(() => document.getElementById('made-up')!.remove());
  await works(page);

  for (const tag of ['input', 'textarea'] as const) {
    await page.evaluate((t) => {
      const field = document.createElement(t);
      field.id = 'made-up';
      document.querySelector('main')!.prepend(field); // at the top, so that focusing it scrolls nothing
      field.focus();
    }, tag);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await nothing(page, sent, tag);
    await page.evaluate(() => document.getElementById('made-up')!.remove());
  }
  await works(page);
});

test('D-13.18 only on a connected phone: not before connecting, not after disconnecting', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  const sent = requests(page);
  await nothing(page, sent, 'never connected');

  await connect(server, page, 'iphone', CODE_A);
  await open(page, server.url, '#/');
  await quiet(page, sent);
  await works(page); // without a reload after connecting, too

  await open(page, server.url, '#/settings');
  await btn(page, 'Disconnect').click();
  await btn(page, /Disconnect/).last().click();
  await expect(main(page).getByRole('textbox', { name: 'Setup code' })).toBeVisible();
  await expect(main(page).getByText('Connected to the home server.', { exact: true })).toHaveCount(0);
  await open(page, server.url, '#/');
  await quiet(page, sent);
  await nothing(page, sent, 'disconnected');
});

test('D-13.19 a pull that starts further down the page never counts, even when it reaches the top', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await seed(page, Array.from({ length: 30 }, (_, i) => diaper(i + 1, 'me', T0 + i * 20 * 60_000)));
  const sent = await ready(server, page, '#/timeline');
  await page.evaluate(() => window.scrollTo(0, 200));
  expect(await page.evaluate(() => window.scrollY)).toBe(200);
  await put(page);
  await page.evaluate(() => window.scrollTo(0, 0)); // the finger has scrolled the page to its top
  await to(page, 60);
  await to(page, 250);
  await expect(line(page)).toBeHidden();
  await lift(page, 250);
  await page.waitForTimeout(500);
  expect(sent).toHaveLength(0);
  await pull(page); // from the top it counts
  await expect.poll(() => sent.length).toBe(1);
});

test('D-13.20 a pull while a pulled sync still runs starts no second one', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  const sent = await ready(server, page);
  const held = await hold(page);
  await pull(page);
  await expect.poll(() => sent.length).toBe(1);
  await pull(page);
  await pull(page);
  await expect(line(page)).toHaveText(SYNCING);
  held.release();
  await expect(line(page)).toHaveText(DONE);
  await quiet(page, sent);
  expect(sent).toHaveLength(1);
  await pull(page); // once it has ended, a pull syncs again
  await expect.poll(() => sent.length).toBe(2);
});

test('D-13.21 leaving the screen or the app during a pulled sync breaks nothing', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const sent = await ready(server, page);
  const held = await hold(page);
  await pull(page);
  await expect.poll(() => sent.length).toBe(1);
  await page.evaluate(() => (location.hash = '#/log/diaper'));
  await expect(btn(page, 'Wet')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  held.release();
  await page.waitForTimeout(3_000); // past the result and its 2 s
  await page.evaluate(() => {
    delete (document as { visibilityState?: string }).visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
    location.hash = '#/';
  });
  await quiet(page, sent);
  await expect(line(page)).toBeHidden();
  const before = sent.length;
  await pull(page);
  await expect.poll(() => sent.length).toBe(before + 1);
  await expect(line(page)).toHaveText(DONE);
  expect(errors).toEqual([]);
});

test('D-13.22 offline: the pull says since when, and how many wait, also after midnight', async ({ server, newPhone }) => {
  const { context, page } = await newPhone();
  await ready(server, page);
  await context.setOffline(true);
  await seed(page, [diaper(1, 'me', T0)]);
  await pull(page);
  // The last sync was at T, 10:00 PM on Jan 15 in Eastern time.
  await expect(line(page)).toHaveText('Not synced since 10:00 PM \u00b7 1 waiting');
  await expect(line(page)).toBeHidden({ timeout: 4_000 });
  await setNow(context, T + 3 * 3_600_000); // 1:00 AM on Jan 16
  await pull(page);
  await expect(line(page)).toHaveText('Not synced since Jan 15, 10:00 PM \u00b7 1 waiting');
  await context.setOffline(false);
});

test('D-13.23 a phone cut off by the server is told so by the pull, and the next pull does nothing', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  const sent = await ready(server, page);
  await server.control('revoke', { phone: 'iphone' });
  await pull(page);
  await expect(line(page)).toHaveText(NOT_CONNECTED);
  await expect(line(page)).toBeHidden({ timeout: 4_000 });
  expect(sent).toHaveLength(1);
  await nothing(page, sent, 'cut off');
});

test('D-13.24 the result is announced to a screen reader; the pulling words are not', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await ready(server, page, '#/timeline');
  // Every text that any live region ever holds.
  await page.evaluate(() => {
    const said = ((window as unknown as { __said: string[] }).__said = [] as string[]);
    const look = () => {
      for (const el of document.querySelectorAll('[role="status"], [role="alert"], [aria-live]:not([aria-live="off"])')) {
        if (!el.closest('[hidden]') && el.textContent) said.push(el.textContent);
      }
    };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
  });
  const said = () => page.evaluate(() => (window as unknown as { __said: string[] }).__said.join('\n'));
  await put(page);
  await to(page, 40);
  await expect(line(page)).toHaveText(PULL);
  await to(page, 110);
  await expect(line(page)).toHaveText(READY);
  await lift(page, 110);
  await expect(line(page)).toHaveText(DONE);
  await expect(page.getByRole('status').filter({ hasText: DONE })).toHaveCount(1);
  expect(await said()).not.toContain(PULL);
  expect(await said()).not.toContain(READY);
});

test('D-13.25 the line is at the top and does not move the content', async ({ server, newPhone }) => {
  const { page } = await newPhone();
  await ready(server, page);
  const boxes = async () => [await main(page).boundingBox(), await main(page).locator('> :first-child').boundingBox()];
  const before = await boxes();
  await put(page);
  await to(page, 40);
  await expect(line(page)).toBeInViewport();
  expect((await line(page).boundingBox())!.y).toBeLessThan(100);
  expect(await boxes()).toEqual(before);
  await to(page, 110);
  await lift(page, 110);
  await expect(line(page)).toHaveText(DONE);
  expect(await boxes()).toEqual(before);
});

test('N-03.12 passive listeners; no touch is prevented; taps log as before', async ({ server, newPhone }) => {
  const { context, page } = await newPhone();
  await context.addInitScript(() => {
    const seen = ((window as unknown as { __touchListeners: string[] }).__touchListeners = [] as string[]);
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (type, fn, options) {
      if (type === 'touchstart' || type === 'touchmove') {
        seen.push(`${type} ${typeof options === 'object' && options.passive === true ? 'passive' : 'not passive'}`);
      }
      add.call(this, type, fn, options);
    };
  });
  await ready(server, page);
  const seen = await page.evaluate(() => (window as unknown as { __touchListeners: string[] }).__touchListeners);
  expect([...new Set(seen)].sort()).toEqual(['touchmove passive', 'touchstart passive']);
  expect(await put(page)).toBe(true);
  expect(await to(page, -80)).toBe(true); // a scroll
  await expect(line(page)).toBeHidden();
  await lift(page, -80);
  expect(await put(page)).toBe(true);
  expect(await to(page, 110)).toBe(true);
  await expect(line(page)).toHaveText(READY);
  await touch(page, 'touchcancel', [], [[1, X, Y + 110]]);

  await page.locator('[data-log-kind="diaper"]').click();
  await btn(page, 'Wet').click();
  await expect.poll(async () => (await server.versions()).filter((v) => v.record.kind === 'diaper').length).toBe(1);
});

test("N-03.13 the browser's own pull to reload is off, and a pull reloads nothing", async ({ server, newPhone, browserName }) => {
  const { page } = await newPhone();
  await ready(server, page);
  // Android's Chrome only: the WebKit that Playwright builds for Windows does not know the property.
  for (const [, hash] of browserName === 'chromium' ? SCREENS : []) {
    await page.evaluate((h) => (location.hash = h), hash);
    const value = await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY);
    expect(['contain', 'none'], hash).toContain(value);
  }
  await page.evaluate(() => ((window as unknown as { __same: boolean }).__same = true));
  await put(page);
  await to(page, 400);
  await lift(page, 400);
  await expect(line(page)).toHaveText(DONE);
  expect(await page.evaluate(() => (window as unknown as { __same?: boolean }).__same)).toBe(true);
});

test('N-03.14 D-13.26 real touches in Chrome: the page scrolls as before, and a drag from the top syncs once', async ({ server, newPhone, browserName }) => {
  test.skip(browserName !== 'chromium', 'real touch input needs the DevTools protocol');
  const { context, page } = await newPhone();
  await seed(page, Array.from({ length: 30 }, (_, i) => diaper(i + 1, 'me', T0 + i * 20 * 60_000)));
  const sent = await ready(server, page, '#/timeline');
  const cdp = await context.newCDPSession(page);
  const drag = async (from: number, to_: number) => {
    const at = (y: number) => [{ x: X, y }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
    for (let i = 1; i <= 10; i++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to_ - from) * i) / 10) });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await drag(600, 300);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expect(line(page)).toBeHidden();
  expect(sent).toHaveLength(0);
  await page.waitForTimeout(1_000); // until the fling has ended
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await drag(250, 550);
  await expect(line(page)).toHaveText(DONE);
  expect(sent).toHaveLength(1);
});
