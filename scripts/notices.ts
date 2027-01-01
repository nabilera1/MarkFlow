import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

export const separator = `\n${'='.repeat(72)}\n\n`;

/** 화면 코드에 들어가는 npm 패키지의 라이선스 고지. */
export const npmNotices = () =>
  Object.keys(JSON.parse(read('package.json')).dependencies)
    .map((name) => {
      const info = JSON.parse(read(`node_modules/${name}/package.json`));
      const license = read(`node_modules/${name}/LICENSE`);
      return `${name} ${info.version} (${info.license})\n${info.homepage ?? ''}\n\n${license.trim()}\n`;
    })
    .join(separator);
