import { test, expect, devices } from '@playwright/test';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import type { Locator, Page } from '@playwright/test';
import {
  FEED_URL,
  HOUR,
  ID_BOTTLE,
  ID_DIAPER,
  ID_FEED,
  ID_SLEEP,
  ID_STOPPED_FEED,
  ID_STOPPED_SLEEP,
  MIN,
  T,
  addPlaces,
  allEntries,
  boxOf,
  btn,
  darkScan,
  entryOf,
  expectBefore,
  fixClock,
  goTo,
  group,
  main,
  ofKind,
  open,
  optionalGroup,
  ratingBtn,
  ratingGroup,
  saveBtn,
  segsOf,
  seedBottle,
  seedBreast,
  seedDiaper,
  seedSleep,
  settleBox,
  skipBtn,
  sleepType,
  stopBtn,
  toast,
  getAll,
  SLEEP_URL,
} from './support';

// #34 log-screen layout (PO decision 114, ADR 0025; design entry-logging-ui 4, 5.5, 6.1 to 6.4, 10):
// N-01.5 to N-01.10, N-03.2 and F-08.9. N-01.M2 is manual (the iPhone, installed, light and dark): not in this file.
// WebKit, iPhone profile, against `vite preview` of the production build. Synthetic data only.
//
// The emulated viewport has no iOS status bar or home indicator, so the fit tests keep a reserve R at the bottom
// (design 5.5): R = 20 at 375 x 667 (iPhone SE status bar), R = 93 at 390 x 844 (iPhone 15 standalone, 59 top + 34
// bottom). An element "fits" when top >= innerHeight / 3 (thumb reach, buttons that save only) and
// bottom <= innerHeight - R, with scrollY 0 (no scrolling).
//
// SELECTOR ASSUMPTIONS (the design gives class names and wording, not roles); the sw-engineer should match them or tell the PM:
//  - The "Optional" part is one element `.optional-group` inside <main> whose text starts with the heading "Optional"
//    (design 5.4, 5.5). It contains, in this order: "Time to put down" (sleep screens only), the Location group
//    (role group "Location"), the Comment control (button "Add a comment", or the textbox "Comment" once opened).
//  - Time controls are role groups: "Time" (choosers, bottle, edit diaper and bottle), "Start" and "End" (past sleep, edit
//    sleep), "Ended" (running screens). The past feed's time group may be named "Time" or "Start" (see the ambiguity in
//    the report), so both are accepted. On a running screen "Started" is the read-only line with the button "Change".
//  - Main choices are buttons by name as in feed.spec.ts, sleep.spec.ts and diaper.spec.ts; Save is "Save"; the running
//    screens' stop button is /^Stop/.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const VIEWPORTS = [
  { w: 390, h: 844, R: 93 },
  { w: 375, h: 667, R: 20 },
] as const;

const TIME = /^(Time|Start)$/;
const homeBtn = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const commentControl = (page: Page) => main(page).getByRole('textbox', { name: 'Comment' }).or(main(page).getByRole('button', { name: 'Add a comment' }));
const locationGroup = (page: Page) => main(page).getByRole('group', { name: 'Location' });
const lastControlIsComment = async (page: Page) => {
  const ok = await main(page).evaluate((m) => {
    const visible = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const all = Array.from(m.querySelectorAll('button, input, textarea, select')).filter(visible) as HTMLElement[];
    const last = all[all.length - 1];
    if (!last) return false;
    return (last instanceof HTMLTextAreaElement && last.getAttribute('aria-label') === 'Comment') || (last instanceof HTMLButtonElement && last.textContent?.trim() === 'Add a comment');
  });
  return ok;
};

