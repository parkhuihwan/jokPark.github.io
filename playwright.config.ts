import { defineConfig } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

process.env.JOKGU_E2E_DATA_FILE ||= join(tmpdir(), `jokgu-browser-${randomUUID()}.json`);
process.env.DATA_FILE = process.env.JOKGU_E2E_DATA_FILE;
// Never use the real database during browser tests.
process.env.DATABASE_URL = '';
process.env.VERCEL = '';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5173',
    channel: 'msedge',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npx concurrently -k "tsx server/dev.ts" "vite --host 127.0.0.1 --strictPort"',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
