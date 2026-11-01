import { assertSlug, clampLimit, nowInfo } from '../../lib/util.mjs';
import { readState } from '../../lib/store.mjs';
import { dueItems } from '../../lib/srs-model.mjs';

export const USAGE = '<topic> [--limit N]        列出到期卡片（按可回忆度升序）';

export const HELP = `due — 列出主题当前到期的卡片。

用法：
  node .agents/scripts/main.mjs srs due <topic> [--limit N] [--workspace <目录>]

参数：
  <topic>      主题 slug，必填。
  --limit N    最多返回 N 张，N 为非负整数。

行为（只读）：
  到期判定：status 为 new，或 due <= 今天；retired 卡片跳过。
  按可回忆度（retr）升序排列，未知 retr 排最后。

输出：
  { topic, now, due[] }
  due[] 元素：card, concept, conceptName, retr, overdueDays, due`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const state = readState(workspace, slug);
  const info = nowInfo();
  let due = dueItems(state, info.date);
  if (flags.limit !== undefined) due = due.slice(0, clampLimit(flags.limit));
  return { topic: slug, now: info.now, due };
}
