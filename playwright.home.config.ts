// The browser tests of sync (#253): the home build, served by the real home server on 127.0.0.1, one server per worker
// (tests/home-app/support.ts). Needs Python 3.13 with server/requirements.txt: server/.venv or BT_SERVER_PYTHON.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/home-app',
  workers: process.env.CI ? 2 : 3,
  outputDir: 'test-results/home',
  globalSetup: './tests/home-app/build.ts',
  projects: [{ name: 'webkit-iphone-13', use: { ...devices['iPhone 13'] } }],
});
