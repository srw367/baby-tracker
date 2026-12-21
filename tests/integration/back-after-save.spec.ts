import { test, expect, devices } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ID_DIAPER, MIN, NY, T, allEntries, btn, fixClock, main, open, openComment, saveBtn, seedDiaper } from './support';

// #99: a finished form (Save, Delete) replaces its history entry, so Back never reopens a form that is already done
// (docs/design/timeline.md 4 and entry-logging-ui.md). The standalone iOS PWA has no Back button: Back is a swipe, i.e.
// history.back(), so these tests use page.goBack(). Cases F-07.25 to F-07.28, N-03.5. WebKit, iPhone profile,
// synthetic data only.
test.use({ ...devices['iPhone 13'], timezoneId: NY });

const hashOf = (page: Page) => new URL(page.url()).hash;
const navLink = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });
const notAForm = (h: string) => !h.startsWith('#/log');
const isHome = (h: string) => h === '' || h === '#/' || h === '#';

/** Home, then Timeline through the nav, then the diaper row's edit form. */
async function homeTimelineEdit(page: Page, baseURL: string | undefined) {
  await open(page, baseURL);
  await seedDiaper(page, { id: ID_DIAPER, start: T - 10 * MIN, type: 'wet' });
  await page.reload();
  await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
  await navLink(page, 'Timeline').click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  await main(page).locator('li').filter({ hasText: 'Wet diaper' }).click();
  await expect.poll(() => hashOf(page)).toBe(`#/log/diaper/${ID_DIAPER}`);
}

test('F-07.25 Timeline > edit > Save > Back does not reopen the edit form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await homeTimelineEdit(page, baseURL);
  await openComment(page).then((box) => box.fill('changed'));
  await saveBtn(page).click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  await page.goBack();
  await expect.poll(() => isHome(hashOf(page))).toBe(true); // one Back: the screen before the Timeline, not the Timeline twice
  await expect(saveBtn(page)).toHaveCount(0);
  expect(hashOf(page)).not.toContain(ID_DIAPER);
});

test('F-07.26 Timeline > edit > Delete > Back does not reopen the deleted entry\'s form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await homeTimelineEdit(page, baseURL);
  await btn(page, 'Delete').click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  expect((await allEntries(page)).filter((e) => e.deleted === 1)).toHaveLength(1);
  await page.goBack();
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  await expect(btn(page, 'Delete')).toHaveCount(0);
  expect(hashOf(page)).not.toContain(ID_DIAPER);
});

test('F-07.27 Timeline > edit > Save with no change (No changes toast) > Back does not reopen the edit form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await homeTimelineEdit(page, baseURL);
  await saveBtn(page).click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  await page.goBack();
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  expect(hashOf(page)).not.toContain(ID_DIAPER);
});

test('N-03.5 Home > Diaper > Wet saves and returns Home; Back does not reopen the diaper form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await navLink(page, 'Timeline').click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  await navLink(page, 'Home').click();
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  await btn(page, 'Diaper').click();
  await expect.poll(() => hashOf(page)).toBe('#/log/diaper');
  await btn(page, 'Wet').click();
  await expect.poll(async () => (await allEntries(page)).length).toBe(1);
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  await page.goBack();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/); // as if the diaper form was never pushed
  expect(notAForm(hashOf(page))).toBe(true);
  await expect(main(page).getByRole('button', { name: 'Wet', exact: true })).toHaveCount(0);
  expect((await allEntries(page)).length).toBe(1); // Back logged nothing more
});

test('N-03.6 Home > Feed > Bottle... > Save returns Home; Back skips both forms (new-entry form other than diaper)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await navLink(page, 'Timeline').click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  await navLink(page, 'Home').click();
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  await btn(page, 'Feed').click();
  await btn(page, /^Bottle/).click();
  await expect.poll(() => hashOf(page)).toBe('#/log/feed/bottle');
  await page.getByRole('textbox', { name: /amount/i }).fill('4');
  await btn(page, 'Formula').click();
  await saveBtn(page).click();
  await expect.poll(async () => (await allEntries(page)).length).toBe(1);
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  await page.goBack();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  await expect(saveBtn(page)).toHaveCount(0);
  expect((await allEntries(page)).length).toBe(1);
});

test('F-07.28 Timeline > edit > Back without saving returns to the Timeline; a dirty form asks first (guard unchanged)', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await homeTimelineEdit(page, baseURL);
  await page.goBack();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  await expect(main(page).locator('li').filter({ hasText: 'Wet diaper' })).toHaveCount(1);

  await main(page).locator('li').filter({ hasText: 'Wet diaper' }).click();
  await expect.poll(() => hashOf(page)).toBe(`#/log/diaper/${ID_DIAPER}`);
  await (await openComment(page)).fill('typed, unsaved');
  await page.goBack();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  expect(hashOf(page)).toBe(`#/log/diaper/${ID_DIAPER}`);
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
});
