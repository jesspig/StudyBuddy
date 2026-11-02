import { z } from 'zod';

/**
 * 复习记录。一条记录一次评分，append-only。
 *
 * `elapsed` 是距上次复习的天数，由 CLI 在评分时算好写入；
 * 事后重建（rebuild）只读这个字段，绝不重新推算——否则时钟漂移会让历史变形。
 */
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
  rubric: z.unknown().nullish(),
  seed: z.number().nullish(),
});

export type Review = z.infer<typeof reviewSchema>;
