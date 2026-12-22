import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/integration',
  // Playwright's default is half the cores (12 on a dev PC), each a whole WebKit: under load, page.goto timeouts were seen (#101). CI keeps its default (2).
  workers: process.env.CI ? undefined : 3,
  use: { baseURL: 'http://localhost:4173/baby-tracker/' },
  projects: [{ name: 'webkit-iphone-13', use: { ...devices['iPhone 13'] } }],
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
