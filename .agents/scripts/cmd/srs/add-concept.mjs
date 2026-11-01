import { assertSlug } from '../../lib/util.mjs';
import { readState } from '../../lib/store.mjs';
import { appendSession, saveState } from '../../lib/srs-model.mjs';

export const USAGE = '<topic> --id <概念> --name <名称> --module <模块> [--prereq a,b] [--links c,d]    在模块下新增概念';

export const HELP = `add-concept — 在模块下新增一个概念。

用法：
  node .agents/scripts/main.mjs srs add-concept <topic> --id <概念> --name <名称> --module <模块> [--prereq a,b] [--links c,d] [--workspace <目录>]

参数：
  <topic>          主题 slug，必填。
  --id <概念>      概念 slug，必填。
  --name <名称>    概念显示名，必填且非空。
  --module <模块>  所属模块 id，必填，必须已存在。
  --prereq a,b     前置概念 id 列表，逗号分隔，可选。
  --links c,d      关联链接列表（概念 id 或 主题:概念 / 主题/概念），逗号分隔，可选。

行为（写操作）：
  逐个校验 id 为合法 slug；写入 state.json 与 outline.md，并追加 add-concept 会话日志。

输出：
  { ok, topic, concept, module }

注意：
  - 概念 id 已存在时报 concept already exists。
  - 模块不存在时报 module not found。`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const id = assertSlug(flags.id, 'concept id');
  const name = flags.name;
  if (typeof name !== 'string' || name.length === 0) throw new Error('missing --name');
  const moduleId = assertSlug(flags.module, 'module id');
  const state = readState(workspace, slug);
  if (state.concepts[id]) throw new Error(`concept already exists: ${id}`);
  if (!state.modules[moduleId]) throw new Error(`module not found: ${moduleId}`);
  const parseList = (value, label) => {
    if (value == null) return [];
    const items = String(value).split(',').map((item) => item.trim()).filter(Boolean);
    for (const item of items) assertSlug(item, label);
    return items;
  };
  const prereq = parseList(flags.prereq, 'prereq');
  const links = parseList(flags.links, 'link');
  state.concepts[id] = { id, name, module: moduleId, prereq, links, cards: [] };
  state.modules[moduleId].concepts.push(id);
  saveState(workspace, slug, state);
  appendSession(workspace, slug, 'add-concept', { id, name, module: moduleId, prereq, links });
  return { ok: true, topic: slug, concept: id, module: moduleId };
}