/** Each slot is a list of locators; every element of a slot must be before every element of the next slot (DOM order and top). */
type Slot = { name: string; locs: Locator[] };
async function expectOrder(page: Page, slots: Slot[]) {
  for (let i = 0; i + 1 < slots.length; i++) {
    for (const a of slots[i]!.locs) for (const b of slots[i + 1]!.locs) await expectBefore(a, slots[i]!.name, b, slots[i + 1]!.name);
  }
}
/** The rules of N-01.5 that hold on every screen with an Optional group. */
async function expectOptionalLast(page: Page, o: { settle?: boolean } = {}) {
  await expect(optionalGroup(page), 'exactly one Optional group').toHaveCount(1);
  await expect(optionalGroup(page)).toContainText('Optional');
  await expect(optionalGroup(page).getByRole('group', { name: 'Location' }), 'Location is inside the Optional group').toBeVisible();
  await expect(optionalGroup(page).getByRole('textbox', { name: 'Comment' }).or(optionalGroup(page).getByRole('button', { name: 'Add a comment' })), 'Comment is inside the Optional group').toBeVisible();
  if (o.settle) {
    await expect(optionalGroup(page).getByRole('textbox', { name: /time to put down/i }), 'Time to put down is inside the Optional group').toBeVisible();
    await expectBefore(settleBox(page), 'Time to put down', locationGroup(page), 'Location');
  } else {
    await expect(main(page).getByRole('textbox', { name: /time to put down/i }), 'no Time to put down on a screen without sleep').toHaveCount(0);
  }
  await expectBefore(locationGroup(page), 'Location', commentControl(page), 'Comment');
  expect(await lastControlIsComment(page), 'Comment is the last field on the screen').toBe(true);
}
async function fitsBottom(page: Page, loc: Locator, label: string, R: number) {
  const H = await page.evaluate(() => window.innerHeight);
  const b = await boxOf(loc, label);
  expect(b.y + b.height, `${label}: bottom ${b.y + b.height} must be <= ${H} - ${R}`).toBeLessThanOrEqual(H - R);
  // N-01.19: the fixed nav is on the form screens and nothing in the fit set reaches under it
  const nav = page.getByRole('navigation', { name: 'Main' });
  await expect(nav, `${label}: the nav is shown on this screen`).toBeVisible();
  const nb = await boxOf(nav, 'nav');
  expect(b.y + b.height, `${label}: bottom must be at or above the nav top ${nb.y}`).toBeLessThanOrEqual(nb.y + 0.5);
}
async function noScroll(page: Page, where: string) {
  expect(await page.evaluate(() => window.scrollY), `${where}: scrollY`).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${where}: no sideways scroll`).toBe(true);
}

// ---------------------------------------------------------------- N-01.5 order on every log screen

test.describe('N-01.5 order on every log screen: time, main choices, Save or Stop, then the Optional group (Location, Comment last)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('N-01.5 diaper chooser: Time, then Wet, Dirty, Both, then Optional (Location, Comment)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await expectOrder(page, [
      { name: 'Time', locs: [group(page, 'Time')] },
      { name: 'Wet', locs: [btn(page, 'Wet')] },
      { name: 'Dirty', locs: [btn(page, 'Dirty')] },
      { name: 'Both', locs: [btn(page, 'Both')] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page);
  });

  test('N-01.5 feed chooser (a bottle exists): Time; Left and Right; Repeat last bottle; Bottle... and Past feed...; then Optional', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBottle(page, { start: T - HOUR });
    await goTo(page, '#/log/feed');
    await expectOrder(page, [
      { name: 'Time', locs: [group(page, 'Time')] },
      { name: 'Left and Right', locs: [btn(page, 'Left'), btn(page, 'Right')] },
      { name: 'Repeat last bottle', locs: [btn(page, /^Repeat last bottle/)] },
      { name: 'Bottle... and Past feed...', locs: [btn(page, /^Bottle/), btn(page, /^Past feed/)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page);
  });

  test('N-01.5 sleep chooser: Time; Nap, Night, Past sleep...; then Optional', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/sleep');
    await expectOrder(page, [
      { name: 'Time', locs: [group(page, 'Time')] },
      { name: 'Nap', locs: [btn(page, 'Nap')] },
      { name: 'Night', locs: [btn(page, 'Night')] },
      { name: 'Past sleep...', locs: [btn(page, /^Past sleep/)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page);
  });

  test('N-01.5 bottle form: Time; amount, Breast milk, Formula; Save; then Optional', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed/bottle');
    await expectOrder(page, [
      { name: 'Time', locs: [group(page, TIME)] },
      { name: 'Amount', locs: [main(page).getByRole('textbox', { name: /amount/i })] },
      { name: 'Milk', locs: [btn(page, 'Breast milk'), btn(page, 'Formula')] },
      { name: 'Save', locs: [saveBtn(page)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page);
  });

  test('N-01.5 past feed form: Start; side rows and + Add side; Save; then Optional', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed/past');
    await expectOrder(page, [
      { name: 'Start', locs: [group(page, TIME)] },
      { name: 'Side 1', locs: [group(page, 'Side 1')] },
      { name: '+ Add side', locs: [btn(page, '+ Add side')] },
      { name: 'Save', locs: [saveBtn(page)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page);
  });

  test('N-01.5 past sleep form: Start and End first (like every other screen), then Nap/Night and the rating, then Save; Optional has Time to put down, Location, Comment', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/sleep/past');
    await sleepType(page, 'Night').click(); // opens the rating prompt
    await expect(ratingGroup(page)).toBeVisible();
    await expectOrder(page, [
      { name: 'Start', locs: [group(page, 'Start')] },
      { name: 'End', locs: [group(page, 'End')] },
      { name: 'Sleep type', locs: [group(page, 'Sleep type')] },
      { name: 'Put-down rating', locs: [ratingGroup(page)] },
      { name: 'Save', locs: [saveBtn(page)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page, { settle: true });
  });

  test('N-01.5 running feed: Started under the timer, then Switch, Ended right above Stop, then Optional (Location, Comment)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBreast(page, { id: ID_FEED, start: T - 20 * MIN, side: 'left' });
    await goTo(page, `#/log/feed/${ID_FEED}`);
    await expect(page.getByText('Breast feed · running')).toBeVisible();
    // The Started line sits right under the timer; Ended sits right above Stop (design 5.5, 6.2): so Ended is NOT before Switch.
    await expectOrder(page, [
      { name: 'Started (Change)', locs: [btn(page, 'Change')] },
      { name: 'Switch', locs: [btn(page, /^Switch to/)] },
      { name: 'Ended', locs: [group(page, 'Ended')] },
      { name: 'Stop', locs: [stopBtn(page)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page);
  });

  test('N-01.5 running sleep (night, prompt open): Started, rating prompt, Ended, Stop and save, then Optional (Time to put down, Location, Comment)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night' });
    await goTo(page, `#/log/sleep/${ID_SLEEP}`);
    await expect(ratingGroup(page)).toBeVisible();
    await expectOrder(page, [
      { name: 'Started (Change)', locs: [btn(page, 'Change')] },
      { name: 'Put-down rating', locs: [ratingGroup(page)] },
      { name: 'Ended', locs: [group(page, 'Ended')] },
      { name: 'Stop and save', locs: [stopBtn(page)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page, { settle: true });
  });

  test('N-01.5 edit diaper: Time; Wet, Dirty, Both; Save; then Optional', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedDiaper(page, { id: ID_DIAPER, start: T - 30 * MIN });
    await goTo(page, `#/log/diaper/${ID_DIAPER}`);
    await expect(page.getByText('Edit diaper')).toBeVisible();
    await expectOrder(page, [
      { name: 'Time', locs: [group(page, TIME)] },
      { name: 'Wet', locs: [btn(page, 'Wet')] },
      { name: 'Dirty', locs: [btn(page, 'Dirty')] },
      { name: 'Both', locs: [btn(page, 'Both')] },
      { name: 'Save', locs: [saveBtn(page)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page);
  });

  test('N-01.5 edit bottle: Time; amount, Breast milk, Formula; Save; then Optional', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBottle(page, { id: ID_BOTTLE, start: T - HOUR });
    await goTo(page, `#/log/feed/${ID_BOTTLE}`);
    await expect(page.getByText('Edit bottle')).toBeVisible();
    await expectOrder(page, [
      { name: 'Time', locs: [group(page, TIME)] },
      { name: 'Amount', locs: [main(page).getByRole('textbox', { name: /amount/i })] },
      { name: 'Milk', locs: [btn(page, 'Breast milk'), btn(page, 'Formula')] },
      { name: 'Save', locs: [saveBtn(page)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page);
  });

  test('N-01.5 edit sleep: Start; Nap/Night; Save; then Optional (Time to put down, Location, Comment)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_STOPPED_SLEEP, start: T - 5 * HOUR, end: T - 3 * HOUR, type: 'nap' });
    await goTo(page, `#/log/sleep/${ID_STOPPED_SLEEP}`);
    await expect(page.getByText('Edit sleep')).toBeVisible();
    await expectOrder(page, [
      { name: 'Start', locs: [group(page, 'Start')] },
      { name: 'Sleep type', locs: [group(page, 'Sleep type')] },
      { name: 'Save', locs: [saveBtn(page)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page, { settle: true });
  });

  test('N-01.5 edit stopped breast feed: its segments, then Save, then Optional (Location, Comment); no time control', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBreast(page, { id: ID_STOPPED_FEED, start: T - 40 * MIN, end: T - 30 * MIN, side: 'left' });
    await goTo(page, `#/log/feed/${ID_STOPPED_FEED}`);
    await expect(page.getByText('Edit feed')).toBeVisible();
    await expectOrder(page, [
      { name: 'segments (Left ...)', locs: [main(page).getByText(/Left/).first()] },
      { name: 'Save', locs: [saveBtn(page)] },
      { name: 'Optional group', locs: [optionalGroup(page)] },
    ]);
    await expectOptionalLast(page);
  });
});

// ---------------------------------------------------------------- N-01.6 and N-01.7 fit without scrolling

async function bottleFormAmountAndMilk(page: Page) {
  return [main(page).getByRole('textbox', { name: /amount/i }), btn(page, 'Breast milk'), btn(page, 'Formula'), saveBtn(page)];
}

test.describe('N-01.19 N-01.6 fit at 390 x 844: every main choice and Save has bottom <= innerHeight - 93 - nav 52, with no scrolling', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  // N-01.19: the old reserve 93 plus the fixed nav (52 px at this height)
  const R = 93 + 52;

  test('N-01.6 diaper chooser at 390x844: Wet, Dirty and Both fit', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await noScroll(page, 'diaper');
    for (const n of ['Wet', 'Dirty', 'Both']) await fitsBottom(page, btn(page, n), n, R);
  });

  test('N-01.6 feed chooser at 390x844 (no feed running, a previous bottle present): Left, Right, Repeat last bottle, Bottle... and Past feed... fit', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBottle(page, { start: T - HOUR });
    await goTo(page, '#/log/feed');
    await expect(btn(page, /^Repeat last bottle/)).toBeVisible();
    await noScroll(page, 'feed');
    for (const [n, l] of [
      ['Left', btn(page, 'Left')],
      ['Right', btn(page, 'Right')],
      ['Repeat last bottle', btn(page, /^Repeat last bottle/)],
      ['Bottle...', btn(page, /^Bottle/)],
      ['Past feed...', btn(page, /^Past feed/)],
    ] as const) await fitsBottom(page, l, n, R);
  });

  test('N-01.6 sleep chooser at 390x844: Nap, Night and Past sleep... fit', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/sleep');
    await noScroll(page, 'sleep');
    for (const [n, l] of [
      ['Nap', btn(page, 'Nap')],
      ['Night', btn(page, 'Night')],
      ['Past sleep...', btn(page, /^Past sleep/)],
    ] as const) await fitsBottom(page, l, n, R);
  });

  test('N-01.6 bottle form at 390x844: amount, Breast milk, Formula and Save fit', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed/bottle');
    await noScroll(page, 'bottle');
    const names = ['Amount', 'Breast milk', 'Formula', 'Save'];
    const locs = await bottleFormAmountAndMilk(page);
    for (const [i, l] of locs.entries()) await fitsBottom(page, l, names[i]!, R);
  });

  test('N-01.6 running feed at 390x844: Stop fits', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBreast(page, { id: ID_FEED, start: T - 20 * MIN, side: 'left' });
    await goTo(page, `#/log/feed/${ID_FEED}`);
    await expect(page.getByText('Breast feed · running')).toBeVisible();
    await noScroll(page, 'running feed');
    await fitsBottom(page, stopBtn(page), 'Stop', R);
  });

  test('N-01.6 running sleep at 390x844, a rated night (prompt closed): Stop and save fits', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night', rating: 3 });
    await goTo(page, `#/log/sleep/${ID_SLEEP}`);
    await expect(page.getByText(/Night sleep.*running/)).toBeVisible();
    await expect(skipBtn(page)).toHaveCount(0); // the prompt is closed
    await noScroll(page, 'running sleep (rated)');
    await fitsBottom(page, stopBtn(page), 'Stop and save', R);
  });

  test('N-01.6 running sleep at 390x844, a nap (prompt closed): Stop and save fits', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'nap' });
    await goTo(page, `#/log/sleep/${ID_SLEEP}`);
    await expect(page.getByText(/Nap.*running/)).toBeVisible();
    await expect(skipBtn(page)).toHaveCount(0);
    await noScroll(page, 'running sleep (nap)');
    await fitsBottom(page, stopBtn(page), 'Stop and save', R);
  });

  test('N-01.6 running sleep at 390x844 with the night prompt open: all five rating buttons and Skip are fully visible', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night' });
    await goTo(page, `#/log/sleep/${ID_SLEEP}`);
    await expect(skipBtn(page)).toBeVisible();
    await noScroll(page, 'running sleep (prompt open)');
    for (const n of [1, 2, 3, 4, 5]) await fitsBottom(page, ratingBtn(page, n), `rating ${n}`, R);
    await fitsBottom(page, skipBtn(page), 'Skip', R);
  });
});

