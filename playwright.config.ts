import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  workers: 2,
  use: {
    baseURL: process.env.PERCH_URL || 'http://localhost:4173/',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: process.env.PERCH_URL
    ? undefined
    : {
        command: 'npm run preview -- --port 4173 --strictPort --bypass-lock',
        url: 'http://localhost:4173/',
        reuseExistingServer: false,
      },
})
