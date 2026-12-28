import { test, expect, devices } from '@playwright/test';
import { BURST_WAIT_MS } from '../../src/ui/components/wait-to-read';
import type { Page } from '@playwright/test';
import { ID_DIAPER, ID_SLEEP, MIN, NY, T, allEntries, btn, fixClock, goTo, main, open, openComment, saveBtn, seedDiaper, seedSleep, stopBtn } from './support';

// #99: a finished form (Save, Delete) replaces its history entry, so Back never reopens a form that is already done
// (docs/design/timeline.md 4 and entry-logging-ui.md). The standalone iOS PWA has no Back button: Back is a swipe, i.e.
// history.back(), so these tests use page.goBack(). Cases F-07.25 to F-07.28, N-03.5. WebKit, iPhone profile,
// synthetic data only.
test.use({ ...devices['iPhone 13'], timezoneId: NY });

const hashOf = (page: Page) => new URL(page.url()).hash;
const navLink = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name, exact: true });
const notAForm = (h: string) => !h.startsWith('#/log') && !h.startsWith('#/catch-up');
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
  await page.goBack(); // the form's entry was replaced by the Timeline: Back shows the Timeline again (accepted cost, ADR 0046)
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  expect(notAForm(hashOf(page))).toBe(true);
  await expect(saveBtn(page)).toHaveCount(0);
  await page.goBack();
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  expect(hashOf(page)).not.toContain(ID_DIAPER);
});

test('F-07.26 Timeline > edit > Delete > Back does not reopen the deleted entry\'s form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await homeTimelineEdit(page, baseURL);
  await btn(page, 'Delete').click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  expect((await allEntries(page)).filter((e) => e.deleted === 1)).toHaveLength(1);
  await page.goBack();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  expect(notAForm(hashOf(page))).toBe(true);
  await expect(btn(page, 'Delete')).toHaveCount(0);
  expect(hashOf(page)).not.toContain(ID_DIAPER);
});

test('F-07.27 Timeline > edit > Save with no change (No changes toast) > Back does not reopen the edit form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await homeTimelineEdit(page, baseURL);
  await saveBtn(page).click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  await page.goBack();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  expect(notAForm(hashOf(page))).toBe(true);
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
  // Home is longer than the screen, so the test scrolls Diaper up to where Wet then appears: tapped at once on that spot
  // it is a double tap, ignored (ADR 0050). The page's clock is moved past the burst.
  await expect(btn(page, 'Wet')).toBeVisible();
  await page.clock.runFor(BURST_WAIT_MS);
  await btn(page, 'Wet').click();
  await expect.poll(async () => (await allEntries(page)).length).toBe(1);
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  await page.goBack();
  await expect.poll(() => isHome(hashOf(page))).toBe(true); // the diaper form's entry became Home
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
  await expect.poll(() => isHome(hashOf(page))).toBe(true); // the Feed chooser was replaced by the Bottle form, which became Home
  expect(notAForm(hashOf(page))).toBe(true);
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

test('F-07.29 Running sleep > Stop and save > Back does not reopen the running screen', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await navLink(page, 'Timeline').click();
  await navLink(page, 'Home').click();
  await seedSleep(page, { id: ID_SLEEP, start: T - 30 * MIN, type: 'nap' });
  await goTo(page, `#/log/sleep/${ID_SLEEP}`);
  await stopBtn(page).click();
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  await page.goBack();
  expect(notAForm(hashOf(page))).toBe(true);
  await expect(stopBtn(page)).toHaveCount(0);
});

test('F-07.30 Catch up > Save all > Back does not reopen Catch up', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await btn(page, 'Catch up').click();
  await expect.poll(() => hashOf(page)).toBe('#/catch-up');
  await main(page).getByRole('button', { name: /^\+\s*Diaper$/ }).click();
  const row = main(page).getByRole('listitem').first();
  const box = row.locator('input[inputmode="numeric"]').first();
  await box.click();
  await box.pressSequentially('600');
  await box.blur();
  await row.getByRole('button', { name: 'Wet', exact: true }).click();
  await main(page).getByRole('button', { name: /^Save (all|anyway) \(\d+\)$/ }).click();
  await expect.poll(() => hashOf(page)).toMatch(/^#\/timeline/);
  await page.goBack();
  expect(notAForm(hashOf(page))).toBe(true);
  await expect(page.getByText('Discard these entries?')).toHaveCount(0);
});

test('F-07.31 the form\'s own Back button leaves the form; system Back does not reopen it', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await navLink(page, 'Timeline').click();
  await navLink(page, 'Home').click();
  await btn(page, 'Feed').click();
  await btn(page, /^Bottle/).click();
  await expect.poll(() => hashOf(page)).toBe('#/log/feed/bottle');
  await page.getByRole('button', { name: /Back/ }).first().click();
  await expect.poll(() => isHome(hashOf(page))).toBe(true);
  await page.goBack();
  expect(notAForm(hashOf(page))).toBe(true);
});

test('F-07.32 a nav tap right after Save lands on the tapped screen', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await navLink(page, 'Timeline').click();
  await navLink(page, 'Home').click();
  await btn(page, 'Diaper').click();
  await btn(page, 'Wet').click();
  await navLink(page, 'Settings').click(); // straight after Save: no wait
  await expect.poll(() => hashOf(page)).toBe('#/settings');
  await expect(main(page).getByRole('button', { name: 'Wet', exact: true })).toHaveCount(0);
  await page.waitForTimeout(500);
  expect(hashOf(page)).toBe('#/settings');
});

test('F-07.33 a dirty Feed chooser + "Bottle…" asks "Discard this entry?"; Cancel keeps the typed comment; Discard opens the Bottle form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  await btn(page, 'Feed').click();
  await expect.poll(() => hashOf(page)).toBe('#/log/feed');
  await page.getByRole('button', { name: 'Add a comment' }).click();
  await page.getByRole('textbox', { name: /comment/i }).fill('typed');
  await btn(page, /^Bottle/).click();
  await expect(page.getByText('Discard this entry?')).toBeVisible();
  expect(hashOf(page)).toBe('#/log/feed');
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('textbox', { name: /comment/i })).toHaveValue('typed');
  expect(hashOf(page)).toBe('#/log/feed');
  await btn(page, /^Bottle/).click();
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect.poll(() => hashOf(page)).toBe('#/log/feed/bottle');
});
