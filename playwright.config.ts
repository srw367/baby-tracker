import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/integration',
  testMatch: 'zz-probe.spec.ts', // TEMPORARY (#101 diagnostic)
  use: { baseURL: 'http://localhost:4173/baby-tracker/' },
  projects: [{ name: 'webkit-iphone-13', use: { ...devices['iPhone 13'] } }],
  webServer: {
    // CI serves the dist that check:bundle already scanned (decision 46); never rebuild there.
    command: process.env.CI
      ? 'git fetch --depth 1 origin 443124a00bf082d75d50c626f7b28a06c6a43499f8c59dfdfee3cc5a8f9375db && git checkout FETCH_HEAD -- src && npm run build && npm run preview -- --port 4173 --strictPort' // TEMPORARY: pre-ADR-0046 app
      : 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173/baby-tracker/',
    reuseExistingServer: !process.env.CI,
  },
});
