// #153 (design data-model-and-storage.md 7.4.8, ADR 0056): another tab upgrades the database while this one is open. The P
// rows of the test table. It runs in the WebKit project and in the Chromium (Android phone) project, so no device is set
// here. The "other tab" is a blank page of the same origin that asks for the next schema version. Synthetic data only.
// The V rows are in tests/unit. N-07.73 is manual.
import { SCHEMA_VERSION } from '../../src/domain/schema-version';
import { devices, expect, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { fGrowth } from '../fixtures/growth-outing';
import { eid, stored } from '../fixtures/export-builders';
import { medicine, product, PRODUCT_LABEL, temperature } from '../fixtures/phase-1b';
import {
  CHIP_15,
  HOUR,
  ID_FEED,
  ID_SLEEP,
  ID_STOPPED_FEED,
  ID_STOPPED_SLEEP,
  MIN,
  NY,
  STORE_DB,
  T,
  allEntries,
  asFile,
  btn,
  commentBox,
  dumpAll,
  entryOf,
  envelope,
  failNextEntryWrites,
  fileDiaper,
  fixClock,
  getAll,
  goTo,
  goToReady,
  group,
  hold,
  homePlace,
  importButton,
  injectedLeft,
  installAndSimulateUpdate,
  main,
  navLink,
  ofKind,
  open,
  openComment,
  patchRaw,
  pickFile,
  putRaw,
  ready,
  seedBreast,
  seedDiaper,
  seedSleep,
  segsOf,
  setNow,
  settleBox,
  stopBtn,
  systemBack,
  test,
  timers,
  toast,
  writeUnseen,
  zoneSetting,
} from './second-tab-support';
import {
  NEWER,
  blankPage,
  closedByBrowser,
  expectNewerScreen,
  expectNotice,
  loads,
  reloadButton,
  reloadToNewer,
  snapshot,
  stopped,
  transactions,
  watchStorage,
} from './version-support';

test.use({ timezoneId: 'America/New_York' });

const COMMENT = 'synthetic comment';
const DISCARD_ENTRY = 'Discard this entry?';
const DISCARD_ENTRIES = 'Discard these entries?';
const DISCARD_TYPED = 'Discard what you typed?';
const LINE = 'Reload to see your entries.';
const CHANGED = 'The entry changed. Reopen it to review the current values.';
const CARE_CHANGED = 'The entry changed. Your draft was not saved. Reopen the entry to review the current values.';
const STOP_REFUSED = /Couldn['’]t (save|stop)/;
const NOTHING_IMPORTED = 'Nothing was imported';

// ---------------------------------------------------------------- setting up

/** The app has run once, `seed` is stored, and it is open on `hash` with its storage watched (one document load so far). */
async function setup(page: Page, context: BrowserContext, baseURL: string | undefined, hash = '', seed?: () => Promise<unknown>) {
  await fixClock(context);
  await open(page, baseURL);
  await seed?.();
  await watchStorage(page);
  await blankPage(context, baseURL, page);
  await open(page, baseURL, hash);
}

/** A page controlled by the worker with a new one waiting: the update banner can show. */
async function withUpdate(page: Page, baseURL: string | undefined) {
  await watchStorage(page);
  await installAndSimulateUpdate(page, baseURL ?? '/');
}
const banner = (page: Page) => page.locator('.banner').filter({ hasText: 'New version ready' });
const bannerReload = (page: Page) => banner(page).getByRole('button', { name: /reload/i });

// ---------------------------------------------------------------- the other tab

/** Asks for a newer version from `other`, and keeps the outcome there. `abort`: that tab's own upgrade fails. */
const askNewer = (other: Page, o: { version?: number; abort?: boolean } = {}) =>
  other.evaluate(
    ([name, version, abort]) => {
      const w = window as unknown as { __upgrade: Promise<string>; __blocked: boolean };
      w.__blocked = false;
      w.__upgrade = new Promise((resolve) => {
        const req = indexedDB.open(name, version);
        req.onupgradeneeded = () => {
          if (abort) req.transaction!.abort();
        };
        req.onblocked = () => (w.__blocked = true);
        req.onsuccess = () => {
          req.result.close();
          resolve('upgraded');
        };
        req.onerror = (e) => {
          e.preventDefault();
          resolve('failed');
        };
      });
    },
    [STORE_DB, o.version ?? NEWER, o.abort ?? false] as [string, number, boolean],
  );

/** How the other tab's upgrade ended, waiting no longer than its own 4 s watchdog. */
const upgradeResult = (other: Page) =>
  other.evaluate(() =>
    Promise.race([
      (window as unknown as { __upgrade: Promise<string> }).__upgrade,
      new Promise<string>((resolve) => setTimeout(() => resolve('still waiting after 4 s'), 4000)),
    ]),
  );

const expectUpgraded = async (other: Page) => expect(await upgradeResult(other), "the other tab's upgrade finishes within its 4 s").toBe('upgraded');

/** The other tab upgrades, and has finished. */
async function upgrade(context: BrowserContext, baseURL: string | undefined, holder: Page) {
  await blankPage(context, baseURL, holder);
  await askNewer(holder);
  await expectUpgraded(holder);
}

/** `read`, or undefined while a navigation is taking the page it reads from. */
const unlessNavigating = <R>(read: Promise<R>) => read.catch(() => undefined);

/** `loads`, also when a reload is under way at this moment. */
async function loadCount(page: Page) {
  let n: number | undefined;
  await expect.poll(async () => (n = await unlessNavigating(loads(page)))).toBeDefined();
  return n!;
}
const expectLoads = (page: Page, n: number) => expect.poll(() => unlessNavigating(loads(page))).toBe(n);

/**
 * Records that the app's connection has been asked to make way. Call before askNewer. In sessionStorage, so it is still
 * there if the page wrongly reloads at once.
 */
const watchAsked = (page: Page) =>
  page.evaluate(() => {
    sessionStorage.removeItem('test:asked');
    for (const c of (window as unknown as { __conns: IDBDatabase[] }).__conns) c.addEventListener('versionchange', () => sessionStorage.setItem('test:asked', '1'));
  });
const asked = (page: Page) => expect.poll(() => unlessNavigating(page.evaluate(() => sessionStorage.getItem('test:asked')))).toBe('1');

/** The app has started a transaction since `since` (with `mode`, of that mode). */
async function started(page: Page, since: number, mode?: 'readwrite') {
  await expect.poll(async () => (await transactions(page)).slice(since).filter((m) => !mode || m === mode).length).toBeGreaterThan(0);
}

/** A raw connection with no versionchange handler: it holds up any upgrade until closed, and can still read. */
const openIdle = (page: Page) =>
  page.evaluate(
    (name) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onerror = () => reject(new Error('open failed'));
        req.onsuccess = () => {
          (window as unknown as { __idle: IDBDatabase }).__idle = req.result;
          resolve();
        };
      }),
    STORE_DB,
  );

// ---------------------------------------------------------------- what the old tab shows

