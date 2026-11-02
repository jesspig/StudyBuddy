import {
  DEFAULT_DESIRED_RETENTION,
  DEFAULT_PARAMS,
  interval,
  retrievability,
  scheduleReview,
} from './fsrs.ts';
import { addDays, diffDays, localDate, pad, round } from './util.ts';
import { appendJsonl, readJsonl, readState, writeJson, writeText } from './store.ts';
import {
  outlineFile,
  reviewsFile,
  sessionsFile,
  stateFile,
} from './paths.ts';
import type { TopicState } from '../schema/state.ts';
import type { Review } from '../schema/review.ts';
import type { Session } from '../schema/session.ts';

/**
 * SRS 领域模型：把调度器（fsrs）与存储（store）缝在一起。
 *
 * 这里的每个函数都只做一件事：读事实、算结果、写回。没有隐藏状态，
 * 也不缓存——因为 `state.json` 是可重建的派生数据，缓存只会制造两份真相。
 */

export const BADGE_ORDER = ['unseen', 'weak', 'fair', 'good', 'mastered'] as const;
export type Badge = (typeof BADGE_ORDER)[number];

export interface MasterySummary {
  total: number;
  unseen: number;
  weak: number;
  fair: number;
  good: number;
  mastered: number;
}

export interface CardOut {
  id: string;
  stability: number | null;
  badge: Badge;
  reps: number | undefined;
  lapses: number | undefined;
}

export interface ConceptMastery {
  id: string;
  name: string;
  badge: Badge;
  stability: number | null;
  cardsTotal: number;
  cardsWeak: number;
  cards: CardOut[];
}

export interface ModuleMastery {
  id: string;
  name: string;
  mastery: Badge;
  completion: number;
  concepts: ConceptMastery[];
}

export interface MasteryResult {
  modules: ModuleMastery[];
  summary: MasterySummary;
  conceptBadges: Record<string, Badge>;
}

export function readReviews(workspace: string, slug: string): Review[] {
  return readJsonl<Review>(reviewsFile(workspace, slug));
}

export function readSessions(workspace: string, slug: string): Session[] {
  return readJsonl<Session>(sessionsFile(workspace, slug));
}

export function appendSession(
  workspace: string,
  slug: string,
  action: string,
  detail: unknown,
  sessionId?: string,
): void {
  const record: Session = {
    sessionId: sessionId ?? null,
    ts: new Date().toISOString(),
    topic: slug,
    action,
    detail: detail ?? null,
  };
  appendJsonl(sessionsFile(workspace, slug), record);
}

export function paramsOf(state: TopicState): readonly number[] {
  return state.params && state.params.length ? state.params : DEFAULT_PARAMS;
}

export function retentionOf(state: TopicState): number {
  return state.desiredRetention ?? DEFAULT_DESIRED_RETENTION;
}

/** 生成人读的 `outline.md`。它是 state 的投影，不是事实来源。 */
export function renderOutline(state: TopicState): string {
  const lines = [
    `# ${state.name}`,
    '',
    `- topic: \`${state.topic}\``,
    `- created: ${state.created ?? ''}`,
    `- desiredRetention: ${state.desiredRetention ?? DEFAULT_DESIRED_RETENTION}`,
    '',
  ];
  for (const module of Object.values(state.modules)) {
    lines.push(`## ${module.name} (\`${module.id}\`)`, '');
    const concepts = module.concepts
      .map((id) => state.concepts[id])
      .filter((concept) => Boolean(concept));
    if (concepts.length === 0) lines.push('_（暂无概念）_', '');
    for (const concept of concepts) {
      lines.push(`### ${concept!.name} (\`${concept!.id}\`)`, '');
      if (concept!.prereq.length) lines.push(`- prereq: ${concept!.prereq.map((x) => `\`${x}\``).join(', ')}`);
      if (concept!.links.length) lines.push(`- links: ${concept!.links.map((x) => `\`${x}\``).join(', ')}`);
      for (const cardId of concept!.cards) {
        const card = state.cards[cardId];
        if (card) lines.push(`- \`${card.id}\` [${card.status ?? 'new'}] ${card.q ?? ''}`);
      }
      lines.push('');
    }
  }
  return lines.join('\n');
}

/** 保存 state 并同步刷新 outline，两者必须一起写，否则人读视图会滞后。 */
export function saveState(workspace: string, slug: string, state: TopicState): void {
  writeJson(stateFile(workspace, slug), state);
  writeText(outlineFile(workspace, slug), renderOutline(state));
}

export function nextCardId(state: TopicState): string {
  let max = 0;
  for (const id of Object.keys(state.cards)) {
    const match = /^k-(\d+)$/.exec(id);
    if (match) max = Math.max(max, Number(match[1]));
  }
  return `k-${pad(max + 1, 4)}`;
}

export function badgeRank(badge: Badge): number {
  return BADGE_ORDER.indexOf(badge);
}

export function weakestBadge(a: Badge, b: Badge): Badge {
  return badgeRank(a) <= badgeRank(b) ? a : b;
}

/** 卡片徽章只看 stability 分档，不看 status 以外的任何主观判断。 */
export function cardBadge(card: { status?: string | undefined; stability?: number | null | undefined }): Badge {
  if (card.status === 'retired') return 'mastered';
  if (card.status === 'new' || card.stability === null || card.stability === undefined) return 'unseen';
  const s = card.stability;
  if (s < 3) return 'weak';
  if (s < 14) return 'fair';
  if (s < 90) return 'good';
  return 'mastered';
}

