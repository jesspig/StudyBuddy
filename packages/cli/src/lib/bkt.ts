import { clamp } from './util.ts';

/**
 * 贝叶斯知识追踪（Corbett & Anderson 1995）。更新公式：
 *   P(L|correct) = P(L)(1-P(S)) / [ P(L)(1-P(S)) + (1-P(L))P(G) ]
 *   P(L|wrong)   = P(L)P(S)     / [ P(L)P(S)     + (1-P(L))(1-P(G)) ]
 *   P(L_next)    = P(L|obs) + (1 - P(L|obs)) * P(T)
 *
 * 只用「对/错」这类客观信号，信心自评不参与派生（FR-03）。
 * 这不是洁癖：Brier 那一层专门测信心的准确度，若把信心混进掌握度，
 * 就再也分不清「会」与「以为自己会」。
 */

export interface BktParams {
  pL0: number;
  pLearn: number;
  pGuess: number;
  pSlip: number;
}

export const DEFAULT_BKT: BktParams = Object.freeze({
  pL0: 0.3,
  pLearn: 0.15,
  pGuess: 0.2,
  pSlip: 0.1,
});

function normalize(pL: number): number {
  return clamp(pL, 0, 1);
}

export function updateMastery(pL: number, correct: boolean, params: BktParams = DEFAULT_BKT): number {
  const prior = normalize(pL);
  const { pLearn, pGuess, pSlip } = params;
  let posterior: number;
  if (correct) {
    const numerator = prior * (1 - pSlip);
    const denominator = numerator + (1 - prior) * pGuess;
    posterior = denominator === 0 ? 0 : numerator / denominator;
  } else {
    const numerator = prior * pSlip;
    const denominator = numerator + (1 - prior) * (1 - pGuess);
    posterior = denominator === 0 ? 0 : numerator / denominator;
  }
  return normalize(posterior + (1 - posterior) * pLearn);
}

export function replayMastery(observations: readonly boolean[], params: BktParams = DEFAULT_BKT): number {
  let pL = normalize(params.pL0);
  for (const observation of observations) {
    pL = updateMastery(pL, observation === true, params);
  }
  return normalize(pL);
}