test.describe('N-01.19 N-01.7 fit at 375 x 667: every main choice and Save has bottom <= innerHeight - 20 - nav 48, no scrolling and no sideways scroll', () => {
  test.use({ viewport: { width: 375, height: 667 } });
  // N-01.19: the old reserve 20 plus the fixed nav (48 px under 700 px height)
  const R = 20 + 48;

  test('N-01.7 diaper chooser at 375x667: Wet, Dirty and Both fit', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await noScroll(page, 'diaper');
    for (const n of ['Wet', 'Dirty', 'Both']) await fitsBottom(page, btn(page, n), n, R);
  });

  test('N-01.7 feed chooser at 375x667 (a previous bottle present): Left, Right, Repeat last bottle, Bottle... and Past feed... fit', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBottle(page, { start: T - HOUR });
    await goTo(page, '#/log/feed');
    await expect(btn(page, /^Repeat last bottle/)).toBeVisible();
    await noScroll(page, 'feed');
    for (const [n, l] of [
      ['Left', btn(page, 'Left')],
      ['Right', btn(page, 'Right')],
      ['Repeat last bottle', btn(page, /^Repeat last bottle/)],
      ['Bottle...', btn(page, /^Bottle/)],
      ['Past feed...', btn(page, /^Past feed/)],
    ] as const) await fitsBottom(page, l, n, R);
  });

  test('N-01.7 sleep chooser at 375x667: Nap, Night and Past sleep... fit', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/sleep');
    await noScroll(page, 'sleep');
    for (const [n, l] of [
      ['Nap', btn(page, 'Nap')],
      ['Night', btn(page, 'Night')],
      ['Past sleep...', btn(page, /^Past sleep/)],
    ] as const) await fitsBottom(page, l, n, R);
  });

  test('N-01.7 bottle form at 375x667: amount, Breast milk, Formula and Save fit', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed/bottle');
    await noScroll(page, 'bottle');
    const names = ['Amount', 'Breast milk', 'Formula', 'Save'];
    const locs = await bottleFormAmountAndMilk(page);
    for (const [i, l] of locs.entries()) await fitsBottom(page, l, names[i]!, R);
  });
});

