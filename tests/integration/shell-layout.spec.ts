import { test, expect, devices } from '@playwright/test';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import type { BrowserContext, Page } from '@playwright/test';
import {
  HOUR,
  ID_FEED,
  ID_SLEEP,
  MIN,
  NY,
  T,
  allEntries,
  boxOf,
  btn,
  expectBefore,
  fixClock,
  goTo,
  goToReady,
  main,
  ofKind,
  open,
  openComment,
  saveBtn,
  seedBreast,
  seedDiaper,
  seedSleep,
  seedSolids,
  setNow,
  toast,
  undoBtn,
} from './support';

// #68 shell layout (docs/design/shell-layout-and-polish.md 2 to 4, 9; ADR 0045): the fixed bottom nav on every page,
// spacing, Home without the date line. Cases N-01.12, .13, .15 to .18, .20, N-03.3, N-03.4, S-13.14 to S-13.16.
// (N-01.14 and N-01.21 are the CSS inspection tests in tests/unit/ui/shell-css.test.ts; N-01.19 is in layout.spec.ts.)
// WebKit, iPhone profile, against `vite preview`. Synthetic data only.
//
// Geometry is compared between element rects (the last element's bottom against the nav's top), never against fixed
// pixel text widths, because CI runs Linux WebKit whose font metrics differ from a laptop's. Scroll tests use a short
// viewport so every page scrolls.
test.use({ ...devices['iPhone 13'], timezoneId: NY });

const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' });
const navLink = (page: Page, name: string) => nav(page).getByRole('link', { name, exact: true });
const hashOf = (page: Page) => new URL(page.url()).hash;
const scrollEnd = async (page: Page) => {
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
};
const scrollTop = async (page: Page) => {
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
};
const isFixed = (page: Page) => nav(page).evaluate((el) => getComputedStyle(el).position === 'fixed');
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Bottom edge of the lowest visible element inside <main> (ties: the last in the DOM) and a hit test at its centre. */
async function lowestInMain(page: Page) {
  return page.evaluate(() => {
    const m = document.querySelector('main')!;
    let best: Element | null = null;
    let bottom = -Infinity;
    for (const el of Array.from(m.querySelectorAll('*'))) {
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.bottom >= bottom) {
        bottom = r.bottom;
        best = el;
      }
    }
    const r = best!.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(r.top + r.height / 2, window.innerHeight - 1));
    const navEl = document.querySelector('nav');
    return {
      bottom,
      tag: best!.tagName,
      hitOk: !!hit && !navEl!.contains(hit) && (best!.contains(hit) || hit.contains(best!)),
    };
  });
}

interface Screen {
  name: string;
  hash: string;
  prepare?: (page: Page) => Promise<void>;
  /** The control that must be fully above the nav at the end of the page (design 2.1). */
  last?: (page: Page) => ReturnType<Page['locator']>;
}
const SCREENS: Screen[] = [
  { name: 'Home', hash: '#/', last: (p) => p.getByRole('button', { name: 'Catch up', exact: true }) },
  {
    name: 'Timeline (25 rows)',
    hash: '#/timeline',
    prepare: async (p) => {
      for (let i = 0; i < 25; i++) await seedDiaper(p, { id: uid(i + 1), start: T - (i + 1) * 5 * MIN });
    },
    last: (p) => main(p).locator('li').last(),
  },
  { name: 'Settings', hash: '#/settings' },
  { name: 'Import', hash: '#/settings/import' },
  { name: 'diaper form', hash: '#/log/diaper' },
  { name: 'bottle form', hash: '#/log/feed/bottle', last: (p) => saveBtn(p) },
  {
    name: 'running sleep',
    hash: `#/log/sleep/${ID_SLEEP}`,
    prepare: (p) => seedSleep(p, { start: T - 30 * MIN, type: 'nap' }),
    last: (p) => main(p).getByRole('button', { name: 'Delete' }),
  },
  {
    name: 'running feed',
    hash: `#/log/feed/${ID_FEED}`,
    prepare: (p) => seedBreast(p, { start: T - 10 * MIN }),
  },
  { name: 'catch-up', hash: '#/catch-up', last: (p) => main(p).getByRole('button', { name: /^Save (all|anyway)/ }) },
];

