import { clamp } from './util.mjs';

// Bayesian Knowledge Tracing (Corbett & Anderson 1995). Update formulas:
//   P(L|correct) = P(L)(1-P(S)) / [ P(L)(1-P(S)) + (1-P(L))P(G) ]
//   P(L|wrong)   = P(L)P(S)     / [ P(L)P(S)     + (1-P(L))(1-P(G)) ]
//   P(L_next)    = P(L|obs) + (1 - P(L|obs)) * P(T)
export const DEFAULT_BKT = Object.freeze({
  pL0: 0.3,
  pLearn: 0.15,
  pGuess: 0.2,
  pSlip: 0.1,
});

function normalize(pL) {
  return clamp(pL, 0, 1);
}

export function updateMastery(pL, correct, params = DEFAULT_BKT) {
  const prior = normalize(pL);
  const { pLearn, pGuess, pSlip } = params;
  let posterior;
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

export function replayMastery(observations, params = DEFAULT_BKT) {
  let pL = normalize(params.pL0);
  for (const observation of observations) {
    pL = updateMastery(pL, observation === true, params);
  }
  return normalize(pL);
}
