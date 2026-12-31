// A fixed line at the top of the app (the test build #193, the old copy #275). Used by both builds' browser tests.
import { expect, type Locator, type Page } from '@playwright/test';

/** The line is at the very top, the app starts below it, and no control of the page is ever left under it. */
export async function expectTopLineClear(
  page: Page,
  line: Locator,
  where: string,
  selector = '#app :is(button, a[href], input, textarea, select, summary)',
) {
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(line, where).toBeVisible();
  const at = (await line.boundingBox())!;
  expect(at.y, where).toBe(0);
  expect(at.width, where).toBe(page.viewportSize()!.width);
  const appTop = await page.locator('#app').evaluate((e) => e.getBoundingClientRect().top);
  expect(appTop, where).toBeGreaterThanOrEqual(at.height - 0.5);
  const banner = await line.elementHandle();
  const hidden = await page.evaluate(async ([selector, banner]) => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(selector as string)) {
      if (!el.checkVisibility() || el.getBoundingClientRect().height < 2) continue;
      el.scrollIntoView({ block: 'start' }); // the worst case: scrolled to the very top
      const r = el.getBoundingClientRect();
      const bottom = (banner as Element).getBoundingClientRect().bottom;
      if (r.top < bottom - 0.5) out.push(`${el.textContent || el.getAttribute('name') || el.tagName} at ${r.top}`);
    }
    return out;
  }, [selector, banner] as const);
  expect(hidden, where).toEqual([]);
  // The line stays put while the page is scrolled.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect((await line.boundingBox())!.y, where).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
}