async function openScreen(page: Page, context: Parameters<typeof fixClock>[0], baseURL: string | undefined, s: Screen) {
  await fixClock(context);
  await open(page, baseURL);
  if (s.prepare) await s.prepare(page);
  if (s.hash !== '#/') await goToReady(page, s.hash); // painted, not just the nav and <main> of the screen before it
  await expect(nav(page)).toBeVisible(); // N-01.15 first, so the screen has mounted and the nav is up
  await expect(main(page)).toBeVisible();
  if (s.hash === '#/timeline') await expect(main(page).locator('li')).toHaveCount(25); // the rows have painted before any measuring
}

test.describe('N-01.12 / N-01.13 the nav is fixed to the bottom and nothing is hidden behind it', () => {
  test.use({ viewport: { width: 375, height: 520 } });

  for (const s of SCREENS) {
    test(`N-01.12 ${s.name}: scrolled to the end and back to the top, the nav bottom equals innerHeight and its top never moves`, async ({ page, context, baseURL }) => {
      await openScreen(page, context, baseURL, s);
      const H = await page.evaluate(() => window.innerHeight);
      const before = await boxOf(nav(page), 'nav');
      expect(before.y + before.height, 'nav bottom at rest').toBeCloseTo(H, 0);
      await scrollEnd(page);
      const end = await boxOf(nav(page), 'nav');
      expect(end.y + end.height, 'nav bottom after scrolling to the end').toBeCloseTo(H, 0);
      expect(end.y).toBeCloseTo(before.y, 0);
      await scrollTop(page);
      const top = await boxOf(nav(page), 'nav');
      expect(top.y, 'nav top after scrolling back').toBeCloseTo(before.y, 0);
      expect(top.y + top.height).toBeCloseTo(H, 0);
    });

    test(`N-01.13 ${s.name}: at the end of the page the last element is at or above the nav top and is not covered by it`, async ({ page, context, baseURL }) => {
      await openScreen(page, context, baseURL, s);
      expect(await isFixed(page), 'the nav is position: fixed').toBe(true);
      await scrollEnd(page);
      const nb = await boxOf(nav(page), 'nav');
      const low = await lowestInMain(page);
      expect(low.bottom, `lowest element <${low.tag}> bottom ${low.bottom} must be <= nav top ${nb.y}`).toBeLessThanOrEqual(nb.y + 0.5);
      expect(low.hitOk, `the centre of <${low.tag}> must hit the element, not the nav`).toBe(true);
      if (s.last) {
        const lb = await boxOf(s.last(page), `${s.name} last control`);
        expect(lb.y + lb.height, 'named last control bottom').toBeLessThanOrEqual(nb.y + 0.5);
      }
    });
  }

  test('N-01.12 Home and the Timeline really do scroll at this height (the cases above are not vacuous)', async ({ page, context, baseURL }) => {
    for (const s of SCREENS.slice(0, 2)) {
      await openScreen(page, context, baseURL, s);
      expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight), s.name).toBe(true);
    }
  });
});

test.describe('N-01.15 the nav is on every route and marks the current one', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const ROUTES: Array<[string, string | null]> = [
    ['#/', 'Home'],
    ['#/timeline', 'Timeline'],
    ['#/settings', 'Settings'],
    ['#/settings/import', 'Settings'],
    ['#/log/diaper', null],
    ['#/log/feed', null],
    ['#/log/sleep', null],
    ['#/catch-up', null],
  ];
  for (const [hash, current] of ROUTES) {
    test(`N-01.15 ${hash}: nav visible with Home, Timeline, Settings; current is ${current ?? 'none'}; each item at least 48 px tall`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, hash);
      await expect(nav(page)).toBeVisible();
      for (const n of ['Home', 'Timeline', 'Settings']) {
        await expect(navLink(page, n)).toBeVisible();
        expect((await boxOf(navLink(page, n), n)).height, `${n} height`).toBeGreaterThanOrEqual(48 - 0.5);
      }
      await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(current ? 1 : 0);
      if (current) await expect(navLink(page, current)).toHaveAttribute('aria-current', 'page');
    });
  }
});

