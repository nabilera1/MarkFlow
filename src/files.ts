export interface OpenedFile {
  name: string;
  /** 편집기에 넣는 글. 줄바꿈은 LF로 통일된다. */
  text: string;
  /** 디코딩한 원본. 편집하지 않았으면 이대로 저장한다. */
  original: string;
  eol: '\n' | '\r\n';
  /** Windows 설치판에서 덮어쓸 파일의 번호. */
  id?: number;
}

export const OPEN_ERRORS = {
  type: '.md, .markdown, .txt 파일만 열 수 있습니다.',
  size: '10MB보다 큰 파일은 열 수 없습니다.',
  read: '파일을 읽지 못했습니다. 파일이 이동되었거나 접근 권한이 없는지 확인해 주세요.',
  encoding: 'UTF-8 형식이 아닌 파일입니다. 메모장에서 인코딩을 UTF-8로 바꿔 저장한 뒤 다시 열어 주세요.',
};

const MAX_BYTES = 10 * 1024 * 1024;

export const normalizeEol = (text: string) => text.replace(/\r\n?/g, '\n');

/** 실패하면 사용자에게 그대로 보여 줄 한국어 메시지를 담은 Error를 던진다. */
export async function readMarkdownFile(file: File): Promise<OpenedFile> {
  if (!/\.(?:md|markdown|txt)$/i.test(file.name)) {
    throw new Error(OPEN_ERRORS.type);
  }
  if (file.size > MAX_BYTES) throw new Error(OPEN_ERRORS.size);
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch {
    throw new Error(OPEN_ERRORS.read);
  }
  return decodeMarkdown(file.name, bytes);
}

export function decodeMarkdown(name: string, bytes: ArrayBuffer | Uint8Array): OpenedFile {
  let original: string;
  try {
    original = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error(OPEN_ERRORS.encoding);
  }
  return openedFile(name, original);
}

export function openedFile(name: string, original: string): OpenedFile {
  return {
    name,
    original,
    text: normalizeEol(original.replace(/^\uFEFF/, '')),
    eol: original.includes('\r\n') ? '\r\n' : '\n',
  };
}

/** 저장할 Markdown. 고치지 않은 파일은 BOM과 줄바꿈까지 원본과 같다. */
export function encodeMarkdown(text: string, source: OpenedFile | null): string {
  if (!source) return text;
  if (text === source.text) return source.original;
  const bom = source.original.startsWith('\uFEFF') ? '\uFEFF' : '';
  return bom + (source.eol === '\n' ? text : text.replaceAll('\n', source.eol));
}

/** Windows에서도 쓸 수 있는 파일 이름(확장자 제외)으로 바꾼다. */
export function safeFileName(name: string): string {
  const cleaned = Array.from(
    name
      .normalize('NFC')
      .replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]/gu, ' ')
      .replace(/\s+/g, ' '),
  )
    .slice(0, 80)
    .join('')
    .replace(/^[\s.]+|[\s.]+$/g, '');
  if (!cleaned) return '제목 없는 문서';
  return /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(cleaned) ? `_${cleaned}` : cleaned;
}

export const stripExtension = (name: string) => name.replace(/\.(?:md|markdown|txt)$/i, '');
