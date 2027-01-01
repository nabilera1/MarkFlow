import { describe, expect, it } from 'vitest';
import { buildHtmlDocument } from '../../src/export.ts';
import { decodeMarkdown, encodeMarkdown, readMarkdownFile, safeFileName, stripExtension } from '../../src/files.ts';

const bytes = (text: string) => new TextEncoder().encode(text);

describe('파일 열기와 저장', () => {
  it('고치지 않은 파일은 BOM과 섞인 줄바꿈까지 그대로 저장한다', () => {
    const original = '\uFEFF# 가\r\n나\n다\r\n';
    const opened = decodeMarkdown('a.md', bytes(original));
    expect(opened.text).toBe('# 가\n나\n다\n');
    expect(encodeMarkdown(opened.text, opened)).toBe(original);
  });

  it('고친 파일은 원본의 줄바꿈 방식을 따른다', () => {
    const opened = decodeMarkdown('a.md', bytes('가\r\n나'));
    expect(encodeMarkdown('가\n나\n다', opened)).toBe('가\r\n나\r\n다');
    expect(encodeMarkdown('가\n나', null)).toBe('가\n나');
  });

  it('UTF-8이 아니거나 지원하지 않는 파일을 한국어로 알린다', async () => {
    expect(() => decodeMarkdown('a.txt', new Uint8Array([0xb0, 0xa1]))).toThrow('UTF-8');
    await expect(readMarkdownFile(new File(['x'], 'a.docx'))).rejects.toThrow('.md, .markdown, .txt');
  });

  it('파일 이름을 안전하게 만든다', () => {
    expect(safeFileName('계획: 1/2 <초안>?')).toBe('계획 1 2 초안');
    expect(safeFileName('../../etc')).toBe('etc');
    expect(safeFileName('CON')).toBe('_CON');
    expect(safeFileName(' . ')).toBe('제목 없는 문서');
    expect(Array.from(safeFileName('가'.repeat(300)))).toHaveLength(80);
    expect(stripExtension('메모.v2.MARKDOWN')).toBe('메모.v2');
  });
});

it('HTML 문서의 제목을 이스케이프하고 외부 리소스를 넣지 않는다', () => {
  const html = buildHtmlDocument('</title><script>x</script>', '<p>본문</p>', 'p{}');
  expect(html).not.toContain('<script');
  expect(html).toContain('<meta charset="utf-8">');
  expect(new DOMParser().parseFromString(html, 'text/html').title).toBe('</title><script>x</script>');
  expect(html).not.toMatch(/<link|src=|@import|url\(/);
});
