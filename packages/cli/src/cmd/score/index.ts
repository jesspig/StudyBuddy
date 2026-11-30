import fs from 'node:fs';
import path from 'node:path';
import { buildDomain } from '../../lib/domain.ts';
import { COMMON_ARGS, defineCliCommand, enumArg, stringArg } from '../../lib/command.ts';
import { assertSlug, round } from '../../lib/util.ts';
import { nowInfo } from '../../lib/util.ts';
import { readState } from '../../lib/store.ts';
import { readReviews } from '../../lib/srs-model.ts';
import { scoreConcept, scoreTopic } from '../../lib/score.ts';
import { positional } from '../../lib/command.ts';
import type { TopicState } from '../../schema/state.ts';

export const DESCRIPTION = '掌握度与多套评分';

export const USAGE: Record<string, string> = {
  topic: '<topic>  主题级评分表',
  concept: '<topic> <concept>  单知识点评分',
};

export const HELP: Record<string, string> = {
  topic: `topic — 给出一个主题的多套评分表。

任何指标都带 { score|null, n, status }：
  measured     样本 >= 2，score 可用
  unmeasured   没有数据，score 为 null（绝不填 0）
  insufficient 样本 < 2，score 为 null

综合指标：
  coverage            已测概念 / 总概念（%）；已测 = 至少 1 条含 correct 的客观记录
  knowledgeTotal      Σ(掌握度 × 深度) × 100，深度 = min(1, log(1+S)/log(1+365))
  calibration         Brier 校准：high=0.9 / mid=0.6 / low=0.3
  balance             1 - 各模块掌握度变异系数，clamp 到 [0,100]
  generalizationRate  迁移类题正确率 ÷ recall 题正确率

单概念指标：
  mastery / stabilityDays / retention / independence / reviewLoad / difficulty / transferRate

旧记录缺 correct / hint / task 时按「该维度无数据」处理，不推测、不填 0。`,
  concept: `concept — 给出单个知识点的多套评分。

输出形状与 score topic 的 concepts[] 元素一致。
无数据时 score 为 null，绝不填 0。
概念不存在时报错。`,
};

const topicCommand = defineCliCommand({
  name: 'topic',
  summary: '主题评分表',
  usage: USAGE['topic'] as string,
  help: HELP['topic'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug') },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const state = readState<TopicState>(workspace, slug);
    const reviews = readReviews(workspace, slug);
    const today = nowInfo().date;
    return { topic: slug, name: state.name, today, ...scoreTopic(state, reviews, today) };
  },
});

const conceptCommand = defineCliCommand({
  name: 'concept',
  summary: '单概念评分',
  usage: USAGE['concept'] as string,
  help: HELP['concept'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug'), concept: positional('概念 id') },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const conceptId = assertSlug(args.concept, 'concept id');
    const state = readState<TopicState>(workspace, slug);
    const reviews = readReviews(workspace, slug);
    const today = nowInfo().date;
    const scored = scoreConcept(state, reviews, conceptId, today);
    return {
      topic: slug,
      name: state.name,
      today,
      concept: scored.concept,
      module: scored.module,
      metrics: scored.metrics,
    };
  },
});

export default buildDomain({
  name: 'score',
  description: DESCRIPTION,
  commands: { topic: topicCommand, concept: conceptCommand },
  usage: USAGE,
});
