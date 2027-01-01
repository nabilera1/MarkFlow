import './document.css';
import './app.css';
import { desktop } from './desktop.ts';
import documentCss from './document.css?inline';
import { buildHtmlDocument } from './export.ts';
import { encodeMarkdown, openedFile, readMarkdownFile, safeFileName, stripExtension, type OpenedFile } from './files.ts';
import { renderMarkdown, type Rendered } from './markdown.ts';
import sample from './sample.md?raw';

type Mode = 'edit' | 'split' | 'preview';

function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`#${id} 요소가 없습니다.`);
  return element as T;
}

const editor = $<HTMLTextAreaElement>('editor');
const preview = $('preview');
const previewPane = $('preview-pane');
const workspace = $('workspace');
const nameLabel = $('name');
const dirtyLabel = $('dirty');
const fileInput = $<HTMLInputElement>('file');
const copyButton = $<HTMLButtonElement>('copy');
const exportButton = $<HTMLButtonElement>('export');
const exportMenu = $('export-menu');
const exampleButton = $('example');
const toast = $('toast');
const confirmDialog = $<HTMLDialogElement>('confirm');
const themeSelect = $<HTMLSelectElement>('theme');
const dropHint = $('drop-hint');

let source: OpenedFile | null = null;
let savedText = '';
let rendered: Rendered = { html: '', heading: '', hasImages: false };
let renderedText = '';

// ── 문서 상태 ──────────────────────────────────────────────

const isDirty = () => editor.value !== savedText;
const hasUnsavedWork = () => isDirty() && editor.value !== '';

const documentName = () =>
  source ? stripExtension(source.name) : rendered.heading || '제목 없는 문서';

function refreshChrome(): void {
  const text = editor.value;
  const empty = text.trim() === '';
  desktop?.setDirty(hasUnsavedWork());
  nameLabel.textContent = source?.name ?? documentName();
  nameLabel.title = nameLabel.textContent;
  document.title = `${documentName()} - MarkFlow`;
  dirtyLabel.hidden = !isDirty();
  exampleButton.hidden = text !== '';
  copyButton.disabled = exportButton.disabled = empty;
  previewPane.classList.toggle('has-content', !empty);
  $('image-notice').hidden = !rendered.hasImages;
  $('count').textContent = empty ? '' : `${Array.from(text).length.toLocaleString('ko-KR')}자`;
}

// ── 미리보기 ───────────────────────────────────────────────

let timer: number | undefined;
let lastRenderMs = 0;

function render(): void {
  clearTimeout(timer);
  timer = undefined;
  const text = editor.value;
  if (text !== renderedText) {
    const started = performance.now();
    rendered = renderMarkdown(text);
    preview.innerHTML = rendered.html;
    renderedText = text;
    lastRenderMs = performance.now() - started;
  }
  refreshChrome();
}

editor.addEventListener('input', () => {
  desktop?.setDirty(hasUnsavedWork());
  // 짧은 문서는 거의 즉시, 긴 문서는 입력이 밀리지 않을 만큼 간격을 둔다.
  clearTimeout(timer);
  timer = window.setTimeout(render, Math.min(400, Math.max(16, lastRenderMs * 2)));
});

preview.addEventListener('click', (event) => {
  const link = (event.target as Element).closest('a');
  const hash = link?.getAttribute('href');
  if (!hash?.startsWith('#')) return;
  event.preventDefault();
  document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
});

// 분할 화면에서 사용자가 움직인 쪽을 따라 반대쪽을 스크롤한다.
let scrollLeader: HTMLElement = editor;
for (const pane of [editor, previewPane]) {
  for (const type of ['pointerenter', 'pointerdown', 'wheel', 'focusin', 'keydown', 'touchstart']) {
    pane.addEventListener(type, () => (scrollLeader = pane), { passive: true });
  }
  pane.addEventListener('scroll', () => {
    if (workspace.dataset.mode !== 'split' || scrollLeader !== pane) return;
    const other = pane === editor ? previewPane : editor;
    const range = pane.scrollHeight - pane.clientHeight;
    if (range > 0) other.scrollTop = (pane.scrollTop / range) * (other.scrollHeight - other.clientHeight);
  }, { passive: true });
}

// ── 보기 방식 ──────────────────────────────────────────────

const narrow = matchMedia('(max-width: 767px)');
const scrollPositions = { editor: 0, preview: 0 };
let chosenMode: Mode = 'split';