test.describe('N-01.16 the nav hides while a text field has focus', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const shown = (page: Page) =>
    page.evaluate(() => {
      const el = document.querySelector('nav')!;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return !el.hidden && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width > 0 && r.height > 0;
    });

  test('N-01.16 focus in the comment textarea hides the nav; blur brings it back within 400 ms', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await expect(nav(page)).toBeVisible();
    const box = await openComment(page);
    await box.focus();
    await expect(nav(page)).toBeHidden();
    // #131: the 400 ms are the app's, counted on its own clock. Counted on the wall clock they also held the test's own
    // round trips to the browser, which a loaded machine stretches past them.
    await page.clock.pauseAt(T + MIN);
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.clock.runFor(400);
    await expect(nav(page)).toBeVisible();
  });

  test('N-01.16 moving focus between two inputs never shows the nav in between (sampled at 50 ms)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/feed/bottle');
    await expect(nav(page)).toBeVisible();
    const amount = main(page).getByRole('textbox', { name: /amount/i });
    const comment = await openComment(page);
    await amount.focus();
    await expect(nav(page)).toBeHidden();
    await comment.focus(); // focusout then focusin in one task
    await page.waitForTimeout(50);
    expect(await shown(page), 'nav at 50 ms after moving focus').toBe(false);
  });

  test('N-01.16 focus on a button or a choice chip does not hide the nav', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await expect(nav(page)).toBeVisible();
    await btn(page, 'Wet').focus();
    await page.waitForTimeout(250);
    expect(await shown(page)).toBe(true);
  });
});

test.describe('N-01.17 leaving a form by the nav', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

  test('N-01.17 dirty diaper form: Timeline in the nav asks first; Keep editing stays, Discard leaves', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await expect(nav(page)).toBeVisible();
    const box = await openComment(page);
    await box.fill('typed, unsaved');
    await blur(page);
    await expect(nav(page)).toBeVisible();
    await navLink(page, 'Timeline').click();
    await expect(page.getByText('Discard this entry?')).toBeVisible();
    expect(hashOf(page)).toBe('#/log/diaper');
    await page.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.getByText('Discard this entry?')).toHaveCount(0);
    expect(hashOf(page)).toBe('#/log/diaper');
    await navLink(page, 'Timeline').click();
    await page.getByRole('button', { name: 'Discard' }).click();
    await expect.poll(() => hashOf(page)).toBe('#/timeline');
    expect(await allEntries(page)).toHaveLength(0);
  });

  test('N-01.17 clean diaper form: one tap on Timeline leaves, with no confirm', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await expect(nav(page)).toBeVisible();
    await navLink(page, 'Timeline').click();
    await expect.poll(() => hashOf(page)).toBe('#/timeline');
    await expect(page.getByText('Discard this entry?')).toHaveCount(0);
  });
});

