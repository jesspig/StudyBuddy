import { z } from 'zod';

/**
 * 学习者观察（L3）。只记可观测的学习行为，且必须能被后来者核对。
 *
 * `signature` 是文本归一化后的指纹，用来数「同一模式出现几次」；
 * 它由 CLI 计算，模型不得凭空填写，否则同一个模式会被拆成多条。
 */
export const observationSchema = z.object({
  ts: z.string(),
  domain: z.string(),
  topic: z.string().nullish(),
  kind: z.string().optional(),
  text: z.string(),
  evidence: z.string().nullish(),
  promoted: z.boolean().optional(),
  supersedes: z.string().nullish(),
  signature: z.string().optional(),
});

export type Observation = z.infer<typeof observationSchema>;
