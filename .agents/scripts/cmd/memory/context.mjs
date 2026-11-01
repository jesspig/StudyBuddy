import fs from 'node:fs';
import path from 'node:path';
import { readText } from '../../lib/store.mjs';
import { assertSlug, flagString } from '../../lib/util.mjs';
import { l1Path, l2Path, renderL1, renderL2 } from '../../lib/memory-model.mjs';

export const USAGE = '[--domain X]    输出会话开场上下文：L1 全文 +（指定时）该领域 L2 全文';

export const HELP = `context — 输出会话开场需要的画像上下文（渐进式披露入口）。

用法：
  node .agents/scripts/main.mjs memory context [--domain X] [--workspace <目录>]

参数：
  --domain  需要展开的领域；省略时只输出常驻 L1。

行为（只读）：
  总是返回 L1（.memory/profile.md）全文；指定 --domain 时追加该领域 L2
  （.memory/profile/<领域>.md）全文。只加载相关领域，避免整库入上下文。

输出：
  { l1: { path, text }, l2?: { domain, path, text } }`;

const rel = (workspace, file) => path.relative(workspace, file).split(path.sep).join('/');

export function run(positionals, flags, workspace) {
  const l1File = l1Path(workspace);
  const l1Text = fs.existsSync(l1File) ? readText(l1File) : renderL1([], []);
  const result = { l1: { path: rel(workspace, l1File), text: l1Text } };
  if (flags.domain !== undefined) {
    const domain = assertSlug(flagString(flags, 'domain'), 'domain');
    const l2File = l2Path(workspace, domain);
    result.l2 = {
      domain,
      path: rel(workspace, l2File),
      text: fs.existsSync(l2File) ? readText(l2File) : renderL2(domain, []),
    };
  }
  return result;
}
