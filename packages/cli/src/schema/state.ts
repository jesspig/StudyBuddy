import { z } from 'zod';

/**
 * 数据契约 v2（D-02 决策）。
 *
 * 三条字段原则落在类型上：
 * 1. frontmatter 只放不随学习行为改变的事实；学习状态实时计算，不存快照。
 * 2. 关系只存一个方向：`concept.module` 与 `card.concept` 为准，
 *    `module.concepts[]`、`concept.cards[]` 这类反向数组不再存在。
 * 3. 用于过滤的字段是受控词表；`tags` 只做搜索，不参与过滤。
 *
 * 与 v1 的差异（迁移由 `migrate` 完成）：
 *   - 新增 `schemaVersion`（=2），取代 `version`
 *   - 删除 `modules[].concepts[]`、`concepts[].cards[]`（改为派生）
 *   - 删除 `card.lastConfidence`（主观信心只留在 reviews 里，不进状态层）
 */

export const CARD_STATUS = ['new', 'learning', 'review', 'relearning', 'retired'] as const;

export const cardSchema = z.object({
  id: z.string(),
  concept: z.string(),
  q: z.string().optional(),
  a: z.string().optional(),
  source: z.string().nullish(),
  created: z.string().nullish(),
  status: z.enum(CARD_STATUS).optional(),
  stability: z.number().nullish(),
  difficulty: z.number().nullish(),
  lastReview: z.string().nullish(),
  due: z.string().nullish(),
  reps: z.number().optional(),
  lapses: z.number().optional(),
});

/** 概念不再持有 cards 数组：卡片自己记 concept。 */
export const conceptSchema = z.object({
  id: z.string(),
  name: z.string(),
  module: z.string(),
  prereq: z.array(z.string()).default([]),
  links: z.array(z.string()).default([]),
});

/** 模块不再持有 concepts 数组：概念自己记 module。 */
export const moduleSchema = z.object({
  id: z.string(),
  name: z.string(),
});

export const stateSchema = z.object({
  schemaVersion: z.literal(2),
  topic: z.string(),
  name: z.string(),
  created: z.string().optional(),
  desiredRetention: z.number().optional(),
  params: z.array(z.number()).nullish(),
  modules: z.record(z.string(), moduleSchema),
  concepts: z.record(z.string(), conceptSchema),
  cards: z.record(z.string(), cardSchema),
});

export type Card = z.infer<typeof cardSchema>;
export type Concept = z.infer<typeof conceptSchema>;
export type Module = z.infer<typeof moduleSchema>;
export type TopicState = z.infer<typeof stateSchema>;

export const SCHEMA_VERSION = 2;
