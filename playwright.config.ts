import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.pw.ts',
  workers: 1,
  timeout: 100000,
  use: {
    baseURL: process.env.SITE_URL || 'http://127.0.0.1:4362/after-midnight/',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    screenshot: 'only-on-failure',
  },
  webServer: process.env.SITE_URL
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port 4362',
        url: 'http://127.0.0.1:4362/after-midnight/',
      },
})
