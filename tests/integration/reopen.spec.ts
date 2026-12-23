// #112 part 1 (design data-model-and-storage.md 7.4.2 "A reopen that fails", 7.4.3, 7.4.6; ADR 0049): the browser closes the
// connection, and Dexie's reopen fails. The screen stays, a notice says nothing more can be saved, and only a tap reloads.
// WebKit, iPhone profile, synthetic data only. N-07.45 (keyboard open on a real phone) is manual.
import { devices, expect, type Page } from '@playwright/test';
import {
  ALL_STORES,
  HOUR,
  ID_DIAPER,
  ID_SLEEP,
  STORE_DB,
  T,
  btn,
  commentBox,
  dumpAll,
  errorScreen,
  goTo,
  hold,
  installAndSimulateUpdate,
  main,
  navLink,
  open,
  openComment,
  ready,
  seedDiaper,
  seedSleep,
  stopBtn,
  test,
  timers,
  fixClock,
  setNow,
} from './second-tab-support';
import {
  CURRENT,
  NEWER,
  TITLE,
  blankPage,
  closedByBrowser,
  expectNewerScreen,
  expectNotice,
  expectStopped,
  loads,
  reloadButton,
  reloadToNewer,
  running,
  snapshot,
  stopped,
  watchStorage,
} from './version-support';

test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const COMMENT = 'synthetic comment';
const SAVE_FAILED = "Couldn't save. Your entry is still here; try again.";
const STOP_FAILED = "Couldn't stop. Try again.";
const DISCARD = 'Discard this entry?';

async function controlled(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
}

/** Reload with typed input asks first: "Keep editing" keeps everything, "Discard" reloads. */
async function asksThenReloads(page: Page, before: Awaited<ReturnType<typeof snapshot>>) {
  await reloadButton(page).click();
  await expect(main(page)).toContainText(DISCARD);
  await btn(page, 'Keep editing').click();
  await page.waitForTimeout(500);
  expect(await loads(page)).toBe(1);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  await expectNotice(page);
  await reloadToNewer(page, before, async () => {
    await reloadButton(page).click();
    await btn(page, 'Discard').click();
  });
}

/** The seeded running nap's Stop on Home's timer card, past the wait before it accepts a tap. */
async function cardStop(page: Page) {
  const stop = timers(page).getByRole('button', { name: 'Stop', exact: true });
  await expect(stop).toBeVisible();
  await page.waitForTimeout(1_200);
  return stop;
}

async function runningNap(page: Page, context: Parameters<typeof fixClock>[0], baseURL: string | undefined, hash = '') {
  await fixClock(context);
  await open(page, baseURL);
  await seedSleep(page, { start: T - HOUR, type: 'nap' });
  await watchStorage(page);
  await blankPage(context, baseURL, page);
  await open(page, baseURL, hash);
}

// ---------------------------------------------------------------- N-07.38: the database has become newer

test('N-07.38 opening a screen: it stays with the notice, no reload until Reload is tapped, then one, to the newer-data screen', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL);
  await closedByBrowser(page, { newer: true });
  const before = await snapshot(page);

  await navLink(page, 'Timeline').click();

  await expectStopped(page, new URL('#/timeline', baseURL).href, before);
  await reloadToNewer(page, before);
});

test('N-07.38 back from the background and offline: the notice, then the newer-data screen from the cache after the tap', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL);
  await controlled(page);
  await context.setOffline(true);
  const visibility = (state: 'hidden' | 'visible') =>
    page.evaluate((s) => {
      Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await visibility('hidden');
  await closedByBrowser(page, { newer: true });
  const before = await snapshot(page);
  await visibility('visible');

  await navLink(page, 'Timeline').click();

  await expectStopped(page, new URL('#/timeline', baseURL).href, before);
  await reloadToNewer(page, before);
});

test('N-07.38 typed input, then Save: the form and its comment stay, and Reload asks before it drops them', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/log/diaper');
  await (await openComment(page)).fill(COMMENT);
  const url = page.url();
  await closedByBrowser(page, { newer: true });
  const before = await snapshot(page);

  await btn(page, 'Wet').click();

  await expectStopped(page, url, before);
  await expect(main(page)).toContainText(SAVE_FAILED);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  await btn(page, 'Wet').click(); // trying again stores nothing
  await page.waitForTimeout(500);
  expect(await snapshot(page)).toEqual(before);
  await asksThenReloads(page, before);
});

