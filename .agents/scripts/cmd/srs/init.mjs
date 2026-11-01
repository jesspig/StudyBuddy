import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_DESIRED_RETENTION } from '../../lib/fsrs.mjs';
import { assertSlug, localDate } from '../../lib/util.mjs';
import { atomicWrite, stateFile, topicDir } from '../../lib/store.mjs';
import { appendSession, renderOutline } from '../../lib/srs-model.mjs';

export const USAGE = '<topic> --name <名称>    新建主题（state + outline + 日志骨架）';

export const HELP = `init — 新建一个学习主题。

用法：
  node .agents/scripts/main.mjs srs init <topic> --name <名称> [--workspace <目录>]

参数：
  <topic>          主题 slug（小写字母、数字、连字符，首位为字母或数字）。
  --name <名称>    主题显示名，必填且非空。

行为（写操作）：
  1. 在 <workspace>/.memory/topics/<topic>/ 下创建 state.json、outline.md、
     reviews.jsonl、sessions.log.jsonl。
  2. state 初始包含空的 modules/concepts/cards，desiredRetention 取默认值。
  3. 追加一条 init 会话日志。

输出：
  { ok, topic, name, created, path }

注意：
  - 主题已存在时报 topic already exists。
  - topic 非法时报 invalid topic。`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const name = flags.name;
  if (typeof name !== 'string' || name.length === 0) throw new Error('missing --name');
  if (fs.existsSync(stateFile(workspace, slug))) throw new Error(`topic already exists: ${slug}`);
  const dir = topicDir(workspace, slug);
  fs.mkdirSync(dir, { recursive: true });
  const today = localDate();
  const state = {
    version: 1,
    topic: slug,
    name,
    created: today,
    desiredRetention: DEFAULT_DESIRED_RETENTION,
    params: null,
    modules: {},
    concepts: {},
    cards: {},
  };
  atomicWrite(stateFile(workspace, slug), JSON.stringify(state, null, 2));
  for (const file of ['reviews.jsonl', 'sessions.log.jsonl']) {
    const target = path.join(dir, file);
    if (!fs.existsSync(target)) fs.writeFileSync(target, '', 'utf8');
  }
  atomicWrite(path.join(dir, 'outline.md'), renderOutline(state));
  appendSession(workspace, slug, 'init', { name });
  return { ok: true, topic: slug, name, created: today, path: `topics/${slug}` };
}
