import { describe, expect, test } from 'bun:test';
import {
  DEFAULT_PARAMS,
  MAX_INTERVAL,
  decay,
  factor,
  initDifficulty,
  initStability,
  interval,
  nextDifficulty,
  retrievability,
  stabilityAfterForget,
  stabilityAfterSuccess,
} from '../src/lib/fsrs.ts';
import { DEFAULT_BKT, replayMastery, updateMastery } from '../src/lib/bkt.ts';
import { scoreConcept, scoreTopic } from '../src/lib/score.ts';
import type { TopicState } from '../src/schema/state.ts';

/**
 * 内核等价测试。
 *
 * 这些用例逐条对应 `.agents/scripts/test/run.mjs` 的前 17 项，断言文字与判定阈值
 * 一律照搬，没有「顺手放宽」。原因很简单：迁移的价值在于可对照，
 * 一旦改了阈值，后面对不上时就分不清是谁的问题。
 */

describe('FSRS 调度器', () => {
  test('R(S, S) === 0.9 for every stability', () => {
    for (const S of [0.5, 1, 5, 20, 100, 1000]) {
      const r = retrievability(S, S);
      expect(Math.abs(r - 0.9)).toBeLessThan(1e-6);
    }
  });

  test('I(0.9, S) rounds back to S for integer stability', () => {
    for (const S of [1, 2, 3, 10, 50, 365]) {
      expect(interval(0.9, S)).toBe(S);
    }
  });

  test('FACTOR is positive and DECAY is negative', () => {
    expect(factor()).toBeGreaterThan(0);
    expect(decay()).toBeLessThan(0);
  });

  test('initial stability increases with rating', () => {
    expect(initStability(1)).toBeLessThan(initStability(2));
    expect(initStability(2)).toBeLessThan(initStability(3));
    expect(initStability(3)).toBeLessThan(initStability(4));
  });

  test('initial difficulty stays within [1, 10]', () => {
    for (const rating of [1, 2, 3, 4]) {
      const d = initDifficulty(rating);
      expect(d).toBeGreaterThanOrEqual(1);
      expect(d).toBeLessThanOrEqual(10);
    }
  });

  test('difficulty update stays within [1, 10]', () => {
    for (const d of [1, 10]) {
      for (const rating of [1, 2, 3, 4]) {
        const next = nextDifficulty(d, rating);
        expect(next).toBeGreaterThanOrEqual(1);
        expect(next).toBeLessThanOrEqual(10);
      }
    }
  });

  test('successful review never lowers stability', () => {
    for (const S of [1, 10, 100]) {
      for (const D of [3, 7]) {
        expect(stabilityAfterSuccess(S, D, 0.8, 2, 5)).toBeGreaterThanOrEqual(S);
        expect(stabilityAfterSuccess(S, D, 0.8, 3, 5)).toBeGreaterThanOrEqual(S);
        expect(stabilityAfterSuccess(S, D, 0.8, 4, 5)).toBeGreaterThanOrEqual(S);
      }
    }
  });

  test('forgetting lowers stability', () => {
    for (const S of [5, 20, 100]) {
      for (const D of [3, 7]) {
        expect(stabilityAfterForget(S, D, 0.8)).toBeLessThan(S);
      }
    }
  });

  test('forgetting respects the post-lapse ceiling', () => {
    const cap = (S: number): number => S / Math.exp(DEFAULT_PARAMS[17]! * DEFAULT_PARAMS[18]!);
    for (const S of [5, 20, 100]) {
      const next = stabilityAfterForget(S, 5, 0.8);
      expect(next).toBeLessThanOrEqual(cap(S) + 1e-9);
      expect(next).toBeGreaterThan(0);
    }
  });

  test('interval is clamped to [1, MAX_INTERVAL]', () => {
    expect(interval(0.99, 0.0001)).toBe(1);
    expect(interval(0.5, 1e9)).toBe(MAX_INTERVAL);
  });
});

describe('贝叶斯知识追踪', () => {
  test('observing correct raises mastery', () => {
    const before = 0.3;
    expect(updateMastery(before, true)).toBeGreaterThan(before);
  });

  test('observing wrong lowers mastery', () => {
    const before = 0.7;
    expect(updateMastery(before, false)).toBeLessThan(before);
  });

  test('stays within [0, 1] at the boundaries and never divides by zero', () => {
    for (const pL of [0, 0.5, 1]) {
      for (const correct of [true, false]) {
        const next = updateMastery(pL, correct);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThanOrEqual(1);
      }
    }
    expect(Number.isFinite(updateMastery(0, true, { ...DEFAULT_BKT, pGuess: 0 }))).toBe(true);
    expect(Number.isFinite(updateMastery(1, false, { ...DEFAULT_BKT, pSlip: 0 }))).toBe(true);
  });

  test('an all-correct sequence converges near 1', () => {
    const observations = Array.from({ length: 30 }, () => true);
    expect(replayMastery(observations)).toBeGreaterThan(0.99);
  });
});

