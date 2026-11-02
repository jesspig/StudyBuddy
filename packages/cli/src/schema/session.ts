import { z } from 'zod';

/** 会话事件：一次学习行为发生了什么，而不是学了什么。 */
export const sessionSchema = z.object({
  sessionId: z.string().nullish(),
  ts: z.string(),
  topic: z.string(),
  action: z.string(),
  concepts: z.array(z.string()).nullish(),
  method: z.string().nullish(),
  detail: z.unknown().nullish(),
});

export type Session = z.infer<typeof sessionSchema>;
