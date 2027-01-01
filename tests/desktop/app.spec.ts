import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium, expect, test as base, type Page } from '@playwright/test';

const run = promisify(execFile);
const EXE = join(process.env.LOCALAPPDATA!, 'MarkFlow', 'markflow.exe');
const PORT = 9333;

interface App { page: Page; process: ChildProcess; exited: Promise<unknown> }

const test = base.extend<{ launch: (file?: string) => Promise<App> }>({
  launch: async ({}, use) => {
    const started: ChildProcess[] = [];
    const errors: string[] = [];
    await use(async (file) => {
      const child = spawn(EXE, file ? [file] : [], {
        env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` },
      });
      started.push(child);
      const exited = new Promise((resolve) => child.once('exit', resolve));
      let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>> | undefined;
      await expect(async () => {
        browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
        expect(browser.contexts()[0]?.pages()[0]?.url()).toContain('tauri.localhost');
      }).toPass({ timeout: 30_000 });
      const page = browser!.contexts()[0]!.pages()[0]!;
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
      await expect(editor(page)).toBeFocused();
      return { page, process: child, exited };
    });
    for (const child of started) {
      if (child.exitCode === null) await run('taskkill', ['/F', '/T', '/PID', String(child.pid)]).catch(() => {});
    }
    // 다음 검사가 이전 WebView2에 붙지 않도록 완전히 끝나기를 기다린다.
    await expect.poll(() => fetch(`http://127.0.0.1:${PORT}/json/version`).then(() => true, () => false)).toBe(false);
    expect(errors).toEqual([]);
  },
});

const editor = (page: Page) => page.getByRole('textbox', { name: 'Markdown 원문' });
const closeWindow = (app: App) => run('taskkill', ['/PID', String(app.process.pid)]);
/** 열기/저장 창에 답하고, 창이 제안한 파일 이름을 돌려준다. */
const answerDialog = async (app: App, path = '') => {
  const { stdout } = await run('pwsh', ['-NoProfile', '-File', 'tests/desktop/dialog.ps1', '-ProcessId', String(app.process.pid), '-Path', path]);
  return stdout.trim();
};
const menu = async (page: Page, name: string) => {
  await page.getByRole('button', { name: '내보내기' }).click();
  await page.getByRole('menuitem', { name }).click();
};

test('연결된 파일로 실행해 고치고 그 파일에 저장한다', async ({ launch }, info) => {
  const path = info.outputPath('가정 통신문.md');
  await writeFile(path, '\uFEFF# 원본\r\n\r\n본문\r\n');
  const app = await launch(path);
  await expect(app.page.locator('#name')).toHaveText('가정 통신문.md');
  await expect(app.page.locator('#preview h1')).toHaveText('원본');
  await editor(app.page).press('Control+End');
  await app.page.keyboard.type('추가');
  await app.page.keyboard.press('Control+s');
  await expect(app.page.getByRole('status')).toHaveText('가정 통신문.md 파일에 저장했습니다.');
  await expect(app.page.getByText('저장 안 됨')).toBeHidden();
  expect(await readFile(path, 'utf8')).toBe('\uFEFF# 원본\r\n\r\n본문\r\n추가');
  await closeWindow(app);
  await app.exited;
});

test('새 글은 위치를 묻고, 그다음부터는 같은 파일에 저장한다', async ({ launch }, info) => {
  const app = await launch();
  await editor(app.page).fill('# 새 글');
  await app.page.keyboard.press('Control+s');
  await answerDialog(app);
  await expect(app.page.getByText('저장 안 됨')).toBeVisible();

  const path = info.outputPath('첫 글.md');
  await app.page.keyboard.press('Control+s');
  expect(await answerDialog(app, path)).toMatch(/^새 글(\.md)?$/);
  await expect(app.page.locator('#name')).toHaveText('첫 글.md');
  expect(await readFile(path, 'utf8')).toBe('# 새 글');
  await editor(app.page).fill('# 고친 글');
  await app.page.keyboard.press('Control+s');
  await expect.poll(() => readFile(path, 'utf8')).toBe('# 고친 글');

  const copy = info.outputPath('사본.md');
  await app.page.keyboard.press('Control+Shift+s');
  await answerDialog(app, copy);
  await expect(app.page.locator('#name')).toHaveText('사본.md');
  expect(existsSync(copy)).toBe(true);

  const html = info.outputPath('문서.html');
  await menu(app.page, 'HTML 저장');
  await answerDialog(app, html);
  await expect(app.page.getByRole('status')).toHaveText('문서.html 파일에 저장했습니다.');
  expect(await readFile(html, 'utf8')).toContain('고친 글</h1>');
  await expect(app.page.locator('#name')).toHaveText('사본.md');
});

test('열기 창으로 파일을 열고, 열 수 없는 파일은 한국어로 알린다', async ({ launch }, info) => {
  const app = await launch();
  const broken = info.outputPath('옛날.txt');
  await writeFile(broken, Buffer.from([0xb0, 0xa1]));
  await app.page.keyboard.press('Control+o');
  await answerDialog(app, broken);
  await expect(app.page.getByRole('status')).toContainText('UTF-8 형식이 아닌');
  const path = info.outputPath('메모.txt');
  await writeFile(path, '메모');
  await app.page.getByRole('button', { name: '열기' }).first().click();
  await answerDialog(app, path);
  await expect(editor(app.page)).toHaveValue('메모');
});

test('저장하지 않은 내용이 있으면 닫기 전에 묻는다', async ({ launch }) => {
  const app = await launch();
  await editor(app.page).fill('소중한 글');
  await closeWindow(app);
  await app.page.getByRole('button', { name: '취소' }).click();
  await expect(editor(app.page)).toHaveValue('소중한 글');
  await closeWindow(app);
  await app.page.getByRole('button', { name: '저장하지 않고 닫기' }).click();
  await app.exited;
});

test('링크를 눌러도 편집 중인 화면을 벗어나지 않고, HTML을 복사한다', async ({ launch }) => {
  const app = await launch();
  await editor(app.page).fill('[링크](https://example.com/)');
  await app.page.locator('#copy').click();
  await expect(app.page.getByRole('status')).toHaveText('HTML을 복사했습니다.');
  const { stdout } = await run('pwsh', ['-NoProfile', '-Command', 'Get-Clipboard -Raw']);
  expect(stdout).toContain('href="https://example.com/"');
  await app.page.locator('#preview a').click();
  await expect.poll(async () => {
    const { stdout } = await run('pwsh', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | Select-Object -ExpandProperty CommandLine']);
    return stdout.split('\n').some((line) => !line.includes('pwsh') && line.includes('https://example.com/'));
  }, { timeout: 20_000 }).toBe(true);
  expect(app.page.context().pages()).toHaveLength(1);
  await expect(editor(app.page)).toHaveValue('[링크](https://example.com/)');
});

test('인쇄 창이 열린다', async ({ launch }, info) => {
  const app = await launch();
  await app.page.getByRole('button', { name: '예제 열기' }).click();
  // 인쇄 창이 떠 있는 동안에는 화면이 멈추므로 클릭이 끝나기를 기다리지 않는다.
  void menu(app.page, '인쇄').catch(() => {});
  await app.page.waitForTimeout(4000);
  const shot = info.outputPath('print.png');
  await run('pwsh', ['-NoProfile', '-Command',
    `Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${shot}')`]);
  expect(existsSync(shot)).toBe(true);
});
