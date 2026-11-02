import { buildDomain } from '../../lib/domain.ts';

/** 学习者画像：三层记忆的观察、提升、蒸馏与重建。 */
export const DESCRIPTION = '学习者画像（三层记忆）';

/** 指令面来自旧实现 `.agents/scripts/cmd/memory/`，T-03 迁入真实实现。 */
export const COMMANDS = ['observe', 'promote', 'distill', 'context', 'rebuild'] as const;

/** 用法与详细说明在 T-03 随实现同文件补齐（CONSTITUTION：说明与代码同文件）。 */
export const USAGE: Record<string, string> = {};
export const HELP: Record<string, string> = {};

export default buildDomain({
  name: 'memory',
  description: DESCRIPTION,
  commands: COMMANDS,
});
