// #126: a refused Save on a log or edit form says why by the button, not only under a field. Synthetic data only.
import { expect, test, type Page } from '@playwright/test';
import {
  HOUR, ID_BOTTLE, ID_DIAPER, ID_STOPPED_FEED, ID_STOPPED_SLEEP, MIN, T,
  allEntries, btn, fixClock, goTo, group, main, open, openComment, seedBottle, seedBreast, seedDiaper, seedSleep, seedSolids, setTime,
} from './support';

test.use({ timezoneId: 'America/New_York' });

const ID_SOLIDS = '99999999-9999-4999-8999-999999999999';
const FUTURE = 'That time is in the future.';
const FUTURE_AT = '2027-01-15T23:30'; // the fixed clock is 10:00 PM on 15 Jan in New York
const UNREADABLE = 'Type a time like 7:45';

/** The form's one line by the buttons. */
const line = (page: Page) => main(page).locator('p.field-error.error-anchor');

/** Puts `button` just above the nav (the lowest place a parent can tap it) and taps that spot, with no auto-scroll. */
async function tapLow(page: Page, name: string) {
  const button = btn(page, name);
  // The nav hides while a field has focus; measure with it back, or the button is not placed low.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(page.locator('.nav')).toBeVisible();
  await button.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - document.querySelector('.nav')!.getBoundingClientRect().top));
  const box = (await button.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** `text` is on screen, above the nav (when shown), directly above the buttons, with no scrolling by the test. */
async function expectBy(page: Page, text: string) {
  await expect(line(page)).toHaveText(text);
  await expect.poll(async () => {
    const a = await line(page).boundingBox();
    const b = await line(page).locator('xpath=following-sibling::*[1]').boundingBox();
    const nav = (await page.locator('.nav').isVisible()) ? await page.locator('.nav').boundingBox() : null;
    const bottom = nav?.y ?? page.viewportSize()!.height;
    if (!a || !b) return 'missing';
    const gap = b.y - (a.y + a.height);
    return a.y >= 0 && a.y + a.height <= bottom && gap > -1 && gap < 24 ? 'by the button' : `line ${a.y}+${a.height}, button ${b.y}, bottom ${bottom}`;
  }).toBe('by the button');
  // Said once: the field's own alert is the announcement, the repeat by the button is not a second one.
  await expect(main(page).getByRole('alert').filter({ hasText: text })).toHaveCount(1);
}

/** Taps `name` and expects the refusal by the button, with the field's own message kept. */
async function refused(page: Page, name: string, text: string) {
  await tapLow(page, name);
  await expectBy(page, text);
  await expect(main(page).locator('p.field-error:not(.error-anchor)', { hasText: text }).first()).toBeVisible();
}

async function openOptional(page: Page) {
  await openComment(page);
  await btn(page, '+ New').click();
}

async function start(page: Page, context: import('@playwright/test').BrowserContext, baseURL: string | undefined) {
  await fixClock(context);
  await open(page, baseURL);
}

/** A fresh document on `hash`: a refused form is dirty and would ask before leaving. */
async function fresh(page: Page, baseURL: string | undefined, hash: string) {
  await open(page, baseURL, hash);
}

for (const [width, height] of [[390, 664], [375, 667], [320, 568]] as const) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test('F-06 N-01 diaper: a future or unreadable time is said by the type buttons', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/diaper');
      await openOptional(page);
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Wet', FUTURE);
      await group(page, 'Time').locator('input[inputmode="numeric"]').fill('abc');
      await refused(page, 'Wet', UNREADABLE);
      await setTime(page, 'Time', '2027-01-15T21:00');
      await expect(line(page)).toBeHidden(); // fixed: the message goes away
      await btn(page, 'Wet').click();
      await expect(page.getByRole('status')).toContainText('Wet diaper logged');
    });

    test('F-02 N-01 bottle: missing amount, missing milk and a future time are said by Save, and go once fixed', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/feed/bottle');
      await openOptional(page);
      const amount = main(page).getByRole('textbox', { name: 'Amount (oz)' });
      await amount.fill('');
      await refused(page, 'Save', 'Enter the amount.'); // the first of two
      await amount.fill('3');
      await refused(page, 'Save', 'Choose breast milk or formula.');
      await btn(page, 'Formula').click();
      await expect(line(page)).toBeHidden();
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
      expect(await allEntries(page)).toEqual([]);
      await setTime(page, 'Time', '2027-01-15T21:00');
      await btn(page, 'Save').click();
      await expect(page.getByRole('status')).toContainText('Bottle logged');
    });

    test('F-01 N-01 breast feed: a refused start is said above Left and Right', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/feed');
      await openOptional(page);
      await setTime(page, 'Time', FUTURE_AT);
      await tapLow(page, 'Left');
      await expectBy(page, FUTURE);
      await setTime(page, 'Time', '2027-01-13T09:00');
      await tapLow(page, 'Right');
      await expectBy(page, 'Use Past feed for older feeds.');
    });

    test('F-04 N-01 sleep: a refused start is said above Nap and Night', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/sleep');
      await openOptional(page);
      await setTime(page, 'Time', FUTURE_AT);
      await tapLow(page, 'Nap');
      await expectBy(page, FUTURE);
      await setTime(page, 'Time', '2027-01-13T09:00');
      await tapLow(page, 'Night');
      await expectBy(page, 'Use Past sleep for older sleeps.');
    });

    test('F-01 N-01 past feed: bad minutes and a future start are said by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/feed/past');
      await openOptional(page);
      const minutes = main(page).getByRole('textbox', { name: 'Minutes' });
      await refused(page, 'Save', 'Set when the feed started.');
      await setTime(page, 'Time', '2027-01-15T21:00');
      await minutes.fill('0');
      await refused(page, 'Save', 'Minutes are 1 to 120 for each side.');
      await minutes.fill('10');
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
    });

    test('F-04 N-01 past sleep: every field error is said by Save, the first one first', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/sleep/past');
      await openOptional(page);
      await refused(page, 'Save', 'Set when the sleep started.'); // and no type: the first is shown
      await group(page, 'Start').locator('input[inputmode="numeric"]').fill('abc');
      await refused(page, 'Save', UNREADABLE); // the box is far above Save
      await expect(group(page, 'Start').locator('input[inputmode="numeric"]')).toBeFocused();
      await setTime(page, 'Start', '2027-01-15T20:00');
      await refused(page, 'Save', 'Choose nap or night.');
      await btn(page, 'Nap').click();
      await expect(line(page)).toBeHidden();
      await setTime(page, 'End', '2027-01-15T19:00');
      await refused(page, 'Save', 'The end is before the start.');
      await setTime(page, 'End', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
      await setTime(page, 'End', '2027-01-15T21:00');
      await main(page).getByRole('textbox', { name: 'Time to put down' }).fill('999');
      await refused(page, 'Save', 'Enter whole minutes, 0 to 240.');
      await main(page).getByRole('textbox', { name: 'Time to put down' }).fill('10');
      await expect(line(page)).toBeHidden();
      expect(await allEntries(page)).toEqual([]);
    });

    test('F-18 N-01 solids: missing food, liking and amount are said by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await goTo(page, '#/log/solids');
      await openOptional(page);
      await refused(page, 'Save', 'Enter the food.');
      await main(page).getByRole('textbox', { name: 'Food' }).fill('Banana');
      await expect(line(page)).toHaveText('Choose how much baby liked it.'); // on to the next one, without moving the page
      await refused(page, 'Save', 'Choose how much baby liked it.');
      await group(page, 'How much did baby like it?').getByRole('button', { name: '3' }).click();
      await btn(page, 'oz').click();
      await main(page).getByRole('textbox', { name: 'Amount (oz)' }).fill('99');
      await refused(page, 'Save', 'Between 0.1 and 16 oz.');
      await main(page).getByRole('textbox', { name: 'Amount (oz)' }).fill('1');
      await expect(line(page)).toBeHidden();
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
    });

    test('F-07 N-01 edit forms: diaper, bottle and solids say the reason by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await seedDiaper(page, { start: T - HOUR });
      await seedBottle(page, { start: T - HOUR });
      await seedSolids(page, { start: T - HOUR });

      await fresh(page, baseURL, `#/log/diaper/${ID_DIAPER}`);
      await openOptional(page);
      await setTime(page, 'Time', FUTURE_AT);
      await refused(page, 'Save', FUTURE);

      await fresh(page, baseURL, `#/log/feed/${ID_BOTTLE}`);
      await openOptional(page);
      await main(page).getByRole('textbox', { name: 'Amount (oz)' }).fill('');
      await refused(page, 'Save', 'Enter the amount.');

      await fresh(page, baseURL, `#/log/solids/${ID_SOLIDS}`);
      await openOptional(page);
      await main(page).getByRole('textbox', { name: 'Food' }).fill('');
      await refused(page, 'Save', 'Enter the food.');
    });

    test('F-07 N-01 edit forms: breast feed and sleep say a bad start or end by Save', async ({ page, context, baseURL }) => {
      await start(page, context, baseURL);
      await seedBreast(page, { id: ID_STOPPED_FEED, start: T - 2 * HOUR, end: T - 2 * HOUR + 20 * MIN });
      await seedSleep(page, { id: ID_STOPPED_SLEEP, start: T - 5 * HOUR, end: T - 4 * HOUR });

      await fresh(page, baseURL, `#/log/feed/${ID_STOPPED_FEED}`);
      await openOptional(page);
      await setTime(page, 'End', '2027-01-15T19:00');
      await refused(page, 'Save', 'The end is before the start.');

      await fresh(page, baseURL, `#/log/sleep/${ID_STOPPED_SLEEP}`);
      await openOptional(page);
      await setTime(page, 'End', '2027-01-15T16:00');
      await refused(page, 'Save', 'The end is before the start.');
      await setTime(page, 'End', '2027-01-15T18:00');
      await main(page).getByRole('textbox', { name: 'Time to put down' }).fill('999');
      await refused(page, 'Save', 'Enter whole minutes, 0 to 240.');
      await setTime(page, 'Start', FUTURE_AT);
      await refused(page, 'Save', FUTURE);
    });
  });
}
