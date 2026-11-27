import fs from 'node:fs';
import path from 'node:path';
import { COMMON_ARGS, defineCliCommand, positional } from '../../lib/command.ts';
import { readState, readText } from '../../lib/store.ts';
import { parseFrontmatter } from '../../lib/frontmatter.ts';
import { assertNoteContract } from '../../lib/note-contract.ts';
import { nowInfo, round } from '../../lib/util.ts';
import { readReviews } from '../../lib/srs-model.ts';
import { scoreConcept } from '../../lib/score.ts';
import { cardsOfConcept, earliestDueOf } from '../../lib/graph.ts';
import { cardBadge } from '../../lib/srs-model.ts';
import { CliError, EXIT } from '../../lib/exit.ts';
import { notesDir } from '../../lib/paths.ts';
import type { TopicState } from '../../schema/state.ts';

/**
 * 实时渲染一篇笔记对应的学习状态（T-05 步骤 5）。
 *
 * 为什么需要它：v2 移除了 frontmatter 里的 `learning` 快照，纯编辑器看不到掌握度了。
 * 这不是功能退化，而是把「显示」从「存储」里拆出来——快照会陈旧，实时计算不会。
 * 代价是每次要看都得跑一次命令，所以这个命令必须够快、输出够短。
 *
 * 反过来，`kb sync` 保留在 T-05 之前的行为，但在 v2 下它写的快照已不再被任何读取方使用；
 * T-08 的文档会明确写「查看状态用 kb show，不要指望 frontmatter」。
 */

export const USAGE: Record<string, string> = {
  show: '<笔记路径>  实时渲染该笔记对应概念的学习状态',
};

export const HELP: Record<string, string> = {
  show: `show — 实时渲染一篇笔记对应概念的学习状态。

用法：
  study-buddy kb show notes/<主题>/<标题>.md

输出：
  mastery    掌握度 0-100（BKT，多条客观记录才有值）
  retention  记忆持久度 0-100（由 stability 对数归一）
  stability  最小 stability（天）
  due        最早到期日
  state      卡片等级 unseen|weak|fair|good|mastered
  cards      卡片数与复习次数

状态来自 reviews 实时计算，不读 frontmatter 里的任何快照。
笔记缺少 concept 或无法推导主题时报错退出 3。
从 v1 的 knows[0] 兼容回退时，输出 contract.compatFallback=true。`,
};

export const showCommand = defineCliCommand({
  name: 'show',
  summary: '实时状态',
  usage: USAGE['show'] as string,
  help: HELP['show'] as string,
  args: { ...COMMON_ARGS, file: positional('笔记路径') },
  run({ args, workspace }) {
    const target = args.file;
    if (typeof target !== 'string') throw new Error('missing <file>');
    const file = path.resolve(workspace, target);
    const rel = path.relative(workspace, file).split(path.sep).join('/');
    if (!fs.existsSync(file)) throw new CliError(EXIT.DATA, `笔记不存在：${rel}`);

    const { data } = parseFrontmatter(readText(file), rel);
    const fields = assertNoteContract(
      data,
      path.relative(notesDir(workspace), file).split(path.sep).join('/'),
    );
    const { topic } = fields;
    const conceptId = fields.concept;
    if (!conceptId) throw new CliError(EXIT.DATA, `${rel} 缺少 concept，无法定位学习状态`);

    let state: TopicState;
    try {
      state = readState<TopicState>(workspace, topic);
    } catch {
      throw new CliError(EXIT.DATA, `主题 ${topic} 不存在或不可读`);
    }
    const concept = state.concepts[conceptId];
    if (!concept) throw new CliError(EXIT.DATA, `主题 ${topic} 中没有概念 ${conceptId}`);

    const today = nowInfo().date;
    const reviews = readReviews(workspace, topic);
    const scored = scoreConcept(state, reviews, conceptId, today);
    const cards = cardsOfConcept(state, conceptId);
    const stabilities = cards
      .map((card) => card.stability)
      .filter((value): value is number => typeof value === 'number');
    const stability = stabilities.length ? Math.min(...stabilities) : null;

    return {
      file: rel,
      title: data['title'] ?? path.basename(file, '.md'),
      topic,
      concept: conceptId,
      contract: {
        conceptSource: fields.conceptSource,
        topicSource: fields.topicSource,
        compatFallback: fields.compatFallback,
      },
      mastery: scored.metrics.mastery.score,
      retention: scored.metrics.retention.score,
      stability: round(stability, 1),
      due: earliestDueOf(state, conceptId),
      state: stability === null ? 'unseen' : cardBadge({ status: 'review', stability }),
      cards: cards.length,
      reps: cards.reduce((sum, card) => sum + (card.reps ?? 0), 0),
    };
  },
});
