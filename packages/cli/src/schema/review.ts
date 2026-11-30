import { z } from 'zod';

/**
 * 复习记录 v2。
 *
 * `elapsed` 是距上次复习的天数，由 CLI 在评分时算好写入；事后重建只读这个字段，
 * 绝不重新推算——否则时钟漂移会让历史变形。
 *
 * v2 新增：
 *   - `rubric`    四维评分对象（accuracy / transfer / discrimination / retention），可缺省
 *   - `sessionId` 与 `sessions.log.jsonl` 对齐，使「讲了没测」可判定
 *   - `startedAt` / `answeredAt` 作答区间，用来算 durMs（不再接受模型传值）
 *   - `seed`      抽题种子，便于复现
 */

export const RUBRIC_DIMENSIONS = ['accuracy', 'transfer', 'discrimination', 'retention'] as const;

export const rubricSchema = z.object({
  accuracy: z.number().min(0).max(1).nullish(),
  transfer: z.number().min(0).max(1).nullish(),
  discrimination: z.number().min(0).max(1).nullish(),
  retention: z.number().min(0).max(1).nullish(),
});

export const reviewSchema = z.object({
  ts: z.string(),
  card: z.string(),
  rating: z.number(),
  elapsed: z.number().optional(),
  retr: z.number().nullish(),
  correct: z.boolean().optional(),
  hint: z.number().nullish(),
  attempts: z.number().nullish(),
  task: z.string().nullish(),
  conf: z.string().nullish(),
  sessionId: z.string().nullish(),
  startedAt: z.string().nullish(),
  answeredAt: z.string().nullish(),
  durMs: z.number().nullish(),
  rubric: rubricSchema.nullish(),
  seed: z.number().nullish(),
});

export type Review = z.infer<typeof reviewSchema>;
export type Rubric = z.infer<typeof rubricSchema>;