/** Records, over any reload, that the notice has been on screen in this tab. */
const watchNotice = (page: Page) =>
  page.evaluate(() => {
    const look = () => {
      const shown = Array.from(document.querySelectorAll<HTMLElement>('[role="status"]')).some(
        (e) => !e.hidden && !!e.textContent?.includes('Nothing more can be saved'),
      );
      if (shown) sessionStorage.setItem('test:notice', '1');
    };
    look();
    new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
const noticeSeen = (page: Page) => page.evaluate(() => sessionStorage.getItem('test:notice'));

/** After the other tab's upgrade has finished: a short wait, then no reload and the notice. */
async function expectKept(page: Page, loadsNow = 1) {
  await page.waitForTimeout(500);
  expect(await loadCount(page), 'no reload').toBe(loadsNow);
  await expectNotice(page);
}

/** One automatic reload, to the newer-data screen (this build is now the old one). */
async function expectOneReload(page: Page, loadsThen = 2) {
  await expectNewerScreen(page);
  await page.waitForTimeout(500);
  expect(await loads(page), 'exactly one reload').toBe(loadsThen);
  await expect(stopped(page)).toHaveCount(0);
}

async function expectNoticeInView(page: Page) {
  const box = (await stopped(page).boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
}

const keepBtn = (page: Page) => page.getByRole('button', { name: 'Keep editing', exact: true });
const discardBtn = (page: Page) => page.getByRole('button', { name: 'Discard', exact: true });
const formBack = (page: Page) => btn(page, '‹ Back');

async function expectQuestion(page: Page, question: string) {
  await expect(page.getByText(question, { exact: true })).toBeVisible();
  await expect(keepBtn(page)).toBeVisible();
  await expect(discardBtn(page)).toBeVisible();
}
/** `act` asks `question`; "Keep editing" closes it. */
async function asksAndKeeps(page: Page, question: string, act: () => Promise<unknown>) {
  await act();
  await expectQuestion(page, question);
  await keepBtn(page).click();
  await expect(page.getByText(question, { exact: true })).toBeHidden();
}
const sayNo = (page: Page, question: string) => expect(page.getByText(question, { exact: true })).toHaveCount(0);

const typedTime = (page: Page, name: string) => group(page, name).locator('input[inputmode="numeric"]');
const placeRow = (page: Page, name: string) => main(page).locator('.places > li').filter({ hasText: name });
const phoneName = (page: Page) => page.getByRole('textbox', { name: "This phone's name" });
const addPlaceBox = (page: Page) => page.getByRole('textbox', { name: 'Add place' });
const newName = (page: Page) => page.getByRole('textbox', { name: 'New name' });

// ---------------------------------------------------------------- N-07.56 to .58: something typed

interface Typed {
  what: string;
  hash: string;
  question: string;
  type(page: Page): Promise<unknown>;
  unchanged(page: Page): Promise<unknown>;
  /** A tap that tries to store it. */
  save(page: Page): Promise<unknown>;
}

const SETTINGS_FIELDS: Typed[] = [
  {
    what: 'a place rename in Settings',
    hash: '#/settings',
    question: DISCARD_TYPED,
    async type(page) {
      await placeRow(page, 'Home').getByRole('button', { name: 'Rename' }).click();
      await newName(page).fill('Test home');
    },
    unchanged: (page) => expect(newName(page)).toHaveValue('Test home'),
    save: (page) => main(page).locator('.places').getByRole('button', { name: 'Save', exact: true }).click(),
  },
  {
    what: 'Add place in Settings',
    hash: '#/settings',
    question: DISCARD_TYPED,
    type: (page) => addPlaceBox(page).fill('Test room'),
    unchanged: (page) => expect(addPlaceBox(page)).toHaveValue('Test room'),
    save: (page) => btn(page, 'Add').click(),
  },
  {
    what: "the phone's name in Settings",
    hash: '#/settings',
    question: DISCARD_TYPED,
    type: (page) => phoneName(page).fill('Test phone'),
    unchanged: (page) => expect(phoneName(page)).toHaveValue('Test phone'),
    save: (page) =>
      main(page)
        .locator('form', { has: phoneName(page) })
        .getByRole('button', { name: 'Save', exact: true })
        .click(),
  },
];

const TYPED: Typed[] = [
  {
    what: 'a diaper comment',
    hash: '#/log/diaper',
    question: DISCARD_ENTRY,
    type: async (page) => (await openComment(page)).fill(COMMENT),
    unchanged: (page) => expect(commentBox(page)).toHaveValue(COMMENT),
    save: (page) => btn(page, 'Wet').click(),
  },
  {
    what: 'a bottle amount',
    hash: '#/log/feed/bottle',
    question: DISCARD_ENTRY,
    type: (page) => main(page).getByRole('textbox', { name: 'Amount (oz)' }).fill('3.5'),
    unchanged: (page) => expect(main(page).getByRole('textbox', { name: 'Amount (oz)' })).toHaveValue('3.5'),
    async save(page) {
      const formula = btn(page, 'Formula');
      if ((await formula.getAttribute('aria-pressed')) !== 'true') {
        await formula.click();
        await page.waitForTimeout(450); // a parent's pause: at once, on the same spot, is a double tap (#143)
      }
      await btn(page, 'Save').click();
    },
  },
  {
    what: 'a catch-up row',
    hash: '#/catch-up',
    question: DISCARD_ENTRIES,
    async type(page) {
      await btn(page, '+ Diaper').click();
      await main(page).getByRole('textbox', { name: 'Start time' }).fill('915');
      await btn(page, 'Wet').click();
    },
    async unchanged(page) {
      await expect(main(page).getByRole('textbox', { name: 'Start time' })).toHaveValue('9:15');
      await expect(btn(page, 'Wet')).toHaveAttribute('aria-pressed', 'true');
    },
    save: (page) => btn(page, 'Save all (1)').click(),
  },
  {
    what: 'a weight',
    hash: '#/log/growth',
    question: DISCARD_ENTRY,
    type: (page) => main(page).getByRole('textbox', { name: /\(lb\)/ }).fill('12'),
    unchanged: (page) => expect(main(page).getByRole('textbox', { name: /\(lb\)/ })).toHaveValue('12'),
    save: (page) => btn(page, 'Save').click(),
  },
  {
    what: 'a height',
    hash: '#/log/growth',
    question: DISCARD_ENTRY,
    type: (page) => main(page).getByRole('textbox', { name: /\(in\)/ }).fill('23.5'),
    unchanged: (page) => expect(main(page).getByRole('textbox', { name: /\(in\)/ })).toHaveValue('23.5'),
    save: (page) => btn(page, 'Save').click(),
  },
  ...SETTINGS_FIELDS,
];

for (const c of TYPED) {
  const settings = c.hash === '#/settings';
  const req = settings ? 'F-09 F-16 ' : '';

  test(`N-07.56 N-07.58 ${req}${c.what}: kept when another tab upgrades; Save then fails twice and stores nothing`, async ({ page, holder, context, baseURL }) => {
    if (settings) {
      await withUpdate(page, baseURL);
      await goToReady(page, c.hash);
      await expect(banner(page)).toBeVisible();
    } else await setup(page, context, baseURL, c.hash);
    const loadsNow = await loads(page);
    await c.type(page);

    await upgrade(context, baseURL, holder);

    await expectKept(page, loadsNow);
    await c.unchanged(page);
    await expectNoticeInView(page);
    await expect(banner(page)).toBeHidden();

    const before = await snapshot(holder);
    for (let tap = 0; tap < 2; tap++) {
      await c.save(page);
      await expect(main(page)).toContainText(/Couldn['’]t save/);
      await c.unchanged(page);
    }
    await page.waitForTimeout(500);
    expect(await loadCount(page), 'no reload').toBe(loadsNow);
    await expectNotice(page);
    expect(await snapshot(holder)).toEqual(before);
    await askNewer(holder, { version: NEWER + 10 });
    await expectUpgraded(holder);
    expect(await holder.evaluate(() => (window as unknown as { __blocked: boolean }).__blocked), 'a further upgrade is not blocked').toBe(false);
  });

  test(`N-07.57 ${req}${c.what}: Reload asks; Keep editing keeps it; Discard reloads exactly once`, async ({ page, holder, context, baseURL }) => {
    await setup(page, context, baseURL, c.hash);
    await c.type(page);
    await upgrade(context, baseURL, holder);
    await expectKept(page);
    const before = await snapshot(holder);

    await asksAndKeeps(page, c.question, () => reloadButton(page).click());
    await page.waitForTimeout(500);
    expect(await loadCount(page), 'no reload').toBe(1);
    await c.unchanged(page);
    await expectNotice(page);

    await reloadToNewer(page, before, async () => {
      await reloadButton(page).click();
      await discardBtn(page).click();
    });
  });
}

// ---------------------------------------------------------------- running screens

type Kind = 'sleep' | 'feed';
const RUNNING: Record<Kind, { id: string; hash: string; seed(page: Page): Promise<void> }> = {
  sleep: { id: ID_SLEEP, hash: `#/log/sleep/${ID_SLEEP}`, seed: (page) => seedSleep(page, { start: T - HOUR, type: 'nap' }) },
  feed: { id: ID_FEED, hash: `#/log/feed/${ID_FEED}`, seed: (page) => seedBreast(page, { start: T - HOUR }) },
};

async function onRunning(page: Page, context: BrowserContext, baseURL: string | undefined, kind: Kind) {
  const r = RUNNING[kind];
  await setup(page, context, baseURL, r.hash, () => r.seed(page));
  await expect(stopBtn(page)).toBeVisible();
}

/** The stored timer is stopped, at `at` (on a breast feed, its open side too). */
async function expectStoppedAt(other: Page, kind: Kind, at: number) {
  const e = await entryOf(other, RUNNING[kind].id);
  expect(e, 'the timer is stopped at the tapped time').toMatchObject({ running: 0, end: at });
  if (kind === 'feed') expect(segsOf(e).at(-1)!.end).toBe(at);
}

// ---------------------------------------------------------------- N-07.59, .61: an operation in progress is finished first

for (const kind of ['sleep', 'feed'] as const) {
  test(`N-07.59 F-04 running ${kind}: Stop between its read and its write is finished, then one reload`, async ({ page, holder, context, baseURL }) => {
    await onRunning(page, context, baseURL, kind);
    await blankPage(context, baseURL, holder);
    const lock = await hold(holder, ['entries'], 'readwrite');
    await watchAsked(page);
    const since = (await transactions(page)).length;

    await stopBtn(page).click();
    await started(page, since);
    await setNow(context, T + 5 * MIN); // the end is the time of the tap, not of the write
    await askNewer(holder);
    await asked(page);
    await lock.release();

    await expectUpgraded(holder);
    await expectStoppedAt(holder, kind, T);
    await expectOneReload(page);
  });

  const [chooser, again] = kind === 'sleep' ? (['#/log/sleep', 'Night'] as const) : (['#/log/feed', 'Right'] as const);
  test(`N-07.61 F-04 ${kind}: "Stop it and start new" with its first read held stops the old timer and starts the new one, then exactly one reload`, async ({ page, holder, context, baseURL }) => {
    await setup(page, context, baseURL, chooser);
    await expect(btn(page, again)).toBeVisible();
    await writeUnseen(page, () => RUNNING[kind].seed(page));
    await btn(page, again).click();
    const replace = btn(page, 'Stop it and start new');
    await expect(replace).toBeEnabled();
    await blankPage(context, baseURL, holder);
    const lock = await hold(holder, ['entries'], 'readwrite');
    await watchAsked(page);
    const since = (await transactions(page)).length;

    await replace.click();
    await started(page, since);
    await askNewer(holder);
    await asked(page);
    await lock.release();

    await expectUpgraded(holder);
    await expectStoppedAt(holder, kind, T);
    const others = (await ofKind(holder, kind)).filter((e) => e.id !== RUNNING[kind].id);
    expect(others, 'the new timer is stored').toHaveLength(1);
    expect(others[0]).toMatchObject({ running: 1, start: T, end: null });
    await expectOneReload(page);
  });
}

// ---------------------------------------------------------------- N-07.65: a save under way

test('N-07.65 control: a form with a comment being saved: stored once, one reload, no notice', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '#/log/diaper');
  await (await openComment(page)).fill(COMMENT);
  await blankPage(context, baseURL, holder);
  const lock = await hold(holder, ['entries'], 'readonly');
  await watchAsked(page);
  await watchNotice(page);
  const since = (await transactions(page)).length;

  await btn(page, 'Wet').click();
  await started(page, since, 'readwrite');
  await askNewer(holder);
  await asked(page);
  await lock.release();

  await expectUpgraded(holder);
  await expectOneReload(page);
  expect(await noticeSeen(page)).toBeNull();
  const diapers = await ofKind(holder, 'diaper');
  expect(diapers).toHaveLength(1);
  expect(diapers[0]!.comment).toBe(COMMENT);
});

test('N-07.65 a form with a comment whose save is refused by a check inside it: the form, its message and the notice stay', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '', () => seedBreast(page, { id: ID_STOPPED_FEED, start: T - 2 * HOUR, end: T - HOUR }));
  await goToReady(page, `#/log/feed/${ID_STOPPED_FEED}`);
  await (await openComment(page)).fill(COMMENT);
  await patchRaw(page, ID_STOPPED_FEED, { localSeq: 9 }); // changed elsewhere: this screen is not told
  await blankPage(context, baseURL, holder);
  const lock = await hold(holder, ['entries'], 'readonly');
  await watchAsked(page);
  const since = (await transactions(page)).length;

  await btn(page, 'Save').click();
  await started(page, since, 'readwrite');
  await askNewer(holder);
  await asked(page);
  await lock.release();

  await expectUpgraded(holder);
  await expectKept(page);
  await expect(main(page)).toContainText(CHANGED);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  expect(await entryOf(holder, ID_STOPPED_FEED)).toMatchObject({ comment: '', localSeq: 9 });
});

// ---------------------------------------------------------------- N-07.66: an import

/** The next storage estimate waits for `window.__estimate()`. */
const holdEstimate = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __estimate?: () => void };
    const estimate = () => new Promise((resolve) => (w.__estimate = () => resolve({ usage: 0 })));
    // On the prototype: WebKit does not keep a property set on the navigator.storage object itself.
    if (navigator.storage) Object.defineProperty(Object.getPrototypeOf(navigator.storage), 'estimate', { configurable: true, value: estimate });
    else Object.defineProperty(navigator, 'storage', { configurable: true, value: { estimate } });
  });

