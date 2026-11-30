import { interval, retrievability } from './fsrs.ts';
import { replayCard } from './srs-model.ts';
import type { Review } from '../schema/review.ts';

/**
 * 候选参数的冻结回放对照（只读）。
 *
 * 这一层不实现任何 FSRS 公式：状态转移走 srs-model 的 replayCard（它内部调用
 * scheduleReview），回忆概率与间隔反解走 fsrs 的 retrievability / interval。
 * 因此「incumbent 与候选谁更好」的比较，与 rate / rebuild 用的是同一套数值路径。
 *
 * 指标只描述调度拟合，不代表学习成效；结果不写回任何状态，也不自动 promote。
 */

const PARAM_COUNT = 21;
const PROB_EPS = 1e-7;
const EPS = 1e-9;
const BUDGET_FACTORS = [0.5, 0.75, 1, 1.5, 2] as const;

export interface BudgetPoint {
  /** 时间预算系数：允许的实际间隔相对计划间隔的倍数。 */
  budget: number;
  /** 该时间预算内按时完成的复习占比。 */
  achievement: number;
}

export interface PolicyMetrics {
  /** 参与 log loss 的复习条数（首次复习没有预测，不计入）。 */
  reviews: number;
  /** 二分类交叉熵：y=1 表示通过（rating >= 2），越低拟合越好。 */
  logLoss: number;
  /** 复习后安排的平均间隔天数，越高表示复习负担越轻。 */
  meanInterval: number;
  /** 预算—达成度曲线：预算越高，可覆盖的调度复习比例越高。 */
  budgetCurve: BudgetPoint[];
}

export interface ComparePoliciesResult {
  incumbent: PolicyMetrics;
  candidate: PolicyMetrics;
  /** 候选不严格优于 incumbent 时为 true；本命令绝不自动替换参数。 */
  keepIncumbent: boolean;
}

function round6(value: number): number {
  return Math.round(value * 1_000_000) / 1_000_000;
}

function assertParams(value: unknown, label: string): readonly number[] {
  if (!Array.isArray(value) || value.length !== PARAM_COUNT
    || value.some((item) => typeof item !== 'number' || !Number.isFinite(item))) {
    throw new Error(label + ' 必须是 ' + PARAM_COUNT + ' 个有限数值的 FSRS 参数');
  }
  return value as readonly number[];
}

function assertReviews(reviews: readonly Review[]): void {
  if (!Array.isArray(reviews)) throw new Error('reviews 必须是数组');
  for (const review of reviews) {
    const elapsed = review.elapsed;
    if (elapsed !== undefined
      && (typeof elapsed !== 'number' || !Number.isFinite(elapsed) || elapsed < 0)) {
      throw new Error(
        'review ' + review.ts + '/' + review.card + ' 的 elapsed 必须为非负天数，收到 ' + JSON.stringify(elapsed),
      );
    }
  }
}

function metricsOf(
  reviews: readonly Review[],
  params: readonly number[],
  retention: number,
): PolicyMetrics {
  const byCard = new Map<string, Review[]>();
  for (const review of reviews) {
    if (!byCard.has(review.card)) byCard.set(review.card, []);
    (byCard.get(review.card) as Review[]).push(review);
  }

  let lossSum = 0;
  let scored = 0;
  let intervalSum = 0;
  let intervalCount = 0;
  const onTime = BUDGET_FACTORS.map(() => 0);

  for (const [cardId, cardReviews] of byCard) {
    const { history } = replayCard({ id: cardId }, cardReviews, retention, params);
    for (const entry of history) {
      intervalSum += interval(retention, entry.stability, params);
      intervalCount += 1;
      if (entry.stabilityBefore === null || entry.stabilityBefore === undefined) continue;
      const predicted = Math.min(
        Math.max(retrievability(entry.elapsed, entry.stabilityBefore, params), PROB_EPS),
        1 - PROB_EPS,
      );
      const passed = entry.rating >= 2 ? 1 : 0;
      lossSum += -(passed * Math.log(predicted) + (1 - passed) * Math.log(1 - predicted));
      scored += 1;
      const planned = interval(retention, entry.stabilityBefore, params);
      for (let i = 0; i < BUDGET_FACTORS.length; i += 1) {
        if (entry.elapsed <= BUDGET_FACTORS[i]! * planned) onTime[i] = (onTime[i] as number) + 1;
      }
    }
  }

  const meanInterval = intervalCount > 0 ? intervalSum / intervalCount : 0;
  const logLoss = scored > 0 ? lossSum / scored : 0;

  return {
    reviews: scored,
    logLoss: round6(logLoss),
    meanInterval: round6(meanInterval),
    budgetCurve: BUDGET_FACTORS.map((budget, index) => ({
      budget,
      achievement: scored > 0 ? round6((onTime[index] as number) / scored) : 0,
    })),
  };
}

function strictlyBetter(candidate: PolicyMetrics, incumbent: PolicyMetrics): boolean {
  const curveOf = (metrics: PolicyMetrics): number[] => metrics.budgetCurve.map((point) => point.achievement);
  const candidateCurve = curveOf(candidate);
  const incumbentCurve = curveOf(incumbent);
  const noWorse = candidate.logLoss <= incumbent.logLoss + EPS
    && candidate.meanInterval >= incumbent.meanInterval - EPS
    && candidateCurve.every((value, index) => value >= (incumbentCurve[index] ?? 0) - EPS);
  const improved = candidate.logLoss < incumbent.logLoss - EPS
    || candidate.meanInterval > incumbent.meanInterval + EPS
    || candidateCurve.some((value, index) => value > (incumbentCurve[index] ?? 0) + EPS);
  return noWorse && improved;
}

/**
 * 对同一批 reviews 分别重放 incumbent 与候选参数，返回对照指标。
 *
 * 纯函数：不读文件、不写状态、不取时钟。reviews 中任一 elapsed < 0 直接抛错，
 * 因为负间隔会让遗忘曲线和状态转移失去意义。
 */
export function comparePolicies(
  reviews: readonly Review[],
  baselineParams: readonly number[],
  candidateParams: readonly number[],
  desiredRetention: number,
): ComparePoliciesResult {
  assertReviews(reviews);
  const baseline = assertParams(baselineParams, 'baselineParams');
  const candidate = assertParams(candidateParams, 'candidateParams');
  if (typeof desiredRetention !== 'number' || !Number.isFinite(desiredRetention)
    || desiredRetention <= 0 || desiredRetention >= 1) {
    throw new Error('desiredRetention 必须是 (0, 1) 内的数值');
  }

  const incumbent = metricsOf(reviews, baseline, desiredRetention);
  const evaluated = metricsOf(reviews, candidate, desiredRetention);
  return {
    incumbent,
    candidate: evaluated,
    keepIncumbent: !strictlyBetter(evaluated, incumbent),
  };
}