test('N-07.38 typed input and the reopen comes from a read: the form keeps what was typed, and Reload asks first', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/log/medicine');
  await (await openComment(page)).fill(COMMENT);
  const url = page.url();
  await closedByBrowser(page, { newer: true });
  const before = await snapshot(page);

  await btn(page, 'Link a temperature').click();

  await expectStopped(page, url, before);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  await asksThenReloads(page, before);
});

test('N-07.38 a save with nothing typed: the screen, its failure message and the notice stay; nothing is stored', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/log/diaper');
  await expect(btn(page, 'Wet')).toBeVisible();
  const url = page.url();
  await closedByBrowser(page, { newer: true });
  const before = await snapshot(page);

  await btn(page, 'Wet').click();

  await expectStopped(page, url, before);
  await expect(main(page)).toContainText(SAVE_FAILED);
  await reloadToNewer(page, before);
});

test('N-07.38 Stop on the running screen, which reads before it writes: the screen stays with the notice and the timer is still running', async ({ page, context, baseURL }) => {
  await runningNap(page, context, baseURL, `#/log/sleep/${ID_SLEEP}`);
  await expect(stopBtn(page)).toBeVisible();
  const url = page.url();
  await closedByBrowser(page, { newer: true });
  const before = await snapshot(page);
  expect(before.stores.entries!.rows).toContainEqual(expect.objectContaining({ id: ID_SLEEP, running: 1, end: null }));

  await stopBtn(page).click();

  await expectStopped(page, url, before);
  await reloadToNewer(page, before);
});

test('N-07.38 a change of units: Settings stays with the notice and the setting is not stored', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/settings');
  const metric = page.getByRole('radio', { name: 'Metric (ml, kg, °C)', exact: true });
  await expect(metric).toBeEnabled();
  const url = page.url();
  await closedByBrowser(page, { newer: true });
  const before = await snapshot(page);

  await metric.click();

  await expectStopped(page, url, before);
  await reloadToNewer(page, before);
});

// ---------------------------------------------------------------- N-07.36 in WebKit: what a reopen may not change

for (const drop of ['places', 'dirtyIndex'] as const) {
  const what = drop === 'places' ? 'the places store' : 'the dirty index';
  test(`N-07.36 reopening a newer database without ${what}: refused, and its version, stores, indexes and records stay as they were`, async ({ page, context, baseURL }) => {
    await running(page, context, baseURL);
    await closedByBrowser(page, { drop });
    const before = await snapshot(page);
    expect(before.version).toBe(NEWER);

    await navLink(page, 'Timeline').click();
    await expectNotice(page);
    await navLink(page, 'Settings').click(); // more reads, more chances to patch

    await expectStopped(page, new URL('#/settings', baseURL).href, before);
  });
}

test('N-07.36 a reopen refused while the app is still starting: the newer-data screen, not the notice, and nothing changed', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL);
  const other = await blankPage(context, baseURL);
  const seeded = await snapshot(other);
  // The connection closes, and the database becomes newer, just after the app's first look for its settings.
  await page.addInitScript(
    ([name, newer]) => {
      const real = IDBDatabase.prototype.transaction;
      let done = false;
      IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<IDBDatabase['transaction']>) {
        const tx = real.apply(this, args);
        if (!done && this.onclose && tx.objectStoreNames.length === 3) {
          done = true;
          tx.addEventListener('complete', () => {
            this.close();
            this.dispatchEvent(new Event('close'));
            const up = indexedDB.open(name as string, newer as number);
            up.onsuccess = () => up.result.close();
          });
        }
        return tx;
      };
    },
    [STORE_DB, NEWER] as [string, number],
  );

  await page.reload();

  await expectNewerScreen(page);
  await expect(page.getByRole('heading', { name: TITLE })).toBeVisible();
  await expect(stopped(page)).toHaveCount(0);
  expect(await snapshot(other)).toEqual({ version: NEWER, stores: seeded.stores });
});

// ---------------------------------------------------------------- N-07.43: the reopen fails for another cause

