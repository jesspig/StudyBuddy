import { assertSlug, nowInfo } from '../../lib/util.mjs';
import { readState } from '../../lib/store.mjs';
import { readReviews } from '../../lib/srs-model.mjs';
import { scoreTopic } from '../../lib/score.mjs';

export const USAGE = '<topic> [--json]          主题级评分表';

export const HELP = `topic — 给出一个主题的多套评分表。

用法：
  node .agents/scripts/main.mjs score topic <topic> [--json] [--workspace <目录>]

行为（只读）：
  读取 state 与 reviews，程序化计算各维度得分；评分表永远并列 coverage。
  任何指标都带 { score|null, n, status }，其中 status 为：
    measured     样本 >= 2，score 可用；
    unmeasured   没有数据，score 为 null（绝不填 0）；
    insufficient 样本 < 2，score 为 null。

  综合指标：
    coverage            已测概念 / 总概念（%）。已测 = 该概念至少有 1 条含 correct
                        的客观记录。coverage 本身始终给出分数，不参与 insufficient。
    knowledgeTotal      无上限：Σ_concept(掌握度×深度×1)×100。深度 =
                        min(1, log(1+S)/log(1+365))，S 取该概念卡片最小 stability，
                        无 stability 按 0。掌握度取 BKT 的 P(L)（0–1）。
    calibration         Brier 校准：high=0.9 / mid=0.6 / low=0.3；含 brier、
                        calibrationScore=1-brier、meanConfidence、accuracy、
                        overconfidence=meanConfidence-accuracy。
    balance             1 - 各模块掌握度变异系数，clamp 到 [0,100]。
    generalizationRate  迁移/辨别/综合题正确率 ÷ recall 题正确率；recall 分母为 0
                        或无 recall 数据时为 null。

  单概念指标（concepts[].metrics）：
    mastery         BKT P(L)×100
    stabilityDays   概念卡片的最小 stability（天）
    retention       stability 的对数归一（0d→0、1d→20、7d→40、30d→60、90d→80、365d→100）
    independence    1 - 平均 hint/3，映射到 0–100
    reviewLoad      Σ(1/interval)，次/天
    difficulty      平均 FSRS D
    transferRate    task 为 transfer/discrimination/synthesis 的记录正确率（%）

  说明：旧 reviews 缺少 correct / hint / task 等字段时按“该维度无数据”处理，
  不推测、不填 0。

输出：
  { topic, name, today, coverage, knowledgeTotal, calibration, balance,
    generalizationRate, concepts[] }`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const state = readState(workspace, slug);
  const reviews = readReviews(workspace, slug);
  const today = nowInfo().date;
  return { topic: slug, name: state.name, today, ...scoreTopic(state, reviews, today) };
}
