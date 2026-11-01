import { assertSlug } from '../../lib/util.mjs';
import { readState } from '../../lib/store.mjs';
import { appendSession, paramsOf, readReviews, replayCard, retentionOf, saveState } from '../../lib/srs-model.mjs';

export const USAGE = '<topic>                   由 reviews 重放重建卡片动态字段';

export const HELP = `rebuild — 由 reviews 重放重建卡片的动态字段。

用法：
  node .agents/scripts/main.mjs srs rebuild <topic> [--workspace <目录>]

行为（写操作）：
  按时间顺序重放 reviews.jsonl 中每张卡的评分，重新计算 difficulty/stability/
  due/status/reps/lapses 等动态字段；写回 state.json 与 outline.md，并追加 rebuild
  会话日志。用于修复手动改动或异常导致的状态漂移。

输出：
  { rebuilt: true, cards }`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const state = readState(workspace, slug);
  const reviews = readReviews(workspace, slug);
  const params = paramsOf(state);
  const retention = retentionOf(state);
  const byCard = new Map();
  for (const review of reviews) {
    if (!byCard.has(review.card)) byCard.set(review.card, []);
    byCard.get(review.card).push(review);
  }
  let count = 0;
  for (const card of Object.values(state.cards)) {
    const { card: rebuilt } = replayCard(card, byCard.get(card.id) ?? [], retention, params);
    state.cards[card.id] = rebuilt;
    count += 1;
  }
  saveState(workspace, slug, state);
  appendSession(workspace, slug, 'rebuild', { cards: count });
  return { rebuilt: true, cards: count };
}
