import { assertSlug, localDate } from '../../lib/util.mjs';
import { readState } from '../../lib/store.mjs';
import { appendSession, nextCardId, saveState } from '../../lib/srs-model.mjs';

export const USAGE = '<topic> --concept <概念> --q <问题> --a <答案> [--source <出处>]    给概念新增卡片';

export const HELP = `add-card — 给概念新增一张卡片。

用法：
  node .agents/scripts/main.mjs srs add-card <topic> --concept <概念> --q <问题> --a <答案> [--source <出处>] [--workspace <目录>]

参数：
  <topic>            主题 slug，必填。
  --concept <概念>   概念 id，必填，必须已存在。
  --q <问题>         正面内容，必填且非空。
  --a <答案>         背面内容，必填且非空。
  --source <出处>    可选的来源标注。

行为（写操作）：
  自动分配卡号 k-NNNN（现有最大序号 +1，四位补零）；新卡 status=new，
  动态字段（difficulty/stability/due/reps/lapses 等）为初始值；写入 state.json 与
  outline.md，并追加 add-card 会话日志。

输出：
  { ok, topic, card, concept }

注意：
  概念不存在时报 concept not found。`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const conceptId = assertSlug(flags.concept, 'concept id');
  const q = flags.q;
  const a = flags.a;
  if (typeof q !== 'string' || q.length === 0) throw new Error('missing --q');
  if (typeof a !== 'string' || a.length === 0) throw new Error('missing --a');
  const state = readState(workspace, slug);
  if (!state.concepts[conceptId]) throw new Error(`concept not found: ${conceptId}`);
  const id = nextCardId(state);
  const source = typeof flags.source === 'string' ? flags.source : null;
  state.cards[id] = {
    id,
    q,
    a,
    source,
    concept: conceptId,
    status: 'new',
    difficulty: null,
    stability: null,
    lastReview: null,
    due: null,
    reps: 0,
    lapses: 0,
    lastConfidence: null,
    created: localDate(),
  };
  state.concepts[conceptId].cards.push(id);
  saveState(workspace, slug, state);
  appendSession(workspace, slug, 'add-card', { card: id, concept: conceptId });
  return { ok: true, topic: slug, card: id, concept: conceptId };
}
