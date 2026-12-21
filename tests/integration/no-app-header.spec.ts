import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixClock, open, goTo } from './support';

test.use({ viewport: { width: 390, height: 844 } });

test('N-01.22 no app title line: "Baby Tracker" header is not shown on Home, Timeline, Settings or a log form', async ({ page, context, baseURL }) => {
  await fixClock(context);
  await open(page, baseURL);
  for (const hash of ['#/', '#/timeline', '#/settings', '#/log/diaper']) {
    await goTo(page, hash);
    await expect(page.locator('#app[data-state="ready"]')).toBeVisible();
    await expect(page.locator('.app-header'), hash).toHaveCount(0);
    await expect(page.locator('body').getByText('Baby Tracker'), hash).toHaveCount(0);
  }
  const css = readFileSync(join(process.cwd(), 'src/ui/styles/base.css'), 'utf8');
  const app = /#app\s*\{([^}]*)\}/.exec(css)![1]!;
  expect(app).toMatch(/padding\s*:\s*env\(safe-area-inset-top\)/);
});
