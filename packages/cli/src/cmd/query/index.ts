import { buildDomain } from '../../lib/domain.ts';

/**
 * 结构化查询：只读、声明式、不读笔记正文。
 *
 * 这是旧系统没有的第 8 个域（IF-01、FR-06）。它单独成域而不是散进 kb/srs，
 * 是为了让「怎么问」与「怎么改」分开：query 永远无副作用，可以随便并行调用。
 */
export const DESCRIPTION = '结构化查询：按笔记元数据与学习状态筛选，不读正文';

/** 指令面来自 IF-03，实现在 T-04。 */
export const COMMANDS = ['notes', 'concepts'] as const;

/** 用法与详细说明在 T-04 随实现同文件补齐（CONSTITUTION：说明与代码同文件）。 */
export const USAGE: Record<string, string> = {};
export const HELP: Record<string, string> = {};

export default buildDomain({
  name: 'query',
  description: DESCRIPTION,
  commands: COMMANDS,
});
