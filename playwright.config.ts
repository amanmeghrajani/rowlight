import { defineConfig } from '@playwright/test'
const node = 'http://127.0.0.1:4416/'
const pages = 'http://127.0.0.1:4516/rowlight/'
const deployed = process.env.DEMO_URL
const size = { width: 1440, height: 960 }
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 60000,
  use: {
    channel: process.env.CHANNEL,
    viewport: size,
    video: process.env.RECORD ? { mode: 'on', size } : 'off',
  },
  projects: deployed
    ? [{ name: 'pages', use: { baseURL: deployed } }]
    : [
        { name: 'node', use: { baseURL: node } },
        { name: 'pages', use: { baseURL: pages } },
      ],
  webServer: deployed
    ? undefined
    : [
        {
          command: 'npm start',
          env: { PORT: '4416', ROWLIGHT_DB: ':memory:' },
          url: node,
          gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
        },
        {
          command:
            'npx vite preview --host 127.0.0.1 --strictPort --port 4516 --outDir dist/pages --base /rowlight/',
          url: pages,
          gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
        },
      ],
})
