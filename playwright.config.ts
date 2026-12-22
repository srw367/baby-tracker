import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/integration',
  testMatch: 'zz-probe.spec.ts', // TEMPORARY (#101 diagnostic)
  use: { baseURL: 'http://localhost:4173/baby-tracker/' },
  projects: [{ name: 'webkit-iphone-13', use: { ...devices['iPhone 13'] } }],
  webServer: {
    // CI serves the dist that check:bundle already scanned (decision 46); never rebuild there.
    command: process.env.CI
      ? 'npm run preview -- --port 4173 --strictPort'
      : 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173/baby-tracker/',
    reuseExistingServer: !process.env.CI,
  },
});
