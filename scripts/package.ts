// dist/index.html에서 배포 묶음을 만든다: 웹용 dist/, Windows용 release/*.zip
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { JSDOM } from 'jsdom';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

// DOMPurify가 가져오는 시점에 window를 찾는다.
Object.assign(globalThis, { window: new JSDOM('').window });
const { renderMarkdown } = await import('../src/markdown.ts');
const { buildHtmlDocument } = await import('../src/export.ts');

const { version, dependencies } = JSON.parse(read('package.json'));
const notices = Object.keys(dependencies)
  .map((name) => {
    const info = JSON.parse(read(`node_modules/${name}/package.json`));
    const license = read(`node_modules/${name}/LICENSE`);
    return `${name} ${info.version} (${info.license})\n${info.homepage ?? ''}\n\n${license.trim()}\n`;
  })
  .join(`\n${'='.repeat(72)}\n\n`);
const guide = renderMarkdown(read('docs/사용설명서.md'));
const guideHtml = buildHtmlDocument(guide.heading, guide.html, read('src/document.css'));

writeFileSync(new URL('dist/THIRD_PARTY_NOTICES.txt', root), notices);
writeFileSync(new URL('dist/guide.html', root), guideHtml);

const zip = zipSync(
  {
    'MarkFlow/index.html': readFileSync(new URL('dist/index.html', root)),
    'MarkFlow/사용설명서.html': strToU8(guideHtml),
    'MarkFlow/THIRD_PARTY_NOTICES.txt': strToU8(notices.replace(/\r?\n/g, '\r\n')),
  },
  { level: 9 },
);
mkdirSync(new URL('release/', root), { recursive: true });
const name = `release/MarkFlow-${version}-windows.zip`;
writeFileSync(new URL(name, root), zip);
console.log(`${name} (${(zip.length / 1024).toFixed(1)} KB)`);
