import { buildDomain } from '../../lib/domain.ts';

/** 掌握度与多套评分：主题级与概念级。 */
export const DESCRIPTION = '掌握度与多套评分';

/** 指令面来自旧实现 `.agents/scripts/cmd/score/`，T-03 迁入真实实现。 */
export const COMMANDS = ['topic', 'concept'] as const;

/** 用法与详细说明在 T-03 随实现同文件补齐（CONSTITUTION：说明与代码同文件）。 */
export const USAGE: Record<string, string> = {};
export const HELP: Record<string, string> = {};

export default buildDomain({
  name: 'score',
  description: DESCRIPTION,
  commands: COMMANDS,
});
