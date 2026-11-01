import fs from 'node:fs';
import path from 'node:path';
import { atomicWrite, readText, writeText } from '../../lib/store.mjs';
import { bundleRoot, loadConcepts, relLink } from '../../lib/kb-bundle.mjs';
import { regenerateIndexes } from '../../lib/kb-index.mjs';

export const USAGE = '<文件> --yes [--bundle notes]     删除笔记并级联修复引用';

export const HELP = `rm — 删除一篇笔记，并级联修复所有指向它的引用。

用法：
  node .agents/scripts/main.mjs kb rm <文件> --yes

行为（级联）：
  1. 必须带 --yes，否则拒绝执行（删除不可撤回）。
  2. 找出所有指向该文件的链接，改写为纯文本（避免留下断链）。
  3. 删除该文件。
  4. 重建全部 index.md。

输出：{ bundle, removed, freedLinks: [{file, count}], reindexed }
注意：这是破坏性操作。执行前先向用户确认。`;

export function run(positionals, flags, workspace) {
  if (flags.yes !== true) throw new Error('refusing to delete without --yes');
  const target = positionals[0];
  if (typeof target !== 'string') throw new Error('missing <file>');
  const file = path.resolve(workspace, target);
  if (!fs.existsSync(file)) throw new Error(`not found: ${target}`);

  const root = bundleRoot(workspace, flags);
  const linkRe = /\[([^\]]*)\]\(([^)]+\.md)\)/g;

  const freedLinks = [];
  for (const concept of loadConcepts(root)) {
    if (path.resolve(concept.file) === path.resolve(file)) continue;
    let count = 0;
    const next = concept.body.replace(linkRe, (whole, label, linkTarget) => {
      if (path.resolve(concept.dir, decodeURI(linkTarget)) !== path.resolve(file)) return whole;
      count += 1;
      return label || path.basename(linkTarget, '.md');
    });
    if (count === 0) continue;
    atomicWrite(concept.file, readText(concept.file).replace(concept.body, next));
    freedLinks.push({ file: concept.relFromRoot, count });
  }

  fs.rmSync(file);
  const reindexed = regenerateIndexes(root).written.length;

  return {
    bundle: path.relative(workspace, root).split(path.sep).join('/'),
    removed: path.relative(workspace, file).split(path.sep).join('/'),
    freedLinks,
    reindexed,
  };
}
