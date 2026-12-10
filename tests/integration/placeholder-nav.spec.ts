import { test, expect, devices } from '@playwright/test';

// #32 screens reached from the bottom bar must have a way back (N-02 usability, N-03 fast logging).
// The timeline routes were Coming-soon placeholders until #11; they now show the Timeline screen,
// so the same checks run against it: the bottom navigation is there and Home is one tap away.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const ROUTES = ['#/timeline', '#/timeline/2027-01-15'];

for (const hash of ROUTES) {
  test(`N-02.32a ${hash} the Timeline screen shows the bottom navigation`, async ({ page, baseURL }) => {
    await page.goto((baseURL ?? '/') + hash);
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous day' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  test(`N-02.32b ${hash} the Timeline screen returns Home in one tap`, async ({ page, baseURL }) => {
    await page.goto((baseURL ?? '/') + hash);
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous day' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /home/i }).or(page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: /home/i })).first().click();
    expect(new URL(page.url()).hash === '' || new URL(page.url()).hash === '#/').toBe(true);
    await expect(page.getByRole('button', { name: 'Sleep', exact: true })).toBeVisible();
  });
}
