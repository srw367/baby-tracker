import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/integration',
  // Playwright's default is half the cores (12 on a dev PC), each a whole WebKit: under load, page.goto timeouts were seen (#101). CI keeps its default (2).
  workers: process.env.CI ? undefined : 3,
  use: { baseURL: 'http://localhost:4173/baby-tracker/' },
  projects: [
    { name: 'webkit-iphone-13', use: { ...devices['iPhone 13'] } },
    // #153 and #112 (design data-model-and-storage.md 7.4.8 and 7.4.6): upgrades and two tabs of one browser on Android's Chrome.
    // #222 (ADR 0063): saving a backup as a download there. #249 (ADR 0050): quick repeated taps there. #325: the cache repair and the opening record there. Only those files.
    { name: 'chromium-android', testMatch: ['**/upgrade-tab.spec.ts', '**/updating.spec.ts', '**/android-save.spec.ts', '**/tap-burst.spec.ts', '**/cache-repair.spec.ts', '**/opening-times.spec.ts'], use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // CI serves the dist that check:bundle already scanned (decision 46); never rebuild there.
    command: process.env.CI
      ? 'npm run preview -- --port 4173 --strictPort'
      : 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173/baby-tracker/',
    // Never reuse: another run's server serves an older build and dies with that run, so every later page.goto fails or hangs (#101).
    reuseExistingServer: false,
  },
});
