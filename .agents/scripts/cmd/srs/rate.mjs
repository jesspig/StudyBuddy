import path from 'node:path';
import { RATING, interval, scheduleReview } from '../../lib/fsrs.mjs';
import { addDays, assertSlug, diffDays, nowInfo, round } from '../../lib/util.mjs';
import { appendJsonl, readState, topicDir } from '../../lib/store.mjs';
import { appendSession, paramsOf, readReviews, retentionOf, saveState } from '../../lib/srs-model.mjs';

const TASKS = ['recall', 'recognition', 'transfer', 'discrimination', 'synthesis'];

export const USAGE = '<topic> <card> --correct yes|no [--hint 0-3] [--attempts N] [--task <类型>] [--dur <毫秒>] [--confidence high|mid|low]    记录一次复习（评分由客观信号派生）';

export const HELP = `rate — 记录一次复习，评分由客观信号程序化派生。

用法：
  node .agents/scripts/main.mjs srs rate <topic> <card> --correct yes|no [--hint 0-3] [--attempts N] [--task <类型>] [--dur <毫秒>] [--confidence high|mid|low] [--workspace <目录>]

参数：
  <topic>         主题 slug，必填。
  <card>          卡片 id，必填，必须已存在。
  --correct       yes 或 no，必填。客观对错。
  --hint          提示层级 0=无 1=提示 2=部分揭示 3=完全揭示，默认 0。
  --attempts      尝试次数，>=1 的整数，默认 1。
  --task          题型：recall|recognition|transfer|discrimination|synthesis，默认 recall。
  --dur           作答耗时（毫秒），>=0 的整数，可选，缺省为 null。
  --confidence    主观信心 high|mid|low，可选，仅存档用于校准，不参与评分派生。

派生规则（严格按下列顺序；信心不进入 rating）：
  correct=no 或 hint>=3             -> again
  hint>=1 或 attempts>=2            -> hard
  correct=yes 且 hint=0 且 attempts=1 -> good
  上一行 且 task=recall 且 --dur 低于该卡历史 durMs 中位数的一半 -> easy

  历史中位数不足 3 条时不给 easy（easy 应当稀有）。rules 命中情况在 derivedBy 中给出。

行为（写操作）：
  elapsed 为距上次复习的天数（首次为 0）；用 FSRS 计算新的 stability/difficulty/
  status；追加 reviews.jsonl 记录（含 correct/hint/attempts/task/durMs/rubric
  等客观字段），更新 state.json 与 outline.md，并追加 rate 会话日志。

输出：
  { card, rating, ratingWord, derivedBy, correct, hint, attempts, task, durMs,
    elapsed, retr, stability, difficulty, due, status, lapses, confidence }

注意：
  --correct 缺失或非 yes/no 时报 invalid correct；--hint/--attempts/--dur/--task
  越界时报对应 invalid 错误；confidence 非法时报 invalid confidence；
  卡片不存在时报 card not found。旧记录缺字段一律按未知处理。`;

function parseInteger(value, label, min, max = Infinity) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`invalid ${label}: ${JSON.stringify(value)}`);
  }
  return number;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function deriveRating({ correct, hint, attempts, task, durMs, historyDur }) {
  if (!correct) return { rating: RATING.again, derivedBy: 'correct=no' };
  if (hint >= 3) return { rating: RATING.again, derivedBy: 'hint>=3' };
  if (hint >= 1) return { rating: RATING.hard, derivedBy: 'hint>=1' };
  if (attempts >= 2) return { rating: RATING.hard, derivedBy: 'attempts>=2' };
  if (task === 'recall' && durMs != null && historyDur.length >= 3 && durMs < median(historyDur) / 2) {
    return { rating: RATING.easy, derivedBy: 'fast-recall' };
  }
  return { rating: RATING.good, derivedBy: 'clean-recall' };
}

function ratingWord(rating) {
  return Object.keys(RATING).find((word) => RATING[word] === rating);
}

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const cardId = assertSlug(positionals[1], 'card');
  if (flags.correct === undefined || flags.correct === true) {
    throw new Error(`invalid correct: ${JSON.stringify(flags.correct)}`);
  }
  if (flags.correct !== 'yes' && flags.correct !== 'no') {
    throw new Error(`invalid correct: ${JSON.stringify(flags.correct)}`);
  }
  const correct = flags.correct === 'yes';
  const hint = flags.hint === undefined ? 0 : parseInteger(flags.hint, 'hint', 0, 3);
  const attempts = flags.attempts === undefined ? 1 : parseInteger(flags.attempts, 'attempts', 1);
  let task = 'recall';
  if (flags.task !== undefined) {
    if (flags.task === true || !TASKS.includes(String(flags.task))) {
      throw new Error(`invalid task: ${JSON.stringify(flags.task)}`);
    }
    task = String(flags.task);
  }
  const durMs = flags.dur === undefined ? null : parseInteger(flags.dur, 'dur', 0);
  const confidence = flags.confidence;
  if (confidence !== undefined && !['high', 'mid', 'low'].includes(confidence)) {
    throw new Error(`invalid confidence: ${JSON.stringify(confidence)}`);
  }
  const state = readState(workspace, slug);
  const card = state.cards[cardId];
  if (!card) throw new Error(`card not found: ${cardId}`);
  const historyDur = readReviews(workspace, slug)
    .filter((review) => review.card === cardId && typeof review.durMs === 'number')
    .map((review) => review.durMs);
  const derived = deriveRating({ correct, hint, attempts, task, durMs, historyDur });
  const rating = derived.rating;
  const info = nowInfo();
  const today = info.date;
  const elapsed = card.lastReview ? diffDays(card.lastReview, today) : 0;
  const params = paramsOf(state);
  const result = scheduleReview(card, rating, elapsed, params);
  const due = addDays(today, interval(retentionOf(state), result.stability, params));
  appendJsonl(path.join(topicDir(workspace, slug), 'reviews.jsonl'), {
    ts: new Date().toISOString(),
    card: cardId,
    rating,
    elapsed,
    retr: result.retr,
    correct,
    hint,
    attempts,
    task,
    durMs,
    rubric: null,
    conf: confidence ?? null,
  });
  card.stability = result.stability;
  card.difficulty = result.difficulty;
  card.status = result.status;
  card.lapses = result.lapses;
  card.reps += 1;
  card.lastReview = today;
  card.due = due;
  card.lastConfidence = confidence ?? null;
  saveState(workspace, slug, state);
  appendSession(workspace, slug, 'rate', {
    card: cardId,
    rating,
    derivedBy: derived.derivedBy,
    confidence: confidence ?? null,
  });
  return {
    card: cardId,
    rating,
    ratingWord: ratingWord(rating),
    derivedBy: derived.derivedBy,
    correct,
    hint,
    attempts,
    task,
    durMs,
    elapsed,
    retr: round(result.retr, 4),
    stability: round(result.stability, 1),
    difficulty: round(result.difficulty, 1),
    due,
    status: result.status,
    lapses: result.lapses,
    confidence: confidence ?? null,
  };
}
