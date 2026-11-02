import type { Card, Concept, Module, TopicState } from '../schema/state.ts';

/**
 * 关系派生层（D-02 决策：关系只存一个方向）。
 *
 * v2 的 state.json 里只有两条单向事实：`concept.module` 与 `card.concept`。
 * `module.concepts[]` 和 `concept.cards[]` 这类反向数组一律不存——
 * 存了就要同步，同步漏一次就是静默错误，而且没人会发现。
 *
 * 代价是每次读都要现算。这个代价是对的：几十个概念的量级下，
 * 过滤一遍数组比「维护一份可能过期的索引」便宜得多，也不会错。
 *
 * 所有读取方都必须走这里，不要再直接摸 `state.concepts` 去找某模块的概念。
 */

/** 某个模块下的概念，按 state.concepts 的键序（即创建顺序）返回。 */
export function conceptsOfModule(state: TopicState, moduleId: string): Concept[] {
  return Object.values(state.concepts).filter((concept) => concept.module === moduleId);
}

/** 某个概念下的卡片，按 state.cards 的键序（即卡号顺序）返回。 */
export function cardsOfConcept(state: TopicState, conceptId: string): Card[] {
  return Object.values(state.cards).filter((card) => card.concept === conceptId);
}

/** 全部模块，按 state.modules 的键序返回。 */
export function modulesOf(state: TopicState): Module[] {
  return Object.values(state.modules);
}

/** 全部概念，按 state.concepts 的键序返回。 */
export function conceptsOf(state: TopicState): Concept[] {
  return Object.values(state.concepts);
}

/** 某个概念下所有带 stability 的卡片的最小值；没有则为 null。 */
export function minStabilityOf(state: TopicState, conceptId: string): number | null {
  const values = cardsOfConcept(state, conceptId)
    .map((card) => card.stability)
    .filter((value): value is number => typeof value === 'number');
  return values.length ? Math.min(...values) : null;
}

/** 概念中最早的到期日；没有则为 null。 */
export function earliestDueOf(state: TopicState, conceptId: string): string | null {
  const dues = cardsOfConcept(state, conceptId)
    .map((card) => card.due)
    .filter((due): due is string => typeof due === 'string')
    .sort();
  return dues.length ? (dues[0] as string) : null;
}
