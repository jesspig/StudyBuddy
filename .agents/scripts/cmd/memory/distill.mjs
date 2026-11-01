import fs from 'node:fs';
import path from 'node:path';
import { atomicWrite } from '../../lib/store.mjs';
import {
  L1_LINE_LIMIT,
  L2_LINE_LIMIT,
  countLines,
  l1Path,
  l2Path,
  planRegeneration,
  readObservations,
} from '../../lib/memory-model.mjs';

export const USAGE = `    压缩超限的 L1/L2 派生摘要（L1 ≤${L1_LINE_LIMIT} 行，L2 ≤${L2_LINE_LIMIT} 行），L3 不动`;

export const HELP = `distill — 压缩超限的派生摘要，L3 原文不动。

用法：
  node .agents/scripts/main.mjs memory distill [--workspace <目录>]

行为（写操作，幂等）：
  由 L3 重算 L1/L2 的目标内容，仅在内容变化时写回。
  L1 超过 ${L1_LINE_LIMIT} 行时只保留稳定特征与领域索引，细节由 L2 承载；
  每片 L2 超过 ${L2_LINE_LIMIT} 行时保留高频模式，其余以指针指向 L3。
  未超限且已是最新时不做任何改动。

输出：
  { l1: { path, lines, limit, action }, l2: [{ domain, path, lines, limit, action }] }`;

function sync(file, text) {
  const normalized = text.endsWith('\n') ? text : `${text}\n`;
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (current === normalized) return 'unchanged';
  atomicWrite(file, normalized);
  return current === null ? 'created' : 'rewritten';
}

export function run(positionals, flags, workspace) {
  const observations = readObservations(workspace);
  const plan = planRegeneration(observations);
  const l1File = l1Path(workspace);
  const l1Action = sync(l1File, plan.l1);
  const l2 = plan.l2.map(({ domain, text }) => {
    const file = l2Path(workspace, domain);
    return {
      domain,
      path: path.relative(workspace, file).split(path.sep).join('/'),
      lines: countLines(text),
      limit: L2_LINE_LIMIT,
      action: sync(file, text),
    };
  });
  return {
    l1: {
      path: path.relative(workspace, l1File).split(path.sep).join('/'),
      lines: countLines(plan.l1),
      limit: L1_LINE_LIMIT,
      action: l1Action,
    },
    l2,
  };
}
