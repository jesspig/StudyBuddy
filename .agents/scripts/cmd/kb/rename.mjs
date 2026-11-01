import fs from 'node:fs';
import path from 'node:path';
import { atomicWrite, readText } from '../../lib/store.mjs';
import { bundleRoot, isStructural, loadConcepts, relLink, titleOf } from '../../lib/kb-bundle.mjs';
import { regenerateIndexes } from '../../lib/kb-index.mjs';

export const USAGE = '[--bundle notes] [--dry-run]    文件名对齐 frontmatter 的 title（中文）并修复链接';

export function run(positionals, flags, workspace) {
  const root = bundleRoot(workspace, flags);
  const dryRun = flags['dry-run'] === true;

  const concepts = loadConcepts(root);
  const plan = [];
  const seen = new Map();

  for (const c of concepts) {
    if (isStructural(c.name)) continue;
    const target = path.join(c.dir, `${titleOf(c)}.md`);
    if (seen.has(target)) throw new Error(`title collision: ${titleOf(c)}`);
    seen.set(target, c.file);
    if (target === c.file) continue;
    if (fs.existsSync(target)) throw new Error(`target already exists: ${path.relative(workspace, target)}`);
    plan.push({ from: c.file, to: target, rel: c.relFromRoot });
  }

  if (dryRun) {
    return { bundle: path.relative(workspace, root).split(path.sep).join('/'), dryRun: true, planned: plan };
  }

  const renameMap = new Map();
  for (const item of plan) {
    fs.renameSync(item.from, item.to);
    renameMap.set(path.resolve(item.from), path.resolve(item.to));
  }

  const linkFixRe = /(\[[^\]]*\]\()([^)]+\.md)(\))/g;
  const relinked = [];
  for (const c of loadConcepts(root)) {
    const before = readText(c.file);
    const after = before.replace(linkFixRe, (whole, open, target, close) => {
      const abs = path.resolve(c.dir, decodeURI(target));
      const mapped = renameMap.get(abs);
      if (!mapped) return whole;
      return `${open}${relLink(c.dir, mapped)}${close}`;
    });
    if (after === before) continue;
    atomicWrite(c.file, after);
    relinked.push(c.relFromRoot);
  }

  const reindexed = regenerateIndexes(root).written.length;
  return {
    bundle: path.relative(workspace, root).split(path.sep).join('/'),
    renamed: plan.map((p) => ({ from: p.rel, to: path.relative(workspace, p.to).split(path.sep).join('/') })),
    relinked,
    reindexed,
  };
}
