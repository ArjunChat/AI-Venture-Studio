import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// Uses a preinstalled Chromium when there is one; otherwise run `npx playwright install chromium` once.
const local = '/opt/pw-browsers/chromium', port = 4173;
export default defineConfig({
  testDir: 'tests/e2e', timeout: 240_000, expect: { timeout: 45_000 }, workers: 2, fullyParallel: true, reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`, viewport: { width: 960, height: 540 }, trace: 'off', actionTimeout: 45_000,
    launchOptions: { ...(existsSync(local) ? { executablePath: local } : {}), args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: `npm run build && npx vite preview --host 127.0.0.1 --port ${port} --strictPort`, port, timeout: 120_000, reuseExistingServer: true },
});