export function computeMastery(state: TopicState): MasteryResult {
  const conceptBadges: Record<string, Badge> = {};
  const modules: ModuleMastery[] = [];
  const summary: MasterySummary = { total: 0, unseen: 0, weak: 0, fair: 0, good: 0, mastered: 0 };

  for (const module of Object.values(state.modules)) {
    let completionNumerator = 0;
    const concepts: ConceptMastery[] = [];

    for (const conceptId of module.concepts) {
      const concept = state.concepts[conceptId];
      if (!concept) continue;
      const cards = concept.cards
        .map((id) => state.cards[id])
        .filter((card) => Boolean(card));
      let badge: Badge = cards.length ? 'mastered' : 'unseen';
      let minStability: number | null = null;
      const cardOut: CardOut[] = [];

      for (const card of cards) {
        const cardLevel = cardBadge(card!);
        badge = weakestBadge(badge, cardLevel);
        if (card!.stability !== null && card!.stability !== undefined) {
          minStability = minStability === null ? card!.stability : Math.min(minStability, card!.stability);
        }
        cardOut.push({
          id: card!.id,
          stability: round(card!.stability, 1),
          badge: cardLevel,
          reps: card!.reps,
          lapses: card!.lapses,
        });
      }

      const cardsWeak = cards.filter((card) => cardBadge(card!) === 'weak').length;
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

    let moduleBadge: Badge = concepts.length ? 'mastered' : 'unseen';
    for (const concept of concepts) moduleBadge = weakestBadge(moduleBadge, concept.badge);
    modules.push({
      id: module.id,
      name: module.name,
      mastery: moduleBadge,
      completion: concepts.length ? (round(completionNumerator / concepts.length, 4) as number) : 0,
      concepts,
    });
  }

  return { modules, summary, conceptBadges };
}

export interface DueItem {
  card: string;
  concept: string;
  conceptName: string | null;
  retr: number | null;
  overdueDays: number;
  due: string | null | undefined;
}

/**
 * 到期队列：按召回概率升序排。
 * 先排最可能忘的，而不是最早到期的——同样的十分钟，先救快忘光的。
 */
export function dueItems(state: TopicState, today: string): DueItem[] {
  const params = paramsOf(state);
  const items: DueItem[] = [];

  for (const card of Object.values(state.cards)) {
    if (card.status === 'retired') continue;
    const available = card.due === null || card.due === undefined
      ? card.status === 'new'
      : card.due <= today;
    if (!available) continue;

    const concept = state.concepts[card.concept];
    const recall = card.stability !== null && card.stability !== undefined
      && card.lastReview !== null && card.lastReview !== undefined
      ? retrievability(diffDays(card.lastReview, today), card.stability, params)
      : null;
    const anchor = card.due ?? card.created;
    items.push({
      card: card.id,
      concept: card.concept,
      conceptName: concept ? concept.name : null,
      retr: recall,
      overdueDays: anchor ? diffDays(anchor, today) : 0,
      due: anchor,
    });
  }

  items.sort((a, b) => (a.retr ?? 1) - (b.retr ?? 1));
  return items.map((item) => ({ ...item, retr: round(item.retr, 2) }));
}

export interface ReplayHistoryEntry {
  ts: string;
  rating: number;
  elapsed: number;
  stabilityBefore: number | null | undefined;
  difficultyBefore: number | null | undefined;
  stability: number;
  difficulty: number;
  status: string;
}

/**
 * 从日志重放一张卡。
 *
 * 关键在于它和增量评分调用同一个 `scheduleReview`：如果在两条路径上各写一份公式，
 * 「rebuild 幂等」就只能靠运气维持，任何一次微调都会让两者悄悄分叉。
 */
export function replayCard(
  base: Record<string, unknown>,
  reviews: readonly Review[],
  retention: number,
  params: readonly number[],
): { card: Record<string, unknown>; history: ReplayHistoryEntry[] } {
  const sorted = [...reviews].sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0));
  const card: Record<string, unknown> = {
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
  const history: ReplayHistoryEntry[] = [];

  for (const review of sorted) {
    const result = scheduleReview(card, review.rating, review.elapsed ?? 0, params);
    const day = localDate(new Date(review.ts));
    history.push({
      ts: review.ts,
      rating: review.rating,
      elapsed: review.elapsed ?? 0,
      stabilityBefore: card['stability'] as number | null,
      difficultyBefore: card['difficulty'] as number | null,
      stability: result.stability,
      difficulty: result.difficulty,
      status: result.status,
    });
    card['stability'] = result.stability;
    card['difficulty'] = result.difficulty;
    card['status'] = result.status;
    card['lapses'] = result.lapses;
    card['reps'] = ((card['reps'] as number) ?? 0) + 1;
    card['lastReview'] = day;
    card['due'] = addDays(day, interval(retention, result.stability, params));
    card['lastConfidence'] = review.conf ?? null;
  }

  return { card, history };
}

export function sharedPrefix(a: string, b: string): string {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return a.slice(0, i).trimEnd();
}

/** 读取主题 state 的便捷封装，供指令层使用。 */
export function loadState(workspace: string, slug: string): TopicState {
  return readState<TopicState>(workspace, slug);
}