function freshState(): TopicState {
  return {
    topic: 'fresh',
    name: 'Fresh',
    desiredRetention: 0.9,
    params: null,
    modules: { 'm-1': { id: 'm-1', name: 'M', concepts: ['c-1'] } },
    concepts: { 'c-1': { id: 'c-1', name: 'C', module: 'm-1', prereq: [], links: [], cards: ['k-0001'] } },
    cards: { 'k-0001': { id: 'k-0001', concept: 'c-1', stability: null, difficulty: null } },
  };
}

describe('评分', () => {
  test('a fresh topic is unmeasured with coverage zero', () => {
    const result = scoreTopic(freshState(), [], '2026-10-08');
    expect(result.coverage.score).toBe(0);
    expect(result.coverage.measured).toBe(0);
    expect(result.concepts[0]?.metrics.mastery.status).toBe('unmeasured');
    expect(result.knowledgeTotal.status).toBe('unmeasured');
    expect(result.calibration.status).toBe('unmeasured');
    expect(result.balance.status).toBe('unmeasured');
    expect(result.generalizationRate.status).toBe('unmeasured');
  });

  test('mastery and knowledge total have values after objective reviews', () => {
    const state: TopicState = {
      topic: 'measured',
      name: 'Measured',
      desiredRetention: 0.9,
      params: null,
      modules: { 'm-1': { id: 'm-1', name: 'M', concepts: ['c-1', 'c-2'] } },
      concepts: {
        'c-1': { id: 'c-1', name: 'C1', module: 'm-1', prereq: [], links: [], cards: ['k-0001'] },
        'c-2': { id: 'c-2', name: 'C2', module: 'm-1', prereq: [], links: [], cards: ['k-0002'] },
      },
      cards: {
        'k-0001': { id: 'k-0001', concept: 'c-1', stability: 10, difficulty: 5 },
        'k-0002': { id: 'k-0002', concept: 'c-2', stability: 20, difficulty: 4 },
      },
    };
    const reviews = [];
    for (const card of ['k-0001', 'k-0002']) {
      for (let day = 1; day <= 3; day += 1) {
        reviews.push({
          ts: `2026-10-0${day}T00:00:00Z`,
          card,
          rating: 3,
          correct: true,
          hint: 0,
          task: 'recall',
          conf: 'high',
        });
      }
    }
    const result = scoreTopic(state, reviews, '2026-10-08');
    const mastery = result.concepts[0]!.metrics.mastery;
    expect(mastery.status).toBe('measured');
    expect(mastery.score!).toBeGreaterThan(0);
    expect(mastery.score!).toBeLessThanOrEqual(100);
    expect(result.coverage.score).toBe(100);
    expect(result.knowledgeTotal.status).toBe('measured');
    expect(result.knowledgeTotal.score!).toBeGreaterThan(0);
    const single = scoreConcept(state, reviews, 'c-1', '2026-10-08');
    expect(single.metrics.transferRate.status).toBe('unmeasured');
  });

  test('Brier flags overconfidence when confident and wrong', () => {
    const state: TopicState = {
      topic: 'brier',
      name: 'Brier',
      desiredRetention: 0.9,
      params: null,
      modules: { 'm-1': { id: 'm-1', name: 'M', concepts: ['c-1'] } },
      concepts: { 'c-1': { id: 'c-1', name: 'C', module: 'm-1', prereq: [], links: [], cards: ['k-0001'] } },
      cards: { 'k-0001': { id: 'k-0001', concept: 'c-1', stability: null, difficulty: null } },
    };
    const reviews = [
      { ts: '2026-10-01T00:00:00Z', card: 'k-0001', rating: 1, correct: false, conf: 'high' },
      { ts: '2026-10-02T00:00:00Z', card: 'k-0001', rating: 1, correct: false, conf: 'high' },
    ];
    const result = scoreTopic(state, reviews, '2026-10-08');
    expect(result.calibration.status).toBe('measured');
    expect(result.calibration.accuracy).toBe(0);
    expect(result.calibration.meanConfidence).toBe(0.9);
    expect(result.calibration.overconfidence!).toBeGreaterThan(0);
    expect(result.calibration.brier!).toBeGreaterThan(0);
  });
});
