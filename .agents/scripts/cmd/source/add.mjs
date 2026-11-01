import path from 'node:path';
import { appendJsonl, memoryDir, readJsonl } from '../../lib/store.mjs';
import { nowInfo } from '../../lib/util.mjs';
import { flagString } from '../../lib/util.mjs';

export const USAGE = '--id <标识> --title "..." [--author "..."] [--year YYYY] [--resource <URL>] [--tier A-F] [--note "..."]    登记一条来源';

export const HELP = `add — 登记一条来源到来源库（.memory/sources.jsonl）。

用法：
  node .agents/scripts/main.mjs source add --id <标识> --title "标题" [选项]

参数：
  --id        必填，稳定标识（小写连字符），供正文脚注引用。
  --title     必填，来源标题。
  --author    作者或机构。
  --year      年份。
  --resource  URL 或文件路径。
  --tier      可信度分级 A–F（A 系统综述 > B 原始研究 > C 预印本 > D 机构/教材 > E 实践者 > F 二次转述）。
  --note      备注。

为什么需要分级：
  预印本（C）**未经同行评审**，引用时必须标注；二次转述（F）**必须回溯一手**，不可单独引用。
  分级标准详见 evidence skill 的 references/source-quality.md。

输出：{ id, title, tier, accessedAt, registered: true }
注意：只追加，不修改已有条目；重复 --id 会报错。`;

export function run(positionals, flags, workspace) {
  const id = flagString(flags, 'id');
  const title = flagString(flags, 'title');
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`invalid --id: ${id}`);
  const tier = typeof flags.tier === 'string' ? flags.tier.toUpperCase() : null;
  if (tier && !/^[A-F]$/.test(tier)) throw new Error(`invalid --tier: ${tier}`);

  const file = path.join(memoryDir(workspace), 'sources.jsonl');
  const existing = readJsonl(file);
  if (existing.some((entry) => entry.id === id)) throw new Error(`source already registered: ${id}`);

  const info = nowInfo();
  const entry = {
    id,
    title,
    author: typeof flags.author === 'string' ? flags.author : null,
    year: typeof flags.year === 'string' ? flags.year : null,
    resource: typeof flags.resource === 'string' ? flags.resource : null,
    tier,
    note: typeof flags.note === 'string' ? flags.note : null,
    accessedAt: info.utc,
  };
  appendJsonl(file, entry);
  return { ...entry, registered: true };
}
