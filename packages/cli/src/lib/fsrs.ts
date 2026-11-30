/**
 * FSRS-6 调度器。
 *
 * 公式与 21 个参数的顺序严格沿用 FSRS-6 参考实现（open-spaced-repetition / py-fsrs），
 * 不做任何「顺手优化」：这一层是等价基线，任何数值改动都必须单独论证。
 *
 * 迁移纪律：本文件从旧 Node 实现逐行移植，变量顺序、幂运算结合方式都保持不变，
 * 因为浮点结果对运算顺序敏感。旧实现已随 `.agents/` 删除，
 * 需要对照时从 commit `0143965` 取回（`git show 0143965:.agents/scripts/lib/fsrs.mjs`）。
 */

export const DEFAULT_PARAMS: readonly number[] = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666,
  0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658,
  0.1542,
];

export const STABILITY_MIN = 0.001;
export const DIFFICULTY_MIN = 1.0;
export const DIFFICULTY_MAX = 10.0;
export const MAX_INTERVAL = 36500;
export const DEFAULT_DESIRED_RETENTION = 0.9;

export const RATING = Object.freeze({ again: 1, hard: 2, good: 3, easy: 4 });
export const STATUS = Object.freeze({
  new: 'new',
  learning: 'learning',
  review: 'review',
  relearning: 'relearning',
  retired: 'retired',
});

export type RatingWord = keyof typeof RATING;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** DECAY = -w20（w20 在参数向量里按正数存放）。 */
export function decay(params: readonly number[] = DEFAULT_PARAMS): number {
  return -params[20]!;
}

/** FACTOR 解得 R(S, S) = 0.9，即 FACTOR = 0.9 ** (1 / DECAY) - 1。 */
export function factor(params: readonly number[] = DEFAULT_PARAMS): number {
  const d = decay(params);
  return 0.9 ** (1 / d) - 1;
}

/** 幂律遗忘曲线 R(t, S) = (1 + FACTOR * t / S) ** DECAY。 */
export function retrievability(
  elapsedDays: number,
  stability: number,
  params: readonly number[] = DEFAULT_PARAMS,
): number {
  return (1 + factor(params) * elapsedDays / stability) ** decay(params);
}

/** 反解召回曲线，四舍五入到整天并夹在 [1, MAX_INTERVAL]。 */
export function interval(
  retention: number,
  stability: number,
  params: readonly number[] = DEFAULT_PARAMS,
): number {
  const raw = (stability / factor(params)) * (retention ** (1 / decay(params)) - 1);
  return clamp(Math.round(raw), 1, MAX_INTERVAL);
}

/** S0(G) = w[G-1]，G 取 1..4。 */
export function initStability(rating: number, params: readonly number[] = DEFAULT_PARAMS): number {
  return Math.max(params[rating - 1]!, STABILITY_MIN);
}

/** D0(G) = w4 - exp(w5 * (G - 1)) + 1，夹在 [1, 10]。 */
export function initDifficulty(rating: number, params: readonly number[] = DEFAULT_PARAMS): number {
  return clamp(params[4]! - Math.exp(params[5]! * (rating - 1)) + 1, DIFFICULTY_MIN, DIFFICULTY_MAX);
}

/** D1 = 向两端线性阻尼，D2 = 向 D0(4) 均值回归。 */
export function nextDifficulty(
  difficulty: number,
  rating: number,
  params: readonly number[] = DEFAULT_PARAMS,
): number {
  const delta = -params[6]! * (rating - 3);
  const damped = difficulty + delta * (10 - difficulty) / 9;
  const regressed = params[7]! * initDifficulty(4, params) + (1 - params[7]!) * damped;
  return clamp(regressed, DIFFICULTY_MIN, DIFFICULTY_MAX);
}

/** 成功回忆（G ∈ {2,3,4}）；同日重复走短期公式。 */
export function stabilityAfterSuccess(
  stability: number,
  difficulty: number,
  recall: number,
  rating: number,
  elapsedDays: number,
  params: readonly number[] = DEFAULT_PARAMS,
): number {
  if (elapsedDays === 0) {
    return Math.max(
      stability * Math.exp(params[17]! * (rating - 3 + params[18]!)) * (stability ** (-params[19]!)),
      STABILITY_MIN,
    );
  }
  const hardPenalty = rating === 2 ? params[15]! : 1;
  const easyBonus = rating === 4 ? params[16]! : 1;
  const growth = 1
    + Math.exp(params[8]!)
    * (11 - difficulty)
    * (stability ** (-params[9]!))
    * (Math.exp(params[10]! * (1 - recall)) - 1)
    * hardPenalty
    * easyBonus;
  return Math.max(stability * growth, STABILITY_MIN);
}

/** 遗忘（G === 1）；上限为 S / exp(w17 * w18)。 */
export function stabilityAfterForget(
  stability: number,
  difficulty: number,
  recall: number,
  params: readonly number[] = DEFAULT_PARAMS,
): number {
  const value = Math.min(
    params[11]!
      * (difficulty ** (-params[12]!))
      * ((stability + 1) ** params[13]! - 1)
      * Math.exp(params[14]! * (1 - recall)),
    stability / Math.exp(params[17]! * params[18]!),
  );
  return Math.max(value, STABILITY_MIN);
}

export interface SchedulableCard {
  status?: string | undefined;
  stability?: number | null | undefined;
  difficulty?: number | null | undefined;
  lapses?: number | undefined;
}

export interface ScheduleResult {
  stability: number;
  difficulty: number;
  status: string;
  lapses: number;
  retr: number | null;
}

/**
 * 纯状态转移，被增量评分与重建重放共用。
 * 共用的意义在于：增量与重放必须走同一条代码路径，否则「rebuild 幂等」就是个巧合。
 */
export function scheduleReview(
  card: SchedulableCard,
  rating: number,
  elapsedDays: number,
  params: readonly number[] = DEFAULT_PARAMS,
): ScheduleResult {
  const isNew = card.status === 'new' || card.stability === null || card.stability === undefined;
  let stability: number;
  let difficulty: number;
  let status: string;
  let lapses = card.lapses ?? 0;
  let recall: number | null = null;

  if (isNew) {
    stability = initStability(rating, params);
    difficulty = initDifficulty(rating, params);
  } else {
    // 类型收窄在这里失效：isNew 是个布尔变量，编译器无法据此推断 card.stability 非空。
    // 断言是安全的，因为 isNew 的定义已经排除了 null 与 undefined。
    const beforeStability = card.stability as number;
    const beforeDifficulty = card.difficulty as number;
    recall = retrievability(elapsedDays, beforeStability, params);
    if (rating === 1) {
      stability = stabilityAfterForget(beforeStability, beforeDifficulty, recall, params);
    } else {
      stability = stabilityAfterSuccess(
        beforeStability,
        beforeDifficulty,
        recall,
        rating,
        elapsedDays,
        params,
      );
    }
    difficulty = nextDifficulty(beforeDifficulty, rating, params);
  }

  if (rating === 1) {
    status = isNew ? 'learning' : 'relearning';
    lapses += 1;
  } else {
    status = 'review';
  }

  return { stability, difficulty, status, lapses, retr: recall };
}
