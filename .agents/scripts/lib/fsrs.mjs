// FSRS-6 scheduler. Formulas and the 21-parameter ordering follow the
// FSRS-6 reference implementation (open-spaced-repetition / py-fsrs).
export const DEFAULT_PARAMS = [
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

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

// DECAY = -w20 (w20 is stored positive in the parameter vector).
export function decay(params = DEFAULT_PARAMS) {
  return -params[20];
}

// FACTOR solves R(S, S) = 0.9, i.e. FACTOR = 0.9 ** (1 / DECAY) - 1.
export function factor(params = DEFAULT_PARAMS) {
  const d = decay(params);
  return 0.9 ** (1 / d) - 1;
}

// Power-law forgetting curve R(t, S) = (1 + FACTOR * t / S) ** DECAY.
export function retrievability(elapsedDays, stability, params = DEFAULT_PARAMS) {
  return (1 + factor(params) * elapsedDays / stability) ** decay(params);
}

// Inverse recall curve, rounded to whole days, clamped to [1, MAX_INTERVAL].
export function interval(retention, stability, params = DEFAULT_PARAMS) {
  const raw = (stability / factor(params)) * (retention ** (1 / decay(params)) - 1);
  return clamp(Math.round(raw), 1, MAX_INTERVAL);
}

// S0(G) = w[G-1], G in 1..4.
export function initStability(rating, params = DEFAULT_PARAMS) {
  return Math.max(params[rating - 1], STABILITY_MIN);
}

// D0(G) = w4 - exp(w5 * (G - 1)) + 1, clamped to [1, 10].
export function initDifficulty(rating, params = DEFAULT_PARAMS) {
  return clamp(params[4] - Math.exp(params[5] * (rating - 1)) + 1, DIFFICULTY_MIN, DIFFICULTY_MAX);
}

// D1 = linear damping toward the extremes, D2 = mean reversion to D0(4).
export function nextDifficulty(difficulty, rating, params = DEFAULT_PARAMS) {
  const delta = -params[6] * (rating - 3);
  const damped = difficulty + delta * (10 - difficulty) / 9;
  const regressed = params[7] * initDifficulty(4, params) + (1 - params[7]) * damped;
  return clamp(regressed, DIFFICULTY_MIN, DIFFICULTY_MAX);
}

// Successful recall (G in {2,3,4}); same-day repeat uses the short-term formula.
export function stabilityAfterSuccess(stability, difficulty, recall, rating, elapsedDays, params = DEFAULT_PARAMS) {
  if (elapsedDays === 0) {
    return Math.max(
      stability * Math.exp(params[17] * (rating - 3 + params[18])) * (stability ** (-params[19])),
      STABILITY_MIN,
    );
  }
  const hardPenalty = rating === 2 ? params[15] : 1;
  const easyBonus = rating === 4 ? params[16] : 1;
  const growth = 1
    + Math.exp(params[8])
    * (11 - difficulty)
    * (stability ** (-params[9]))
    * (Math.exp(params[10] * (1 - recall)) - 1)
    * hardPenalty
    * easyBonus;
  return Math.max(stability * growth, STABILITY_MIN);
}

// Forgetting (G === 1); capped by the post-lapse ceiling S / exp(w17 * w18).
export function stabilityAfterForget(stability, difficulty, recall, params = DEFAULT_PARAMS) {
  const value = Math.min(
    params[11]
      * (difficulty ** (-params[12]))
      * ((stability + 1) ** params[13] - 1)
      * Math.exp(params[14] * (1 - recall)),
    stability / Math.exp(params[17] * params[18]),
  );
  return Math.max(value, STABILITY_MIN);
}

// Pure state transition used by both incremental rating and rebuild replay.
export function scheduleReview(card, rating, elapsedDays, params = DEFAULT_PARAMS) {
  const isNew = card.status === 'new' || card.stability == null;
  let stability;
  let difficulty;
  let status;
  let lapses = card.lapses ?? 0;
  let recall = null;

  if (isNew) {
    stability = initStability(rating, params);
    difficulty = initDifficulty(rating, params);
  } else {
    recall = retrievability(elapsedDays, card.stability, params);
    if (rating === 1) {
      stability = stabilityAfterForget(card.stability, card.difficulty, recall, params);
    } else {
      stability = stabilityAfterSuccess(card.stability, card.difficulty, recall, rating, elapsedDays, params);
    }
    difficulty = nextDifficulty(card.difficulty, rating, params);
  }

  if (rating === 1) {
    status = isNew ? 'learning' : 'relearning';
    lapses += 1;
  } else {
    status = 'review';
  }

  return { stability, difficulty, status, lapses, retr: recall };
}
