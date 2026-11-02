import { COMMON_ARGS, defineCliCommand, positional } from '../../lib/command.ts';
import { assertSlug, round } from '../../lib/util.ts';
import { readState } from '../../lib/store.ts';
import { paramsOf, readReviews, replayCard, retentionOf } from '../../lib/srs-model.ts';
import type { TopicState } from '../../schema/state.ts';

export const USAGE: Record<string, string> = {
  trace: '<topic>  学习轨迹分析（假性掌握 / 遗忘 / 高原 / 时段）',
};

export const HELP: Record<string, string> = {
  trace: `trace — 分析学习轨迹，识别潜在问题。

按卡片重放 reviews，识别以下模式：
  falseMastery       刚复习成功又在短窗口内遗忘
  chronicLapses      累计遗忘次数 >= 3
  plateau            连续 4 次以上成功但 stability 增长 < 10%
  solidProgress      复习 >= 3 次、stability >= 30 且零遗忘
  difficultyMismatch 难度 >= 7 但零遗忘（难度可能被高估）
  timeOfDayEffect    按早 / 午 / 晚 / 深夜统计复习量与成功率

只读，不修改任何文件。`,
};

export const traceCommand = defineCliCommand({
  name: 'trace',
  summary: '学习轨迹',
  usage: USAGE['trace'] as string,
  help: HELP['trace'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug') },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const state = readState<TopicState>(workspace, slug);
    const reviews = readReviews(workspace, slug);
    const params = paramsOf(state);
    const retention = retentionOf(state);

    const byCard = new Map<string, typeof reviews>();
    for (const review of reviews) {
      if (!byCard.has(review.card)) byCard.set(review.card, []);
      (byCard.get(review.card) as typeof reviews).push(review);
    }

    const falseMastery: unknown[] = [];
    const chronicLapses: unknown[] = [];
    const plateau: unknown[] = [];
    const solidProgress: unknown[] = [];
    const difficultyMismatch: unknown[] = [];

    for (const [cardId, cardReviews] of byCard) {
      const card = state.cards[cardId];
      if (!card) continue;
      const { history } = replayCard({ id: cardId }, cardReviews, retention, params);

      let occurrences = 0;
      let lastSuccessElapsed: number | null = null;
      for (let i = 1; i < history.length; i += 1) {
        const previous = history[i - 1]!;
        const current = history[i]!;
        if (previous.rating >= 3 && current.rating === 1 && current.elapsed < (previous.stability as number)) {
          occurrences += 1;
          lastSuccessElapsed = current.elapsed;
        }
      }
      if (occurrences > 0) {
        falseMastery.push({
          card: cardId,
          concept: card.concept,
          pattern: 'success then lapse within short window',
          occurrences,
          lastSuccessElapsed,
        });
      }

      let streak = 0;
      let streakStart: number | null = null;
      let plateauStreak = 0;
      for (const entry of history) {
        if (entry.rating >= 3) {
          if (streak === 0) streakStart = entry.stabilityBefore ?? null;
          streak += 1;
          if (streak >= 4 && streakStart !== null && streakStart > 0) {
            const growth = (entry.stability - streakStart) / streakStart;
            if (growth < 0.1) plateauStreak = Math.max(plateauStreak, streak);
          }
        } else {
          streak = 0;
          streakStart = null;
        }
      }
      if (plateauStreak >= 4) {
        plateau.push({ card: cardId, stability: round(card.stability, 1), successStreak: plateauStreak });
      }
      if ((card.lapses ?? 0) >= 3) chronicLapses.push({ card: cardId, lapses: card.lapses });
      if ((card.reps ?? 0) >= 3 && card.stability !== null && card.stability !== undefined
        && card.stability >= 30 && (card.lapses ?? 0) === 0) {
        solidProgress.push({ card: cardId, stability: round(card.stability, 1), reps: card.reps });
      }
      if (card.difficulty !== null && card.difficulty !== undefined && card.difficulty >= 7
        && (card.lapses ?? 0) === 0 && (card.reps ?? 0) >= 3) {
        difficultyMismatch.push({
          card: cardId,
          difficulty: round(card.difficulty, 1),
          lapses: card.lapses,
          reps: card.reps,
        });
      }
    }

    const buckets: Record<string, { sessions: number; success: number }> = {
      morning: { sessions: 0, success: 0 },
      afternoon: { sessions: 0, success: 0 },
      evening: { sessions: 0, success: 0 },
      lateNight: { sessions: 0, success: 0 },
    };
    for (const review of reviews) {
      const hour = new Date(review.ts).getHours();
      let bucket: string;
      if (hour >= 5 && hour <= 11) bucket = 'morning';
      else if (hour >= 12 && hour <= 17) bucket = 'afternoon';
      else if (hour >= 18 && hour <= 23) bucket = 'evening';
      else bucket = 'lateNight';
      const target = buckets[bucket] as { sessions: number; success: number };
      target.sessions += 1;
      if (review.rating >= 3) target.success += 1;
    }
    const timeOfDayEffect: Record<string, unknown> = {};
    for (const [name, bucket] of Object.entries(buckets)) {
      if (bucket.sessions > 0) {
        timeOfDayEffect[name] = {
          sessions: bucket.sessions,
          retention: round(bucket.success / bucket.sessions, 3),
        };
      }
    }

    return {
      topic: slug,
      falseMastery,
      chronicLapses,
      plateau,
      solidProgress,
      difficultyMismatch,
      timeOfDayEffect,
    };
  },
});
