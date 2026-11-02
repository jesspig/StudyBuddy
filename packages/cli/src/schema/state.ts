import { z } from 'zod';

/**
 * 数据契约 v1（与迁移前一致）。
 *
 * 字段一律宽容：历史数据里 `stability` 可能缺失，`prereq` 可能没有。
 * 用 `.default([])` 把「没写」与「空数组」归一，用 `.nullish()` 容纳 null——
 * 迁移任务（T-05）会在 v2 里收紧，这里先不制造两份真相。
 *
 * 注意：schema 只负责校验与类型，不做业务推断。缺字段不代表 0，
 * 评分层必须把 null 当作「未测」而不是「零分」。
 */

export const cardSchema = z.object({
  id: z.string(),
  concept: z.string(),
  q: z.string().optional(),
  a: z.string().optional(),
  source: z.string().nullish(),
  created: z.string().nullish(),
  status: z.string().optional(),
  stability: z.number().nullish(),
  difficulty: z.number().nullish(),
  lastReview: z.string().nullish(),
  due: z.string().nullish(),
  reps: z.number().optional(),
  lapses: z.number().optional(),
  lastConfidence: z.string().nullish(),
});

export const conceptSchema = z.object({
  id: z.string(),
  name: z.string(),
  module: z.string(),
  prereq: z.array(z.string()).default([]),
  links: z.array(z.string()).default([]),
  cards: z.array(z.string()).default([]),
});

export const moduleSchema = z.object({
  id: z.string(),
  name: z.string(),
  concepts: z.array(z.string()).default([]),
});

export const stateSchema = z.object({
  /** v1 的版本键；v2 改为 schemaVersion（T-05） */
  version: z.number().optional(),
  schemaVersion: z.number().optional(),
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
