import { escapeHtml } from './markdown.ts';

/** 외부 리소스 없이 열리는 독립 HTML 문서를 만든다. */
export function buildHtmlDocument(title: string, body: string, css: string): string {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${css.trim()}
body { margin: 0; background: #fff; }
.markdown-body { max-width: 46rem; margin: 0 auto; padding: 3rem 1.5rem; }
@media print { .markdown-body { max-width: none; padding: 0; } }
</style>
</head>
<body>
<main class="markdown-body">
${body.trim()}
</main>
</body>
</html>
`;
}
