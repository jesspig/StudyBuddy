import { readJsonl, readState } from './store.ts';
import { reviewsFile } from './paths.ts';
import type { TopicState } from '../schema/state.ts';
import type { Review } from '../schema/review.ts';

/**
 * 账本恒等式（IF-02）：每张卡的 reps 必须等于事实层里属于它的 review 条数。
 *
 * 这是纯断言，不读文件：调用方先取 state 与 reviews，再把二者交给本函数。
 * 文件读取的异常在 readLedger 边界转成报告项，让 doctor / audit 能一次看到全部问题。
 */
export type LedgerIssueKind = 'reps-mismatch' | 'duplicate-review' | 'bad-jsonl';

export interface LedgerIssue {
  kind: LedgerIssueKind;
  card: string | null;
  ts: string | null;
  message: string;
}

export interface LedgerCounts {
  cards: number;
  reviews: number;
  mismatches: number;
  duplicates: number;
  badLines: number;
}

export interface LedgerReport {
  ok: boolean;
  issues: LedgerIssue[];
  counts: LedgerCounts;
}

export function assertLedger(state: TopicState, reviews: readonly Review[]): LedgerReport {
  const issues: LedgerIssue[] = [];
  const byCard = new Map<string, number>();
  const seen = new Set<string>();

  for (const review of reviews) {
    const key = review.card + '\u0000' + review.ts;
    if (seen.has(key)) {
      issues.push({
        kind: 'duplicate-review',
        card: review.card,
        ts: review.ts,
        message: `重复 (card, ts)：${review.card} @ ${review.ts}`,
      });
    } else {
      seen.add(key);
    }
    // 重复行也是事实层的一行，仍计入 reps 对应的条数，恒等式与去重各自判定。
    byCard.set(review.card, (byCard.get(review.card) ?? 0) + 1);
  }

  for (const card of Object.values(state.cards)) {
    const recorded = byCard.get(card.id) ?? 0;
    const reps = card.reps ?? 0;
    if (reps !== recorded) {
      issues.push({
        kind: 'reps-mismatch',
        card: card.id,
        ts: null,
        message: `${card.id} 的 reps=${reps}，reviews 条数=${recorded}`,
      });
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    counts: {
      cards: Object.keys(state.cards).length,
      reviews: reviews.length,
      mismatches: issues.filter((issue) => issue.kind === 'reps-mismatch').length,
      duplicates: issues.filter((issue) => issue.kind === 'duplicate-review').length,
      badLines: 0,
    },
  };
}

/** 文件边界：readJsonl 抛出的坏行错误转成报告项，而不是中断 doctor。 */
export function readLedger(workspace: string, slug: string, state?: TopicState): LedgerReport {
  const topicState = state ?? readState<TopicState>(workspace, slug);
  try {
    return assertLedger(topicState, readJsonl<Review>(reviewsFile(workspace, slug)));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const issue: LedgerIssue = { kind: 'bad-jsonl', card: null, ts: null, message };
    return {
      ok: false,
      issues: [issue],
      counts: {
        cards: Object.keys(topicState.cards).length,
        reviews: 0,
        mismatches: 0,
        duplicates: 0,
        badLines: 1,
      },
    };
  }
}