test.describe('N-01.16 / N-01.17 the nav after a focused field goes away, and the confirm in view', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('N-01.16 Enter in New place brings the nav back (the focused input is removed; WebKit fires no focusout)', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await expect(nav(page)).toBeVisible();
    await main(page).getByRole('button', { name: '+ New', exact: true }).click();
    const input = main(page).getByRole('textbox', { name: 'New place' });
    await input.fill('Grandma');
    await expect(nav(page)).toBeHidden();
    await input.press('Enter');
    await expect(input).toHaveCount(0);
    await expect(nav(page)).toBeVisible({ timeout: 1000 });
    await btn(page, 'Wet').click(); // to Home
    await expect(toast(page)).toContainText(/logged/);
    await expect(nav(page)).toBeVisible();
  });

  test('N-01.16 a route change with a focused text field shows the nav on the next screen', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    const box = await openComment(page);
    await box.focus();
    await expect(nav(page)).toBeHidden();
    await goTo(page, '#/timeline'); // the field is removed with the screen, no blur
    await expect(main(page).getByRole('button', { name: /previous day/i })).toBeVisible();
    await expect(nav(page)).toBeVisible({ timeout: 1000 });
  });

  // #101: the nav returns 150 ms after a text field loses focus. If a press is in progress where it lands, the release
  // hits the nav, no click fires and the tap is silently dropped (the cause of the F-18.21 / F-18.24 CI flakes).
  test('N-01.23 a press that starts on a form button still counts when the nav comes back during it', async ({ page, context, baseURL }) => {
    // Short, so that the amount buttons lie below the fold and can be scrolled to where the nav will be, whatever is above
    // them. #173: the case does not rest on the recent food's chips being there; a list that is read late leaves them out.
    await page.setViewportSize({ width: 390, height: 560 });
    await fixClock(context);
    await open(page, baseURL);
    await seedSolids(page, { start: T - HOUR }); // a recent food, so the screen has a list that arrives after it is painted
    await open(page, baseURL, '#/log/solids');
    const navBox = await boxOf(nav(page), 'nav');
    await main(page).getByRole('textbox', { name: /food/i }).fill('Peas');
    await expect(nav(page)).toBeHidden();
    const five = main(page).getByRole('group', { name: /eat/i }).getByRole('button', { name: '5', exact: true }).first();
    await boxOf(five, 'amount 5'); // shown: a button that waits for the list has no press to lose
    await five.evaluate((el, at) => {
      const r = el.getBoundingClientRect();
      window.scrollBy(0, r.y + r.height / 2 - at);
    }, navBox.y + navBox.height / 2);
    const b = await boxOf(five, 'amount 5');
    const y = b.y + b.height / 2;
    expect(y, 'the press is where the nav will come back (else this case is vacuous)').toBeGreaterThan(navBox.y);
    expect(y, 'and on the screen').toBeLessThan(navBox.y + navBox.height);
    await page.mouse.move(b.x + b.width / 2, y);
    await page.mouse.down(); // the field loses focus here
    await page.waitForTimeout(300);
    await page.mouse.up();
    await expect(five).toHaveAttribute('aria-pressed', 'true');
    await expect(nav(page)).toBeVisible(); // and the nav does come back afterwards
  });

  // #113: a press that ends without a plain release and click must not leave the nav hidden. Synthetic pointer events:
  // Playwright cannot cancel a pointer, lose a release or hold two fingers in WebKit.
  const fire = (page: Page, type: string, pointerId = 1, init: { pointerType?: string; isPrimary?: boolean; buttons?: number } = {}) => {
    const o: Record<string, unknown> = { bubbles: true, pointerId, isPrimary: true, pointerType: 'touch', ...init };
    return page.evaluate(([t, options]) => void document.body.dispatchEvent(new PointerEvent(t as string, options as object)), [type, o] as const);
  };
  async function blurDuringPress(page: Page, context: BrowserContext, baseURL: string | undefined, init: { pointerType?: string } = {}) {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    const box = await openComment(page);
    await box.focus();
    await expect(nav(page)).toBeHidden();
    // #134: the app's 150 ms and 400 ms waits run on the page clock. Left running, a loaded machine could fire them late, past
    // the 1 s an expect allows; paused, they run exactly when the test says so.
    await page.clock.pauseAt(T + MIN);
    await fire(page, 'pointerdown', 1, init);
    await box.blur();
    await page.clock.runFor(300);
    await expect(nav(page), 'the nav waits for the press to end').toBeHidden();
  }

  test('N-01.24 a cancelled pointer (a scroll) lets the nav come back', async ({ page, context, baseURL }) => {
    await blurDuringPress(page, context, baseURL);
    await fire(page, 'pointercancel');
    await page.clock.runFor(500);
    await expect(nav(page)).toBeVisible();
  });

  test('N-01.25 a release with no click lets the nav come back', async ({ page, context, baseURL }) => {
    await blurDuringPress(page, context, baseURL);
    await fire(page, 'pointerup');
    await page.clock.runFor(500);
    await expect(nav(page)).toBeVisible();
  });

  test('N-01.26 with two fingers down the nav waits for the last one', async ({ page, context, baseURL }) => {
    await blurDuringPress(page, context, baseURL);
    await fire(page, 'pointerdown', 2, { isPrimary: false });
    await fire(page, 'pointerup');
    await fire(page, 'click');
    await page.clock.runFor(500);
    await expect(nav(page)).toBeHidden();
    await fire(page, 'pointerup', 2, { isPrimary: false });
    await page.clock.runFor(500);
    await expect(nav(page)).toBeVisible();
  });

  test('N-01.27 the page going hidden mid-press lets the nav come back', async ({ page, context, baseURL }) => {
    await blurDuringPress(page, context, baseURL);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.clock.runFor(500);
    await expect(nav(page)).toBeVisible();
  });

  test('N-01.28 a release that never arrives is forgotten at the next tap', async ({ page, context, baseURL }) => {
    await blurDuringPress(page, context, baseURL);
    await fire(page, 'pointerdown', 2);
    await fire(page, 'pointerup', 2);
    await fire(page, 'click', 2);
    await page.clock.runFor(500);
    await expect(nav(page)).toBeVisible();
  });

  test('N-01.29 a mouse released outside the page is noticed when it moves with no button down', async ({ page, context, baseURL }) => {
    await blurDuringPress(page, context, baseURL, { pointerType: 'mouse' });
    await fire(page, 'pointermove', 1, { pointerType: 'mouse', buttons: 0 });
    await page.clock.runFor(500);
    await expect(nav(page)).toBeVisible();
  });

  test('N-01.17 a dirty Catch-up scrolled to the bottom: a nav tap shows "Discard these entries?" inside the viewport, not under the nav', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/catch-up');
    await expect(nav(page)).toBeVisible();
    for (let i = 0; i < 6; i++) await main(page).getByRole('button', { name: /^\+\s*Diaper$/ }).click();
    await main(page).getByRole('button', { name: 'Wet', exact: true }).click(); // the newest row has its type chooser open; choosing touches a row, so the form is dirty
    await scrollEnd(page);
    expect(await page.evaluate(() => window.scrollY), 'the form is scrolled').toBeGreaterThan(0);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await navLink(page, 'Timeline').click();
    const q = page.getByText('Discard these entries?');
    await expect(q).toBeVisible();
    expect(hashOf(page)).toBe('#/catch-up');
    const b = await boxOf(q, 'confirm');
    const nb = await boxOf(nav(page), 'nav');
    const H = await page.evaluate(() => window.innerHeight);
    expect(b.y, 'confirm top inside the viewport').toBeGreaterThanOrEqual(0);
    expect(b.y + b.height, 'confirm bottom above the nav').toBeLessThanOrEqual(Math.min(H, nb.y) + 0.5);
  });
});

