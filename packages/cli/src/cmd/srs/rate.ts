import { COMMON_ARGS, defineCliCommand, enumArg, positional, stringArg } from '../../lib/command.ts';
import { RATING, interval, scheduleReview } from '../../lib/fsrs.ts';
import { addDays, diffDays, nowInfo, round, assertSlug } from '../../lib/util.ts';
import { intArg } from '../../lib/args.ts';
import { appendJsonl, readState } from '../../lib/store.ts';
import { reviewsFile, topicDir } from '../../lib/paths.ts';
import { withTopicLock } from '../../lib/lock.ts';
import { CliError, EXIT } from '../../lib/exit.ts';
import {
  appendSession,
  paramsOf,
  readReviews,
  retentionOf,
  saveState,
} from '../../lib/srs-model.ts';
import { RUBRIC_DIMENSIONS, type Rubric } from '../../schema/review.ts';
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
 *
 * v2 变化：`durMs` 不再由模型传入，改由 `--started-at` / `--answered-at` 计算。
 * 理由很直接——自己报耗时，然后用自己的耗时给自己评级，这条链条上没有一处是客观的。
 */

const TASKS = ['recall', 'recognition', 'transfer', 'discrimination', 'synthesis'] as const;

export const USAGE: Record<string, string> = {
  rate:
    '<topic> <card> --correct yes|no [--hint 0-3] [--attempts N] [--task <类型>] [--rubric k=v,k=v] [--started-at ISO] [--answered-at ISO]',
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
  --rubric        四维评分，形如 accuracy=1,transfer=0.5；维度：${RUBRIC_DIMENSIONS.join('/')}
  --started-at    作答开始时间（ISO 8601）
  --answered-at   作答结束时间（ISO 8601）；与 --started-at 一起算出 durMs
  --session-id    会话 id，与 sessions.log 对齐
  --seed          抽题种子，便于复现
  --confidence    主观信心 high|mid|low，仅存档用于校准，不参与评分派生

派生规则（按顺序，信心不进入 rating）：
  correct=no 或 hint>=3               -> again
  hint>=1 或 attempts>=2              -> hard
  correct=yes 且 hint=0 且 attempts=1 -> good
  上一行且 task=recall 且 durMs 低于历史中位数一半 -> easy
  历史耗时不足 3 条时不给 easy。命中规则在 derivedBy 中给出。

约束：
  - rubric.accuracy=0 时 --correct 不能为 yes（自相矛盾，直接报错）
  - durMs 由 --started-at/--answered-at 计算，不接受直接传入

输出：
  { card, rating, ratingWord, derivedBy, correct, hint, attempts, task, durMs,
    elapsed, retr, stability, difficulty, due, status, lapses, rubric, sessionId }`,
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

/** 解析 `accuracy=1,transfer=0.5` 形式的四维评分。 */
function parseRubric(raw: string | undefined): Rubric | null {
  if (raw === undefined) return null;
  const rubric: Record<string, number> = {};
  for (const pair of raw.split(',').map((item) => item.trim()).filter(Boolean)) {
    const [key, value] = pair.split('=');
    const dimension = (key ?? '').trim();
    if (!RUBRIC_DIMENSIONS.includes(dimension as (typeof RUBRIC_DIMENSIONS)[number])) {
      throw new CliError(
        EXIT.USAGE,
        `参数 --rubric 含未知维度 ${JSON.stringify(dimension)}，合法维度：${RUBRIC_DIMENSIONS.join(' | ')}`,
      );
    }
    const score = Number(value);
    if (!Number.isFinite(score) || score < 0 || score > 1) {
      throw new CliError(
        EXIT.USAGE,
        `参数 --rubric 的 ${dimension} 必须是 0..1 的数值，收到 ${JSON.stringify(value)}`,
      );
    }
    rubric[dimension] = score;
  }
  if (Object.keys(rubric).length === 0) {
    throw new CliError(EXIT.USAGE, '参数 --rubric 至少需要一个维度');
  }
  return rubric as Rubric;
}

function parseIso(value: string | undefined, name: string): number | null {
  if (value === undefined) return null;
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    throw new CliError(EXIT.USAGE, `参数 --${name} 不是合法的 ISO 8601 时间：${JSON.stringify(value)}`);
  }
  return ms;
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
    rubric: { type: 'string', description: '四维评分 k=v,k=v' },
    'started-at': { type: 'string', description: '作答开始时间 ISO' },
    'answered-at': { type: 'string', description: '作答结束时间 ISO' },
    'session-id': { type: 'string', description: '会话 id' },
    seed: { type: 'string', description: '抽题种子' },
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
        throw new CliError(EXIT.USAGE, `参数 --task 非法：${JSON.stringify(args.task)}，合法取值：${TASKS.join(' | ')}`);
      }
      task = args.task;
    }

    const rubric = parseRubric(args.rubric);
    if (rubric && rubric.accuracy === 0 && correct) {
      throw new CliError(
        EXIT.USAGE,
        '参数冲突：--rubric accuracy=0 表示没答对，与 --correct yes 矛盾；请二选一改对',
      );
    }

    const startedMs = parseIso(args['started-at'], 'started-at');
    const answeredMs = parseIso(args['answered-at'], 'answered-at');
    if ((startedMs === null) !== (answeredMs === null)) {
      throw new CliError(EXIT.USAGE, '--started-at 与 --answered-at 必须同时提供或同时省略');
    }
    const durMs = startedMs !== null && answeredMs !== null ? answeredMs - startedMs : null;
    if (durMs !== null && durMs < 0) {
      throw new CliError(EXIT.USAGE, '--answered-at 不能早于 --started-at');
    }

    const sessionId = typeof args['session-id'] === 'string' ? args['session-id'] : null;
    const seed = args.seed === undefined ? null : intArg(args.seed, 'seed', 0);

    const confidence = args.confidence;
    if (confidence !== undefined && !['high', 'mid', 'low'].includes(confidence)) {
      throw new CliError(EXIT.USAGE, `参数 --confidence 非法：${JSON.stringify(confidence)}，合法取值：high | mid | low`);
    }

    return withTopicLock(topicDir(workspace, slug), () => {
      const state = readState<TopicState>(workspace, slug);
      const card = state.cards[cardId];
      if (!card) throw new CliError(EXIT.DATA, `card not found: ${cardId}`);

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
        rubric,
        seed,
        conf: confidence ?? null,
        sessionId,
        startedAt: typeof args['started-at'] === 'string' ? args['started-at'] : null,
        answeredAt: typeof args['answered-at'] === 'string' ? args['answered-at'] : null,
      });

      card.stability = result.stability;
      card.difficulty = result.difficulty;
      card.status = result.status as typeof card.status;
      card.lapses = result.lapses;
      card.reps = (card.reps ?? 0) + 1;
      card.lastReview = today;
      card.due = due;
      saveState(workspace, slug, state);
      appendSession(workspace, slug, 'rate', {
        card: cardId,
        rating: derived.rating,
        derivedBy: derived.derivedBy,
        confidence: confidence ?? null,
      }, sessionId ?? undefined);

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
        rubric,
        seed,
        sessionId,
        confidence: confidence ?? null,
      };
    });
  },
});