// ---------------------------------------------------------------- N-01.8, N-01.9, N-03.2 on both viewports

for (const vp of VIEWPORTS) {
  test.describe(`log screens at ${vp.w} x ${vp.h}`, () => {
    test.use({ viewport: { width: vp.w, height: vp.h } });
    const at = `at ${vp.w}x${vp.h}`;

    test(`N-01.8 thumb reach ${at}: Wet, Dirty and Both are not in the top third of the screen`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, '#/log/diaper');
      for (const n of ['Wet', 'Dirty', 'Both']) expect((await boxOf(btn(page, n), n)).y, n).toBeGreaterThanOrEqual(vp.h / 3);
    });

    test(`N-01.8 thumb reach ${at}: Left, Right and Repeat last bottle are not in the top third`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL);
      await seedBottle(page, { start: T - HOUR });
      await goTo(page, '#/log/feed');
      for (const [n, l] of [
        ['Left', btn(page, 'Left')],
        ['Right', btn(page, 'Right')],
        ['Repeat last bottle', btn(page, /^Repeat last bottle/)],
      ] as const) expect((await boxOf(l, n)).y, n).toBeGreaterThanOrEqual(vp.h / 3);
    });

    test(`N-01.8 thumb reach ${at}: Nap and Night are not in the top third`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, '#/log/sleep');
      for (const n of ['Nap', 'Night']) expect((await boxOf(btn(page, n), n)).y, n).toBeGreaterThanOrEqual(vp.h / 3);
    });

    test(`N-01.8 thumb reach ${at}: Save on the bottle form is not in the top third`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, '#/log/feed/bottle');
      expect((await boxOf(saveBtn(page), 'Save')).y).toBeGreaterThanOrEqual(vp.h / 3);
    });

    test(`N-01.9 half-width pairs ${at}: Left and Right share a row (Left on the left, each at least 72 px tall and half the width); Bottle... and Past feed... share a row (each at least 60 x 60)`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL);
      await seedBottle(page, { start: T - HOUR });
      await goTo(page, '#/log/feed');
      const left = await boxOf(btn(page, 'Left'), 'Left');
      const right = await boxOf(btn(page, 'Right'), 'Right');
      expect(Math.abs(left.y - right.y), 'Left and Right same top').toBeLessThanOrEqual(1);
      expect(left.x, 'Left is left of Right').toBeLessThan(right.x);
      expect(left.x + left.width, 'no overlap').toBeLessThanOrEqual(right.x + 0.5);
      for (const [n, b] of [['Left', left], ['Right', right]] as const) {
        expect(b.height, `${n} height`).toBeGreaterThanOrEqual(72);
        expect(b.width, `${n} width`).toBeGreaterThanOrEqual(60);
        expect(b.width, `${n} width is at least 167 px (half the row at 375 px)`).toBeGreaterThanOrEqual(167);
        expect(b.x, `${n} inside the viewport (left)`).toBeGreaterThanOrEqual(0);
        expect(b.x + b.width, `${n} inside the viewport (right)`).toBeLessThanOrEqual(vp.w);
      }
      const bottle = await boxOf(btn(page, /^Bottle/), 'Bottle...');
      const past = await boxOf(btn(page, /^Past feed/), 'Past feed...');
      expect(Math.abs(bottle.y - past.y), 'Bottle... and Past feed... same top').toBeLessThanOrEqual(1);
      expect(bottle.x, 'Bottle... is left of Past feed...').toBeLessThan(past.x);
      for (const [n, b] of [['Bottle...', bottle], ['Past feed...', past]] as const) {
        expect(b.height, `${n} height`).toBeGreaterThanOrEqual(60);
        expect(b.width, `${n} width`).toBeGreaterThanOrEqual(60);
        expect(b.x + b.width, `${n} inside the viewport`).toBeLessThanOrEqual(vp.w);
      }
      await expectBefore(btn(page, 'Left'), 'Left', btn(page, /^Bottle/), 'Bottle...');
    });

    test(`N-03.2 two taps ${at}: Home > Feed > Left and Home > Feed > Right need no scrolling between the taps; the first segment has that side`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL);
      for (const side of ['Left', 'Right'] as const) {
        await homeBtn(page, 'Feed').click(); // tap 1
        await expect(btn(page, side)).toBeVisible();
        expect(await page.evaluate(() => window.scrollY), 'no scroll after tap 1').toBe(0);
        const b = await boxOf(btn(page, side), side);
        expect(b.y, `${side} top on screen`).toBeGreaterThanOrEqual(0);
        expect(b.y + b.height, `${side} bottom on screen`).toBeLessThanOrEqual(vp.h);
        await btn(page, side).click(); // tap 2
        await expect(page).toHaveURL(FEED_URL);
        const feeds = (await ofKind(page, 'feed')).filter((e) => e.running === 1);
        expect(feeds).toHaveLength(1);
        expect(segsOf(feeds[0]!)[0]!.side).toBe(side.toLowerCase());
        // stop it through the store so the next side can start (not part of the two taps)
        await goTo(page, '#/');
        await timersStop(page);
      }
    });

    test(`N-03.2 two taps ${at}: Home > Diaper > Wet and Home > Sleep > Night need no scrolling between the taps`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL);
      await homeBtn(page, 'Diaper').click(); // tap 1
      await page.clock.runFor(BURST_WAIT_MS); // Home is longer than the screen: the next tap can land where this one was, and at once that is a double tap (ADR 0050).
      await expect(btn(page, 'Wet')).toBeVisible();
      expect(await page.evaluate(() => window.scrollY), 'no scroll after tap 1 (diaper)').toBe(0);
      const w = await boxOf(btn(page, 'Wet'), 'Wet');
      expect(w.y + w.height, 'Wet on screen').toBeLessThanOrEqual(vp.h);
      await btn(page, 'Wet').click(); // tap 2
      await expect(toast(page)).toContainText(/logged/);
      expect(((await ofKind(page, 'diaper'))[0]!.details as { type: string }).type).toBe('wet');

      await homeBtn(page, 'Sleep').click(); // tap 1
      await expect(btn(page, 'Night')).toBeVisible();
      expect(await page.evaluate(() => window.scrollY), 'no scroll after tap 1 (sleep)').toBe(0);
      const n = await boxOf(btn(page, 'Night'), 'Night');
      expect(n.y + n.height, 'Night on screen').toBeLessThanOrEqual(vp.h);
      await btn(page, 'Night').click(); // tap 2
      await expect(page).toHaveURL(SLEEP_URL);
      const sleeps = (await ofKind(page, 'sleep')).filter((e) => e.running === 1);
      expect(sleeps).toHaveLength(1);
      expect((sleeps[0]!.details as { type: string }).type).toBe('night');
    });
  });
}

