import { buildDomain } from '../../lib/domain.ts';
import { notImplementedCommand } from '../../lib/command.ts';

/**
 * 结构化查询：只读、声明式、不读笔记正文。
 *
 * 旧系统没有这个域（IF-01、FR-06）。单独成域而不是散进 kb/srs，
 * 是为了让「怎么问」与「怎么改」分开：query 永远无副作用，可以随便并行调用。
 *
 * 实现在 T-04（ST-02）。在 ST-01 内它只占位并显式报错，避免调用方误以为查到了空结果。
 */
export const DESCRIPTION = '结构化查询：按笔记元数据与学习状态筛选，不读正文';

export const USAGE: Record<string, string> = {
  notes: '--type <type> [--status <s>] [--without sources] [--has sources] [--tag <t>]',
  concepts: '[--topic <slug>] [--mastery-lt N] [--mastery-gt N] [--state <s>] [--due]',
};

export const HELP: Record<string, string> = {
  notes: `notes — 按笔记元数据筛选。

过滤：--type、--status、--without sources、--has sources、--tag
只解析 frontmatter，不读正文（AC-04 会用 mtime 证明）。

实现在 T-04，当前为占位。`,
  concepts: `concepts — 按学习状态筛选概念。

过滤：--topic、--mastery-lt、--mastery-gt、--state、--due
实时计算，不读任何快照。

实现在 T-04，当前为占位。`,
};

export default buildDomain({
  name: 'query',
  description: DESCRIPTION,
  commands: {
    notes: notImplementedCommand('notes', '按元数据筛选笔记', 'T-04'),
    concepts: notImplementedCommand('concepts', '按学习状态筛选概念', 'T-04'),
  },
});
