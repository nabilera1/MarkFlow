import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const sha256 = (text: string) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;

/**
 * JS와 CSS를 index.html 안에 넣어 file:// 에서도 열리는 단일 파일을 만들고,
 * 그 두 블록만 허용하는 CSP를 붙인다. connect-src가 없으므로 default-src 'none'이
 * 모든 네트워크 전송을 막는다.
 */
function singleFile(desktop: boolean): Plugin {
  return {
    name: 'markflow-single-file',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const html = bundle['index.html'];
      if (html?.type !== 'asset') throw new Error('index.html이 빌드 결과에 없습니다.');
      let script = '';
      let style = '';
      for (const [name, item] of Object.entries(bundle)) {
        if (name === 'index.html') continue;
        if (item.type === 'chunk') script += item.code;
        else if (name.endsWith('.css')) style += String(item.source);
        else throw new Error(`단일 파일에 포함되지 않은 리소스: ${name}`);
        delete bundle[name];
      }
      // HTML 파서가 스크립트를 중간에서 끝내지 않도록 한다.
      script = `\n${script.replace(/<(?=!--|\/?script)/gi, '\\x3C').trim()}\n`;
      style = `\n${style.trim()}\n`;
      const csp = [
        "default-src 'none'",
        `script-src ${sha256(script)}`,
        `style-src ${sha256(style)}`,
        'img-src data:',
        // 설치판의 화면과 프로그램 본체가 주고받는 통로. 인터넷 주소가 아니다.
        ...(desktop ? ['connect-src ipc: http://ipc.localhost'] : []),
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; ');
      html.source = String(html.source)
        .replace(/\s*<script type="module"[^>]*><\/script>/g, '')
        .replace(/\s*<link rel="(?:stylesheet|modulepreload)"[^>]*>/g, '')
        .replace('<meta charset="utf-8" />', (m) => `${m}\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)
        .replace('</head>', () => `<style>${style}</style>\n    <script type="module">${script}</script>\n  </head>`);
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [singleFile(mode === 'desktop')],
  build: { target: 'es2022', modulePreload: false, cssCodeSplit: false, assetsInlineLimit: Infinity },
  test: { environment: 'jsdom', include: ['tests/unit/**/*.test.ts'] },
}));
