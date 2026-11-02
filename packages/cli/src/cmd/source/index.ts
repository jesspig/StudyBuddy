import { buildDomain } from '../../lib/domain.ts';

/** 外部来源登记：笔记引用的出处。 */
export const DESCRIPTION = '来源登记：记录笔记引用的出处';

/** 指令面来自旧实现 `.agents/scripts/cmd/source/`，T-03 迁入真实实现。 */
export const COMMANDS = ['add', 'list'] as const;

/** 用法与详细说明在 T-03 随实现同文件补齐（CONSTITUTION：说明与代码同文件）。 */
export const USAGE: Record<string, string> = {};
export const HELP: Record<string, string> = {};

export default buildDomain({
  name: 'source',
  description: DESCRIPTION,
  commands: COMMANDS,
});
