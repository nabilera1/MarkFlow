import { defineConfig } from '@playwright/test';

// 설치를 마친 Windows 프로그램을 실제로 실행해 검사한다. Windows에서만 돈다.
export default defineConfig({
  testDir: 'tests/desktop',
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  outputDir: 'test-results/desktop',
  timeout: 60_000,
});
