import { test, expect, devices, type Page } from '@playwright/test';
import { eid, stored } from '../fixtures/export-builders';
import { fRunningOuting } from '../fixtures/growth-outing';
import { putRaw } from './transfer-support';
import { ID_FEED, ID_SLEEP, HOUR, MIN, T, btn, entryOf, fixClock, group, main, open, seedBreast, seedSleep } from './support';

// #196 (F-16): on a running timer's screen a place typed with "+ New" is one chip once it is stored, and storing it
// moves nothing. WebKit, iPhone profile. Made-up data only.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const chips = (page: Page) => group(page, 'Location').locator('.chips:not(.add-place-row) > button');
const newBox = (page: Page) => main(page).getByRole('textbox', { name: 'New place' });

/**
 * Every chip's text, pressed state and place on the screen, optionally in the same turn as a tap on `tap`.
 * Found and measured in one step inside the page: a repaint replaces the chips, and `locator.evaluateAll` finds them in one
 * round trip and measures them in another, so it can measure chips that are gone (all x 0, width 0).
 */
const layout = (page: Page, tap?: string) =>
  group(page, 'Location').evaluate((g, tap) => {
    if (tap) [...g.querySelectorAll('button')].find((b) => b.textContent === tap)!.click();
    return [...g.querySelectorAll('.chips:not(.add-place-row) > button')].map((b) => {
      const r = b.getBoundingClientRect();
      return { text: b.textContent, pressed: b.getAttribute('aria-pressed'), x: r.x, y: r.y + window.scrollY, width: r.width };
    });
  }, tap);

const RUNNING = [
  { id: 'F-16.45 F-04.57', kind: 'sleep', entry: ID_SLEEP, seed: (page: Page) => seedSleep(page, { start: T - HOUR }) },
  { id: 'F-16.46 F-04.58', kind: 'feed', entry: ID_FEED, seed: (page: Page) => seedBreast(page, { start: T - 10 * MIN }) },
  { id: 'F-14.36 F-16.73', kind: 'outing', entry: eid(1), seed: (page: Page) => putRaw(page, 'entries', stored(fRunningOuting(1, 'walk', { start: T - HOUR }))) },
] as const;

for (const r of RUNNING) {
  test(`${r.id} running ${r.kind}: a place typed with "+ New" is one pressed chip once stored, and nothing moves`, async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL);
    await r.seed(page);
    await open(page, baseURL, `#/log/${r.kind}/${r.entry}`);
    await btn(page, '+ New').click();
    await newBox(page).fill('Treehouse');
    // Read in the same turn as the tap, before the place can be stored.
    const atTap = await layout(page, 'Use');
    await expect.poll(async () => (await entryOf(page, r.entry)).location.name).toBe('Treehouse');
    await page.waitForTimeout(300); // the places list is read again and painted
    const stored = chips(page).filter({ hasText: 'Treehouse' });
    await expect(stored).toHaveCount(1);
    await expect(stored).toHaveAttribute('aria-pressed', 'true');
    expect(await layout(page)).toEqual(atTap);

    // Another place, then back: the saved place is one plain chip.
    await btn(page, 'Home').click();
    await expect(stored).toHaveCount(1);
    await btn(page, 'Treehouse').click();
    await expect(stored).toHaveCount(1);
    await expect(stored).toHaveText('Treehouse');
    await expect(stored).toHaveAttribute('aria-pressed', 'true');
  });
}
