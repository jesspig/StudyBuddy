import { retrievability } from '../../lib/fsrs.mjs';
import { assertSlug, diffDays, nowInfo, round } from '../../lib/util.mjs';
import { listStrayTemp, readState, topicDir } from '../../lib/store.mjs';
import { paramsOf } from '../../lib/srs-model.mjs';

export const USAGE = '<topic>                   回路审计（未复习 / 无卡概念 / 逾期 / 临时文件）';

export const HELP = `audit — 主题健康度审计。

用法：
  node .agents/scripts/main.mjs srs audit <topic> [--workspace <目录>]

行为（只读）：
  检查：从未复习的卡片、没有卡片的概念、逾期卡片、残留的 .tmp- 临时文件。

输出：
  { topic, name, now, neverReviewed[], conceptsWithoutCards[], overdue[],
    strayTempFiles[], summary }
  summary：{ cards, neverReviewed, concepts, conceptsWithoutCards, overdue, strayTempFiles }
  neverReviewed[] 元素：card, concept, conceptName, created
  overdue[] 元素：card, concept, due, overdueDays, retr`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const state = readState(workspace, slug);
  const info = nowInfo();
  const today = info.date;
  const params = paramsOf(state);
  const cards = Object.values(state.cards);
  const neverReviewed = cards
    .filter((card) => card.reps === 0)
    .map((card) => {
      const concept = state.concepts[card.concept];
      return {
        card: card.id,
        concept: card.concept,
        conceptName: concept ? concept.name : null,
        created: card.created,
      };
    })
    .sort((a, b) => (a.card < b.card ? -1 : a.card > b.card ? 1 : 0));
  const conceptsWithoutCards = Object.values(state.concepts)
    .filter((concept) => concept.cards.length === 0)
    .map((concept) => ({ concept: concept.id, name: concept.name, module: concept.module }))
    .sort((a, b) => (a.concept < b.concept ? -1 : a.concept > b.concept ? 1 : 0));
  const overdue = cards
    .filter((card) => card.due != null && card.due < today && card.status !== 'retired')
    .map((card) => ({
      card: card.id,
      concept: card.concept,
      due: card.due,
      overdueDays: diffDays(card.due, today),
      retr: card.stability != null && card.lastReview != null
        ? round(retrievability(diffDays(card.lastReview, today), card.stability, params), 2)
        : null,
    }))
    .sort((a, b) => b.overdueDays - a.overdueDays);
  const strayTempFiles = listStrayTemp(topicDir(workspace, slug));
  return {
    topic: slug,
    name: state.name,
    now: info.now,
    neverReviewed,
    conceptsWithoutCards,
    overdue,
    strayTempFiles,
    summary: {
      cards: cards.length,
      neverReviewed: neverReviewed.length,
      concepts: Object.keys(state.concepts).length,
      conceptsWithoutCards: conceptsWithoutCards.length,
      overdue: overdue.length,
      strayTempFiles: strayTempFiles.length,
    },
  };
}