function applyMode(): void {
  const mode: Mode = narrow.matches && chosenMode === 'split' ? 'edit' : chosenMode;
  const previous = workspace.dataset.mode as Mode;
  if (previous !== 'preview') scrollPositions.editor = editor.scrollTop;
  if (previous !== 'edit') scrollPositions.preview = previewPane.scrollTop;
  workspace.dataset.mode = mode;
  // 한 프레임 동안 스크롤 동기화가 복원한 위치를 덮어쓰지 않게 한다.
  const leader = scrollLeader;
  scrollLeader = workspace;
  if (mode !== 'preview') editor.scrollTop = scrollPositions.editor;
  if (mode !== 'edit') previewPane.scrollTop = scrollPositions.preview;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (scrollLeader === workspace) scrollLeader = leader;
  }));
  for (const input of document.querySelectorAll<HTMLInputElement>('input[name="mode"]')) {
    input.checked = input.value === mode;
  }
}

$('modes').addEventListener('change', (event) => {
  chosenMode = (event.target as HTMLInputElement).value as Mode;
  applyMode();
});
narrow.addEventListener('change', applyMode);

// ── 알림과 확인 ────────────────────────────────────────────

let toastTimer: number | undefined;
function notify(message: string, duration = 2400): void {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), duration);
}
const notifyError = (message: string) => notify(message, 7000);

function confirmDiscard(action = '열기'): Promise<boolean> {
  if (!hasUnsavedWork()) return Promise.resolve(true);
  if (confirmDialog.open) return Promise.resolve(false);
  $('confirm-ok').textContent = `저장하지 않고 ${action}`;
  confirmDialog.returnValue = 'cancel';
  confirmDialog.showModal();
  return new Promise((resolve) => {
    confirmDialog.addEventListener('close', () => resolve(confirmDialog.returnValue === 'ok'), { once: true });
  });
}

window.addEventListener('beforeunload', (event) => {
  if (hasUnsavedWork()) event.preventDefault();
});
desktop?.onClose(async () => {
  if (await confirmDiscard('닫기')) desktop?.close();
});

// ── 열기 ───────────────────────────────────────────────────

function load(text: string, opened: OpenedFile | null): void {
  source = opened;
  editor.value = text;
  savedText = editor.value;
  editor.setSelectionRange(0, 0);
  render();
  scrollPositions.editor = scrollPositions.preview = 0;
  editor.scrollTop = previewPane.scrollTop = 0;
}

async function open(reading: Promise<OpenedFile | null>): Promise<void> {
  try {
    const opened = await reading;
    if (opened && (await confirmDiscard())) load(opened.text, opened);
  } catch (error) {
    notifyError(error instanceof Error ? error.message : '파일을 열지 못했습니다.');
  }
}

const pickFile = () => (desktop ? void open(desktop.openFile()) : fileInput.click());

$('open').addEventListener('click', pickFile);
fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  fileInput.value = '';
  if (file) void open(readMarkdownFile(file));
});
exampleButton.addEventListener('click', async () => {
  if (!(await confirmDiscard())) return;
  load(sample, null);
  editor.focus({ preventScroll: true });
});

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
window.addEventListener('dragover', (event) => {
  if (!hasFiles(event)) return;
  event.preventDefault();
  dropHint.hidden = false;
});
window.addEventListener('dragleave', (event) => {
  if (!event.relatedTarget) dropHint.hidden = true;
});
window.addEventListener('drop', (event) => {
  dropHint.hidden = true;
  if (!hasFiles(event)) return;
  event.preventDefault();
  const files = event.dataTransfer?.files;
  if (!files?.length) return;
  if (files.length > 1) return notifyError('파일은 한 번에 하나만 열 수 있습니다.');
  void open(readMarkdownFile(files[0]!));
});

// ── 내보내기 ───────────────────────────────────────────────

