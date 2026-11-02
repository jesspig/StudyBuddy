import { buildDomain } from '../../lib/domain.ts';

/** 知识库：笔记元数据、索引、链接与一致性。 */
export const DESCRIPTION = '知识库：索引 / 链接 / 概览 / 校验 / 改名';

/** 指令面来自旧实现 `.agents/scripts/cmd/kb/`，T-03 迁入真实实现。 */
export const COMMANDS = [
  'new',
  'fix',
  'check',
  'reindex',
  'links',
  'scan',
  'lint',
  'rename',
  'move',
  'rm',
  'sync',
] as const;

/** 用法与详细说明在 T-03 随实现同文件补齐（CONSTITUTION：说明与代码同文件）。 */
export const USAGE: Record<string, string> = {};
export const HELP: Record<string, string> = {};

export default buildDomain({
  name: 'kb',
  description: DESCRIPTION,
  commands: COMMANDS,
});
