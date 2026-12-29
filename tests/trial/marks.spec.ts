// #193 (N-07, D-07): the test build on screen. Runs against `vite preview` of dist-trial. Synthetic data only.
import { expect, test, type Page } from '@playwright/test';
import {
  MIN,
  T,
  asFile,
  envelope,
  fileDiaper,
  importButton,
  main,
  openImport,
  pickFile,
  exportCsvButton,
  exportJsonButton,
  fixClock,
  installShareStub,
  saveFileButton,
  sharedFiles,
} from '../integration/transfer-support';
import { claimed, goToReady, open, putRaw, seedSleep } from '../integration/support';
import { stored } from '../fixtures/export-builders';
import { fBaby, fGrowth, fOuting, fRunningOuting } from '../fixtures/growth-outing';
import { closedByBrowser, watchStorage } from '../integration/version-support';

const TEXT = 'TEST · made-up data only';
const line = (page: Page) => page.getByText(TEXT, { exact: true });

/** The line is at the very top, the app starts below it, and no control of the page is ever left under it. */
async function expectLineClear(page: Page, where: string, selector = '#app :is(button, a[href], input, textarea, select, summary)') {
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(line(page), where).toBeVisible();
  const at = (await line(page).boundingBox())!;
  expect(at.y, where).toBe(0);
  expect(at.width, where).toBe(page.viewportSize()!.width);
  const appTop = await page.locator('#app').evaluate((e) => e.getBoundingClientRect().top);
  expect(appTop, where).toBeGreaterThanOrEqual(at.height - 0.5);
  const hidden = await page.evaluate(async (selector) => {
    const out: string[] = [];
    const banner = document.querySelector('.trial-line')!;
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      if (!el.checkVisibility() || el.getBoundingClientRect().height < 2) continue;
      el.scrollIntoView({ block: 'start' }); // the worst case: scrolled to the very top
      const r = el.getBoundingClientRect();
      const bottom = banner.getBoundingClientRect().bottom;
      if (r.top < bottom - 0.5) out.push(`${el.textContent || el.getAttribute('name') || el.tagName} at ${r.top}`);
    }
    return out;
  }, selector);
  expect(hidden, where).toEqual([]);
  // The line stays put while the page is scrolled.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  expect((await line(page).boundingBox())!.y, where).toBe(0);
  await page.evaluate(() => window.scrollTo(0, 0));
}