const backup = () =>
  asFile(envelope({ entries: [fileDiaper(eid(1), T - 2 * HOUR), fileDiaper(eid(2), T - HOUR)], places: [homePlace()], sharedSettings: [zoneSetting(NY)] }));

async function importSummary(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await setup(page, context, baseURL, '#/settings/import');
  await pickFile(page, backup());
  await expect(importButton(page)).toBeVisible();
}

test('N-07.66 D-09 an import still waiting for the storage estimate: nothing is imported, it says so, and the notice stays with no reload', async ({ page, holder, context, baseURL }) => {
  await importSummary(page, context, baseURL);
  await holdEstimate(page);
  await importButton(page).click();
  await page.waitForFunction(() => !!(window as unknown as { __estimate?: unknown }).__estimate);

  await upgrade(context, baseURL, holder);

  await expectKept(page);
  const before = await snapshot(holder);
  await page.evaluate(() => (window as unknown as { __estimate: () => void }).__estimate());
  await expect(main(page)).toContainText(NOTHING_IMPORTED);
  await expectKept(page);
  expect(await snapshot(holder)).toEqual(before);
});

test('N-07.66 D-09 control: an import whose write is running: everything is stored, then one reload', async ({ page, holder, context, baseURL }) => {
  await importSummary(page, context, baseURL);
  await blankPage(context, baseURL, holder);
  const lock = await hold(holder, ['entries'], 'readonly');
  await watchAsked(page);
  const since = (await transactions(page)).length;

  await importButton(page).click();
  await started(page, since, 'readwrite');
  await askNewer(holder);
  await asked(page);
  await lock.release();

  await expectUpgraded(holder);
  await expectOneReload(page);
  expect((await allEntries(holder)).map((e) => e.id).sort()).toEqual([eid(1), eid(2)]);
});

// ---------------------------------------------------------------- N-07.67: what a running screen holds

const newPlace = (page: Page) => main(page).getByRole('textbox', { name: 'New place' });

/** Keeps the 600 ms save of "Time to put down" (design 7.4.8) from coming due, so the value stays waiting. */
const holdSettleTimer = (page: Page) =>
  page.evaluate(() => {
    const real = window.setTimeout.bind(window) as (f: TimerHandler, ms?: number, ...args: unknown[]) => number;
    window.setTimeout = ((f: TimerHandler, ms?: number, ...args: unknown[]) => (ms === 600 ? 0 : real(f, ms, ...args))) as typeof window.setTimeout;
  });

interface Held {
  what: string;
  kind: Kind;
  make(page: Page): Promise<unknown>;
  unchanged(page: Page): Promise<unknown>;
}

