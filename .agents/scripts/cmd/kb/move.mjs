import fs from 'node:fs';
import path from 'node:path';
import { atomicWrite, readText, writeText } from '../../lib/store.mjs';
import { bundleRoot, loadConcepts, relLink } from '../../lib/kb-bundle.mjs';
import { regenerateIndexes } from '../../lib/kb-index.mjs';

export const USAGE = '<旧路径> <新路径> [--bundle notes]    移动笔记并修复所有链接';

export const HELP = `move — 移动一篇笔记到新位置，并修复指向它的全部链接。

用法：
  node .agents/scripts/main.mjs kb move notes/<主题>/<旧标题>.md notes/<主题>/<新标题>.md

规则：
  1. 源文件必须存在，目标不得已存在。
  2. 移动后扫描整个 bundle，把指向旧路径的链接改写为新路径。
  3. 移动完成后请运行 kb reindex 更新索引。

输出：{ bundle, from, to, relinked: [...] }`;

export function run(positionals, flags, workspace) {
  const [fromArg, toArg] = positionals;
  if (!fromArg || !toArg) throw new Error('expected <from> <to>');
  const from = path.resolve(workspace, fromArg);
  const to = path.resolve(workspace, toArg);
  if (!fs.existsSync(from)) throw new Error(`source not found: ${fromArg}`);
  if (fs.existsSync(to)) throw new Error(`target already exists: ${toArg}`);

  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.renameSync(from, to);

  const root = bundleRoot(workspace, flags);
  const linkFixRe = /(\[[^\]]*\]\()([^)]+\.md)(\))/g;
  const relinked = [];
  for (const c of loadConcepts(root)) {
    const before = readText(c.file);
    const after = before.replace(linkFixRe, (whole, open, target, close) => {
      const abs = path.resolve(c.dir, decodeURI(target));
      if (path.resolve(abs) !== path.resolve(from)) return whole;
      return `${open}${relLink(c.dir, to)}${close}`;
    });
    if (after === before) continue;
    atomicWrite(c.file, after);
    relinked.push(c.relFromRoot);
  }

  const reindexed = regenerateIndexes(root).written.length;
  return {
    bundle: path.relative(workspace, root).split(path.sep).join('/'),
    from: path.relative(workspace, from).split(path.sep).join('/'),
    to: path.relative(workspace, to).split(path.sep).join('/'),
    relinked,
    reindexed,
  };
}