/** From now on every open the app makes at its own version goes wrong. A reload ends it. */
const breakReopen = (page: Page, fault: 'closes again' | 'fails') =>
  page.evaluate(
    ([name, current, how]) => {
      const w = window as unknown as { __hits: number };
      w.__hits = 0;
      const real = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (this: IDBFactory, n: string, version?: number) {
        if (n !== name || version !== current) return version === undefined ? real.call(this, n) : real.call(this, n, version);
        if (how === 'fails') {
          w.__hits += 1;
          throw new DOMException('synthetic', 'UnknownError');
        }
        const req = real.call(this, n, version);
        req.addEventListener('success', () => {
          // Closed as Dexie puts its close handler in place, which is before its check of the open. It has to be synchronous:
          // Dexie runs the rest of the open, the check included, inside this same success event.
          const db = req.result;
          let handler: ((e: Event) => void) | null = null;
          Object.defineProperty(db, 'onclose', {
            configurable: true,
            get: () => handler,
            set(fn: (e: Event) => void) {
              handler = fn;
              w.__hits += 1;
              db.close();
              fn.call(db, new Event('close'));
            },
          });
        });
        return req;
      };
    },
    [STORE_DB, CURRENT, fault] as [string, number, string],
  );

for (const fault of ['closes again', 'fails'] as const) {
  const what = fault === 'fails' ? 'the open request fails' : 'the connection closes again before the check';
  test(`N-07.43 ${what}: the save says it failed, the notice shows, and after the tap the app is ready with the same records`, async ({ page, context, baseURL }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await running(page, context, baseURL, '#/log/diaper');
    await expect(btn(page, 'Wet')).toBeVisible();
    const other = await blankPage(context, baseURL);
    const before = await snapshot(other);
    const url = page.url();
    await breakReopen(page, fault);
    await closedByBrowser(page);

    await btn(page, 'Wet').click();

    await expectStopped(page, url, before, () => snapshot(other));
    await expect(main(page)).toContainText(SAVE_FAILED);
    expect(await page.evaluate(() => (window as unknown as { __hits: number }).__hits), 'the fault was met').toBeGreaterThan(0);
    expect(errors.join('\n')).not.toContain('TypeError');

    await reloadButton(page).click();
    await expect(ready(page)).toBeVisible();
    await expect(stopped(page)).toHaveCount(0);
    await page.waitForTimeout(1_000);
    expect(await loads(page), 'exactly one reload').toBe(2);
    expect(await snapshot(other)).toEqual(before);
  });
}

// ---------------------------------------------------------------- N-07.42: a waiting reload is cancelled

/** The browser closes the app's connection as soon as the next write of a place (not of an entry) has committed. */
const closeAfterPlaceWrite = (page: Page, newer: boolean) =>
  page.evaluate(
    ([name, version]) => {
      const w = window as unknown as { __closed: number };
      w.__closed = 0;
      (window as unknown as { __afterPlaceWrite: (db: IDBDatabase) => void }).__afterPlaceWrite = (db) => {
        w.__closed += 1;
        db.close();
        db.dispatchEvent(new Event('close'));
        if (version) {
          const up = indexedDB.open(name as string, version as number);
          up.onsuccess = () => up.result.close();
        }
      };
    },
    [STORE_DB, newer ? NEWER : 0] as [string, number],
  );

/** A diaper at a typed new place: two writes, the place and then the entry. */
async function saveAtNewPlace(page: Page) {
  await btn(page, '+ New').click();
  await page.getByRole('textbox', { name: /new place/i }).fill('Clinic');
  await btn(page, 'Use').click();
  await expect(btn(page, /Clinic \(new\)/)).toHaveAttribute('aria-pressed', 'true');
  await btn(page, 'Wet').click();
  await expect(btn(page, 'Wet')).toBeDisabled();
}

async function expectFirstStepOnly(page: Page) {
  expect(await page.evaluate(() => (window as unknown as { __closed: number }).__closed), 'the connection was closed between the steps').toBe(1);
  const now = await snapshot(page);
  expect(now.version).toBe(NEWER);
  expect((now.stores.places!.rows as { name: string }[]).filter((p) => p.name === 'Clinic')).toHaveLength(1);
  expect(now.stores.entries!.rows, 'the second step stored nothing').toHaveLength(0);
  return now;
}