async function failedComment(page: Page) {
  await failNextEntryWrites(page);
  await (await openComment(page)).fill(COMMENT);
  await commentBox(page).blur();
  await expect.poll(() => injectedLeft(page)).toBe(0);
  await expect(main(page)).toContainText(/Couldn['’]t save/);
}
async function typedStart(page: Page, value: string) {
  await btn(page, 'Change').click();
  await typedTime(page, 'Started').fill(value);
}
const chosenEnd = (page: Page) => group(page, 'Ended').locator('[aria-pressed="true"]');

const HELD: Held[] = [
  {
    what: 'a time typed in the Started box, which has the focus when Reload is tapped',
    kind: 'sleep',
    async make(page) {
      await typedStart(page, '845');
      await expect(typedTime(page, 'Started')).toBeFocused();
    },
    unchanged: (page) => expect(typedTime(page, 'Started')).toHaveValue('845'),
  },
  {
    what: 'a comment whose write failed',
    kind: 'feed',
    make: failedComment,
    unchanged: (page) => expect(commentBox(page)).toHaveValue(COMMENT),
  },
  {
    what: 'a chosen end time',
    kind: 'sleep',
    make: (page) => group(page, 'Ended').getByRole('button', { name: CHIP_15 }).click(),
    unchanged: async (page) => {
      await expect(chosenEnd(page)).toHaveCount(1);
      await expect(chosenEnd(page)).toContainText('9:45 PM');
    },
  },
  {
    what: 'an unreadable time to put down',
    kind: 'sleep',
    make: (page) => settleBox(page).fill('7x'),
    unchanged: (page) => expect(settleBox(page)).toHaveValue('7x'),
  },
  {
    what: 'a refused start time in the future',
    kind: 'sleep',
    async make(page) {
      await typedStart(page, '23:30');
      await typedTime(page, 'Started').press('Enter');
      await expect(group(page, 'Started').getByRole('alert')).not.toBeEmpty();
    },
    unchanged: (page) => expect(typedTime(page, 'Started')).toHaveValue('23:30'),
  },
  {
    what: 'a place typed without Use',
    kind: 'sleep',
    async make(page) {
      await btn(page, '+ New').click();
      await newPlace(page).fill('Test room');
    },
    unchanged: (page) => expect(newPlace(page)).toHaveValue('Test room'),
  },
  {
    what: 'a time to put down still waiting to be saved',
    kind: 'sleep',
    async make(page) {
      await holdSettleTimer(page);
      await settleBox(page).fill('12');
      expect(await entryOf(page, ID_SLEEP), 'not written yet').toMatchObject({ details: { settleMinutes: null } });
    },
    unchanged: (page) => expect(settleBox(page)).toHaveValue('12'),
  },
  {
    what: 'a time to put down whose write failed',
    kind: 'sleep',
    async make(page) {
      await failNextEntryWrites(page);
      await settleBox(page).fill('25');
      await settleBox(page).blur();
      await expect.poll(() => injectedLeft(page)).toBe(0);
      await expect(main(page)).toContainText(/Couldn['’]t save/);
    },
    unchanged: (page) => expect(settleBox(page)).toHaveValue('25'),
  },
  ...(['sleep', 'feed'] as const).map(
    (kind): Held => ({
      what: 'digits in the Ended box, which has the focus',
      kind,
      async make(page) {
        await typedTime(page, 'Ended').fill('9:20');
        await expect(typedTime(page, 'Ended')).toBeFocused();
      },
      unchanged: (page) => expect(typedTime(page, 'Ended')).toHaveValue('9:20'),
    }),
  ),
  {
    what: 'a chosen end time',
    kind: 'feed',
    make: (page) => group(page, 'Ended').getByRole('button', { name: CHIP_15 }).click(),
    unchanged: async (page) => {
      await expect(chosenEnd(page)).toHaveCount(1);
      await expect(chosenEnd(page)).toContainText('9:45 PM');
    },
  },
];

/** A breast feed with a first switch at 9:20 PM: a start of 9:30 PM is past it. */
const PAST_SWITCH: Held = {
  what: 'a refused start time past the first switch',
  kind: 'feed',
  async make(page) {
    await typedStart(page, '9:30');
    await typedTime(page, 'Started').press('Enter');
    await expect(main(page)).toContainText('The start must be before the first side switch.');
  },
  unchanged: (page) => expect(typedTime(page, 'Started')).toHaveValue('9:30'),
};

async function seedSwitched(page: Page) {
  const at = T - 40 * MIN;
  await seedBreast(page, { start: T - HOUR });
  await patchRaw(page, ID_FEED, {}, {
    segments: [
      { side: 'left', start: T - HOUR, startZone: NY, end: at, endZone: NY },
      { side: 'right', start: at, startZone: NY, end: null, endZone: null },
    ],
  });
}

for (const h of [...HELD, PAST_SWITCH]) {
  test(`N-07.67 F-04 running ${h.kind} with ${h.what}: notice and no reload; Reload and Back ask "${DISCARD_TYPED}"`, async ({ page, holder, context, baseURL }) => {
    if (h === PAST_SWITCH) await setup(page, context, baseURL, RUNNING.feed.hash, () => seedSwitched(page));
    else await onRunning(page, context, baseURL, h.kind);
    await expect(stopBtn(page)).toBeVisible();
    await h.make(page);

    await upgrade(context, baseURL, holder);
    await expectKept(page);

    await asksAndKeeps(page, DISCARD_TYPED, () => reloadButton(page).tap());
    await h.unchanged(page);
    await asksAndKeeps(page, DISCARD_TYPED, () => formBack(page).click());
    await h.unchanged(page);
    expect(page.url()).toBe(new URL(RUNNING[h.kind].hash, baseURL).href);
    await expectKept(page);
  });
}

for (const kind of ['sleep', 'feed'] as const) {
  test(`N-07.67 F-04 control: running ${kind} with the database open, Back never asks`, async ({ page, context, baseURL }) => {
    await onRunning(page, context, baseURL, kind);
    const states = HELD.filter((h) => kind === 'sleep' || h.kind === 'feed');
    for (const [i, h] of states.entries()) {
      if (i > 0) await goToReady(page, RUNNING[kind].hash);
      await h.make(page);
      await formBack(page).click();
      await expect(page, h.what).toHaveURL(/#\/$/);
      await sayNo(page, DISCARD_TYPED);
    }
  });
}

/** `name` is still in a box, or on a chip, of the screen. An error line that quotes it doesn't count. */
const nameOnScreen = (page: Page, name: string) =>
  page.evaluate((n) => {
    const screen = document.querySelector('main')!;
    const boxes = Array.from(screen.querySelectorAll<HTMLInputElement>('input, textarea'));
    const chips = Array.from(screen.querySelectorAll<HTMLElement>('button, label'));
    return boxes.some((b) => b.offsetParent !== null && b.value === n) || chips.some((c) => c.offsetParent !== null && c.innerText.includes(n));
  }, name);

for (const kind of ['sleep', 'feed'] as const) {
  test(`N-07.67 F-04 F-16 running ${kind} kept by a typed place, then Use fails: the name stays and Reload asks`, async ({ page, holder, context, baseURL }) => {
    await onRunning(page, context, baseURL, kind);
    await btn(page, '+ New').click();
    await newPlace(page).fill('Test room');
    await upgrade(context, baseURL, holder);
    await expectKept(page);

    await btn(page, 'Use').click();
    await expect(main(page)).toContainText(/Couldn['’]t save/);

    await page.waitForTimeout(500);
    expect(await nameOnScreen(page, 'Test room'), 'the typed name stays').toBe(true);
    await asksAndKeeps(page, DISCARD_TYPED, () => reloadButton(page).click());
    expect(await nameOnScreen(page, 'Test room'), 'the typed name stays').toBe(true);
    await expectKept(page);
  });
}

// The same tap meets the refused reopen: the tab must already count as stopped when the write's failure arrives.
for (const kind of ['sleep', 'feed'] as const) {
  test(`N-07.67 F-04 F-16 running ${kind}, the browser closed the connection and Use meets a refused reopen: the typed name stays in the field with the notice, and Reload asks`, async ({ page, context, baseURL }) => {
    await onRunning(page, context, baseURL, kind);
    await btn(page, '+ New').click();
    await newPlace(page).fill('Test room');
    await closedByBrowser(page, { newer: true });
    await expect(stopped(page), 'nothing has met the closed connection yet').toHaveCount(0);

    await btn(page, 'Use').click();
    await expectNotice(page);

    await page.waitForTimeout(500);
    expect(await nameOnScreen(page, 'Test room'), 'the typed name stays').toBe(true); // in the box, or on its chip
    await asksAndKeeps(page, DISCARD_TYPED, () => reloadButton(page).click());
    expect(await nameOnScreen(page, 'Test room'), 'the typed name stays').toBe(true);
    expect(await loadCount(page), 'no reload').toBe(1);
  });
}

// ---------------------------------------------------------------- N-07.68, .69: Settings

test('N-07.68 F-09 F-16 Settings with all three fields typed: Reload asks, Keep editing keeps all three, Discard reloads once', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '#/settings');
  for (const f of SETTINGS_FIELDS) await f.type(page);
  await upgrade(context, baseURL, holder);
  await expectKept(page);
  const before = await snapshot(holder);

  await asksAndKeeps(page, DISCARD_TYPED, () => reloadButton(page).click());
  for (const f of SETTINGS_FIELDS) await f.unchanged(page);
  await expectKept(page);

  await reloadToNewer(page, before, async () => {
    await reloadButton(page).click();
    await discardBtn(page).click();
  });
});

test('N-07.68 F-09 F-16 control: each Settings field typed and saved, then another tab upgrades: one reload, no notice, no question', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '#/settings');
  const [rename, add, name] = SETTINGS_FIELDS as [Typed, Typed, Typed];
  await rename.type(page);
  await rename.save(page);
  await expect(placeRow(page, 'Test home')).toBeVisible();
  await add.type(page);
  await add.save(page);
  await expect(placeRow(page, 'Test room')).toBeVisible();
  await name.type(page);
  await name.save(page);
  await expect(main(page)).toContainText('Saved.');
  await watchNotice(page);

  await upgrade(context, baseURL, holder);

  await expectOneReload(page);
  expect(await noticeSeen(page)).toBeNull();
});

test('N-07.68 control: untouched Settings showing the notice after a refused reopen: Reload reloads at once, without a question', async ({ page, context, baseURL }) => {
  await setup(page, context, baseURL, '#/settings');
  const metric = page.getByRole('radio', { name: 'Metric (ml, kg, °C)', exact: true });
  await expect(metric).toBeEnabled();
  await closedByBrowser(page, { newer: true });
  await metric.click();
  await expect(stopped(page)).toBeVisible();

  await reloadButton(page).click();

  await expectOneReload(page);
});

/** Records, over any reload, what the page posts to a worker, and posts it. */
const watchPosted = (page: Page) =>
  page.evaluate(() => {
    const post = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (this: ServiceWorker, ...args: unknown[]) {
      sessionStorage.setItem('test:posted', (sessionStorage.getItem('test:posted') ?? '') + JSON.stringify(args[0]));
      return (post as (...a: unknown[]) => void).apply(this, args);
    } as typeof post;
  });
const posted = (page: Page) => page.evaluate(() => sessionStorage.getItem('test:posted'));

for (const f of SETTINGS_FIELDS) {
  test(`N-07.69 D-07 update banner with ${f.what} typed: Reload asks; Keep editing posts nothing; Discard reloads once`, async ({ page, baseURL }) => {
    await withUpdate(page, baseURL);
    await goToReady(page, '#/settings');
    await expect(banner(page)).toBeVisible();
    await watchPosted(page);
    const loadsNow = await loads(page);
    await f.type(page);

    await asksAndKeeps(page, DISCARD_TYPED, () => bannerReload(page).click());
    await page.waitForTimeout(500);
    expect(await posted(page), 'no SKIP_WAITING').toBeNull();
    expect(await loads(page)).toBe(loadsNow);
    await f.unchanged(page);

    await bannerReload(page).click();
    await discardBtn(page).click();
    await expectLoads(page, loadsNow + 1);
    await expect(ready(page)).toBeVisible();
    await page.waitForTimeout(1_000);
    expect(await loads(page), 'exactly one reload').toBe(loadsNow + 1);
    expect(await posted(page)).toContain('SKIP_WAITING');
  });
}

// ---------------------------------------------------------------- N-07.70: leaving the kept form

test('N-07.70 Back asks on the kept form; after Discard every screen says "Reload to see your entries." and nothing reloads until the tap', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL);
  await goToReady(page, '#/log/diaper');
  await (await openComment(page)).fill(COMMENT);
  const url = page.url();
  await upgrade(context, baseURL, holder);
  await expectKept(page);

  await systemBack(page);
  await expectQuestion(page, DISCARD_ENTRY);
  await keepBtn(page).click();
  await expect(page).toHaveURL(url);
  await expect(commentBox(page)).toHaveValue(COMMENT);

  await systemBack(page);
  await discardBtn(page).click();
  const onlyTheLine = async (where: string) => {
    await expect(main(page), where).toHaveText(LINE);
    await expectNotice(page);
  };
  await onlyTheLine('after Discard');
  for (const name of ['Timeline', 'Settings', 'Home', 'Settings'] as const) {
    await navLink(page, name).click();
    await onlyTheLine(name);
  }
  await systemBack(page);
  await onlyTheLine('Back');
  await page.evaluate(() => history.forward());
  await expect(page).toHaveURL(/#\/settings$/);
  await onlyTheLine('Forward');
  await expectKept(page);

  await reloadButton(page).click();
  await expectOneReload(page);
});

// ---------------------------------------------------------------- N-07.72: what counts as typed

interface Counted {
  what: string;
  hash: string;
  seed?(page: Page): Promise<unknown>;
  type(page: Page): Promise<unknown>;
  unchanged(page: Page): Promise<unknown>;
  back?: { name: string; question: string };
}

const unreadable = (what: string, hash: string, groupName: string, seed?: Counted['seed']): Counted => ({
  what,
  hash,
  ...(seed && { seed }),
  async type(page) {
    await typedTime(page, groupName).fill('7:75');
    await typedTime(page, groupName).blur();
  },
  unchanged: (page) => expect(typedTime(page, groupName)).toHaveValue('7:75'),
});

const DOSE_ID = eid(711);
/** A dose recorded and confirmed here, so a new dose form starts with that medicine and dose. */
async function seedDose(page: Page) {
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'entries', stored(medicine(711, {}, { start: T - 5 * HOUR, doseHistoryConfirmed: 1 })));
}
async function addMedicine(page: Page, label: string) {
  await btn(page, 'Add medicine').click();
  await main(page).getByRole('textbox', { name: 'Product name' }).fill(label);
  await main(page).getByRole('checkbox', { name: /confirm/i }).check();
  await btn(page, 'Add product').click();
  await expect(btn(page, label)).toHaveAttribute('aria-pressed', 'true');
}

const CHOSEN: Counted[] = [
  {
    what: 'another medicine chosen on a new dose form, nothing else touched',
    hash: '#/log/medicine',
    seed: seedDose,
    async type(page) {
      await expect(btn(page, PRODUCT_LABEL)).toHaveAttribute('aria-pressed', 'true');
      await btn(page, 'Tylenol').click();
      await expect(btn(page, 'Tylenol')).toHaveAttribute('aria-pressed', 'true');
    },
    unchanged: (page) => expect(btn(page, 'Tylenol')).toHaveAttribute('aria-pressed', 'true'),
  },
  {
    what: 'a medicine added on a new dose form, nothing else touched',
    hash: '#/log/medicine',
    type: (page) => addMedicine(page, 'Sample syrup'),
    unchanged: (page) => expect(btn(page, 'Sample syrup')).toHaveAttribute('aria-pressed', 'true'),
  },
];

const ADDED_ON_EDIT: Counted = {
  what: 'a medicine added on a dose edit form, nothing else touched',
  hash: `#/log/medicine/${DOSE_ID}`,
  seed: seedDose,
  type: (page) => addMedicine(page, 'Sample syrup'),
  unchanged: (page) => expect(btn(page, 'Sample syrup')).toHaveAttribute('aria-pressed', 'true'),
};

const stoppedSleep = (page: Page) => seedSleep(page, { id: ID_STOPPED_SLEEP, start: T - 3 * HOUR, end: T - 2 * HOUR, type: 'nap' });

/** A stopped feed with one switch, so its edit screen has the box "Side 2 from". */
async function stoppedFeed(page: Page) {
  const start = T - 2 * HOUR;
  const at = start + 10 * MIN;
  const end = start + 20 * MIN;
  await seedBreast(page, { id: ID_STOPPED_FEED, start, end });
  await patchRaw(page, ID_STOPPED_FEED, {}, {
    segments: [
      { side: 'left', start, startZone: NY, end: at, endZone: NY },
      { side: 'right', start: at, startZone: NY, end, endZone: NY },
    ],
  });
}
const sideBox = (page: Page) => main(page).getByRole('textbox', { name: 'Side 2 from', exact: true });
const startBox = (page: Page) => main(page).getByRole('textbox', { name: 'Start time', exact: true });

const COUNTED: Counted[] = [
  {
    what: 'a place typed without Use',
    hash: '#/log/diaper',
    async type(page) {
      await btn(page, '+ New').click();
      await main(page).getByRole('textbox', { name: 'New place' }).fill('Test room');
    },
    unchanged: (page) => expect(main(page).getByRole('textbox', { name: 'New place' })).toHaveValue('Test room'),
  },
  {
    what: 'a typed medicine name',
    hash: '#/log/medicine',
    async type(page) {
      await btn(page, 'Add medicine').click();
      await main(page).getByRole('textbox', { name: 'Product name' }).fill('Sample syrup');
    },
    unchanged: (page) => expect(main(page).getByRole('textbox', { name: 'Product name' })).toHaveValue('Sample syrup'),
  },
  unreadable('an unreadable time on a log form', '#/log/diaper', 'Time'),
  unreadable("an unreadable time in Past sleep's Start", '#/log/sleep/past', 'Start'),
  unreadable("an unreadable time in Past sleep's End", '#/log/sleep/past', 'End'),
  unreadable("an unreadable time in an edit form's End", `#/log/sleep/${ID_STOPPED_SLEEP}`, 'End', stoppedSleep),
  {
    what: 'digits typed into a catch-up time box that still has the focus',
    hash: '#/catch-up',
    async type(page) {
      await btn(page, '+ Diaper').click();
      await expect(startBox(page)).toBeFocused();
      await page.keyboard.type('915');
      await expect(startBox(page)).toHaveValue('915');
    },
    unchanged: async (page) => {
      await expect(startBox(page)).toHaveValue('915');
      await expect(startBox(page)).toBeFocused();
    },
    back: { name: 'Cancel', question: DISCARD_ENTRIES },
  },
  {
    what: "digits typed into an edit form's side time box that still has the focus",
    hash: `#/log/feed/${ID_STOPPED_FEED}`,
    seed: stoppedFeed,
    async type(page) {
      await btn(page, 'Edit sides').click();
      await sideBox(page).selectText();
      await page.keyboard.type('815');
      await expect(sideBox(page)).toHaveValue('815');
    },
    unchanged: async (page) => {
      await expect(sideBox(page)).toHaveValue('815');
      await expect(sideBox(page)).toBeFocused();
    },
  },
  {
    what: "digits typed into a breast-feed edit's End box that still has the focus",
    hash: `#/log/feed/${ID_STOPPED_FEED}`,
    seed: stoppedFeed,
    async type(page) {
      await typedTime(page, 'End').selectText();
      await page.keyboard.type('815');
      await expect(typedTime(page, 'End')).toHaveValue('815');
    },
    unchanged: async (page) => {
      await expect(typedTime(page, 'End')).toHaveValue('815');
      await expect(typedTime(page, 'End')).toBeFocused();
    },
  },
  ...CHOSEN,
];

for (const c of COUNTED) {
  test(`N-07.72 F-16 F-04 F-21 ${c.what}: counts as typed, so no reload, and Back asks`, async ({ page, holder, context, baseURL }) => {
    await setup(page, context, baseURL, '', () => c.seed?.(page) ?? Promise.resolve());
    await goToReady(page, c.hash);
    const url = page.url();
    await c.type(page);

    await upgrade(context, baseURL, holder);
    await expectKept(page);
    await c.unchanged(page);

    const back = c.back ?? { name: '‹ Back', question: DISCARD_ENTRY };
    await btn(page, back.name).click();
    await expectQuestion(page, back.question);
    expect(page.url()).toBe(url);
  });
}

test(`N-07.72 F-21 ${ADDED_ON_EDIT.what}: counts as changed once another tab has upgraded, so no reload, and Reload asks`, async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '', () => seedDose(page));
  await goToReady(page, ADDED_ON_EDIT.hash);
  await ADDED_ON_EDIT.type(page);

  await upgrade(context, baseURL, holder);
  await expectKept(page);
  await ADDED_ON_EDIT.unchanged(page);

  await asksAndKeeps(page, DISCARD_ENTRY, () => reloadButton(page).click());
  await ADDED_ON_EDIT.unchanged(page);
  await expectKept(page);
});

