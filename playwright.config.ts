import { pathToFileURL } from 'node:url';
import { defineConfig } from '@playwright/test';

// 같은 빌드를 PC판(file://)과 웹판(프로젝트 하위 경로)으로 각각 검사한다.
// PW_CHANNEL=msedge는 설치된 Edge를, PW_EXECUTABLE은 지정한 Chromium을 쓴다.
const channel = process.env.PW_CHANNEL ?? 'chromium';
const executablePath = process.env.PW_EXECUTABLE;
// 리눅스에서 UTF-8 로캘이 아니면 Chromium이 한글 다운로드 이름을 버린다.
const env = { ...process.env, LC_ALL: 'C.UTF-8' } as Record<string, string>;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  outputDir: `test-results/${channel}`,
  use: { ...(executablePath ? {} : { channel }), launchOptions: { env, executablePath }, locale: 'ko-KR', viewport: { width: 1280, height: 800 } },
  webServer: { command: 'node tests/e2e/server.ts', url: 'http://localhost:4179/markflow/', reuseExistingServer: true },
  projects: [
    { name: 'pc', use: { baseURL: pathToFileURL('dist/index.html').href } },
    { name: 'web', use: { baseURL: 'http://localhost:4179/markflow/' } },
  ],
});
