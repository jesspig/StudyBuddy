import { assertSlug, nowInfo } from '../../lib/util.mjs';
import { readState } from '../../lib/store.mjs';
import { readReviews } from '../../lib/srs-model.mjs';
import { scoreConcept } from '../../lib/score.mjs';

export const USAGE = '<topic> <concept>          单知识点评分';

export const HELP = `concept — 给出单个知识点的多套评分。

用法：
  node .agents/scripts/main.mjs score concept <topic> <conceptId> [--workspace <目录>]

行为（只读）：
  只针对指定概念计算指标，输出形状与 score topic 的 concepts[] 元素一致。
  任何指标都带 { score|null, n, status }：measured / unmeasured / insufficient；
  无数据时 score 为 null，绝不填 0。

  指标：
    mastery         BKT P(L)×100（只用含 correct 的客观记录回放）
    stabilityDays   概念卡片的最小 stability（天）
    retention       stability 的对数归一（0d→0、1d→20、7d→40、30d→60、90d→80、365d→100）
    independence    1 - 平均 hint/3，映射到 0–100
    reviewLoad      Σ(1/interval)，次/天
    difficulty      平均 FSRS D
    transferRate    task 为 transfer/discrimination/synthesis 的记录正确率（%）

输出：
  { topic, name, today, concept, module, metrics }

注意：
  概念不存在时报 concept not found。`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const conceptId = assertSlug(positionals[1], 'concept id');
  const state = readState(workspace, slug);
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
}
