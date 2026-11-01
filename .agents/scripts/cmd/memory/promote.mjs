import fs from 'node:fs';
import path from 'node:path';
import { atomicWrite } from '../../lib/store.mjs';
import { assertSlug, flagString } from '../../lib/util.mjs';
import {
  L2_LINE_LIMIT,
  MIN_OCCURRENCES,
  aggregateDomain,
  fitL2,
  l2Path,
  readObservations,
} from '../../lib/memory-model.mjs';

export const USAGE = `[--domain X]    把 L3 中同一模式出现 ≥${MIN_OCCURRENCES} 次的条目提升进 L2`;

export const HELP = `promote — 把 L3 中「同一模式出现 ≥${MIN_OCCURRENCES} 次」的条目提升进 L2。

用法：
  node .agents/scripts/main.mjs memory promote [--domain X] [--workspace <目录>]

参数：
  --domain  只提升指定领域；省略则处理全部领域。

行为（写操作）：
  读取 L3，按 (domain, 规范化文本 signature) 聚合；count ≥ ${MIN_OCCURRENCES} 的模式
  写入 .memory/profile/<领域>.md（按 signature 去重、带日期与证据）。L2 每片上限
  ${L2_LINE_LIMIT} 行，超出时保留高频模式并以指针指向 L3。L3 原文不动。

输出：
  { promoted: [{ domain, signature, text, count, firstSeen, lastSeen }], written, unchanged }`;

function sync(file, text) {
  const normalized = text.endsWith('\n') ? text : `${text}\n`;
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (current === normalized) return 'unchanged';
  atomicWrite(file, normalized);
  return current === null ? 'created' : 'rewritten';
}

export function run(positionals, flags, workspace) {
  const domain = flags.domain === undefined ? null : assertSlug(flagString(flags, 'domain'), 'domain');
  const observations = readObservations(workspace);
  const promoted = aggregateDomain(observations)
    .filter((pattern) => pattern.count >= MIN_OCCURRENCES)
    .filter((pattern) => domain === null || pattern.domain === domain);
  const domains = [...new Set(promoted.map((pattern) => pattern.domain))].sort();
  const written = [];
  const unchanged = [];
  const entries = [];
  for (const name of domains) {
    const slice = promoted.filter((pattern) => pattern.domain === name);
    entries.push(...slice);
    const file = l2Path(workspace, name);
    const rel = path.relative(workspace, file).split(path.sep).join('/');
    if (sync(file, fitL2(name, slice)) === 'unchanged') unchanged.push(rel);
    else written.push(rel);
  }
  return {
    promoted: entries.map((entry) => ({
      domain: entry.domain,
      signature: entry.signature,
      text: entry.text,
      count: entry.count,
      firstSeen: entry.firstSeen,
      lastSeen: entry.lastSeen,
    })),
    written,
    unchanged,
  };
}
