// 설치판에 들어가는 오픈 소스(JavaScript와 Rust)의 고지를 만든다.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { npmNotices, separator } from './notices.ts';

interface Package { id: string; name: string; version: string; license: string | null; repository: string | null; manifest_path: string }
interface Node { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }

const metadata = JSON.parse(
  execFileSync(
    'cargo',
    ['metadata', '--locked', '--format-version=1', '--filter-platform=x86_64-pc-windows-msvc', '--manifest-path=src-tauri/Cargo.toml'],
    { encoding: 'utf8', maxBuffer: 1 << 28 },
  ),
) as { packages: Package[]; resolve: { root: string; nodes: Node[] } };

// 빌드할 때만 쓰는 도구는 빼고, 프로그램에 들어가는 것만 따라간다.
const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
const used = new Set<string>();
const queue = [metadata.resolve.root];
for (let id = queue.pop(); id; id = queue.pop()) {
  if (used.has(id)) continue;
  used.add(id);
  for (const dep of nodes.get(id)?.deps ?? []) {
    if (dep.dep_kinds.some(({ kind }) => kind === null)) queue.push(dep.pkg);
  }
}
used.delete(metadata.resolve.root);

const crates = metadata.packages
  .filter(({ id }) => used.has(id))
  .sort((a, b) => a.name.localeCompare(b.name, 'en'))
  .map(({ name, version, license, repository, manifest_path }) => {
    const folder = dirname(manifest_path);
    const texts = readdirSync(folder, { withFileTypes: true })
      .filter((file) => file.isFile() && /^(?:licen[cs]e|copying|copyright|notice|unlicense)/i.test(file.name))
      .map((file) => readFileSync(join(folder, file.name), 'utf8').trim());
    return [`${name} ${version} (${license ?? '고지 참조'})\n${repository ?? ''}`, ...texts].join('\n\n') + '\n';
  });

const text = [npmNotices(), ...crates].join(separator);
writeFileSync('src-tauri/THIRD_PARTY_NOTICES.txt', text.replace(/\r?\n/g, '\r\n'));
console.log(`오픈 소스 고지: Rust ${crates.length}개`);