for (const c of [...CHOSEN, ADDED_ON_EDIT]) {
  test(`N-07.72 F-21 control: ${c.what}: with the database open, Back doesn't ask`, async ({ page, context, baseURL }) => {
    await setup(page, context, baseURL, '', () => c.seed?.(page) ?? Promise.resolve());
    await goToReady(page, c.hash);
    await c.type(page);

    await formBack(page).click();

    await expect(page).toHaveURL(/#\/$/);
    await sayNo(page, DISCARD_ENTRY);
  });
}

// ---------------------------------------------------------------- N-07.74: nothing typed

const NOTHING_TYPED: Array<{ what: string; hash: string; visible(page: Page): Locator; running?: true }> = [
  { what: 'Home', hash: '', visible: (page) => page.locator('[data-log-kind="diaper"]') },
  { what: 'an untouched diaper form', hash: '#/log/diaper', visible: (page) => btn(page, 'Wet') },
  { what: 'Settings', hash: '#/settings', visible: (page) => phoneName(page) },
  { what: 'a running sleep', hash: RUNNING.sleep.hash, visible: stopBtn, running: true },
];

for (const c of NOTHING_TYPED) {
  test(`N-07.74 control: ${c.what} with nothing typed: one reload, no notice`, async ({ page, holder, context, baseURL }) => {
    await setup(page, context, baseURL, c.hash, c.running && (() => RUNNING.sleep.seed(page)));
    await expect(c.visible(page)).toBeVisible();
    const before = await allEntries(page);
    await watchNotice(page);

    await upgrade(context, baseURL, holder);

    await expectOneReload(page);
    expect(await noticeSeen(page)).toBeNull();
    expect(await allEntries(holder), 'the upgraded data is unchanged').toEqual(before);
    if (c.running) expect(await entryOf(holder, ID_SLEEP)).toMatchObject({ running: 1, end: null, start: T - HOUR });
  });
}

// ---------------------------------------------------------------- N-07.75: the browser had closed the connection

/**
 * N-07.62 on the running screen. A change of units (a tracked write of a store the running feed never needs) is held by one
 * lock; an idle connection holds up the upgrade, so the reopen that Stop's read starts stays pending after the write is let
 * go. Then `abort` decides whether the other tab's upgrade fails (the reopen succeeds) or not (it is refused).
 */
async function stopDuringReopen(page: Page, context: BrowserContext, baseURL: string | undefined, holder: Page, abort: boolean) {
  await setup(page, context, baseURL, '#/settings', () => RUNNING.feed.seed(page));
  const metric = page.getByRole('radio', { name: 'Metric (ml, kg, °C)', exact: true });
  await expect(metric).toBeEnabled();
  await blankPage(context, baseURL, holder);
  const idle = await context.newPage();
  await blankPage(context, baseURL, idle);
  await openIdle(idle);
  const lock = await hold(holder, ['deviceMeta'], 'readonly');
  const since = (await transactions(page)).length;
  await metric.click();
  await started(page, since, 'readwrite');
  await goToReady(page, RUNNING.feed.hash);
  await expect(stopBtn(page)).toBeVisible();

  await watchAsked(page);
  await askNewer(holder, { abort });
  await asked(page);
  await closedByBrowser(page);
  const opensBefore = await page.evaluate(() => (window as unknown as { __opens: unknown[] }).__opens.length);
  await stopBtn(page).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __opens: unknown[] }).__opens.length), 'Stop started a reopen').toBeGreaterThan(opensBefore);
  await setNow(context, T + 5 * MIN);

  await lock.release();
  await expect
    .poll(() =>
      idle.evaluate(
        () =>
          new Promise<unknown>((resolve) => {
            const db = (window as unknown as { __idle: IDBDatabase }).__idle;
            const get = db.transaction('deviceMeta').objectStore('deviceMeta').get('units');
            get.onsuccess = () => resolve((get.result as { value?: unknown } | undefined)?.value);
          }),
      ),
    )
    .toBe('metric');
  await page.waitForTimeout(500);
  expect(await loadCount(page), 'no reload while the reopen is pending').toBe(1);
  await idle.evaluate(() => (window as unknown as { __idle: IDBDatabase }).__idle.close());
}

