import { COMMON_ARGS, defineCliCommand, enumArg, positional } from '../../lib/command.ts';
import { RATING, interval, scheduleReview } from '../../lib/fsrs.ts';
import { addDays, diffDays, nowInfo, round, assertSlug } from '../../lib/util.ts';
import { intArg } from '../../lib/args.ts';
import { appendJsonl, readState } from '../../lib/store.ts';
import { reviewsFile, topicDir } from '../../lib/paths.ts';
import { withTopicLock } from '../../lib/lock.ts';
import {
  appendSession,
  paramsOf,
  readReviews,
  retentionOf,
  saveState,
} from '../../lib/srs-model.ts';
import type { TopicState } from '../../schema/state.ts';

/**
 * 评分派生：模型不自评，只用客观信号。
 *
 * 规则顺序是有意义的，不能交换：
 *   1. 答错或完全揭示答案 → again（没回忆起来就是没回忆起来）
 *   2. 有提示或重试过 → hard（回忆出来了，但不是干净的）
 *   3. 干净答对 → good
 *   4. 干净答对且明显快于自己的历史中位数 → easy
 *
 * easy 要求至少 3 条历史耗时：没有基线就没有「快」，
 * 否则第一次作答就会被误判成轻松掌握。
 */

const TASKS = ['recall', 'recognition', 'transfer', 'discrimination', 'synthesis'] as const;

export const USAGE: Record<string, string> = {
  rate:
    '<topic> <card> --correct yes|no [--hint 0-3] [--attempts N] [--task <类型>] [--dur <毫秒>] [--confidence high|mid|low]',
};

export const HELP: Record<string, string> = {
  rate: `rate — 记录一次复习，评分由客观信号程序化派生。

参数：
  <topic>         主题 slug
  <card>          卡片 id，必须已存在
  --correct       yes 或 no，必填（客观对错）
  --hint          提示层级 0=无 1=提示 2=部分揭示 3=完全揭示，默认 0
  --attempts      尝试次数，>=1 的整数，默认 1
  --task          题型：${TASKS.join('|')}，默认 recall
  --dur           作答耗时（毫秒），>=0 的整数
  --confidence    主观信心 high|mid|low，仅存档用于校准，不参与评分派生

派生规则（按顺序，信心不进入 rating）：
  correct=no 或 hint>=3               -> again
  hint>=1 或 attempts>=2              -> hard
  correct=yes 且 hint=0 且 attempts=1 -> good
  上一行且 task=recall 且 dur 低于历史中位数一半 -> easy
  历史耗时不足 3 条时不给 easy。命中规则在 derivedBy 中给出。

输出：
  { card, rating, ratingWord, derivedBy, correct, hint, attempts, task, durMs,
    elapsed, retr, stability, difficulty, due, status, lapses, confidence }

注意：elapsed 为距上次复习的天数（首次为 0），由 CLI 计算，模型不得传入。`,
};

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

interface DeriveInput {
  correct: boolean;
  hint: number;
  attempts: number;
  task: string;
  durMs: number | null;
  historyDur: readonly number[];
}

export function deriveRating(input: DeriveInput): { rating: number; derivedBy: string } {
  if (!input.correct) return { rating: RATING.again, derivedBy: 'correct=no' };
  if (input.hint >= 3) return { rating: RATING.again, derivedBy: 'hint>=3' };
  if (input.hint >= 1) return { rating: RATING.hard, derivedBy: 'hint>=1' };
  if (input.attempts >= 2) return { rating: RATING.hard, derivedBy: 'attempts>=2' };
  if (
    input.task === 'recall'
    && input.durMs !== null
    && input.historyDur.length >= 3
    && input.durMs < median(input.historyDur) / 2
  ) {
    return { rating: RATING.easy, derivedBy: 'fast-recall' };
  }
  return { rating: RATING.good, derivedBy: 'clean-recall' };
}

function ratingWord(rating: number): string {
  return Object.keys(RATING).find((word) => RATING[word as keyof typeof RATING] === rating) ?? String(rating);
}

export const rateCommand = defineCliCommand({
  name: 'rate',
  summary: '记录复习',
  usage: USAGE['rate'] as string,
  help: HELP['rate'] as string,
  args: {
    ...COMMON_ARGS,
    topic: positional('主题 slug'),
    card: positional('卡片 id'),
    correct: enumArg('客观对错', ['yes', 'no'], true),
    hint: { type: 'string', description: '提示层级 0-3' },
    attempts: { type: 'string', description: '尝试次数' },
    task: { type: 'string', description: '题型' },
    dur: { type: 'string', description: '作答耗时（毫秒）' },
    confidence: { type: 'string', description: '主观信心 high|mid|low' },
  },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const cardId = assertSlug(args.card, 'card');
    const correct = args.correct === 'yes';
    const hint = args.hint === undefined ? 0 : intArg(args.hint, 'hint', 0, 3);
    const attempts = args.attempts === undefined ? 1 : intArg(args.attempts, 'attempts', 1);
    let task = 'recall';
    if (args.task !== undefined) {
      if (!TASKS.includes(args.task as (typeof TASKS)[number])) {
        throw new Error(`invalid task: ${JSON.stringify(args.task)}`);
      }
      task = args.task;
    }
    const durMs = args.dur === undefined ? null : intArg(args.dur, 'dur', 0);
    const confidence = args.confidence;
    if (confidence !== undefined && !['high', 'mid', 'low'].includes(confidence)) {
      throw new Error(`invalid confidence: ${JSON.stringify(confidence)}`);
    }

    return withTopicLock(topicDir(workspace, slug), () => {
      const state = readState<TopicState>(workspace, slug);
      const card = state.cards[cardId];
      if (!card) throw new Error(`card not found: ${cardId}`);

      const historyDur = readReviews(workspace, slug)
        .filter((review) => review.card === cardId && typeof review.durMs === 'number')
        .map((review) => review.durMs as number);

      const derived = deriveRating({ correct, hint, attempts, task, durMs, historyDur });
      const info = nowInfo();
      const today = info.date;
      const elapsed = card.lastReview ? diffDays(card.lastReview, today) : 0;
      const params = paramsOf(state);
      const result = scheduleReview(card, derived.rating, elapsed, params);
      const due = addDays(today, interval(retentionOf(state), result.stability, params));

      appendJsonl(reviewsFile(workspace, slug), {
        ts: new Date().toISOString(),
        card: cardId,
        rating: derived.rating,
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
      card.reps = (card.reps ?? 0) + 1;
      card.lastReview = today;
      card.due = due;
      card.lastConfidence = confidence ?? null;
      saveState(workspace, slug, state);
      appendSession(workspace, slug, 'rate', {
        card: cardId,
        rating: derived.rating,
        derivedBy: derived.derivedBy,
        confidence: confidence ?? null,
      });

      return {
        card: cardId,
        rating: derived.rating,
        ratingWord: ratingWord(derived.rating),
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
    });
  },
});
