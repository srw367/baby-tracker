import { test, expect, devices } from '@playwright/test';

// Runs in CI against `vite preview` (see playwright.config.ts). Not run by Vitest.
test.use({ ...devices['iPhone 13'] });

test('P-02 page loads with a 200 and a title', async ({ page, baseURL }) => {
  const res = await page.goto(baseURL ?? '/');
  expect(res?.status()).toBe(200);
  expect((await page.title()).length).toBeGreaterThan(0);
});

test('P-09 every network request goes to the local preview origin only', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? 'http://localhost:4173').origin;
  const urls: string[] = [];
  page.on('request', (r) => urls.push(r.url()));
  await page.goto(baseURL ?? '/');
  await page.waitForLoadState('networkidle');
  expect(urls.length).toBeGreaterThan(0);
  const external = urls.filter((u) => !u.startsWith('data:') && !u.startsWith('blob:') && new URL(u).origin !== origin);
  expect(external).toEqual([]);
});
