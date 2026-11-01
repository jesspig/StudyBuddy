import { assertSlug } from '../../lib/util.mjs';
import { readState } from '../../lib/store.mjs';
import { appendSession, saveState } from '../../lib/srs-model.mjs';

export const USAGE = '<topic> --id <模块> --name <名称>    在主题下新增模块';

export const HELP = `add-module — 在主题下新增一个模块。

用法：
  node .agents/scripts/main.mjs srs add-module <topic> --id <模块> --name <名称> [--workspace <目录>]

参数：
  <topic>         主题 slug，必填。
  --id <模块>     模块 slug，必填。
  --name <名称>   模块显示名，必填且非空。

行为（写操作）：
  写入 state.json 与 outline.md，并追加 add-module 会话日志。

输出：
  { ok, topic, module }

注意：
  模块 id 已存在时报 module already exists。`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const id = assertSlug(flags.id, 'module id');
  const name = flags.name;
  if (typeof name !== 'string' || name.length === 0) throw new Error('missing --name');
  const state = readState(workspace, slug);
  if (state.modules[id]) throw new Error(`module already exists: ${id}`);
  state.modules[id] = { id, name, concepts: [] };
  saveState(workspace, slug, state);
  appendSession(workspace, slug, 'add-module', { id, name });
  return { ok: true, topic: slug, module: id };
}
