import fs from 'node:fs';
import path from 'node:path';
import { buildDomain } from '../../lib/domain.ts';
import { COMMON_ARGS, defineCliCommand, enumArg, stringArg } from '../../lib/command.ts';
import { assertSlug } from '../../lib/util.ts';
import { appendJsonl, atomicWrite, readText, writeText } from '../../lib/store.ts';
import { MEMORY_DIR, OBSERVATIONS_FILE } from '../../lib/paths.ts';
import {
  KINDS,
  L1_LINE_LIMIT,
  L2_LINE_LIMIT,
  MIN_OCCURRENCES,
  aggregateDomain,
  countLines,
  fitL2,
  l1Path,
  l2Path,
  observationsPath,
  planRegeneration,
  readObservations,
  renderL1,
  renderL2,
  signatureOf,
} from '../../lib/memory-model.ts';

export const DESCRIPTION = '学习者画像（三层记忆）';

export const USAGE: Record<string, string> = {
  observe: '--domain <领域> --topic <slug> --text "..." [--evidence "..."] [--kind behavior]',
  promote: `[--domain X]  把 L3 中同一模式出现 ≥${MIN_OCCURRENCES} 次的条目提升进 L2`,
  distill: `压缩超限的 L1/L2 派生摘要（L1 ≤${L1_LINE_LIMIT} 行，L2 ≤${L2_LINE_LIMIT} 行），L3 不动`,
  context: '[--domain X]  输出会话开场上下文：L1 全文 +（指定时）该领域 L2 全文',
  rebuild: '由 L3 重建 L1/L2（先按领域聚合，再套用 promote/distill 规则）',
};

export const HELP: Record<string, string> = {
  observe: `observe — 向 L3（${MEMORY_DIR}/${OBSERVATIONS_FILE}）追加一条观察。

参数：
  --domain    领域 slug，必填
  --topic     所属主题 slug，必填
  --text      观察内容，必填且非空
  --evidence  证据说明，可选，如 "reviews k-0002 x2"
  --kind      来源类型：behavior（默认）/ self / stat / calibration

L3 append-only，永不修改已有行。同一模式达到 ${MIN_OCCURRENCES} 次即满足升格门槛。
只记可观测的学习行为，禁止写人格类型、学习风格等已被否证的分类。`,
  promote: `promote — 把 L3 中「同一模式出现 ≥${MIN_OCCURRENCES} 次」的条目提升进 L2。

参数：
  --domain  只提升指定领域；省略则处理全部领域

按 (domain, signature) 聚合；count ≥ ${MIN_OCCURRENCES} 的模式写入
${MEMORY_DIR}/profile/<领域>.md。L2 每片上限 ${L2_LINE_LIMIT} 行。
L3 原文不动。`,
  distill: `distill — 压缩超限的派生摘要，L3 原文不动。

由 L3 重算 L1/L2 的目标内容，仅在内容变化时写回，因此幂等。
L1 超过 ${L1_LINE_LIMIT} 行时只保留稳定特征与领域索引；L2 超过 ${L2_LINE_LIMIT} 行时保留高频模式，
其余以指针指向 L3。`,
  context: `context — 输出会话开场需要的画像上下文（渐进式披露入口）。

总是返回 L1（${MEMORY_DIR}/profile.md）全文；指定 --domain 时追加该领域 L2 全文。
只加载相关领域，避免整库进上下文。`,
  rebuild: `rebuild — 由 L3 重建 L1/L2 派生摘要。

按 (domain, signature) 聚合；count ≥ ${MIN_OCCURRENCES} 的模式进入对应 L2，并整体重建 L1。
L1 上限 ${L1_LINE_LIMIT} 行、L2 每片上限 ${L2_LINE_LIMIT} 行。
rebuild 的结果与「promote + distill」一致；L3 原文始终不动。`,
};

function syncText(file: string, text: string): 'created' | 'rewritten' | 'unchanged' {
  const normalized = text.endsWith('\n') ? text : `${text}\n`;
  const current = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (current === normalized) return 'unchanged';
  atomicWrite(file, normalized);
  return current === null ? 'created' : 'rewritten';
}

const rel = (workspace: string, file: string): string => path.relative(workspace, file).split(path.sep).join('/');