test('N-07.75 F-04 (a) Stop while a reopen is pending, and the reopen succeeds: stopped at the tapped time, then one reload', async ({ page, holder, context, baseURL }) => {
  await stopDuringReopen(page, context, baseURL, holder, true);

  expect(await upgradeResult(holder), "the other tab's upgrade failed").toBe('failed');
  await expectLoads(page, 2);
  await expect(ready(page)).toBeVisible();
  await page.waitForTimeout(500);
  expect(await loads(page), 'exactly one reload').toBe(2);
  await expect(stopped(page)).toHaveCount(0);
  await expectStoppedAt(holder, 'feed', T);
});

test('N-07.75 F-04 (b) Stop while a reopen is pending, and the reopen is refused: the notice, the failure message, no reload', async ({ page, holder, context, baseURL }) => {
  await stopDuringReopen(page, context, baseURL, holder, false);

  await expectUpgraded(holder);
  await expectKept(page);
  await expect(main(page).getByText(STOP_REFUSED).first()).toBeVisible();
  expect(await entryOf(holder, ID_FEED)).toMatchObject({ running: 1, end: null });
});

// ---------------------------------------------------------------- N-07.76: still starting

test('N-07.76 control: a newer version asked while the app is still starting: one reload, no notice', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL);
  await blankPage(context, baseURL, holder);
  const lock = await hold(holder, ['places'], 'readwrite'); // the boot's first read waits
  await page.reload();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __conns: IDBDatabase[] }).__conns.some((c) => !!c.onversionchange))).toBe(true);
  await expect.poll(async () => (await transactions(page)).length).toBeGreaterThan(0);
  await expect(ready(page)).toHaveCount(0);
  await watchAsked(page);
  await watchNotice(page);

  await askNewer(holder);
  await asked(page);
  await lock.release();

  await expectUpgraded(holder);
  await expectOneReload(page, 3);
  expect(await noticeSeen(page)).toBeNull();
});

// ---------------------------------------------------------------- N-07.77: an app update asked for before the typing

/**
 * The banner's Reload is tapped on Home, and SKIP_WAITING is kept back, so that the real controllerchange can be made to
 * arrive after something was typed. Returns the loads so far and the function that lets it go and waits for it.
 */
async function updateAsked(page: Page, baseURL: string | undefined, seed?: () => Promise<unknown>) {
  await withUpdate(page, baseURL);
  await seed?.();
  await expect(banner(page)).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { __send?: () => void };
    const post = ServiceWorker.prototype.postMessage;
    ServiceWorker.prototype.postMessage = function (this: ServiceWorker, ...args: unknown[]) {
      w.__send = () => (post as (...a: unknown[]) => void).apply(this, args);
    } as typeof post;
    navigator.serviceWorker.addEventListener('controllerchange', () => sessionStorage.setItem('test:changed', '1'));
  });
  await bannerReload(page).click();
  await page.waitForFunction(() => !!(window as unknown as { __send?: unknown }).__send);
  const loadsNow = await loads(page);
  const takeOver = async () => {
    await page.evaluate(() => (window as unknown as { __send: () => void }).__send());
    await expect.poll(() => unlessNavigating(page.evaluate(() => sessionStorage.getItem('test:changed'))), 'controllerchange fired').toBe('1');
  };
  return { loadsNow, takeOver };
}

test('N-07.77 D-07 (a) a comment typed on a log form before the new app takes over: no reload, and it can be saved', async ({ page, baseURL }) => {
  const { loadsNow, takeOver } = await updateAsked(page, baseURL);
  await goToReady(page, '#/log/diaper');
  await (await openComment(page)).fill(COMMENT);

  await takeOver();

  await page.waitForTimeout(1_000);
  expect(await loadCount(page), 'no reload').toBe(loadsNow);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  await btn(page, 'Wet').click();
  await expect(toast(page)).toContainText('Wet diaper logged');
  expect((await ofKind(page, 'diaper'))[0]).toMatchObject({ comment: COMMENT });
});

test('N-07.77 D-07 (b) a comment typed on a running screen, not yet saved, before the new app takes over: no reload, and it can be saved', async ({ page, baseURL }) => {
  const { loadsNow, takeOver } = await updateAsked(page, baseURL, () => seedSleep(page, { start: Date.now() - HOUR, type: 'nap' }));
  await goToReady(page, RUNNING.sleep.hash);
  await (await openComment(page)).fill(COMMENT);

  await takeOver();

  await page.waitForTimeout(1_000);
  expect(await loadCount(page), 'no reload').toBe(loadsNow);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  await commentBox(page).blur();
  await expect.poll(async () => (await entryOf(page, ID_SLEEP)).comment).toBe(COMMENT);
});

test('N-07.77 D-07 control: nothing typed before the new app takes over: one reload', async ({ page, baseURL }) => {
  const { loadsNow, takeOver } = await updateAsked(page, baseURL);
  await goToReady(page, '#/log/diaper');

  await takeOver();

  await expectLoads(page, loadsNow + 1);
  await expect(ready(page)).toBeVisible();
  await page.waitForTimeout(1_000);
  expect(await loads(page), 'exactly one reload').toBe(loadsNow + 1);
});

/** The app-update cases run on the real clock (the worker's), so their records are dated from now. */
const SECOND_PRODUCT = eid(720);
const SECOND_LABEL = 'Sample syrup';
async function seedTwoMedicines(page: Page) {
  await putRaw(page, 'sharedSettings', stored(product()));
  await putRaw(page, 'sharedSettings', stored(product(SECOND_PRODUCT, SECOND_LABEL)));
  await putRaw(page, 'entries', stored(medicine(711, {}, { start: Date.now() - 5 * HOUR, doseHistoryConfirmed: 1 })));
  const second = { medicineName: SECOND_LABEL, medicineProductId: SECOND_PRODUCT, dose: { value: 2.5, unit: 'ml' } };
  await putRaw(page, 'entries', stored(medicine(721, second, { start: Date.now() - 10 * HOUR, doseHistoryConfirmed: 1 })));
}
const doseBox = (page: Page) => main(page).getByRole('textbox', { name: 'Dose' });

test('N-07.77 D-07 F-21 a medicine edit refused with "The entry changed" before the new app takes over: the reload is dropped and the draft stays', async ({ page, baseURL }) => {
  const { loadsNow, takeOver } = await updateAsked(page, baseURL, () => seedTwoMedicines(page));
  await goToReady(page, `#/log/medicine/${DOSE_ID}`);
  await doseBox(page).fill('2');
  await patchRaw(page, DOSE_ID, { localSeq: 9 });
  await btn(page, 'Save dose given').click();
  await expect(main(page)).toContainText(CARE_CHANGED);

  await takeOver();

  await page.waitForTimeout(1_000);
  expect(await loadCount(page), 'no reload').toBe(loadsNow);
  await expect(doseBox(page)).toHaveValue('2');
  await expect(main(page)).toContainText(CARE_CHANGED);
});

test('N-07.77 D-07 F-21 another medicine chosen on a new dose form before the new app takes over: no reload, and the choice and its dose stay', async ({ page, baseURL }) => {
  const { loadsNow, takeOver } = await updateAsked(page, baseURL, () => seedTwoMedicines(page));
  await goToReady(page, '#/log/medicine');
  await expect(btn(page, PRODUCT_LABEL)).toHaveAttribute('aria-pressed', 'true');
  await expect(doseBox(page)).toHaveValue('1.375');
  await btn(page, SECOND_LABEL).click();
  await expect(doseBox(page)).toHaveValue('2.5');

  await takeOver();

  await page.waitForTimeout(1_000);
  expect(await loadCount(page), 'no reload').toBe(loadsNow);
  await expect(btn(page, SECOND_LABEL)).toHaveAttribute('aria-pressed', 'true');
  await expect(doseBox(page)).toHaveValue('2.5');
  await btn(page, 'Save dose given').click();
  await expect(toast(page)).toContainText('Medicine logged');
});

