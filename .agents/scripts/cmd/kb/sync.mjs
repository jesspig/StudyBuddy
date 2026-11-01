import path from 'node:path';
import { readJsonl, readState, readText, writeText } from '../../lib/store.mjs';
import { parseFrontmatter, serializeFrontmatter } from '../../lib/frontmatter.mjs';
import { scoreConcept } from '../../lib/score.mjs';
import { bundleRoot, loadConcepts } from '../../lib/kb-bundle.mjs';
import { nowInfo } from '../../lib/util.mjs';

export const USAGE = '[--bundle notes] [--slug <主题>]    把评分写入笔记的 learning 快照';

export const HELP = `sync — 把当前评分写成笔记 frontmatter 里的 learning 快照块。

用法：
  node .agents/scripts/main.mjs kb sync [--slug <主题>]

做什么：
  对每篇带 knows 关联的笔记，读取其主题的 state.json 与 reviews.jsonl，
  用 score 模块计算该概念的指标，然后**只替换 learning 块**，其余 frontmatter 与正文逐字不动。

learning 块字段：
  mastery         掌握度 0–100（BKT）
  retention       记忆持久度 0–100（由 stability 对数归一）
  stability_days  原始稳定性（天）
  due             该概念卡片中最早的到期日
  state           unseen|weak|fair|good|mastered（按 stability 分档）
  at              快照时间（ISO/UTC）—— 用于检测陈旧

规则：
  - **唯一写入者是本指令**；模型禁止手改 learning 块。
  - 算不出的字段写 null，**不填 0、不编造**。
  - 快照允许滞后；kb lint 会报告「快照过期」。

输出：{ updated: [...], skipped: [...] }`;

const STABILITY_ANCHORS = [[0, 0], [1, 20], [7, 40], [30, 60], [90, 80], [365, 100]];

function retentionFromStability(stability) {
  if (typeof stability !== 'number' || stability <= 0) return stability === 0 ? 0 : null;
  const last = STABILITY_ANCHORS[STABILITY_ANCHORS.length - 1];
  if (stability >= last[0]) return last[1];
  for (let i = 0; i < STABILITY_ANCHORS.length - 1; i += 1) {
    const [x0, y0] = STABILITY_ANCHORS[i];
    const [x1, y1] = STABILITY_ANCHORS[i + 1];
    if (stability >= x0 && stability <= x1) {
      const t = (Math.log(1 + stability) - Math.log(1 + x0)) / (Math.log(1 + x1) - Math.log(1 + x0));
      return Math.round((y0 + t * (y1 - y0)) * 10) / 10;
    }
  }
  return null;
}

function stateOfStability(stability, cardStatus) {
  if (cardStatus === 'retired') return 'mastered';
  if (stability == null) return 'unseen';
  if (stability < 3) return 'weak';
  if (stability < 14) return 'fair';
  if (stability < 90) return 'good';
  return 'mastered';
}

function earliestDue(state, concept) {
  const dues = concept.cards
    .map((id) => state.cards[id])
    .filter(Boolean)
    .map((card) => card.due)
    .filter((due) => typeof due === 'string')
    .sort();
  return dues.length ? dues[0] : null;
}

export function run(positionals, flags, workspace) {
  const root = bundleRoot(workspace, flags);
  const slugFilter = typeof flags.slug === 'string' ? flags.slug : null;
  const info = nowInfo();
  const updated = [];
  const skipped = [];

  for (const c of loadConcepts(root)) {
    if (slugFilter && !c.relFromRoot.startsWith(`${slugFilter}/`)) continue;
    const topic = c.data.topic;
    const conceptId = Array.isArray(c.data.knows) ? c.data.knows[0] : null;
    if (!topic || !conceptId) {
      skipped.push({ file: c.relFromRoot, reason: 'no topic/knows' });
      continue;
    }

    let state;
    try { state = readState(workspace, topic); } catch {
      skipped.push({ file: c.relFromRoot, reason: `state missing: ${topic}` });
      continue;
    }
    const concept = state.concepts[conceptId];
    if (!concept) {
      skipped.push({ file: c.relFromRoot, reason: `concept missing: ${conceptId}` });
      continue;
    }

    const reviews = readJsonl(path.join(workspace, '.memory', 'topics', topic, 'reviews.jsonl'));
    const scored = scoreConcept(state, reviews, conceptId, info.date);

    const cards = concept.cards.map((id) => state.cards[id]).filter(Boolean);
    const stabilities = cards.map((card) => card.stability).filter((value) => typeof value === 'number');
    const stability = stabilities.length ? Math.round(Math.min(...stabilities) * 10) / 10 : null;
    const cardStatus = cards.length ? cards.map((card) => card.status).sort()[0] : 'new';

    const learning = {
      mastery: scored.metrics.mastery.score,
      retention: scored.metrics.retention.score ?? retentionFromStability(stability),
      stability_days: stability,
      due: earliestDue(state, concept),
      state: stateOfStability(stability, cardStatus),
      at: info.utc,
    };

    const text = readText(c.file);
    const { data, body } = parseFrontmatter(text);
    const before = JSON.stringify(data.learning ?? null);
    data.learning = learning;
    const after = JSON.stringify(learning);
    if (before === after) {
      skipped.push({ file: c.relFromRoot, reason: 'unchanged' });
      continue;
    }
    writeText(c.file, serializeFrontmatter(data) + body);
    updated.push({ file: c.relFromRoot, learning });
  }

  return { bundle: path.relative(workspace, root).split(path.sep).join('/'), updated, skipped };
}
