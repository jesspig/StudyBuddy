import { z } from 'zod';

/**
 * 笔记 frontmatter（v1）。
 *
 * 刻意留了 `knows` 与 `topic` 两个历史字段：v1 数据里它们承载着概念关联，
 * 直接删掉会让迁移无据可依。T-05 会改成单值 `concept` 并去掉 `learning` 快照。
 */
export const noteFrontmatterSchema = z.object({
  type: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  concept: z.string().nullish(),
  knows: z.array(z.string()).nullish(),
  topic: z.string().nullish(),
  status: z.string().nullish(),
  sources: z.array(z.string()).nullish(),
  tags: z.array(z.string()).nullish(),
  aliases: z.array(z.string()).nullish(),
  learning: z.record(z.string(), z.unknown()).nullish(),
});

export type NoteFrontmatter = z.infer<typeof noteFrontmatterSchema>;