const observeCommand = defineCliCommand({
  name: 'observe',
  summary: '追加观察',
  usage: USAGE['observe'] as string,
  help: HELP['observe'] as string,
  args: {
    ...COMMON_ARGS,
    domain: stringArg('领域 slug', true),
    topic: stringArg('所属主题 slug', true),
    text: stringArg('观察内容', true),
    evidence: stringArg('证据说明'),
    kind: enumArg('来源类型', KINDS, false),
  },
  run({ args, workspace }) {
    const domain = assertSlug(args.domain, 'domain');
    const topic = assertSlug(args.topic, 'topic');
    const text = (args.text ?? '').trim();
    if (!text) throw new Error('empty --text');
    const kind = (args.kind as string | undefined) ?? 'behavior';
    if (!KINDS.includes(kind as (typeof KINDS)[number])) throw new Error(`invalid kind: ${JSON.stringify(kind)}`);
    const evidence = typeof args.evidence === 'string' ? args.evidence : '';

    const signature = signatureOf(text);
    const count = readObservations(workspace)
      .filter((observation) => observation.domain === domain
        && (observation.signature ?? signatureOf(observation.text)) === signature)
      .length + 1;
    const ts = new Date().toISOString();
    appendJsonl(observationsPath(workspace), { ts, domain, topic, kind, text, evidence, signature, count });

    return { domain, topic, kind, signature, count, promoted: count >= MIN_OCCURRENCES, ts };
  },
});

const promoteCommand = defineCliCommand({
  name: 'promote',
  summary: '提升到 L2',
  usage: USAGE['promote'] as string,
  help: HELP['promote'] as string,
  args: { ...COMMON_ARGS, domain: stringArg('只提升指定领域') },
  run({ args, workspace }) {
    const domain = args.domain === undefined ? null : assertSlug(args.domain, 'domain');
    const observations = readObservations(workspace);
    const promoted = aggregateDomain(observations)
      .filter((pattern) => pattern.count >= MIN_OCCURRENCES)
      .filter((pattern) => domain === null || pattern.domain === domain);

    const domains = [...new Set(promoted.map((pattern) => pattern.domain))].sort();
    const written: string[] = [];
    const unchanged: string[] = [];
    const entries: typeof promoted = [];

    for (const name of domains) {
      const slice = promoted.filter((pattern) => pattern.domain === name);
      entries.push(...slice);
      const file = l2Path(workspace, name);
      if (syncText(file, fitL2(name, slice)) === 'unchanged') unchanged.push(rel(workspace, file));
      else written.push(rel(workspace, file));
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
  },
});

const distillCommand = defineCliCommand({
  name: 'distill',
  summary: '压缩派生摘要',
  usage: USAGE['distill'] as string,
  help: HELP['distill'] as string,
  args: { ...COMMON_ARGS },
  run({ workspace }) {
    const plan = planRegeneration(readObservations(workspace));
    const l1File = l1Path(workspace);
    const l1Action = syncText(l1File, plan.l1);
    const l2 = plan.l2.map(({ domain, text }) => {
      const file = l2Path(workspace, domain);
      return {
        domain,
        path: rel(workspace, file),
        lines: countLines(text),
        limit: L2_LINE_LIMIT,
        action: syncText(file, text),
      };
    });
    return {
      l1: { path: rel(workspace, l1File), lines: countLines(plan.l1), limit: L1_LINE_LIMIT, action: l1Action },
      l2,
    };
  },
});

const contextCommand = defineCliCommand({
  name: 'context',
  summary: '画像上下文',
  usage: USAGE['context'] as string,
  help: HELP['context'] as string,
  args: { ...COMMON_ARGS, domain: stringArg('需要展开的领域') },
  run({ args, workspace }) {
    const l1File = l1Path(workspace);
    const l1Text = fs.existsSync(l1File) ? readText(l1File) : renderL1([], []);
    const result: Record<string, unknown> = { l1: { path: rel(workspace, l1File), text: l1Text } };

    if (args.domain !== undefined) {
      const domain = assertSlug(args.domain, 'domain');
      const l2File = l2Path(workspace, domain);
      result['l2'] = {
        domain,
        path: rel(workspace, l2File),
        text: fs.existsSync(l2File) ? readText(l2File) : renderL2(domain, []),
      };
    }
    return result;
  },
});

const rebuildCommand = defineCliCommand({
  name: 'rebuild',
  summary: '重建 L1/L2',
  usage: USAGE['rebuild'] as string,
  help: HELP['rebuild'] as string,
  args: { ...COMMON_ARGS },
  run({ workspace }) {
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
        path: rel(workspace, file),
      };
    });
    return {
      observations: observations.length,
      l1: { lines: countLines(plan.l1), limit: L1_LINE_LIMIT, path: rel(workspace, l1File) },
      l2,
    };
  },
});

export default buildDomain({
  name: 'memory',
  description: DESCRIPTION,
  commands: {
    observe: observeCommand,
    promote: promoteCommand,
    distill: distillCommand,
    context: contextCommand,
    rebuild: rebuildCommand,
  },
  usage: USAGE,
});
