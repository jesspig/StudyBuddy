import path from 'node:path';
import { bundleRoot, isStructural, loadConcepts, titleOf } from '../../lib/kb-bundle.mjs';

export const USAGE = '[--bundle notes]          KF 一致性 + 工具中立校验';

export function run(positionals, flags, workspace) {
  const root = bundleRoot(workspace, flags);
  const concepts = loadConcepts(root);
  const known = new Set(concepts.map((c) => path.resolve(c.file)));
  const issues = [];

  for (const c of concepts) {
    if (!c.data.type) issues.push({ file: c.relFromRoot, rule: 'KF-1', detail: 'frontmatter 缺少 type' });
    if (!c.body.trim()) issues.push({ file: c.relFromRoot, rule: 'KB-1', detail: '正文为空' });

    const linkRe = /\[[^\]]*\]\(([^)]+\.md)\)/g;
    let m;
    while ((m = linkRe.exec(c.body)) !== null) {
      const target = path.resolve(c.dir, decodeURI(m[1]));
      if (!known.has(target)) issues.push({ file: c.relFromRoot, rule: 'KB-2', detail: `断链: ${m[1]}` });
    }

    if (/\[\[[^\]]+\]\]/.test(c.body)) {
      issues.push({ file: c.relFromRoot, rule: 'KB-3', detail: '存在 [[双链]]，违反工具中立约束' });
    }

    if (!isStructural(c.name)) {
      const target = `${titleOf(c)}.md`;
      if (c.name !== target) {
        issues.push({ file: c.relFromRoot, rule: 'KB-4', detail: `文件名与标题不一致（应为 ${target}）` });
      }
    }
  }

  return {
    bundle: path.relative(workspace, root).split(path.sep).join('/'),
    checked: concepts.length,
    issues,
    ok: issues.length === 0,
  };
}
