import path from 'node:path';
import { readText, writeText } from '../../lib/store.mjs';
import { parseFrontmatter, serializeFrontmatter } from '../../lib/frontmatter.mjs';
import { isStructural } from '../../lib/kb-bundle.mjs';

export const USAGE = '<文件> [--bundle notes]    规范化单篇笔记的 frontmatter';

export const HELP = `fix — 规范化一篇笔记的 frontmatter（模型写完正文后调用）。

用法：
  node .agents/scripts/main.mjs kb fix <文件>

规则：
  1. 缺少 type 时报错（type 是唯一必填字段，不可自动补）。
  2. 缺少 title 时用文件名补上。
  3. 字段按固定顺序重排：type / title / description / tags / topic / knows / learning / status / generated / verified / stale_after / sources / 其余。
  4. 正文原样不动。

输出：{ file, changed: bool, before, after }
注意：结构文件（index.md / log.md / mission.md）不需要处理，会直接返回 changed:false。`;

const ORDER = [
  'type', 'title', 'description', 'tags', 'topic', 'knows', 'learning',
  'status', 'generated', 'verified', 'stale_after', 'sources',
];

export function run(positionals, flags, workspace) {
  const target = positionals[0];
  if (typeof target !== 'string') throw new Error('missing <file>');
  const file = path.resolve(workspace, target);
  if (!file.startsWith(path.resolve(workspace))) throw new Error('file is outside workspace');

  const name = path.basename(file);
  if (isStructural(name) || name === 'index.md' || name === 'log.md') {
    return { file: path.relative(workspace, file).split(path.sep).join('/'), changed: false, reason: 'structural' };
  }

  const text = readText(file);
  const { data, body } = parseFrontmatter(text);
  const rel = path.relative(workspace, file).split(path.sep).join('/');

  if (!data.type) throw new Error(`missing required field "type" in ${rel}`);
  if (!data.title) data.title = path.basename(file, '.md');

  const ordered = {};
  for (const key of ORDER) if (data[key] !== undefined) ordered[key] = data[key];
  for (const [key, value] of Object.entries(data)) if (!(key in ordered)) ordered[key] = value;

  const next = serializeFrontmatter(ordered) + body;
  const changed = next !== text;
  if (changed) writeText(file, next);

  return {
    file: rel,
    changed,
    before: Object.keys(data),
    after: Object.keys(ordered),
  };
}
