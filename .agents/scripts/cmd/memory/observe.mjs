import { appendJsonl } from '../../lib/store.mjs';
import { assertSlug, flagString } from '../../lib/util.mjs';
import {
  KINDS,
  MIN_OCCURRENCES,
  observationsPath,
  readObservations,
  signatureOf,
} from '../../lib/memory-model.mjs';

export const USAGE = '--domain <领域> --topic <slug> --text "..." [--evidence "..."] [--kind behavior]    追加一条 L3 观察';

export const HELP = `observe — 向 L3（.memory/observations.jsonl）追加一条观察。

用法：
  node .agents/scripts/main.mjs memory observe --domain <领域> --topic <slug> --text "..." [--evidence "..."] [--kind behavior] [--workspace <目录>]

参数：
  --domain    领域 slug，必填，如 math、ai。
  --topic     所属主题 slug，必填。
  --text      观察内容，必填且非空。
  --evidence  证据说明，可选，如 "reviews k-0002 x2"。
  --kind      来源类型，可选：behavior（默认）/ self / stat / calibration。

行为（写操作）：
  按 (domain, 规范化文本) 计算该模式的当前次数 count，把
  { ts, domain, topic, kind, text, evidence, signature, count } 追加一行到 L3。
  L3 append-only，永不修改已有行；同一模式达到 ${MIN_OCCURRENCES} 次即满足升格门槛。

输出：
  { domain, topic, kind, signature, count, promoted, ts }`;

export function run(positionals, flags, workspace) {
  const domain = assertSlug(flagString(flags, 'domain'), 'domain');
  const topic = assertSlug(flagString(flags, 'topic'), 'topic');
  const text = flagString(flags, 'text').trim();
  if (!text) throw new Error('empty --text');
  const kind = flags.kind === undefined ? 'behavior' : flagString(flags, 'kind');
  if (!KINDS.includes(kind)) throw new Error(`invalid kind: ${JSON.stringify(kind)}`);
  const evidence = flags.evidence === undefined || flags.evidence === true ? '' : String(flags.evidence);
  const signature = signatureOf(text);
  const count = readObservations(workspace)
    .filter((observation) => observation.domain === domain && observation.signature === signature)
    .length + 1;
  const ts = new Date().toISOString();
  appendJsonl(observationsPath(workspace), { ts, domain, topic, kind, text, evidence, signature, count });
  return { domain, topic, kind, signature, count, promoted: count >= MIN_OCCURRENCES, ts };
}