test('N-07.42 a newer version asked during a save of two steps, then the second step refused: no reload, the notice shows', async ({ page, holder, context, baseURL }) => {
  await fixClock(context);
  await watchStorage(page);
  await open(page, baseURL);
  await blankPage(context, baseURL, holder);
  const other = await hold(holder, ['places'], 'readonly');
  await goTo(page, '#/log/diaper');
  await closeAfterPlaceWrite(page, false);
  await saveAtNewPlace(page);
  // Another tab asks for the newer version: the app is told, and waits for its save before it lets go and reloads.
  await holder.evaluate(
    ([name, version]) => {
      const up = indexedDB.open(name as string, version as number);
      up.onsuccess = () => up.result.close();
    },
    [STORE_DB, NEWER] as [string, number],
  );
  await page.waitForTimeout(300);
  const url = page.url();

  await other.release();

  await expectNotice(page);
  await page.clock.runFor(10_000);
  await page.waitForTimeout(1_500);
  expect(await loads(page), 'no reload').toBe(1);
  expect(page.url()).toBe(url);
  await expect(errorScreen(page)).toHaveCount(0);
  const before = await expectFirstStepOnly(page);
  await reloadToNewer(page, before, async () => {
    await reloadButton(page).click();
    if (await btn(page, 'Discard').isVisible()) await btn(page, 'Discard').click();
  });
});

test("N-07.42 an app update's reload waiting on a save of two steps, then the second step refused: no reload, the notice shows", async ({ page, holder, context, baseURL }) => {
  await open(holder, baseURL); // before the new worker exists: the holder must not apply it
  await watchStorage(page);
  await installAndSimulateUpdate(page, baseURL ?? '/');
  const banner = page.locator('.banner').filter({ hasText: 'New version ready' }).getByRole('button', { name: /reload/i });
  await expect(banner).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { __send?: () => void };
    const post = ServiceWorker.prototype.postMessage;
    // Keep SKIP_WAITING back, so the real controllerchange can be made to arrive after the save has started.
    ServiceWorker.prototype.postMessage = function (this: ServiceWorker, ...args: unknown[]) {
      w.__send = () => (post as (...a: unknown[]) => void).apply(this, args);
    } as typeof post;
    navigator.serviceWorker.addEventListener('controllerchange', () => sessionStorage.setItem('test:changed', '1'));
  });
  await banner.click();
  await page.waitForFunction(() => !!(window as unknown as { __send?: unknown }).__send);
  const loadsBefore = await loads(page);
  const other = await hold(holder, ['places'], 'readonly');
  await goTo(page, '#/log/diaper');
  await closeAfterPlaceWrite(page, true);
  await saveAtNewPlace(page);
  await page.evaluate(() => (window as unknown as { __send: () => void }).__send());
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('test:changed'))).toBe('1');
  const url = page.url();

  await other.release();

  await expectNotice(page);
  await page.waitForTimeout(1_500);
  expect(await loads(page), 'no reload').toBe(loadsBefore);
  expect(page.url()).toBe(url);
  await expectFirstStepOnly(page);
});

// ---------------------------------------------------------------- N-07.46: no data is not "no entries"

/** What a screen says when it has read the database and found nothing, or not the entry asked for. */
const SAYS_NONE = /No night sleep logged|None yet|Nothing logged|No [a-z ]+ on this day|was deleted|no longer available/i;

test('N-07.46 a screen opened after a failed reopen never says that there are no entries', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/settings');
  await closedByBrowser(page, { newer: true });
  await navLink(page, 'Timeline').click();
  await expectNotice(page);

  for (const hash of ['#/', '#/timeline', `#/log/diaper/${ID_DIAPER}`, '#/log/feed', '#/log/sleep', '#/log/medicine', '#/log/solids', '#/catch-up']) {
    await goTo(page, hash);
    await page.waitForTimeout(500); // the screen's reads have failed by now
    await expectNotice(page);
    await expect(main(page), hash).not.toContainText(SAYS_NONE, { useInnerText: true });
  }
});

test('N-07.46 the temperature picker opened after a failed reopen says it could not load, not that there are no readings', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/log/medicine');
  await expect(btn(page, 'Link a temperature')).toBeVisible();
  await closedByBrowser(page, { newer: true });

  await btn(page, 'Link a temperature').click();

  await expectNotice(page);
  await expect(main(page)).toContainText('Could not load readings.');
  await expect(main(page)).not.toContainText(SAYS_NONE, { useInnerText: true });
});

