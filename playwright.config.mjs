import { defineConfig } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
const port = Number(process.env.AERIS_TEST_PORT || 39170)
const baseURL = 'http://127.0.0.1:' + port
const executablePath =
  process.env.CHROME_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined)
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.mjs',
  timeout: 45000,
  workers: 1,
  retries: 0,
  reporter: 'list',
  expect: { timeout: 6500 },
  use: {
    baseURL,
    headless: true,
    viewport: { width: 1280, height: 810 },
    locale: 'zh-CN',
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath,
      args: [
        '--disable-dev-shm-usage',
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        '--auto-select-desktop-capture-source=Entire screen',
      ],
    },
  },
  webServer: {
    command: 'node server/start.mjs --port ' + port + ' --data test-results/session-' + Date.now(),
    url: baseURL + '/health',
    reuseExistingServer: false,
    timeout: 30000,
  },
})