test.describe('N-01.18 toasts sit above the nav', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('N-01.18 the "logged" toast with Undo is at or above the nav top; Undo is tappable, and the "Undone." toast is above the nav too', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/log/diaper');
    await expect(nav(page)).toBeVisible();
    await btn(page, 'Wet').click();
    await expect(toast(page)).toContainText(/logged/);
    expect(await isFixed(page), 'the nav is position: fixed').toBe(true);
    const nb = await boxOf(nav(page), 'nav');
    const tb = await boxOf(toast(page), 'toast');
    expect(tb.y + tb.height, 'toast bottom must be <= nav top').toBeLessThanOrEqual(nb.y + 0.5);
    await expect(undoBtn(page)).toBeVisible();
    const hit = await undoBtn(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!h && el.contains(h);
    });
    expect(hit, 'Undo is not covered by the nav').toBe(true);
    await undoBtn(page).click();
    await expect(toast(page)).toContainText(/Undone/);
    const t2 = await boxOf(toast(page), 'toast');
    expect(t2.y + t2.height).toBeLessThanOrEqual(nb.y + 0.5);
    expect(await ofKind(page, 'diaper')).toHaveLength(0);
  });
});

test.describe('N-01.20 spacing tokens applied', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('N-01.20 Home: top padding 8 px; the cards are 8 px apart; quick-log buttons stay at least 72 px', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    expect(await main(page).evaluate((e) => getComputedStyle(e).paddingTop)).toBe('8px');
    const strip = page.getByRole('region', { name: 'Right now' });
    const cards = [strip, main(page).locator('section.night-card'), page.getByRole('region', { name: 'Feeds' }), page.getByRole('region', { name: 'Diapers' })];
    for (let i = 0; i + 1 < cards.length; i++) {
      const a = await boxOf(cards[i]!, `card ${i}`);
      const b = await boxOf(cards[i + 1]!, `card ${i + 1}`);
      expect(b.y - (a.y + a.height), `gap between card ${i} and ${i + 1}`).toBeGreaterThanOrEqual(7);
      expect(b.y - (a.y + a.height), `gap between card ${i} and ${i + 1}`).toBeLessThanOrEqual(9);
    }
    for (const q of await main(page).locator('.btn-quick').all()) expect((await q.boundingBox())!.height).toBeGreaterThanOrEqual(72 - 0.5);
  });

  test('N-01.20 Timeline: row top padding 8 px, list gap 6 px, row at least 60 px; the diaper form buttons stay at least 60 px', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedDiaper(page, { id: uid(1), start: T - 10 * MIN });
    await seedDiaper(page, { id: uid(2), start: T - 20 * MIN });
    await goTo(page, '#/timeline');
    await expect(main(page).locator('li')).toHaveCount(2);
    expect(await main(page).locator('.row-btn').first().evaluate((e) => getComputedStyle(e).paddingTop)).toBe('8px');
    expect(await main(page).locator('ul.timeline-list').first().evaluate((e) => getComputedStyle(e).rowGap)).toBe('6px');
    expect((await boxOf(main(page).locator('.row-btn').first(), 'row')).height).toBeGreaterThanOrEqual(60 - 0.5);
    await goTo(page, '#/log/diaper');
    for (const n of ['Wet', 'Dirty', 'Both']) expect((await boxOf(btn(page, n), n)).height, n).toBeGreaterThanOrEqual(60 - 0.5);
  });
});

