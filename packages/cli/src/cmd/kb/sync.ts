import path from 'node:path';
import { COMMON_ARGS, defineCliCommand, stringArg } from '../../lib/command.ts';
import { readJsonl, readState, readText, writeText } from '../../lib/store.ts';
import { parseFrontmatter, serializeFrontmatter } from '../../lib/frontmatter.ts';
import { assertNoteContract } from '../../lib/note-contract.ts';
import { scoreConcept } from '../../lib/score.ts';
import { bundleRoot, loadConcepts } from '../../lib/kb-bundle.ts';
import { nowInfo } from '../../lib/util.ts';
import { reviewsFile } from '../../lib/paths.ts';
import { cardsOfConcept, earliestDueOf } from '../../lib/graph.ts';
import { BUNDLE_ARG } from './commands.ts';
import type { TopicState } from '../../schema/state.ts';
import type { Review } from '../../schema/review.ts';

export const USAGE: Record<string, string> = {
  sync: '[--bundle notes] [--slug <主题>]  把评分写入笔记的 learning 快照',
};

export const HELP: Record<string, string> = {
  sync: `sync — 把当前评分写成笔记 frontmatter 里的 learning 快照块。

做什么：
  对每篇带 concept 关联的笔记（v1 的 knows[0] 会兼容回退并在报告中标记），
  读取其主题的 state 与 reviews，用 score 模块算该概念的指标，
  然后只替换 learning 块，其余 frontmatter 与正文逐字不动。

learning 块字段：
  mastery         掌握度 0–100（BKT）
  retention       记忆持久度 0–100（由 stability 对数归一）
  stability_days  原始稳定性（天）
  due             该概念卡片中最早的到期日
  state           unseen|weak|fair|good|mastered
  at              快照时间（UTC），用于检测陈旧

规则：
  - 唯一写入者是本指令，模型禁止手改 learning 块
  - 算不出的字段写 null，不填 0、不编造
  - 快照允许滞后；kb lint 会报告快照过期

注意：T-05 会移除 learning 快照，改为查询时实时计算（OQ-06 裁决）。`,
};

const STABILITY_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [1, 20], [7, 40], [30, 60], [90, 80], [365, 100],
];

function retentionFromStability(stability: number | null): number | null {
  if (typeof stability !== 'number') return null;
  if (stability === 0) return 0;
  if (stability <= 0) return null;
  const last = STABILITY_ANCHORS[STABILITY_ANCHORS.length - 1] as readonly [number, number];
  if (stability >= last[0]) return last[1];
  for (let i = 0; i < STABILITY_ANCHORS.length - 1; i += 1) {
    const [x0, y0] = STABILITY_ANCHORS[i] as readonly [number, number];
    const [x1, y1] = STABILITY_ANCHORS[i + 1] as readonly [number, number];
    if (stability >= x0 && stability <= x1) {
      const t = (Math.log(1 + stability) - Math.log(1 + x0)) / (Math.log(1 + x1) - Math.log(1 + x0));
      return Math.round((y0 + t * (y1 - y0)) * 10) / 10;
    }
  }
  return null;
}

function stateOfStability(stability: number | null, cardStatus: string | undefined): string {
  if (cardStatus === 'retired') return 'mastered';
  if (stability === null) return 'unseen';
  if (stability < 3) return 'weak';
  if (stability < 14) return 'fair';
  if (stability < 90) return 'good';
  return 'mastered';
}

export const syncCommand = defineCliCommand({
  name: 'sync',
  summary: '写入 learning 快照',
  usage: USAGE['sync'] as string,
  help: HELP['sync'] as string,
  args: { ...COMMON_ARGS, bundle: BUNDLE_ARG, slug: stringArg('只同步指定主题') },
  run({ args, workspace }) {
    const root = bundleRoot(workspace, args.bundle);
    const slugFilter = typeof args.slug === 'string' ? args.slug : null;
    const info = nowInfo();
    const updated: unknown[] = [];
    const skipped: unknown[] = [];
    const compatFallbacks: unknown[] = [];

    for (const note of loadConcepts(root)) {
      if (slugFilter && !note.relFromRoot.startsWith(`${slugFilter}/`)) continue;
      const fields = assertNoteContract(note.data, note.relFromRoot);
      const topic = fields.topic;
      const conceptId = fields.concept;
      if (!conceptId) {
        skipped.push({ file: note.relFromRoot, reason: 'no concept' });
        continue;
      }
      if (fields.compatFallback) {
        compatFallbacks.push({ file: note.relFromRoot, concept: conceptId });
      }

      let state: TopicState;
      try {
        state = readState<TopicState>(workspace, topic);
      } catch {
        skipped.push({ file: note.relFromRoot, reason: `state missing: ${topic}` });
        continue;
      }
      const concept = state.concepts[conceptId];
      if (!concept) {
        skipped.push({ file: note.relFromRoot, reason: `concept missing: ${conceptId}` });
        continue;
      }

      const reviews = readJsonl<Review>(reviewsFile(workspace, topic));
      const scored = scoreConcept(state, reviews, conceptId, info.date);

      const cards = cardsOfConcept(state, concept.id);
      const stabilities = cards
        .map((card) => card!.stability)
        .filter((value): value is number => typeof value === 'number');
      const stability = stabilities.length ? Math.round(Math.min(...stabilities) * 10) / 10 : null;
      const cardStatus = cards.length
        ? cards.map((card) => card!.status ?? 'new').sort()[0]
        : 'new';

      const earliestDue = earliestDueOf(state, concept.id);

      const learning = {
        mastery: scored.metrics.mastery.score,
        retention: scored.metrics.retention.score ?? retentionFromStability(stability),
        stability_days: stability,
        due: earliestDue,
        state: stateOfStability(stability, cardStatus),
        at: info.utc,
      };

      const text = readText(note.file);
      const { data, body } = parseFrontmatter(text, note.relFromRoot);
      const before = JSON.stringify(data['learning'] ?? null);
      const after = JSON.stringify(learning);
      if (before === after) {
        skipped.push({ file: note.relFromRoot, reason: 'unchanged' });
        continue;
      }
      data['learning'] = learning;
      writeText(note.file, serializeFrontmatter(data) + body);
      updated.push({ file: note.relFromRoot, learning });
    }

    return { bundle: path.relative(workspace, root).split(path.sep).join('/'), updated, skipped, compatFallbacks };
  },
});
