// The test build's own browser tests (#193). Not part of `npm run test:e2e` or CI's shards: run `npm run test:e2e:trial`.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/trial',
  outputDir: 'test-results/trial',
  workers: process.env.CI ? undefined : 3,
  use: { baseURL: 'http://localhost:4175/baby-tracker/' },
  projects: [{ name: 'webkit-iphone-13', use: { ...devices['iPhone 13'] } }],
  webServer: {
    command: 'npm run build:trial && npm run preview:trial -- --port 4175 --strictPort',
    url: 'http://localhost:4175/baby-tracker/',
    reuseExistingServer: false,
  },
});
