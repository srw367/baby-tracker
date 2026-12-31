// The old copy's own browser tests (#275). Not part of `npm run test:e2e` or CI: run `npm run test:e2e:old`.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/old',
  outputDir: 'test-results/old',
  workers: process.env.CI ? undefined : 3,
  use: { baseURL: 'http://localhost:4176/baby-tracker/' },
  projects: [{ name: 'webkit-iphone-13', use: { ...devices['iPhone 13'] } }],
  webServer: {
    command: 'npm run build:old && npx vite preview -c vite.old.config.ts --port 4176 --strictPort',
    url: 'http://localhost:4176/baby-tracker/',
    reuseExistingServer: false,
  },
});
