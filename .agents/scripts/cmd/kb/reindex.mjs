import path from 'node:path';
import { bundleRoot } from '../../lib/kb-bundle.mjs';
import { regenerateIndexes } from '../../lib/kb-index.mjs';

export const USAGE = '[--bundle notes]        由 frontmatter 元数据重新生成全部 index.md';

export const HELP = `reindex — 由 frontmatter 元数据重新生成全部 index.md。

用法：
  node .agents/scripts/main.mjs kb reindex

行为：
  扫描 bundle 内所有笔记的 frontmatter，按目录生成 index.md（按 type 分组，列出标题与 description）。
  index.md 是**派生文件**，模型禁止手改；任何增删改后都应重新生成。

  本指令是幂等的：重复执行结果一致。

输出：{ bundle, concepts, written: [index.md 列表] }`;

export function run(positionals, flags, workspace) {
  const root = bundleRoot(workspace, flags);
  const { concepts, written } = regenerateIndexes(root);
  return {
    bundle: path.relative(workspace, root).split(path.sep).join('/'),
    concepts,
    written: written.map((file) => path.relative(workspace, file).split(path.sep).join('/')),
  };
}
