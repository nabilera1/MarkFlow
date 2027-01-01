import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '../../src/markdown.ts';

const dom = (source: string) => {
  const host = document.createElement('div');
  host.innerHTML = renderMarkdown(source).html;
  return host;
};

describe('renderMarkdown', () => {
  it('제목, 목록, 체크박스, 표, 인용문, 코드 블록을 변환한다', () => {
    const el = dom('# 안녕 👋\n\n- [x] 완료\n- [ ] 남음\n\n3. 셋\n\n| 가 | 나 |\n|:-:|--:|\n| 1 | 2 |\n\n> 인용\n\n```js\na < b\n```\n\n~~취소~~ **굵게**');
    expect(el.querySelector('h1')!.textContent).toBe('안녕 👋');
    const boxes = [...el.querySelectorAll('input')];
    expect(boxes.map((b) => [b.type, b.checked, b.disabled])).toEqual([['checkbox', true, true], ['checkbox', false, true]]);
    expect(el.querySelector('ol')!.getAttribute('start')).toBe('3');
    expect(el.querySelector('.table-wrap th')!.getAttribute('align')).toBe('center');
    expect(el.querySelector('blockquote')!.textContent!.trim()).toBe('인용');
    expect(el.querySelector('code.language-js')!.textContent).toBe('a < b\n');
    expect(el.querySelector('del')!.textContent).toBe('취소');
    expect(el.querySelector('strong')!.textContent).toBe('굵게');
  });

  it('빈 문서는 빈 결과를 낸다', () => {
    expect(renderMarkdown('')).toEqual({ html: '', heading: '', hasImages: false });
  });

  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '글 <b onclick="x()">굵게</b> 끝',
    '<div>\n\n<iframe src="https://example.com"></iframe>\n\n</div>',
    '<style>body{display:none}</style>',
    '<code><svg onload=alert(1)></code>',
    '<!-- 주석 -->',
  ])('원시 HTML을 글자로 보여 준다: %s', (source) => {
    const el = dom(source);
    expect(el.querySelector('script, img, b, iframe, style, svg, [onclick], [onerror], [onload]')).toBeNull();
    expect(el.textContent!.replace(/\s/g, '')).toBe(source.replace(/\s/g, ''));
  });

  it.each(['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'javascript&#58;alert(1)', 'data:text/html,x', 'file:///c:/x', 'vbscript:x', './문서.md', '//example.com/x'])(
    '허용하지 않는 주소는 연결하지 않는다: %s',
    (href) => {
      const el = dom(`[누르기](${href})`);
      expect(el.querySelector('a')).toBeNull();
      expect(el.textContent).toContain('누르기');
    },
  );

  it('안전한 링크만 새 창으로 연다', () => {
    const el = dom('[웹](https://example.com/?a=1&b=2 "설명") <me@example.com> https://example.org');
    const [web, mail, auto] = el.querySelectorAll('a');
    expect(web!.getAttribute('href')).toBe('https://example.com/?a=1&b=2');
    expect(web!.title).toBe('설명');
    expect(web!.rel).toBe('noopener noreferrer');
    expect(mail!.getAttribute('href')).toBe('mailto:me@example.com');
    expect(auto!.getAttribute('href')).toBe('https://example.org');
  });

  it('문서 안 링크가 한글 제목과 중복 제목을 찾아간다', () => {
    const el = dom('[가기](#설치-방법-1)\n\n## 설치 방법\n\n## 설치 방법');
    const id = el.querySelector('a')!.getAttribute('href')!.slice(1);
    expect(el.querySelectorAll('h2')[1]!.id).toBe(id);
  });

  it('이미지를 요청하지 않고 대체 텍스트로 표시한다', () => {
    const result = renderMarkdown('![우리 <학교>](https://example.com/a.png) ![](b.png)');
    expect(result.hasImages).toBe(true);
    expect(result.html).not.toContain('<img');
    expect(result.html).not.toContain('example.com');
    expect(result.html).toContain('[이미지: 우리 &lt;학교&gt;]');
    expect(result.html).toContain('[이미지]');
  });

  it('첫 제목에서 꾸밈 없는 글자를 얻는다', () => {
    expect(renderMarkdown('글\n\n## **Q&A** `a<b`\n\n# 둘').heading).toBe('Q&A a<b');
  });

  it('긴 문서를 빠르게 변환한다', () => {
    const started = performance.now();
    renderMarkdown('## 제목\n\n본문 **굵게** `코드`\n\n- 목록\n\n'.repeat(1000));
    expect(performance.now() - started).toBeLessThan(5000);
  });
});