for (const size of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
]) {
  test.describe(`${size.width}x${size.height}`, () => {
    test.use({ viewport: size });

    test(`N-07 the line is on Home, a log form, the timeline, Settings and a running timer, and covers nothing (${size.width})`, async ({ page, baseURL }) => {
      await open(page, baseURL);
      await expect(page).toHaveTitle('Baby TEST');
      await expectLineClear(page, 'home');
      for (const hash of ['#/log/diaper', '#/log/feed', '#/timeline', '#/settings']) {
        await goToReady(page, hash);
        await expectLineClear(page, hash);
      }
      await seedSleep(page, { start: Date.now() - 5 * MIN });
      await open(page, baseURL);
      await expectLineClear(page, 'home with a running timer');
      await open(page, baseURL, '#/log/sleep/88888888-8888-4888-8888-888888888888');
      await expectLineClear(page, 'running timer');
    });

    test(`N-07 the nav and Save stay reachable (${size.width})`, async ({ page, baseURL }) => {
      await open(page, baseURL);
      await page.getByRole('link', { name: 'Settings' }).click();
      await expect(page).toHaveURL(/#\/settings$/);
      await page.getByRole('link', { name: 'Home' }).click();
      await page.getByRole('button', { name: /diaper/i }).click();
      await expect(page.getByRole('heading', { name: /diaper/i })).toBeVisible();
      await page.waitForTimeout(500); // the app ignores a second tap of a quick burst on a new control (#137)
      await page.getByRole('button', { name: 'Wet', exact: true }).click();
      await expect(page.getByText('Wet diaper logged')).toBeVisible();
      await goToReady(page, '#/log/solids');
      await page.getByRole('textbox', { name: /food/i }).fill('Banana');
      await page.getByRole('group', { name: /how much did baby like/i }).getByRole('button', { name: '4' }).click();
      await page.getByRole('group', { name: /how much did baby eat/i }).last().getByRole('button', { name: '3' }).click();
      const save = page.getByRole('button', { name: 'Save', exact: true });
      await page.waitForTimeout(500); // as above: Save comes into view after the tap on "3"
      await save.click(); // fails if the line or anything else is in the way
      await expect(page).toHaveURL(/#\/$|\/$/);
    });
  });
}

// The screens of #157 and #158. Text and cards count here too, not only controls.
const ALL_CONTENT = '#app :is(button, a[href], input, textarea, select, summary, h1, h2, h3, p, label, legend, li, section)';
for (const size of [
  { width: 320, height: 568 },
  { width: 384, height: 854 },
  { width: 390, height: 844 },
]) {
  test(`N-07 the line covers nothing on weight and height, outings, baby details and Outside today (${size.width}x${size.height})`, async ({ page, context, baseURL }) => {
    await page.setViewportSize(size);
    await fixClock(context);
    await open(page, baseURL);
    const growth = stored(fGrowth(1));
    const past = stored(fOuting(2));
    await putRaw(page, 'entries', growth);
    await putRaw(page, 'entries', past);
    await putRaw(page, 'sharedSettings', stored(fBaby()));
    const clear = (where: string) => expectLineClear(page, where, ALL_CONTENT);

    await open(page, baseURL);
    await expect(page.getByRole('region', { name: 'Outside today' })).toContainText('45');
    await clear('Home with Outside today');
    for (const [hash, shown] of [
      ['#/log/growth', 'Weight'],
      [`#/log/growth/${growth.id}`, 'Weight'],
      ['#/log/outing', 'Walk / hike'],
      ['#/log/outing/past', 'Save'],
      [`#/log/outing/${past.id}`, 'Save'],
      ['#/settings', "Baby's birth date and sex are saved."],
    ] as const) {
      await goToReady(page, hash);
      await expect(page.locator('main').getByText(shown).first(), hash).toBeVisible();
      await clear(hash);
    }

    const running = stored(fRunningOuting(3));
    await putRaw(page, 'entries', running);
    await open(page, baseURL);
    await clear('Home with a running outing');
    await open(page, baseURL, `#/log/outing/${running.id}`);
    await expect(page.getByRole('button', { name: 'Stop and save' })).toBeVisible();
    await clear('running outing');
  });
}

test('N-07 the line stays when the app shows its stopped notice, and they do not overlap', async ({ page, baseURL }) => {
  await watchStorage(page);
  await open(page, baseURL);
  await closedByBrowser(page, { newer: true });
  await page.getByRole('link', { name: 'Timeline' }).click();
  const notice = page.locator('.stopped-notice');
  await expect(notice).toBeVisible();
  const at = (await line(page).boundingBox())!;
  const box = (await notice.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(at.y + at.height - 0.5);
  // What is scrolled into view stops below both.
  const first = page.locator('main button, main h2').first();
  await first.evaluate((e) => e.scrollIntoView({ block: 'start' }));
  expect((await first.boundingBox())!.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
});

const luminance = (rgb: string) => {
  const [r, g, b] = rgb.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`N-07 the line is readable in ${colorScheme} mode and needs no looser policy`, async ({ page, baseURL }) => {
    await page.emulateMedia({ colorScheme });
    await page.addInitScript(() => {
      const w = window as unknown as { __csp: string[] };
      w.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => w.__csp.push(e.violatedDirective));
    });
    await open(page, baseURL);
    const c = await line(page).evaluate((e) => ({ fg: getComputedStyle(e).color, bg: getComputedStyle(e).backgroundColor }));
    const [hi, lo] = [luminance(c.fg), luminance(c.bg)].sort((a, b) => b - a) as [number, number];
    expect((hi + 0.05) / (lo + 0.05)).toBeGreaterThanOrEqual(4.5);
    if (colorScheme === 'dark') {
      expect(luminance(c.fg)).toBeLessThanOrEqual(0.4);
      expect(luminance(c.bg)).toBeLessThanOrEqual(0.012);
    }
    expect(await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp)).toEqual([]);
  });
}

test('D-07 the test build works offline', async ({ page, context, baseURL }) => {
  await page.goto(baseURL!);
  await claimed(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await expect(line(page)).toBeVisible();
});

test('N-07 D-09 backups of the test build are named TEST-', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await installShareStub(page, 'share');
  await open(page, baseURL, '#/settings');
  for (const [button, ext] of [
    [exportJsonButton, 'json'],
    [exportCsvButton, 'csv'],
  ] as const) {
    await button(page).click();
    await saveFileButton(page).click();
    await expect.poll(async () => (await sharedFiles(page)).length).toBeGreaterThan(0);
    const names = (await sharedFiles(page)).map((f) => f.name);
    expect(names.at(-1)).toMatch(new RegExp(`^TEST-baby-tracker-\\d{4}-\\d{2}-\\d{2}-\\d{4}\\.${ext}$`));
  }
});

// #216: the release refuses a TEST- file by its name; the test build must go on taking its own.
test('D-09.106 the test build imports a TEST- backup', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL, '#/settings');
  await openImport(page, baseURL);
  const file = envelope({ entries: [fileDiaper('00000001-0000-4000-8000-000000000001', T - 60 * MIN)] });
  await pickFile(page, asFile(file, 'TEST-baby-tracker-2027-01-15-2200.json'));
  await importButton(page).click();
  await expect(main(page).getByText(/Imported: 1 new/)).toBeVisible();
});

// #222 (ADR 0063): off Apple devices the file is downloaded, and the download keeps the mark.
test.describe('D-09.102 the test build on an Android phone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' });

  test('D-09.102 N-07 downloaded backups of the test build are named TEST-', async ({ page, context, baseURL }) => {
    await fixClock(context);
    await open(page, baseURL, '#/settings');
    for (const [button, ext] of [
      [exportJsonButton, 'txt'],
      [exportCsvButton, 'csv'],
    ] as const) {
      await button(page).click();
      const started = page.waitForEvent('download');
      await saveFileButton(page).click();
      expect((await started).suggestedFilename()).toMatch(new RegExp(`^TEST-baby-tracker-\\d{4}-\\d{2}-\\d{2}-\\d{4}\\.${ext}$`));
    }
  });
});