test('N-07.77 D-07 F-21 control: a dose form opened before the new app takes over, nothing chosen: one reload', async ({ page, baseURL }) => {
  const { loadsNow, takeOver } = await updateAsked(page, baseURL, () => seedTwoMedicines(page));
  await goToReady(page, '#/log/medicine');
  await expect(doseBox(page)).toHaveValue('1.375');

  await takeOver();

  await expectLoads(page, loadsNow + 1);
  await expect(ready(page)).toBeVisible();
});

// ---------------------------------------------------------------- N-07.81: ages that would keep counting

const DOSE_LINES = /recorded dose/i;
const READING_LINE = /previous reading/i;
const shown = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true });

const seedReading = (page: Page) => putRaw(page, 'entries', stored(temperature(712, {}, { start: T - 4 * HOUR })));
const LINKED_LINE = /Linked: .* ago/;
const GROWTH_LINE = /^Last (weight|height)/;

test('N-07.81 F-10 F-21 (a) a medicine form kept by a comment: within 2 s of the notice its last-recorded dose and "Linked: … ago" lines are gone, "Clear linked reading" stays', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '', async () => {
    await seedDose(page);
    await seedReading(page);
  });
  await goToReady(page, '#/log/medicine');
  await btn(page, 'Link a temperature').click();
  await main(page).locator('.temperature-picker-reading').click();
  await (await openComment(page)).fill(COMMENT);
  await expect(shown(page, DOSE_LINES)).not.toHaveCount(0);
  await expect(shown(page, LINKED_LINE)).toHaveCount(1);
  await expect(btn(page, 'Clear linked reading')).toBeVisible();

  await upgrade(context, baseURL, holder);
  await putRaw(holder, 'entries', stored(medicine(713, {}, { start: T - MIN })));

  await expectKept(page);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  await page.waitForTimeout(2_000);
  await expect(shown(page, DOSE_LINES)).toHaveCount(0);
  await expect(shown(page, LINKED_LINE)).toHaveCount(0);
  await expect(btn(page, 'Clear linked reading')).toBeVisible();
});

test('N-07.81 F-10 (a) a temperature form kept by a comment: within 2 s of the notice its last-recorded line is gone', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '', () => seedReading(page));
  await goToReady(page, '#/log/temperature');
  await expect(shown(page, READING_LINE)).not.toHaveCount(0);
  await (await openComment(page)).fill(COMMENT);

  await upgrade(context, baseURL, holder);
  await putRaw(holder, 'entries', stored(temperature(714, {}, { start: T - MIN })));

  await expectKept(page);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  await page.waitForTimeout(2_000);
  await expect(shown(page, READING_LINE)).toHaveCount(0);
});

test('N-07.81 F-10 (a) a weight and height form kept by a comment: within 2 s of the notice its last-reading lines are gone', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '', () => putRaw(page, 'entries', stored(fGrowth(715, {}, { start: T - 4 * HOUR }))));
  await goToReady(page, '#/log/growth');
  await expect(shown(page, GROWTH_LINE)).toHaveCount(2);
  await (await openComment(page)).fill(COMMENT);

  await upgrade(context, baseURL, holder);

  await expectKept(page);
  await expect(commentBox(page)).toHaveValue(COMMENT);
  await expect(shown(page, GROWTH_LINE)).toHaveCount(0);
});

/** Any elapsed time or side total on a card, hidden text left out. */
const COUNTER = /\d:\d\d/;

for (const kind of ['sleep', 'feed'] as const) {
  const chooser = `#/log/${kind}`;
  test(`N-07.81 F-04 running ${kind} card on a kept ${kind} screen: within 2 s of the notice no elapsed time or side totals; title, Open and Stop stay`, async ({ page, holder, context, baseURL }) => {
    await setup(page, context, baseURL, '', () => RUNNING[kind].seed(page));
    await goToReady(page, chooser);
    const card = main(page).locator('.running-box .timer-card');
    await expect(card).toContainText('1:00:00', { useInnerText: true });
    if (kind === 'feed') await expect(card).toContainText('Left 1:00:00 · Right 0:00', { useInnerText: true });
    const title = card.locator('a > span').first();
    const titleText = await title.innerText();
    expect(titleText).not.toMatch(COUNTER);
    const open = btn(page, 'Open');
    const stop = card.getByRole('button', { name: 'Stop', exact: true });
    await expect(open).toBeVisible();
    await expect(stop).toBeVisible();
    await (await openComment(page)).fill(COMMENT);

    await upgrade(context, baseURL, holder);
    await expectKept(page);

    await page.waitForTimeout(2_000);
    await expect(card).not.toContainText(COUNTER, { useInnerText: true });
    await expect(title).toHaveText(titleText);
    await expect(title).toBeVisible();
    await expect(open).toBeVisible();
    await expect(stop).toBeVisible();
  });
}

test("N-07.81 F-10 F-21 (b) Home with both care tiles, then a refused reopen: the tiles are gone within 2 s of the notice, a running timer's card is unchanged", async ({ page, context, baseURL }) => {
  await setup(page, context, baseURL, '', async () => {
    await seedDose(page);
    await seedReading(page);
    await RUNNING.sleep.seed(page);
    // A temporary default place: its "Clear" on Home writes, so it is what meets the closed connection.
    await putRaw(page, 'sharedSettings', { key: 'tempLocation', value: { placeId: null, name: 'Test room' }, schemaVersion: SCHEMA_VERSION, updatedAt: T, rev: null, dirty: 1, localSeq: 1 });
  });
  await expect(shown(page, 'Last medicine')).toHaveCount(1);
  await expect(shown(page, 'Last temperature')).toHaveCount(1);
  await expect(timers(page)).toContainText('1:00:00', { useInnerText: true });
  await closedByBrowser(page, { newer: true });

  await page.getByRole('button', { name: 'Clear', exact: true }).click();

  await expectNotice(page);
  await page.waitForTimeout(2_000);
  await expect(shown(page, 'Last medicine')).toHaveCount(0);
  await expect(shown(page, 'Last temperature')).toHaveCount(0);
  await expect(timers(page)).toContainText('1:00:00', { useInnerText: true });
  expect(await loadCount(page), 'no reload').toBe(1);
});

test("S-18 F-20 N-07 #294 Home with the unreadable-dose line, then a refused reopen: the line is gone with the tiles", async ({ page, context, baseURL }) => {
  await setup(page, context, baseURL, '', async () => {
    await seedDose(page);
    await putRaw(page, 'entries', stored(medicine(713, {}, { start: T - HOUR, details: null })));
    // A temporary default place: its "Clear" on Home writes, so it is what meets the closed connection.
    await putRaw(page, 'sharedSettings', { key: 'tempLocation', value: { placeId: null, name: 'Test room' }, schemaVersion: SCHEMA_VERSION, updatedAt: T, rev: null, dirty: 1, localSeq: 1 });
  });
  const line = "A medicine entry can't be read. A later dose may be missing.";
  await expect(shown(page, 'Last medicine')).toHaveCount(1);
  await expect(shown(page, line)).toHaveCount(1);
  await closedByBrowser(page, { newer: true });

  await page.getByRole('button', { name: 'Clear', exact: true }).click();

  await expectNotice(page);
  await expect(shown(page, 'Last medicine')).toHaveCount(0);
  await expect(shown(page, line)).toHaveCount(0);
});

/** The whole line: no time and no age with it. */
const FILLED_LINE = /^Dose filled in from an earlier entry\.?$/;

test('N-07.81 F-10 F-21 (c) once nothing can be saved, a copied dose not touched says "Dose filled in from an earlier entry", with no time or age', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '', () => seedDose(page));
  await goToReady(page, '#/log/medicine');
  await expect(doseBox(page)).toHaveValue('1.375');
  await (await openComment(page)).fill(COMMENT);
  await expect(shown(page, DOSE_LINES)).not.toHaveCount(0);

  await upgrade(context, baseURL, holder);
  await expectKept(page);

  await page.waitForTimeout(2_000);
  await expect(shown(page, DOSE_LINES)).toHaveCount(0);
  await expect(shown(page, FILLED_LINE)).toHaveCount(1);
  await expect(doseBox(page)).toHaveValue('1.375');
});

test('N-07.81 F-10 F-21 (c) control: once nothing can be saved, a dose the parent typed is not said to be from an earlier entry', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '', () => seedDose(page));
  await goToReady(page, '#/log/medicine');
  await expect(doseBox(page)).toHaveValue('1.375');
  await doseBox(page).fill('2');

  await upgrade(context, baseURL, holder);
  await expectKept(page);

  await page.waitForTimeout(2_000);
  await expect(shown(page, FILLED_LINE)).toHaveCount(0);
  await expect(doseBox(page)).toHaveValue('2');
});

// ---------------------------------------------------------------- N-07.82, .83, .85: a refusal keeps the screen

/** The screen and its message stay through the app's next 1.5 s; then one tap reloads, with no question. */
async function reloadsWithoutAsking(page: Page, message: Locator) {
  await page.waitForTimeout(1_500);
  expect(await loadCount(page), 'no reload on its own').toBe(1);
  await expect(message).toBeVisible();
  await reloadButton(page).click();
  await expectOneReload(page);
}

