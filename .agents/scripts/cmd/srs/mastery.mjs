import { assertSlug } from '../../lib/util.mjs';
import { readState } from '../../lib/store.mjs';
import { computeMastery } from '../../lib/srs-model.mjs';

export const USAGE = '<topic>                   概念 / 模块掌握度汇总';

export const HELP = `mastery — 汇总主题的掌握度。

用法：
  node .agents/scripts/main.mjs srs mastery <topic> [--workspace <目录>]

行为（只读）：
  按卡片 stability 分档（unseen/weak/fair/good/mastered），自下而上聚合出概念与
  模块的掌握等级；completion 为模块内达到 good 及以上概念所占比例。

输出：
  { topic, name, modules[], summary }
  summary：{ total, unseen, weak, fair, good, mastered }
  modules[] 元素：id, name, mastery, completion, concepts[]
  concepts[] 元素：id, name, badge, stability, cardsTotal, cardsWeak, cards[]
  cards[] 元素：id, stability, badge, reps, lapses`;

export function run(positionals, flags, workspace) {
  const slug = assertSlug(positionals[0], 'topic');
  const state = readState(workspace, slug);
  const { modules, summary } = computeMastery(state);
  return { topic: slug, name: state.name, modules, summary };
}
