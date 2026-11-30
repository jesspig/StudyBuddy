import {
  DEFAULT_DESIRED_RETENTION,
  DEFAULT_PARAMS,
  interval,
} from './fsrs.ts';
import { clamp, round } from './util.ts';
import { DEFAULT_BKT, replayMastery } from './bkt.ts';
import type { Concept, TopicState } from '../schema/state.ts';
import { conceptsOfModule, cardsOfConcept, modulesOf } from './graph.ts';
import type { Review } from '../schema/review.ts';

/**
 * 评分：把客观信号折算成可比较的指标。
 *
 * 三条纪律写在代码里而不是文档里：
 * 1. 每个指标都带 `n` 与 `status`。样本不足就是 `insufficient`，没数据就是 `unmeasured`；
 *    绝不用 0 冒充「没测过」——那会让「没复习」看起来像「考砸了」。
 * 2. 掌握度只由对错序列派生（BKT），信心自评单独进 Brier 校准层。
 * 3. 本文件是纯函数，不读文件、不看时钟；数据由调用方传入，便于测试与重放。
 */

const TRANSFER_TASKS = new Set(['transfer', 'discrimination', 'synthesis']);
const CONFIDENCE: Readonly<Record<string, number>> = Object.freeze({ high: 0.9, mid: 0.6, low: 0.3 });

/** 锚定式对数归一：0d→0，1d→20，7d→40，30d→60，90d→80，365d→100。 */
const RETENTION_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 20],
  [7, 40],
  [30, 60],
  [90, 80],
  [365, 100],
];

export type MetricStatus = 'measured' | 'insufficient' | 'unmeasured';

export interface Metric {
  score: number | null;
  n: number;
  status: MetricStatus;
}

export interface CoverageMetric extends Metric {
  measured: number;
  total: number;
}

export interface Calibration {
  score: number | null;
  n: number;
  status: MetricStatus;
  brier: number | null;
  calibrationScore: number | null;
  meanConfidence: number | null;
  accuracy: number | null;
  overconfidence: number | null;
}

export interface ConceptMetrics {
  mastery: Metric;
  stabilityDays: Metric;
  retention: Metric;
  independence: Metric;
  reviewLoad: Metric;
  difficulty: Metric;
  transferRate: Metric;
}

export interface ConceptScore {
  concept: string;
  name: string;
  module: string;
  metrics: ConceptMetrics;
}

export interface TopicScore {
  coverage: CoverageMetric;
  knowledgeTotal: Metric;
  calibration: Calibration;
  balance: Metric;
  generalizationRate: Metric;
  concepts: ConceptScore[];
}

function metric(score: number | null, n: number): Metric {
  if (n >= 2) return { score: score === null ? null : score, n, status: 'measured' };
  if (n === 1) return { score: null, n, status: 'insufficient' };
  return { score: null, n: 0, status: 'unmeasured' };
}

function retentionScore(stabilityDays: number): number {
  const x = Math.log1p(Math.max(0, stabilityDays));
  let previous = RETENTION_ANCHORS[0]!;
  for (const anchor of RETENTION_ANCHORS) {
    const ax = Math.log1p(anchor[0]);
    const px = Math.log1p(previous[0]);
    if (x <= ax) {
      if (ax === px) return anchor[1];
      return previous[1] + ((x - px) / (ax - px)) * (anchor[1] - previous[1]);
    }
    previous = anchor;
  }
  return RETENTION_ANCHORS[RETENTION_ANCHORS.length - 1]![1];
}

function paramsOf(state: TopicState): readonly number[] {
  return state.params && state.params.length ? state.params : DEFAULT_PARAMS;
}

function retentionOf(state: TopicState): number {
  return state.desiredRetention ?? DEFAULT_DESIRED_RETENTION;
}

function cardsOf(state: TopicState, concept: Concept) {
  return cardsOfConcept(state, concept.id);
}

