import DOMPurify from 'dompurify';
import { Marked, Renderer, type Tokens } from 'marked';

export interface Rendered {
  /** 정제를 마친 본문. 미리보기, 복사, 내보내기가 모두 이 값을 쓴다. */
  html: string;
  /** 첫 번째 제목의 글자. 제목이 없으면 빈 문자열. */
  heading: string;
  hasImages: boolean;
}

const SAFE_LINK = /^(?:https?:\/\/|mailto:|tel:|#)/i;
const ANCHOR_PREFIX = 'md-';

export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const ALLOWED_ATTR = [
  'align', 'checked', 'class', 'disabled', 'href', 'id', 'rel', 'start', 'target', 'title', 'type',
];

const PURIFY_OPTIONS = {
  ALLOWED_TAGS: [
    'a', 'blockquote', 'br', 'code', 'del', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr',
    'input', 'li', 'ol', 'p', 'pre', 'span', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul',
  ],
  ALLOWED_ATTR,
  // href만 주소 규칙으로 검사한다.
  ADD_URI_SAFE_ATTR: ALLOWED_ATTR.filter((name) => name !== 'href'),
  ALLOWED_URI_REGEXP: SAFE_LINK,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};

const slug = (text: string) =>
  text.trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '').replace(/\s/g, '-');

const decode = (text: string) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

class DocumentRenderer extends Renderer {
  heading1 = '';
  hasImages = false;
  #slugs = new Set<string>();

  override heading({ tokens, depth }: Tokens.Heading): string {
    const plain = this.parser.parseInline(tokens, this.parser.textRenderer);
    const text = unescapeHtml(plain).trim();
    this.heading1 ||= text;
    const base = slug(text) || 'section';
    let id = base;
    for (let n = 1; this.#slugs.has(id); n++) id = `${base}-${n}`;
    this.#slugs.add(id);
    return `<h${depth} id="${ANCHOR_PREFIX}${escapeHtml(id)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
  }

  override link(token: Tokens.Link): string {
    const label = this.parser.parseInline(token.tokens);
    const href = token.href.trim();
    if (!SAFE_LINK.test(href)) return label;
    const title = token.title ? ` title="${escapeHtml(token.title)}"` : '';
    if (href.startsWith('#')) {
      return `<a href="#${ANCHOR_PREFIX}${escapeHtml(decode(href.slice(1)).toLowerCase())}"${title}>${label}</a>`;
    }
    return `<a href="${escapeHtml(href)}"${title} target="_blank" rel="noopener noreferrer">${label}</a>`;
  }

  override image({ text }: Tokens.Image): string {
    this.hasImages = true;
    return `<span class="image-alt">[이미지${text ? `: ${escapeHtml(text)}` : ''}]</span>`;
  }

  override table(token: Tokens.Table): string {
    return `<div class="table-wrap">${super.table(token)}</div>\n`;
  }
}

const unescapeHtml = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

// 원시 HTML을 태그로 인식하지 않게 해서 입력한 글자 그대로 보이게 한다.
const marked = new Marked({
  gfm: true,
  tokenizer: { html: () => undefined, tag: () => undefined },
});

export function renderMarkdown(source: string): Rendered {
  const renderer = new DocumentRenderer();
  const raw = marked.parse(source, { renderer, async: false });
  return {
    html: DOMPurify.sanitize(raw, PURIFY_OPTIONS),
    heading: renderer.heading1,
    hasImages: renderer.hasImages,
  };
}
