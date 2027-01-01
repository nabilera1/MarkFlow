import { readFile } from 'node:fs/promises';
import { expect, test as base, type Page } from '@playwright/test';

const SAMPLE = `# 가정 통신문 🌸

- [x] 확인
- [ ] 회신

| 항목 | 값 |
| --- | --- |
| 긴주소 | ${'https-example-'.repeat(20)} |

![사진](https://example.com/photo.png)

<img src="https://example.com/x.png" onerror="alert(1)">

\`\`\`
${'긴 코드 행 '.repeat(60)}
\`\`\`
`;

// 모든 검사에서 문서 자체 말고는 아무것도 요청하지 않고, 오류도 없어야 한다.
const test = base.extend<{ app: Page }>({
  app: async ({ page, baseURL }, use) => {
    const requests: string[] = [];
    const errors: string[] = [];
    page.on('request', (r) => { if (!/^(?:data|blob):/.test(r.url())) requests.push(r.url()); });
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(baseURL!);
    await use(page);
    expect(requests).toEqual([baseURL]);
    expect(errors).toEqual([]);
  },
});

const editor = (page: Page) => page.getByRole('textbox', { name: 'Markdown 원문' });
const preview = (page: Page) => page.locator('#preview');
const file = (name: string, text: string | Buffer) => ({ name, mimeType: 'text/plain', buffer: Buffer.from(text as string) });

async function save(page: Page, item: string) {
  await page.getByRole('button', { name: '내보내기' }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: item }).click()]);
  return { name: download.suggestedFilename(), path: await download.path() };
}

test('빈 화면에서 시작해 입력하면 바로 미리보기가 바뀐다', async ({ app }) => {
  await expect(editor(app)).toBeFocused();
  await expect(app.getByRole('button', { name: '내보내기' })).toBeDisabled();
  await app.keyboard.type('# 안녕');
  await expect(preview(app).locator('h1')).toHaveText('안녕');
  await expect(app.getByText('저장 안 됨')).toBeVisible();
  await expect(app.getByRole('button', { name: '예제 열기' })).toBeHidden();
  await editor(app).fill('');
  await expect(preview(app)).toBeEmpty();
  await expect(app.getByRole('button', { name: '예제 열기' })).toBeVisible();
});

test('한글 조합 중에도 입력이 끊기지 않는다', async ({ app }) => {
  const cdp = await app.context().newCDPSession(app);
  for (const text of ['ㅎ', '하', '한']) {
    await cdp.send('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 });
    await expect(preview(app)).toHaveText(text);
  }
  await cdp.send('Input.insertText', { text: '한' });
  await cdp.send('Input.imeSetComposition', { text: '글', selectionStart: 1, selectionEnd: 1 });
  await cdp.send('Input.insertText', { text: '글' });
  await expect(editor(app)).toHaveValue('한글');
  await expect(preview(app)).toHaveText('한글');
});

test('파일을 열고, 고치고, 원문 그대로 저장한다', async ({ app }) => {
  const original = '\uFEFF# 원본\r\n\r\n본문\r\n';
  await app.locator('#file').setInputFiles(file('계획서.md', original));
  await expect(app.locator('#name')).toHaveText('계획서.md');
  await expect(app.getByText('저장 안 됨')).toBeHidden();
  const untouched = await save(app, 'Markdown 저장');
  expect(untouched.name).toBe('계획서.md');
  expect(await readFile(untouched.path, 'utf8')).toBe(original);

  await editor(app).press('Control+End');
  await app.keyboard.type('추가');
  await expect(app.getByText('저장 안 됨')).toBeVisible();
  const [download] = await Promise.all([app.waitForEvent('download'), app.keyboard.press('Control+s')]);
  expect(await readFile(await download.path(), 'utf8')).toBe(`${original}추가`);
  await expect(app.getByText('저장 안 됨')).toBeHidden();
});

test('저장하지 않은 내용은 확인한 뒤에만 바꾼다', async ({ app }) => {
  await editor(app).fill('소중한 글');
  await app.locator('#file').setInputFiles(file('새 글.txt', '새 글'));
  await app.getByRole('button', { name: '취소' }).click();
  await expect(editor(app)).toHaveValue('소중한 글');
  await app.locator('#file').setInputFiles(file('새 글.txt', '새 글'));
  await app.keyboard.press('Escape');
  await expect(editor(app)).toHaveValue('소중한 글');
  await app.locator('#file').setInputFiles(file('새 글.txt', '새 글'));
  await app.getByRole('button', { name: '저장하지 않고 열기' }).click();
  await expect(editor(app)).toHaveValue('새 글');
});

test('끌어 놓기로 열고, 열 수 없는 파일은 한국어로 알린다', async ({ app }) => {
  const drop = (files: [string, number[]][]) =>
    app.evaluate((list) => {
      const dataTransfer = new DataTransfer();
      for (const [name, data] of list) dataTransfer.items.add(new File([new Uint8Array(data)], name));
      window.dispatchEvent(new DragEvent('dragover', { dataTransfer, cancelable: true }));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true }));
    }, files);
  const status = app.getByRole('status');
  await drop([['그림.png', [1]]]);
  await expect(status).toContainText('.md, .markdown, .txt 파일만');
  await drop([['a.md', [65]], ['b.md', [66]]]);
  await expect(status).toContainText('하나만');
  await drop([['옛날.txt', [0xb0, 0xa1]]]);
  await expect(status).toContainText('UTF-8 형식이 아닌');
  await drop([['a.md', [65]]]);
  await expect(editor(app)).toHaveValue('A');
  await expect(app.locator('#drop-hint')).toBeHidden();
});

