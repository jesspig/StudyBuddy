import path from 'node:path';
import { writeText } from '../../lib/store.mjs';
import {
  L1_LINE_LIMIT,
  L2_LINE_LIMIT,
  MIN_OCCURRENCES,
  countLines,
  l1Path,
  l2Path,
  planRegeneration,
  readObservations,
} from '../../lib/memory-model.mjs';

export const USAGE = '    由 L3 重建 L1/L2（先按领域聚合，再套用 promote/distill 规则）';

export const HELP = `rebuild — 由 L3 重建 L1/L2 派生摘要。

用法：
  node .agents/scripts/main.mjs memory rebuild [--workspace <目录>]

行为（写操作）：
  读取 L3，按 (domain, signature) 聚合；count ≥ ${MIN_OCCURRENCES} 的模式进入对应 L2，
  并整体重建 L1（稳定特征 + 领域索引）。L1 上限 ${L1_LINE_LIMIT} 行、L2 每片上限 ${L2_LINE_LIMIT} 行。
  rebuild 的结果与「promote + distill」一致；L3 原文始终不动。

输出：
  { observations, l1: { lines, limit, path }, l2: [{ domain, entries, lines, limit, path }] }`;

export function run(positionals, flags, workspace) {
  const observations = readObservations(workspace);
  const plan = planRegeneration(observations);
  const l1File = l1Path(workspace);
  writeText(l1File, plan.l1);
  const l2 = plan.l2.map(({ domain, entries, text }) => {
    const file = l2Path(workspace, domain);
    writeText(file, text);
    return {
      domain,
      entries: entries.length,
      lines: countLines(text),
      limit: L2_LINE_LIMIT,
      path: path.relative(workspace, file).split(path.sep).join('/'),
    };
  });
  return {
    observations: observations.length,
    l1: {
      lines: countLines(plan.l1),
      limit: L1_LINE_LIMIT,
      path: path.relative(workspace, l1File).split(path.sep).join('/'),
    },
    l2,
  };
}