function download(fileName: string, type: string, content: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function copyHtml(): Promise<void> {
  render();
  try {
    await navigator.clipboard.writeText(rendered.html);
    notify('HTML을 복사했습니다.');
  } catch {
    notifyError('복사하지 못했습니다. 브라우저의 클립보드 권한을 확인하거나 HTML 저장을 이용해 주세요.');
  }
}

async function saveMarkdown(saveAs = false): Promise<void> {
  render();
  const text = editor.value;
  const extension = source?.name.match(/\.[^.]+$/)?.[0] ?? '.md';
  const fileName = safeFileName(documentName()) + extension;
  const content = encodeMarkdown(text, source);
  if (desktop) {
    try {
      const saved = await desktop.save(fileName, content, saveAs ? undefined : source?.id);
      if (!saved) return;
      source = { ...openedFile(saved.name, content), id: saved.id };
      notify(`${saved.name} 파일에 저장했습니다.`);
    } catch (error) {
      return notifyError((error as Error).message);
    }
  } else {
    download(fileName, 'text/markdown', content);
    notify(`${fileName} 파일로 저장합니다.`);
  }
  savedText = text;
  refreshChrome();
}

async function saveHtml(): Promise<void> {
  render();
  const fileName = `${safeFileName(documentName())}.html`;
  const title = rendered.heading || documentName();
  const content = buildHtmlDocument(title, rendered.html, documentCss);
  if (desktop) {
    try {
      const saved = await desktop.save(fileName, content);
      if (saved) notify(`${saved.name} 파일에 저장했습니다.`);
    } catch (error) {
      notifyError((error as Error).message);
    }
    return;
  }
  download(fileName, 'text/html', content);
  notify(`${fileName} 파일로 저장합니다.`);
}

// Ctrl+P와 브라우저 메뉴의 인쇄도 여기를 거친다. 문서 제목이 PDF의 기본 파일 이름이 된다.
window.addEventListener('beforeprint', () => {
  render();
  document.title = safeFileName(documentName());
});
window.addEventListener('afterprint', refreshChrome);

const actions: Record<string, () => void> = {
  print: () => window.print(),
  html: () => void saveHtml(),
  markdown: () => void saveMarkdown(),
  'save-as': () => void saveMarkdown(true),
  copy: () => void copyHtml(),
};

copyButton.addEventListener('click', () => void copyHtml());

const menuItems = () =>
  [...exportMenu.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].filter((item) => item.offsetParent);

function toggleMenu(open: boolean, returnFocus = false): void {
  exportMenu.hidden = !open;
  exportButton.setAttribute('aria-expanded', String(open));
  if (open) menuItems()[0]?.focus();
  else if (returnFocus) exportButton.focus();
}

exportButton.addEventListener('click', () => toggleMenu(exportMenu.hidden === true));
exportMenu.addEventListener('click', (event) => {
  const action = (event.target as Element).closest<HTMLElement>('[data-action]')?.dataset.action;
  if (!action) return;
  toggleMenu(false, true);
  actions[action]?.();
});
exportMenu.addEventListener('keydown', (event) => {
  const items = menuItems();
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  const target = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: -1 }[event.key];
  if (target !== undefined) {
    event.preventDefault();
    items.at(target % items.length)?.focus();
  } else if (event.key === 'Escape') {
    toggleMenu(false, true);
  } else if (event.key === 'Tab') {
    toggleMenu(false);
  }
});
document.addEventListener('pointerdown', (event) => {
  if (!exportMenu.hidden && !(event.target as Element).closest('.menu-anchor')) toggleMenu(false);
});

document.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || confirmDialog.open) return;
  const key = event.key.toLowerCase();
  if (event.shiftKey && !(desktop && key === 's')) return;
  if (key === 's') {
    event.preventDefault();
    if (!event.repeat && editor.value.trim()) void saveMarkdown(event.shiftKey);
  } else if (key === 'o') {
    event.preventDefault();
    if (!event.repeat) pickFile();
  }
});

// ── 화면 모드 ──────────────────────────────────────────────

const THEME_KEY = 'markflow-theme';

function applyTheme(theme: string): void {
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
}

// 저장소를 막아 둔 브라우저에서도 동작해야 한다. 문서 내용은 저장하지 않는다.
try {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light' || saved === 'dark') themeSelect.value = saved;
} catch { /* 시스템 설정을 따른다 */ }
applyTheme(themeSelect.value);
themeSelect.addEventListener('change', () => {
  applyTheme(themeSelect.value);
  try {
    localStorage.setItem(THEME_KEY, themeSelect.value);
  } catch { /* 이번 실행에만 적용한다 */ }
});

applyMode();
render();
editor.focus({ preventScroll: true });

if (desktop) {
  $('save-as').hidden = false;
  void open(desktop.startupFile());
}
