import { buildDomain } from '../../lib/domain.ts';

/** 间隔重复：到期队列、评分、掌握度与审计。 */
export const DESCRIPTION = '复习调度：到期、评分、掌握度与审计';

/** 指令面来自旧实现 `.agents/scripts/cmd/srs/`，T-03 迁入真实实现。 */
export const COMMANDS = [
  'init',
  'now',
  'agenda',
  'add-module',
  'add-concept',
  'add-card',
  'due',
  'rate',
  'mastery',
  'trace',
  'suggest',
  'rebuild',
  'audit',
] as const;

/** 用法与详细说明在 T-03 随实现同文件补齐（CONSTITUTION：说明与代码同文件）。 */
export const USAGE: Record<string, string> = {};
export const HELP: Record<string, string> = {};

export default buildDomain({
  name: 'srs',
  description: DESCRIPTION,
  commands: COMMANDS,
});