async function timersStop(page: Page) {
  await page.locator('section[aria-label="Running timers"]').getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(async () => (await allEntries(page)).filter((e) => e.running === 1).length).toBe(0);
}

// ---------------------------------------------------------------- dark mode: N-01.9 (feed chooser) and N-01.10 (every screen in its new order)

test.describe('N-01.9 / N-01.10 dark mode scan (N-02.3 luminance checks) of each screen in its new order with the Optional group visible', () => {
  test.use({ colorScheme: 'dark', viewport: { width: 390, height: 844 } });

  test('N-01.9 feed chooser in dark mode at 390x844: the luminance checks pass with Left and Right side by side', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBottle(page, { start: T - HOUR });
    await goTo(page, '#/log/feed');
    await expect(btn(page, 'Left')).toBeVisible();
    await expect(optionalGroup(page)).toBeVisible();
    await darkScan(page);
  });

  test('N-01.9 feed chooser in dark mode at 375x667: the luminance checks pass', async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await fixClock(context);
    await open(page, baseURL);
    await seedBottle(page, { start: T - HOUR });
    await goTo(page, '#/log/feed');
    await expect(btn(page, 'Left')).toBeVisible();
    await expect(optionalGroup(page)).toBeVisible();
    await darkScan(page);
  });

  test('N-01.10 dark scan of the diaper chooser (Optional group visible)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await expect(optionalGroup(page)).toBeVisible();
    await darkScan(page);
  });

  test('N-01.10 dark scan of the sleep chooser (Optional group visible)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/sleep');
    await expect(optionalGroup(page)).toBeVisible();
    await darkScan(page);
  });

  test('N-01.10 dark scan of the bottle form (Optional group visible)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed/bottle');
    await btn(page, 'Formula').click(); // a selected toggle must pass too
    await expect(optionalGroup(page)).toBeVisible();
    await darkScan(page);
  });

  test('N-01.10 dark scan of the running feed (Optional group visible)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedBreast(page, { id: ID_FEED, start: T - 20 * MIN, side: 'left' });
    await goTo(page, `#/log/feed/${ID_FEED}`);
    await expect(page.getByText('Breast feed · running')).toBeVisible();
    await expect(optionalGroup(page)).toBeVisible();
    await darkScan(page);
  });

  test('N-01.10 dark scan of the running sleep with the rating prompt open (Optional group visible)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_SLEEP, start: T - 2 * HOUR, type: 'night' });
    await goTo(page, `#/log/sleep/${ID_SLEEP}`);
    await expect(ratingGroup(page)).toBeVisible();
    await expect(optionalGroup(page)).toBeVisible();
    await darkScan(page);
  });

  test('N-01.10 dark scan of the past sleep form (Night chosen, prompt open, Optional group visible)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/sleep/past');
    await sleepType(page, 'Night').click();
    await expect(ratingGroup(page)).toBeVisible();
    await expect(optionalGroup(page)).toBeVisible();
    await darkScan(page);
  });

  test('N-01.10 dark scan of the edit sleep form (Optional group visible)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { id: ID_STOPPED_SLEEP, start: T - 5 * HOUR, end: T - 3 * HOUR, type: 'nap', rating: 2 });
    await goTo(page, `#/log/sleep/${ID_STOPPED_SLEEP}`);
    await expect(page.getByText('Edit sleep')).toBeVisible();
    await expect(optionalGroup(page)).toBeVisible();
    await darkScan(page);
  });
});

