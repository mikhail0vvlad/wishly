import { defineConfig, devices } from '@playwright/test'
import { backend } from './tests/e2e/backend'

const localUrl = 'http://127.0.0.1:4173/'

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: localUrl,
    locale: 'ru-RU',
    colorScheme: 'light',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: localUrl,
    env: { VITE_SUPABASE_URL: backend, VITE_SUPABASE_PUBLISHABLE_KEY: 'test-public-key' },
  },
})