test('N-07.82 D-07 Past sleep saved empty, then another tab upgrades: the screen and message stay; one tap reloads', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '#/log/sleep/past');
  await btn(page, 'Save').click();
  const message = main(page).getByText('Choose nap or night.').first();
  await expect(message).toBeVisible();

  await upgrade(context, baseURL, holder);
  await expectKept(page);

  await reloadsWithoutAsking(page, message);
});

test('N-07.82 D-07 control: a diaper Save refused after a failed reopen: the screen and message stay; one tap reloads', async ({ page, context, baseURL }) => {
  await setup(page, context, baseURL, '#/log/diaper');
  await expect(btn(page, 'Wet')).toBeVisible();
  await closedByBrowser(page, { newer: true });
  await btn(page, 'Wet').click();
  const message = main(page).getByText(/Couldn['’]t save/);
  await expect(message).toBeVisible();
  await expect(stopped(page)).toBeVisible();

  await reloadsWithoutAsking(page, message);
});

for (const kind of ['sleep', 'feed'] as const) {
  test(`N-07.82 D-07 F-04 ${kind} screen, Stop on the running card refused, then another tab upgrades: the screen and message stay; one tap reloads`, async ({ page, holder, context, baseURL }) => {
    await setup(page, context, baseURL, '', () => RUNNING[kind].seed(page));
    await goToReady(page, `#/log/${kind}`);
    const card = main(page).locator('.running-box .timer-card');
    await failNextEntryWrites(page);
    await card.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect.poll(() => injectedLeft(page)).toBe(0);
    const message = card.getByText(STOP_REFUSED);
    await expect(message).toBeVisible();

    await upgrade(context, baseURL, holder);
    await expectKept(page);

    await reloadsWithoutAsking(page, message);
    expect(await entryOf(holder, RUNNING[kind].id)).toMatchObject({ running: 1, end: null });
  });
}

test('N-07.82 D-07 F-22 a catch-up Save refused with a message inside a row, then another tab upgrades: the screen and message stay; one tap reloads', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL);
  await goToReady(page, '#/catch-up');
  await btn(page, '+ Diaper').click();
  await main(page).getByRole('button', { name: /^Save all/ }).click();
  const message = main(page).getByRole('listitem').getByRole('alert').first();
  await expect(message).toBeVisible();

  await upgrade(context, baseURL, holder);
  await expectKept(page);

  await reloadsWithoutAsking(page, message);
});

/** A medicine edit with a changed dose, refused because the entry changed elsewhere. */
async function refusedDoseEdit(page: Page, context: BrowserContext, baseURL: string | undefined) {
  await setup(page, context, baseURL, '', () => seedDose(page));
  await goToReady(page, `#/log/medicine/${DOSE_ID}`);
  await main(page).getByRole('textbox', { name: 'Dose' }).fill('2');
  await patchRaw(page, DOSE_ID, { localSeq: 9 });
  await btn(page, 'Save dose given').click();
  await expect(main(page)).toContainText(CARE_CHANGED);
}

test('N-07.83 F-21 D-07 a medicine edit refused with "The entry changed": kept with the notice; Reload asks; Discard reloads once', async ({ page, holder, context, baseURL }) => {
  await refusedDoseEdit(page, context, baseURL);
  const draft = () => expect(main(page).getByRole('textbox', { name: 'Dose' })).toHaveValue('2');

  await upgrade(context, baseURL, holder);
  await expectKept(page);
  await draft();
  await expect(main(page)).toContainText(CARE_CHANGED);
  const before = await snapshot(holder);

  await asksAndKeeps(page, DISCARD_ENTRY, () => reloadButton(page).click());
  await draft();
  await expectKept(page);
  await reloadToNewer(page, before, async () => {
    await reloadButton(page).click();
    await discardBtn(page).click();
  });
});

test('N-07.83 F-21 control: a refused medicine edit with the database open: Back doesn\'t ask', async ({ page, context, baseURL }) => {
  await refusedDoseEdit(page, context, baseURL);

  await formBack(page).click();

  await expect(page).toHaveURL(/#\/$/);
  await sayNo(page, DISCARD_ENTRY);
});

for (const kind of ['sleep', 'feed'] as const) {
  for (const typed of [false, true]) {
    const what = typed ? '(b) a comment typed afterwards: Reload asks' : '(a) nothing typed: one tap reloads without a question';
    test(`N-07.85 F-04 D-07 running ${kind}, Stop's write fails, then another tab upgrades. ${what}`, async ({ page, holder, context, baseURL }) => {
      await onRunning(page, context, baseURL, kind);
      await failNextEntryWrites(page);
      await stopBtn(page).click();
      await expect.poll(() => injectedLeft(page)).toBe(0);
      const message = main(page).getByText(STOP_REFUSED).first();
      await expect(message).toBeVisible();
      if (typed) await (await openComment(page)).fill(COMMENT);

      await upgrade(context, baseURL, holder);
      await expectKept(page);
      await expect(message).toBeVisible();

      if (!typed) await reloadsWithoutAsking(page, message);
      else {
        await asksAndKeeps(page, DISCARD_TYPED, () => reloadButton(page).click());
        await expect(commentBox(page)).toHaveValue(COMMENT);
        await expectKept(page);
      }
      expect(await entryOf(holder, RUNNING[kind].id)).toMatchObject({ running: 1, end: null, comment: '' });
    });
  }
}

// ---------------------------------------------------------------- N-07.84: a share that hasn't settled

/** Before page scripts: the share sheet stays open until `window.__endShare()`. */
const stubOpenShare = (page: Page) =>
  page.addInitScript(() => {
    const w = window as unknown as { __endShare?: () => void };
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: () => new Promise<void>((resolve) => (w.__endShare = resolve)) });
  });

async function startShare(page: Page) {
  await btn(page, 'Export backup (JSON)').click();
  await btn(page, 'Save file').click();
  await page.waitForFunction(() => !!(window as unknown as { __endShare?: unknown }).__endShare);
}

// Only Apple devices open a share sheet (ADR 0063), so both projects run these with an iPhone user agent.
test.describe(() => {
  test.use({ userAgent: devices['iPhone 13'].userAgent });

  test('N-07.84 D-09 (a) another tab upgrades while a share is open: no reload, and the panel stays also after the share ends', async ({ page, holder, context, baseURL }) => {
    await stubOpenShare(page);
    await setup(page, context, baseURL, '#/settings');
    await startShare(page);

    await upgrade(context, baseURL, holder);
    await expectKept(page);
    await expect(btn(page, 'Save file')).toBeVisible();
    const file = main(page).locator('.export-panel .file-name');
    await expect(file).toBeVisible();

    await page.evaluate(() => (window as unknown as { __endShare: () => void }).__endShare());
    await expectKept(page);
    await expect(main(page).locator('.export-panel')).not.toBeEmpty();
  });

  test("N-07.84 D-07 control: (b) with the database open and a share open, the update banner's Reload applies the update: one reload", async ({ page, baseURL }) => {
    await stubOpenShare(page);
    await withUpdate(page, baseURL);
    await goToReady(page, '#/settings');
    await startShare(page);
    await expect(banner(page)).toBeVisible();
    const loadsNow = await loads(page);

    await bannerReload(page).click();

    await expectLoads(page, loadsNow + 1);
    await expect(ready(page)).toBeVisible();
    await page.waitForTimeout(1_000);
    expect(await loads(page), 'exactly one reload').toBe(loadsNow + 1);
  });
});

// The other route (ADR 0063): off Apple devices the file is downloaded, and there is no share to wait for.
test.describe(() => {
  test.use({ userAgent: devices['Pixel 7'].userAgent });

  test('N-07.84 D-09 (c) another tab upgrades after a download: nothing holds the panel, one reload, and the file is whole', async ({ page, holder, context, baseURL }) => {
    await setup(page, context, baseURL, '#/settings');
    await btn(page, 'Export backup (JSON)').click();
    const started = page.waitForEvent('download');
    await btn(page, 'Save file').click();
    const download = await started;
    await expect(main(page).locator('.export-panel')).toContainText('Look in the Download folder');

    await upgrade(context, baseURL, holder);
    await expectOneReload(page);
    expect(await download.failure()).toBeNull();
  });
});

// ---------------------------------------------------------------- N-07.44: the notice on a long kept page

test('N-07.44 D-07 Settings kept by typed text and scrolled to the bottom: the notice is wholly in view, and the question Reload asks can be reached', async ({ page, holder, context, baseURL }) => {
  await setup(page, context, baseURL, '#/settings');
  await phoneName(page).fill('Test phone');
  await upgrade(context, baseURL, holder);
  await expectKept(page);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(main(page).getByRole('heading').first(), 'the page is long: its top is out of view').not.toBeInViewport();
  await expect(stopped(page)).toBeInViewport({ ratio: 0.99 });

  await reloadButton(page).click();

  const question = page.getByText(DISCARD_TYPED, { exact: true });
  for (const part of [question, discardBtn(page), keepBtn(page)]) await expect(part).toBeInViewport({ ratio: 0.99 });
  await expect(stopped(page)).toBeInViewport({ ratio: 0.99 });
  const notice = (await stopped(page).boundingBox())!;
  expect((await question.boundingBox())!.y, 'the question is below the notice, not behind it').toBeGreaterThanOrEqual(notice.y + notice.height - 0.5);
  await keepBtn(page).click();
  await expect(phoneName(page)).toHaveValue('Test phone');
});