test.describe('N-03.3 / N-03.4 taps with the nav present', () => {
  for (const vp of [
    { w: 390, h: 844 },
    { w: 375, h: 667 },
  ]) {
    test(`N-03.3 two taps log a wet diaper at ${vp.w}x${vp.h}: Home Diaper, then Wet; the quick button is hit-testable after scrolling, not covered by the nav`, async ({ page, context, baseURL }) => {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await fixClock(context);
      await open(page, baseURL);
      expect(await isFixed(page), 'the nav is position: fixed').toBe(true);
      const quick = main(page).locator('.btn-quick', { hasText: 'Diaper' });
      await quick.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      const ok = await quick.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!h && el.contains(h);
      });
      expect(ok, 'quick Diaper centre is hit-testable').toBe(true);
      await quick.click(); // tap 1
      await page.clock.runFor(BURST_WAIT_MS); // Home is longer than the screen: the next tap can land where this one was, and at once that is a double tap (ADR 0050).
      await btn(page, 'Wet').click(); // tap 2
      await expect(toast(page)).toContainText(/logged/);
      expect(await ofKind(page, 'diaper')).toHaveLength(1);
    });
  }

  for (const from of ['#/timeline', '#/settings', '#/log/diaper', '#/log/sleep']) {
    test(`N-03.4 from ${from} one tap on Home reaches Home and one tap on Timeline reaches the Timeline`, async ({ page, context, baseURL }) => {
      await fixClock(context);
      await open(page, baseURL, from);
      await expect(nav(page)).toBeVisible();
      await navLink(page, 'Home').click();
      await expect.poll(() => hashOf(page)).toMatch(/^(#\/)?$/);
      await goTo(page, from);
      await navLink(page, 'Timeline').click();
      await expect.poll(() => hashOf(page)).toBe('#/timeline');
    });
  }
});

