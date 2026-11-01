import path from 'node:path';
import {
  DEFAULT_DESIRED_RETENTION,
  DEFAULT_PARAMS,
  interval,
  retrievability,
  scheduleReview,
} from './fsrs.mjs';
import {
  addDays,
  diffDays,
  localDate,
  pad,
  round,
} from './util.mjs';
import {
  appendJsonl,
  atomicWrite,
  readJsonl,
  stateFile,
  topicDir,
} from './store.mjs';

export const BADGE_ORDER = ['unseen', 'weak', 'fair', 'good', 'mastered'];

export function readReviews(workspace, slug) {
  return readJsonl(path.join(topicDir(workspace, slug), 'reviews.jsonl'));
}

export function readSessions(workspace, slug) {
  return readJsonl(path.join(topicDir(workspace, slug), 'sessions.log.jsonl'));
}

export function appendSession(workspace, slug, action, detail) {
  appendJsonl(path.join(topicDir(workspace, slug), 'sessions.log.jsonl'), {
    ts: new Date().toISOString(),
    topic: slug,
    action,
    detail,
  });
}

export function paramsOf(state) {
  return state.params && state.params.length ? state.params : DEFAULT_PARAMS;
}

export function retentionOf(state) {
  return state.desiredRetention ?? DEFAULT_DESIRED_RETENTION;
}

export function renderOutline(state) {
  const lines = [
    `# ${state.name}`,
    '',
    `- topic: \`${state.topic}\``,
    `- created: ${state.created}`,
    `- desiredRetention: ${state.desiredRetention}`,
    '',
  ];
  for (const module of Object.values(state.modules)) {
    lines.push(`## ${module.name} (\`${module.id}\`)`, '');
    const concepts = module.concepts.map((id) => state.concepts[id]).filter(Boolean);
    if (concepts.length === 0) lines.push('_（暂无概念）_', '');
    for (const concept of concepts) {
      lines.push(`### ${concept.name} (\`${concept.id}\`)`, '');
      if (concept.prereq.length) lines.push(`- prereq: ${concept.prereq.map((x) => `\`${x}\``).join(', ')}`);
      if (concept.links.length) lines.push(`- links: ${concept.links.map((x) => `\`${x}\``).join(', ')}`);
      for (const cardId of concept.cards) {
        const card = state.cards[cardId];
        if (card) lines.push(`- \`${card.id}\` [${card.status}] ${card.q}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

export function saveState(workspace, slug, state) {
  atomicWrite(stateFile(workspace, slug), JSON.stringify(state, null, 2));
  atomicWrite(path.join(topicDir(workspace, slug), 'outline.md'), renderOutline(state));
}

export function nextCardId(state) {
  let max = 0;
  for (const id of Object.keys(state.cards)) {
    const match = /^k-(\d+)$/.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `k-${pad(max + 1, 4)}`;
}

export function badgeRank(badge) {
  return BADGE_ORDER.indexOf(badge);
}

export function weakestBadge(a, b) {
  return badgeRank(a) <= badgeRank(b) ? a : b;
}

export function cardBadge(card) {
  if (card.status === 'retired') return 'mastered';
  if (card.status === 'new' || card.stability == null) return 'unseen';
  const s = card.stability;
  if (s < 3) return 'weak';
  if (s < 14) return 'fair';
  if (s < 90) return 'good';
  return 'mastered';
}

export function computeMastery(state) {
  const conceptBadges = {};
  const modules = [];
  const summary = { total: 0, unseen: 0, weak: 0, fair: 0, good: 0, mastered: 0 };
  for (const module of Object.values(state.modules)) {
    let completionNumerator = 0;
    const concepts = [];
    for (const conceptId of module.concepts) {
      const concept = state.concepts[conceptId];
      if (!concept) continue;
      const cards = concept.cards.map((id) => state.cards[id]).filter(Boolean);
      let badge = cards.length ? 'mastered' : 'unseen';
      let minStability = null;
      const cardOut = [];
      for (const card of cards) {
        const cardLevel = cardBadge(card);
        badge = weakestBadge(badge, cardLevel);
        if (card.stability != null) {
          minStability = minStability == null ? card.stability : Math.min(minStability, card.stability);
        }
        cardOut.push({
          id: card.id,
          stability: round(card.stability, 1),
          badge: cardLevel,
          reps: card.reps,
          lapses: card.lapses,
        });
      }
      const cardsWeak = cards.filter((card) => cardBadge(card) === 'weak').length;
      concepts.push({
        id: concept.id,
        name: concept.name,
        badge,
        stability: round(minStability, 1),
        cardsTotal: cards.length,
        cardsWeak,
        cards: cardOut,
      });
      conceptBadges[conceptId] = badge;
      if (badge === 'good' || badge === 'mastered') completionNumerator += 1;
      summary[badge] += 1;
      summary.total += 1;
    }
    let moduleBadge = concepts.length ? 'mastered' : 'unseen';
    for (const concept of concepts) moduleBadge = weakestBadge(moduleBadge, concept.badge);
    modules.push({
      id: module.id,
      name: module.name,
      mastery: moduleBadge,
      completion: concepts.length ? round(completionNumerator / concepts.length, 4) : 0,
      concepts,
    });
  }
  return { modules, summary, conceptBadges };
}

export function dueItems(state, today) {
  const params = paramsOf(state);
  const items = [];
  for (const card of Object.values(state.cards)) {
    if (card.status === 'retired') continue;
    const available = card.due == null ? card.status === 'new' : card.due <= today;
    if (!available) continue;
    const concept = state.concepts[card.concept];
    const recall = card.stability != null && card.lastReview != null
      ? retrievability(diffDays(card.lastReview, today), card.stability, params)
      : null;
    const anchor = card.due ?? card.created;
    items.push({
      card: card.id,
      concept: card.concept,
      conceptName: concept ? concept.name : null,
      retr: recall,
      overdueDays: diffDays(anchor, today),
      due: anchor,
    });
  }
  items.sort((a, b) => (a.retr ?? 1) - (b.retr ?? 1));
  return items.map((item) => ({ ...item, retr: round(item.retr, 2) }));
}

export function replayCard(base, reviews, retention, params) {
  const sorted = [...reviews].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
  const card = {
    ...base,
    status: 'new',
    difficulty: null,
    stability: null,
    lastReview: null,
    due: null,
    reps: 0,
    lapses: 0,
    lastConfidence: null,
  };
  const history = [];
  for (const review of sorted) {
    const result = scheduleReview(card, review.rating, review.elapsed, params);
    const day = localDate(new Date(review.ts));
    history.push({
      ts: review.ts,
      rating: review.rating,
      elapsed: review.elapsed,
      stabilityBefore: card.stability,
      difficultyBefore: card.difficulty,
      stability: result.stability,
      difficulty: result.difficulty,
      status: result.status,
    });
    card.stability = result.stability;
    card.difficulty = result.difficulty;
    card.status = result.status;
    card.lapses = result.lapses;
    card.reps += 1;
    card.lastReview = day;
    card.due = addDays(day, interval(retention, result.stability, params));
    card.lastConfidence = review.conf ?? null;
  }
  return { card, history };
}

export function sharedPrefix(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return a.slice(0, i).trimEnd();
}