// ---------------------------------------------------------------- N-07.54: a form that never loaded

/** A form that could not read the database has saved nothing, and the parent has entered nothing on it. */
const LOAD_FAILED = "This form couldn't be loaded. Nothing was entered or saved.";

for (const hash of ['#/log/diaper', '#/log/feed', '#/log/feed/bottle', '#/log/feed/past', '#/log/sleep', '#/log/sleep/past', '#/catch-up']) {
  test(`N-07.54 ${hash}: the form whose own read meets the failed reopen says it could not be loaded, not that a save failed; one opened after the notice asks for a reload`, async ({ page, context, baseURL }) => {
    await running(page, context, baseURL, '#/settings');
    await closedByBrowser(page, { newer: true });

    await goTo(page, hash);
    await expect(main(page).getByRole('alert')).toHaveText(LOAD_FAILED);
    await expect(main(page)).not.toContainText("Couldn't save");
    await expectNotice(page);

    await goTo(page, hash === '#/log/diaper' ? '#/log/feed' : '#/log/diaper');
    await expect(main(page)).toHaveText('Reload to see your entries.');
    await expectNotice(page);
  });
}

// ---------------------------------------------------------------- N-07.44: the notice can always be seen and used

interface Box {
  y: number;
  height: number;
}
const box = async (page: Page, selector: ReturnType<typeof stopped>) => (await selector.boundingBox()) as Box;

async function expectInView(page: Page) {
  const b = await box(page, stopped(page));
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  return b;
}

test('N-07.44 the notice is wholly in view on every route, at the top and at the bottom, and covers nothing at the top', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL, '#/settings');
  const metric = page.getByRole('radio', { name: 'Metric (ml, kg, °C)', exact: true });
  await expect(metric).toBeEnabled();
  await closedByBrowser(page, { newer: true });
  await metric.click(); // the write meets the failed reopen, and Settings stays
  await expectNotice(page);

  // What is scrolled into view stops below the notice: on a screen opened before it, since a later one shows one line only.
  const heading = page.getByRole('heading', { name: 'Units' });
  await expect(heading).toBeVisible();
  await heading.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const notice = await expectInView(page);
  expect((await box(page, heading)).y).toBeGreaterThanOrEqual(notice.y + notice.height - 1);

  for (const hash of ['#/', '#/timeline', '#/settings', '#/settings/import', '#/log/diaper', '#/log/medicine', '#/catch-up', '#/log/sleep']) {
    await goTo(page, hash);
    await page.waitForTimeout(250);
    await page.evaluate(() => window.scrollTo(0, 0));
    const top = await expectInView(page);
    const first = main(page).locator(':scope > *:visible').first();
    if ((await first.count()) > 0) expect((await box(page, first)).y, `${hash}: the screen starts below the notice`).toBeGreaterThanOrEqual(top.y + top.height - 1);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expectInView(page);
  }
});

test('N-07.44 the notice follows the visible part of the screen when a keyboard moves it', async ({ page, context, baseURL }) => {
  await page.addInitScript(() => {
    const view = Object.assign(new EventTarget(), { offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1, width: innerWidth, height: innerHeight });
    Object.defineProperty(window, 'visualViewport', { value: view, configurable: true });
  });
  await running(page, context, baseURL, '#/log/diaper');
  await closedByBrowser(page, { newer: true });
  await btn(page, 'Wet').click();
  await expectNotice(page);

  const move = (offsetTop: number, height: number) =>
    page.evaluate(
      ([top, h]) => {
        Object.assign(window.visualViewport as object, { offsetTop: top, height: h });
        window.visualViewport!.dispatchEvent(new Event('resize'));
        window.visualViewport!.dispatchEvent(new Event('scroll'));
      },
      [offsetTop, height] as const,
    );
  await move(250, 300);
  await expect.poll(async () => (await box(page, stopped(page))).y).toBeGreaterThanOrEqual(250);
  const b = await box(page, stopped(page));
  expect(b.y + b.height).toBeLessThanOrEqual(550);
  await move(0, 664);
  await expect.poll(async () => (await box(page, stopped(page))).y).toBeLessThan(100);
});

