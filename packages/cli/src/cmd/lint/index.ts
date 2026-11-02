import { buildDomain } from '../../lib/domain.ts';

/** 一致性校验：技能文档里引用的命令是否真实存在。 */
export const DESCRIPTION = '一致性校验：文档引用与实际命令面是否一致';

/** 指令面来自旧实现 `.agents/scripts/cmd/lint/skills.mjs`，T-03 迁入真实实现。 */
export const COMMANDS = ['skills'] as const;

/** 用法与详细说明在 T-03 随实现同文件补齐（CONSTITUTION：说明与代码同文件）。 */
export const USAGE: Record<string, string> = {};
export const HELP: Record<string, string> = {};

export default buildDomain({
  name: 'lint',
  description: DESCRIPTION,
  commands: COMMANDS,
});
