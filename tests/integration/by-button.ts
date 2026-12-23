// Shared by the "said by the button" and "type, then tap at once" tests (#126, #128, #129).
import { expect, type Locator, type Page } from '@playwright/test';
import { btn, main } from './support';

/** The form's one line by the buttons. */
export const line = (page: Page) => main(page).locator('p.field-error.error-anchor');

/** Puts the button just above the nav (the lowest place a parent can tap it) and taps that spot, with no auto-scroll. */
export async function tapLow(page: Page, name: string) {
  const button = btn(page, name);
  // The nav hides while a field has focus; measure with it back, or the button is not placed low.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(page.locator('.nav')).toBeVisible();
  await button.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom - document.querySelector('.nav')!.getBoundingClientRect().top));
  const box = (await button.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** `said` holds `text`, is on screen above the nav (when shown) and directly above `button`, with no scrolling by the test. */
export async function expectDirectlyAbove(page: Page, said: Locator, button: Locator, text: string) {
  await expect(said).toHaveText(text);
  await expect
    .poll(async () => {
      const a = (await said.boundingBox())!;
      const b = (await button.boundingBox())!;
      const nav = await page.locator('.nav').boundingBox();
      const bottom = nav ? nav.y : page.viewportSize()!.height;
      const gap = b.y - (a.y + a.height);
      return a.y >= 0 && a.y + a.height <= bottom && gap > -1 && gap < 24 ? 'by the button' : `line ${a.y}+${a.height}, button ${b.y}, bottom ${bottom}`;
    })
    .toBe('by the button');
}

export const expectBy = (page: Page, button: string, text: string) => expectDirectlyAbove(page, line(page), btn(page, button), text);

export type Where = 'top' | 'centre' | 'bottom';
export type How = 'mouse' | 'touch';

/** A real press at one height of the button as it is when pressed: a finger's tap, or a mouse held down as long as one. */
export async function press(page: Page, name: string, where: Where, how: How) {
  const button = btn(page, name);
  await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const b = (await button.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = where === 'top' ? b.y + 3 : where === 'bottom' ? b.y + b.height - 3 : b.y + b.height / 2;
  if (how === 'touch') return page.touchscreen.tap(x, y);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(80);
  await page.mouse.up();
}

/** The line is directly above the buttons it was placed before (a pair or a column of save buttons). */
export const expectByButtons = (page: Page, text: string) => expectDirectlyAbove(page, line(page), line(page).locator('xpath=following-sibling::*[1]'), text);
