// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineConfig, devices } from '@playwright/test'

export const PORT = 3100
export const SETUP_TOKEN = 'e2e-setup-token'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
  },
  projects: [
    { name: 'iphone', use: { ...devices['iPhone 15'], browserName: 'chromium' } },
    { name: 'android', use: { ...devices['Pixel 7'] } },
  ],
  // Runs the production server against the built web app (`pnpm build` first),
  // with a fresh data folder each run.
  webServer: {
    command: 'rm -rf test-results/e2e-data && node ../server/dist/index.js',
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      WEB_ROOT: 'dist/client',
      DATA_DIR: 'test-results/e2e-data',
      CNOTES_SETUP_TOKEN: SETUP_TOKEN,
      LOG_LEVEL: 'warn',
    },
  },
})
