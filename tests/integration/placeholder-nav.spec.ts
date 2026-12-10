import { test, expect, devices } from '@playwright/test';

// #32 Coming-soon screens must have a way back (N-02 usability, N-03 fast logging).
// Remaining placeholder routes (src/ui/router.ts, app.ts): #/timeline and #/timeline/<day>.
test.use({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });

const ROUTES = ['#/timeline', '#/timeline/2027-01-15'];

for (const hash of ROUTES) {
  test(`N-02.32a ${hash} Coming soon screen shows the bottom navigation`, async ({ page, baseURL }) => {
    await page.goto((baseURL ?? '/') + hash);
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    await expect(page.getByText('Coming soon')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });

  test(`N-02.32b ${hash} Coming soon screen has a Back control that returns Home in one tap`, async ({ page, baseURL }) => {
    await page.goto((baseURL ?? '/') + hash);
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    await expect(page.getByText('Coming soon')).toBeVisible();
    await page.getByRole('button', { name: /back/i }).click();
    expect(new URL(page.url()).hash === '' || new URL(page.url()).hash === '#/').toBe(true);
    await expect(page.getByRole('button', { name: 'Sleep', exact: true })).toBeVisible();
  });
}