// ---------------------------------------------------------------- F-08.9 fields below Save are saved by Save

test.describe('F-08.9 the Optional fields below Save are stored by Save', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('F-08.9 bottle form: a saved place chip and a comment set in the Optional group (below Save) are stored by Save', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await addPlaces(page, baseURL, '#/log/feed/bottle', 'Park');
    await main(page).getByRole('textbox', { name: /amount/i }).fill('4');
    await btn(page, 'Formula').click();
    await expectBefore(saveBtn(page), 'Save', optionalGroup(page), 'Optional group');
    await optionalGroup(page).getByRole('button', { name: /^Park/ }).click();
    await optionalGroup(page).getByRole('button', { name: 'Add a comment' }).click();
    await optionalGroup(page).getByRole('textbox', { name: 'Comment' }).fill('below the button');
    await saveBtn(page).click();
    await expect(toast(page)).toContainText(/logged/);
    const [e] = (await ofKind(page, 'feed')).filter((x) => (x.details as { method?: string }).method === 'bottle');
    expect(e!.location.name).toBe('Park');
    expect(e!.location.placeId).not.toBe('home');
    expect(e!.comment).toBe('below the button');
    expect(e!.details).toEqual({ method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } });
  });

  test('F-08.9 bottle form: a NEW place name typed in the Optional group becomes the entry place (and is saved as a place)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed/bottle');
    await main(page).getByRole('textbox', { name: /amount/i }).fill('3');
    await btn(page, 'Breast milk').click();
    await optionalGroup(page).getByRole('button', { name: '+ New' }).click();
    await optionalGroup(page).getByRole('textbox', { name: 'New place' }).fill('Daycare');
    await optionalGroup(page).getByRole('button', { name: 'Use' }).click();
    await saveBtn(page).click();
    await expect(toast(page)).toContainText(/logged/);
    const [e] = (await ofKind(page, 'feed')).filter((x) => (x.details as { method?: string }).method === 'bottle');
    expect(e!.location.name).toBe('Daycare');
    const places = await getAll<{ id: string; name: string; deleted: number }>(page, 'places');
    const daycare = places.filter((p) => p.name === 'Daycare' && p.deleted === 0);
    expect(daycare).toHaveLength(1);
    expect(e!.location.placeId).toBe(daycare[0]!.id);
  });

  test('F-08.9 past sleep form: a saved place, a comment and Time to put down set below Save are stored by Save', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await addPlaces(page, baseURL, '#/log/sleep/past', 'Park');
    await sleepType(page, 'Nap').click();
    await group(page, 'Start').getByRole('button', { name: /^[-−]1 h/ }).click();
    await expectBefore(saveBtn(page), 'Save', optionalGroup(page), 'Optional group');
    await optionalGroup(page).getByRole('button', { name: /^Park/ }).click();
    await optionalGroup(page).getByRole('button', { name: 'Add a comment' }).click();
    await optionalGroup(page).getByRole('textbox', { name: 'Comment' }).fill('slept well');
    await settleBox(page).fill('20');
    await saveBtn(page).click();
    await expect(toast(page)).toContainText(/logged/);
    const [e] = await ofKind(page, 'sleep');
    expect(e!.location.name).toBe('Park');
    expect(e!.comment).toBe('slept well');
    expect(e!.details).toEqual({ type: 'nap', rating: null, settleMinutes: 20 });
    expect(e!.start).toBe(T - HOUR);
  });

  test('F-08.9 past sleep form: a NEW place name typed in the Optional group becomes the entry place', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/sleep/past');
    await sleepType(page, 'Nap').click();
    await group(page, 'Start').getByRole('button', { name: /^[-−]1 h/ }).click();
    await optionalGroup(page).getByRole('button', { name: '+ New' }).click();
    await optionalGroup(page).getByRole('textbox', { name: 'New place' }).fill('Grandma');
    await optionalGroup(page).getByRole('button', { name: 'Use' }).click();
    await saveBtn(page).click();
    await expect(toast(page)).toContainText(/logged/);
    const [e] = await ofKind(page, 'sleep');
    expect(e!.location.name).toBe('Grandma');
    const places = await getAll<{ id: string; name: string }>(page, 'places');
    expect(places.filter((p) => p.name === 'Grandma')).toHaveLength(1);
  });

  test('F-08.9 an edit form: a comment typed in the Optional group is stored by Save (edit diaper)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedDiaper(page, { id: ID_DIAPER, start: T - 30 * MIN });
    await goTo(page, `#/log/diaper/${ID_DIAPER}`);
    await optionalGroup(page).getByRole('button', { name: 'Add a comment' }).click();
    await optionalGroup(page).getByRole('textbox', { name: 'Comment' }).fill('changed below Save');
    await saveBtn(page).click();
    await expect(toast(page)).toContainText('Diaper updated');
    expect((await entryOf(page, ID_DIAPER)).comment).toBe('changed below Save');
  });
});