test.describe('S-13.14 to S-13.16 Home has no date line', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  const MONTH_DAY = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}\b/;
  const WEEKDAY = /\b(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day\b/;

  test('S-13.14 Home has no .date element and no weekday or "Month d" text in the main area', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await expect(main(page).locator('.date')).toHaveCount(0);
    const text = await main(page).innerText();
    expect(text).not.toMatch(WEEKDAY);
    expect(text).not.toMatch(MONTH_DAY);
  });

  test('S-13.15 with no timer the strip (Awake, Last feed, Last diaper) is the first element in main, within 16 px under the header; the cards follow in order', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    const first = main(page).locator(':scope > *').first();
    await expect(first).toHaveAttribute('aria-label', 'Right now');
    for (const t of ['Awake', 'Last feed', 'Last diaper']) await expect(first).toContainText(t);
    const hb = { y: 0, height: 0 }; // no app header (#103): measure from the top of the page
    const fb = await boxOf(first, 'strip');
    expect(fb.y - (hb.y + hb.height), 'strip top under the header bottom').toBeLessThanOrEqual(16);
    expect(fb.y - (hb.y + hb.height)).toBeGreaterThanOrEqual(0);
    const order = [first, main(page).locator('section.night-card'), page.getByRole('region', { name: 'Feeds' }), page.getByRole('region', { name: 'Diapers' }), page.getByRole('region', { name: 'Quick log' })];
    const names = ['strip', 'night', 'feeds', 'diapers', 'quick log'];
    for (let i = 0; i + 1 < order.length; i++) await expectBefore(order[i]!, names[i]!, order[i + 1]!, names[i + 1]!);
  });

  test('S-13.15 while a timer runs the timers section is the first section on Home, before the strip', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await seedSleep(page, { start: T - 30 * MIN, type: 'nap' });
    await page.reload();
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    const first = main(page).locator(':scope > *').first();
    await expect(first).toHaveAttribute('aria-label', 'Running timers');
    await expectBefore(first, 'timers', page.getByRole('region', { name: 'Right now' }), 'strip');
    const hb = { y: 0, height: 0 }; // no app header (#103): measure from the top of the page
    const fb = await boxOf(first, 'timers');
    expect(fb.y - (hb.y + hb.height), 'timers top under the header bottom').toBeLessThanOrEqual(16);
  });

  test('S-13.16 at home midnight the totals roll over to the new day, with no date element on Home', async ({ page, context, baseURL }) => {
    await fixClock(context); // 10:00 PM on 15 Jan, New York
    await open(page, baseURL);
    await seedDiaper(page, { start: T - 30 * MIN });
    await page.reload();
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    await expect(main(page)).toContainText('Diapers · 1');
    await expect(main(page).locator('.date')).toHaveCount(0);
    await setNow(context, T + 3 * HOUR); // 1:00 AM on 16 Jan
    await page.clock.fastForward(60_000);
    await expect(main(page)).toContainText('Diapers · 0');
    await expect(main(page).locator('.date')).toHaveCount(0);
  });
});