test('정제된 HTML을 복사하고, 저장한 HTML을 다시 연다', async ({ app, context, baseURL }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], baseURL!.startsWith('http') ? { origin: new URL(baseURL!).origin } : undefined);
  await editor(app).fill(SAMPLE);
  await expect(app.getByText('이미지는 불러오지 않고')).toBeVisible();
  await app.locator('#copy').click();
  await expect(app.getByRole('status')).toHaveText('HTML을 복사했습니다.');
  const copied = await app.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('<h1 id="md-가정-통신문-">가정 통신문 🌸</h1>');
  expect(copied).not.toContain('<img');

  const saved = await save(app, 'HTML 저장');
  expect(saved.name).toBe('가정 통신문 🌸.html');
  const reopened = await context.newPage();
  const requests: string[] = [];
  reopened.on('request', (r) => requests.push(r.url()));
  await reopened.setContent(await readFile(saved.path, 'utf8'));
  await expect(reopened).toHaveTitle('가정 통신문 🌸');
  await expect(reopened.getByRole('checkbox')).toHaveCount(2);
  await expect(reopened.locator('table')).toBeVisible();
  expect(requests).toEqual([]);
});

test('편집 전용과 다크 모드에서도 흰 바탕에 문서만 인쇄한다', async ({ app }) => {
  await app.getByLabel('화면').selectOption('dark');
  await editor(app).fill(SAMPLE);
  await app.getByRole('radio', { name: '편집' }).check({ force: true });
  await expect(preview(app)).toBeHidden();
  await app.evaluate(() => {
    window.print = () => {
      window.dispatchEvent(new Event('beforeprint'));
      document.documentElement.dataset.printTitle = document.title;
      window.dispatchEvent(new Event('afterprint'));
    };
  });
  await app.getByRole('button', { name: '내보내기' }).click();
  await app.getByRole('menuitem', { name: '인쇄' }).click();
  await expect(app.locator('html')).toHaveAttribute('data-print-title', '가정 통신문 🌸');

  await app.setViewportSize({ width: 658, height: 980 });
  await app.emulateMedia({ media: 'print' });
  await expect(preview(app)).toBeVisible();
  for (const hidden of ['.toolbar', '.editor-pane', '.statusbar']) await expect(app.locator(hidden)).toBeHidden();
  const look = await app.evaluate(() => ({
    color: getComputedStyle(document.querySelector('#preview')!).color,
    background: getComputedStyle(document.body).backgroundColor,
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  expect(look).toEqual({ color: 'rgb(29, 29, 31)', background: 'rgb(255, 255, 255)', overflow: 0 });
});

test('보기 방식을 바꿔도 글, 선택 영역, 스크롤을 지킨다', async ({ app }) => {
  await editor(app).fill(Array.from({ length: 300 }, (_, i) => `${i}번째 문단\n\n`).join(''));
  await expect(preview(app).locator('p')).toHaveCount(300);
  const state = () => editor(app).evaluate((e: HTMLTextAreaElement) => [e.selectionStart, e.selectionEnd, e.scrollTop]);
  await editor(app).evaluate((e: HTMLTextAreaElement) => { e.setSelectionRange(100, 120); e.scrollTop = 2000; });
  await expect.poll(() => app.locator('#preview-pane').evaluate((e) => e.scrollTop)).toBeGreaterThan(0);
  const before = await state();
  await app.getByRole('radio', { name: '미리보기' }).check({ force: true });
  await expect(editor(app)).toBeHidden();
  await app.getByRole('radio', { name: '분할' }).check({ force: true });
  await expect(editor(app)).toBeVisible();
  await app.waitForTimeout(100);
  expect(await state()).toEqual(before);
});

test('내보내기 메뉴를 키보드로 쓴다', async ({ app }) => {
  await editor(app).fill('글');
  await expect(app.getByRole('button', { name: '내보내기' })).toBeEnabled();
  await app.getByRole('button', { name: '내보내기' }).focus();
  await app.keyboard.press('Enter');
  await expect(app.getByRole('menuitem', { name: '인쇄' })).toBeFocused();
  await app.keyboard.press('ArrowUp');
  await expect(app.getByRole('menuitem', { name: 'Markdown 저장' })).toBeFocused();
  await app.keyboard.press('ArrowDown');
  await expect(app.getByRole('menuitem', { name: '인쇄' })).toBeFocused();
  await app.keyboard.press('Escape');
  await expect(app.getByRole('menu')).toBeHidden();
  await expect(app.getByRole('button', { name: '내보내기' })).toBeFocused();
});

test('좁은 화면에서 넘치지 않고 편집과 미리보기를 전환한다', async ({ app }) => {
  await app.setViewportSize({ width: 360, height: 740 });
  await app.getByRole('button', { name: '예제 열기' }).click();
  await expect(app.locator('#modes label:visible')).toHaveCount(2);
  await expect(preview(app)).toBeHidden();
  await app.getByRole('radio', { name: '미리보기' }).check({ force: true });
  await expect(preview(app).locator('h1')).toBeVisible();
  await expect(editor(app)).toBeHidden();
  expect(await app.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});

test('화면 모드 선택을 기억하고 문서 내용은 저장하지 않는다', async ({ app, context, baseURL }) => {
  await app.getByLabel('화면').selectOption('dark');
  await editor(app).fill('비밀 글');
  await expect(app.locator('html')).toHaveCSS('color-scheme', 'dark');
  expect(await app.evaluate(() => JSON.stringify({ ...localStorage }))).toBe('{"markflow-theme":"dark"}');
  const again = await context.newPage();
  await again.goto(baseURL!);
  await expect(again.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(editor(again)).toHaveValue('');
});