function stabilitiesOf(cards: ReadonlyArray<{ stability?: number | null }>): number[] {
  return cards
    .map((card) => card.stability)
    .filter((value): value is number => typeof value === 'number');
}

function objectiveObservations(reviews: readonly Review[]): boolean[] {
  return [...reviews]
    .sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0))
    .filter((review) => typeof review.correct === 'boolean')
    .map((review) => review.correct as boolean);
}

function hasOwn(object: Readonly<Record<string, unknown>>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

export function scoreConcept(
  state: TopicState,
  reviews: readonly Review[],
  conceptId: string,
  _today: string,
): ConceptScore {
  const concept = state.concepts[conceptId];
  if (!concept) throw new Error(`concept not found: ${conceptId}`);
  const params = paramsOf(state);
  const retention = retentionOf(state);
  const cards = cardsOf(state, concept);
  const cardIds = new Set(cards.map((card) => card.id));
  const cardReviews = reviews.filter((review) => cardIds.has(review.card));
  const stabilities = stabilitiesOf(cards);

  const observations = objectiveObservations(cardReviews);
  const mastery = metric(
    observations.length ? round(replayMastery(observations, DEFAULT_BKT) * 100, 1) : null,
    observations.length,
  );

  const minStability = stabilities.length ? Math.min(...stabilities) : null;
  const stabilityDays = metric(minStability === null ? null : round(minStability, 1), stabilities.length);
  const retentionMetric = metric(
    minStability === null ? null : round(retentionScore(minStability), 1),
    stabilities.length,
  );

  const hints = cardReviews
    .map((review) => review.hint)
    .filter((value): value is number => typeof value === 'number');
  const independence = metric(
    hints.length ? round((1 - hints.reduce((sum, value) => sum + value, 0) / hints.length / 3) * 100, 1) : null,
    hints.length,
  );

  const intervals = cards
    .filter((card) => typeof card.stability === 'number')
    .map((card) => interval(retention, card.stability as number, params));
  const reviewLoad = metric(
    intervals.length ? round(intervals.reduce((sum, value) => sum + 1 / value, 0), 4) : null,
    intervals.length,
  );

  const difficulties = cards
    .map((card) => card.difficulty)
    .filter((value): value is number => typeof value === 'number');
  const difficulty = metric(
    difficulties.length
      ? round(difficulties.reduce((sum, value) => sum + value, 0) / difficulties.length, 2)
      : null,
    difficulties.length,
  );

  const transferReviews = cardReviews.filter(
    (review) => TRANSFER_TASKS.has(review.task as string) && typeof review.correct === 'boolean',
  );
  const transferRate = metric(
    transferReviews.length
      ? round((transferReviews.filter((review) => review.correct).length / transferReviews.length) * 100, 1)
      : null,
    transferReviews.length,
  );

  return {
    concept: conceptId,
    name: concept.name,
    module: concept.module,
    metrics: { mastery, stabilityDays, retention: retentionMetric, independence, reviewLoad, difficulty, transferRate },
  };
}

export function scoreTopic(state: TopicState, reviews: readonly Review[], _today: string): TopicScore {
  const conceptIds = Object.keys(state.concepts);
  const concepts = conceptIds.map((id) => scoreConcept(state, reviews, id, _today));
  const byId = new Map(concepts.map((concept) => [concept.concept, concept]));
  const total = concepts.length;
  const tested = concepts.filter((concept) => concept.metrics.mastery.n >= 1).length;
  const coverage: CoverageMetric = {
    score: total ? round((tested / total) * 100, 1) : null,
    n: tested,
    status: total ? 'measured' : 'unmeasured',
    measured: tested,
    total,
  };

  let knowledgeSum = 0;
  let knowledgeCount = 0;
  for (const concept of Object.values(state.concepts)) {
    const mastery = byId.get(concept.id)?.metrics.mastery;
    if (!mastery || mastery.status !== 'measured') continue;
    const stabilities = stabilitiesOf(cardsOf(state, concept));
    const stability = stabilities.length ? Math.min(...stabilities) : 0;
    const depth = Math.min(1, Math.log1p(stability) / Math.log1p(365));
    knowledgeSum += ((mastery.score as number) / 100) * depth;
    knowledgeCount += 1;
  }
  const knowledgeTotal = metric(knowledgeCount ? round(knowledgeSum * 100, 1) : null, knowledgeCount);

  const calibrationReviews = reviews.filter(
    (review) => typeof review.conf === 'string' && hasOwn(CONFIDENCE, review.conf) && typeof review.correct === 'boolean',
  );
  const calibrationCount = calibrationReviews.length;
  let calibration: Calibration;
  if (calibrationCount >= 1) {
    const probabilities: number[] = calibrationReviews.map((review) => CONFIDENCE[review.conf as string] as number);
    const outcomes: number[] = calibrationReviews.map((review) => (review.correct ? 1 : 0));
    const brier = probabilities.reduce((sum, p, i) => sum + (p - (outcomes[i] as number)) ** 2, 0) / calibrationCount;
    const meanConfidence = probabilities.reduce((sum, value) => sum + value, 0) / calibrationCount;
    const accuracy = outcomes.reduce((sum, value) => sum + value, 0) / calibrationCount;
    calibration = {
      score: calibrationCount >= 2 ? round(1 - brier, 4) : null,
      n: calibrationCount,
      status: calibrationCount >= 2 ? 'measured' : 'insufficient',
      brier: round(brier, 4),
      calibrationScore: round(1 - brier, 4),
      meanConfidence: round(meanConfidence, 4),
      accuracy: round(accuracy, 4),
      overconfidence: round(meanConfidence - accuracy, 4),
    };
  } else {
    calibration = {
      score: null,
      n: 0,
      status: 'unmeasured',
      brier: null,
      calibrationScore: null,
      meanConfidence: null,
      accuracy: null,
      overconfidence: null,
    };
  }

  const moduleMeans: number[] = [];
  for (const module of modulesOf(state)) {
    const values = conceptsOfModule(state, module.id)
      .map((concept) => byId.get(concept.id))
      .filter((concept): concept is ConceptScore => Boolean(concept) && concept!.metrics.mastery.status === 'measured')
      .map((concept) => concept.metrics.mastery.score as number);
    if (values.length) moduleMeans.push(values.reduce((sum, value) => sum + value, 0) / values.length);
  }
  let balance: Metric;
  if (moduleMeans.length >= 2) {
    const mean = moduleMeans.reduce((sum, value) => sum + value, 0) / moduleMeans.length;
    const variance = moduleMeans.reduce((sum, value) => sum + (value - mean) ** 2, 0) / moduleMeans.length;
    const coefficient = mean === 0 ? 0 : Math.sqrt(variance) / mean;
    balance = { score: round(clamp(1 - coefficient, 0, 1) * 100, 1), n: moduleMeans.length, status: 'measured' };
  } else {
    balance = {
      score: null,
      n: moduleMeans.length,
      status: moduleMeans.length === 1 ? 'insufficient' : 'unmeasured',
    };
  }

  const generalization = reviews.filter(
    (review) => TRANSFER_TASKS.has(review.task as string) && typeof review.correct === 'boolean',
  );
  const recall = reviews.filter(
    (review) => review.task === 'recall' && typeof review.correct === 'boolean',
  );
  let generalizationRate: Metric;
  if (recall.length === 0 || generalization.length === 0) {
    generalizationRate = { score: null, n: generalization.length, status: 'unmeasured' };
  } else {
    const recallRate = recall.filter((review) => review.correct).length / recall.length;
    if (recallRate === 0) {
      generalizationRate = { score: null, n: generalization.length, status: 'unmeasured' };
    } else {
      const value = generalization.filter((review) => review.correct).length / generalization.length;
      generalizationRate = metric(round((value / recallRate) * 100, 1), generalization.length);
    }
  }

  return { coverage, knowledgeTotal, calibration, balance, generalizationRate, concepts };
}