test('N-07.44 a scroll of the visible part alone moves the notice', async ({ page, context, baseURL }) => {
  await page.addInitScript(() => {
    const view = Object.assign(new EventTarget(), { offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1, width: innerWidth, height: innerHeight });
    Object.defineProperty(window, 'visualViewport', { value: view, configurable: true });
  });
  await running(page, context, baseURL, '#/log/diaper');
  await closedByBrowser(page, { newer: true });
  await btn(page, 'Wet').click();
  await expectNotice(page);
  expect((await box(page, stopped(page))).y).toBeLessThan(100);

  await page.evaluate(() => {
    Object.assign(window.visualViewport as object, { offsetTop: 250 });
    window.visualViewport!.dispatchEvent(new Event('scroll'));
  });

  await expect.poll(async () => (await box(page, stopped(page))).y).toBeGreaterThanOrEqual(250);
});

test(`N-07.44 after a failed Stop, "${STOP_FAILED}" and the notice are both readable, neither over the other`, async ({ page, context, baseURL }) => {
  await runningNap(page, context, baseURL);
  const stop = await cardStop(page);
  await closedByBrowser(page, { newer: true });
  const before = await snapshot(page);

  await stop.click();

  await expectNotice(page);
  const message = page.getByText(STOP_FAILED, { exact: true });
  await expect(message).toBeVisible();
  const notice = await expectInView(page);
  const failed = await box(page, message);
  expect(failed.y >= notice.y + notice.height || failed.y + failed.height <= notice.y, 'they do not overlap').toBe(true);
  expect(failed.y).toBeGreaterThanOrEqual(0);
  expect(failed.y + failed.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(await snapshot(page)).toEqual(before);
});

test('N-07.44 the "New version ready" banner is gone once the notice shows, also after a route change', async ({ page, context, baseURL }) => {
  await watchStorage(page);
  await installAndSimulateUpdate(page, baseURL ?? '/');
  await seedDiaper(page, { start: T - HOUR });
  const banner = page.locator('.banner').filter({ hasText: 'New version ready' });
  await expect(banner).toBeVisible();
  await closedByBrowser(page, { newer: true });
  const before = await snapshot(page);

  await navLink(page, 'Timeline').click();

  await expectNotice(page);
  await expect(banner).toBeHidden();
  await navLink(page, 'Home').click();
  await expectNotice(page);
  await expect(banner).toBeHidden();
  expect(await snapshot(page)).toEqual(before);
});

test('N-07.36 a failed reopen checks for an app update, so that Reload can open the newer app', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL);
  await controlled(page);
  await page.evaluate(() => {
    const w = window as unknown as { __updates: number };
    w.__updates = 0;
    const real = ServiceWorkerRegistration.prototype.update;
    ServiceWorkerRegistration.prototype.update = function (this: ServiceWorkerRegistration) {
      w.__updates += 1;
      return real.call(this);
    };
  });
  const updates = () => page.evaluate(() => (window as unknown as { __updates: number }).__updates);
  await setNow(context, T + 31 * 60_000); // past the 30 minutes in which the check made at start is not repeated
  await closedByBrowser(page, { newer: true });
  expect(await updates(), 'nothing has asked yet').toBe(0);

  await navLink(page, 'Timeline').click();

  await expectNotice(page);
  await expect.poll(updates).toBe(1);
});

test('N-07.36 control: closed by the browser and still the same version: the next screen and the next save work, with no notice', async ({ page, context, baseURL }) => {
  await running(page, context, baseURL);
  const before = await dumpAll(page);
  await closedByBrowser(page);

  await navLink(page, 'Timeline').click();
  await expect(main(page)).toContainText(/Wet/);
  await goTo(page, '#/log/diaper');
  await btn(page, 'Dirty').click();
  await expect(page.getByRole('status').filter({ hasText: 'Dirty diaper logged' })).toBeVisible();

  await expect(stopped(page)).toHaveCount(0);
  expect(await loads(page)).toBe(1);
  const after = await dumpAll(page);
  for (const store of ALL_STORES.filter((s) => s !== 'entries')) expect(after[store]).toEqual(before[store]);
  expect(after.entries).toEqual(expect.arrayContaining(before.entries));
  expect(after.entries).toHaveLength(before.entries.length + 1);
});
