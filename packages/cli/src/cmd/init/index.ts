import { buildDomain } from '../../lib/domain.ts';

/** 工作区生命周期：创建、自检、旧结构迁移。 */
export const DESCRIPTION = '工作区初始化 / 自检 / 旧结构迁移';

/** 指令面来自旧实现 `.agents/scripts/cmd/init/`，T-03 迁入真实实现。 */
export const COMMANDS = ['create', 'verify', 'migrate'] as const;

/** 用法与详细说明在 T-03 随实现同文件补齐（CONSTITUTION：说明与代码同文件）。 */
export const USAGE: Record<string, string> = {};
export const HELP: Record<string, string> = {};

export default buildDomain({
  name: 'init',
  description: DESCRIPTION,
  commands: COMMANDS,
});
