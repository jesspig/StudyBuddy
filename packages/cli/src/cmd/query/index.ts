import path from 'node:path';
import { buildDomain } from '../../lib/domain.ts';
import { COMMON_ARGS, booleanArg, defineCliCommand, stringArg } from '../../lib/command.ts';
import { numberArg } from '../../lib/args.ts';
import { assertSlug, nowInfo } from '../../lib/util.ts';
import { listTopics, readState } from '../../lib/store.ts';
import { bundleRoot, loadConcepts, titleOf } from '../../lib/kb-bundle.ts';
import { computeMastery, readReviews } from '../../lib/srs-model.ts';
import { scoreTopic } from '../../lib/score.ts';
import { CliError, EXIT } from '../../lib/exit.ts';
import { NOTES_DIR, topicsRoot } from '../../lib/paths.ts';
import type { TopicState } from '../../schema/state.ts';

/**
 * 结构化查询：只读、声明式、不读正文。
 *
 * 两件事决定了它的形状：
 * 1. 断言必须来自元数据或纯函数。`notes` 只解析 frontmatter，`concepts` 读 state + reviews
 *    实时计算——没有快照可读，也就不存在「快照过期」这类问题。
 * 2. 筛选条件是白名单。未声明的 flag 由指令层直接拒绝（FR-08），
 *    否则打错一个字母就会安静地返回全量，看起来像筛选成功。
 */

export const DESCRIPTION = '结构化查询：按笔记元数据与学习状态筛选，不读正文';

export const USAGE: Record<string, string> = {
  notes: '--type <type> [--status <s>] [--without sources] [--has sources] [--tag <t>]',
  concepts: '[--topic <slug>] [--mastery-lt N] [--mastery-gt N] [--state <s>] [--due]',
};

export const HELP: Record<string, string> = {
  notes: `notes — 按笔记元数据筛选。

过滤条件（可组合，取交集）：
  --type <type>         frontmatter 的 type 精确匹配
  --status <status>     frontmatter 的 status 精确匹配
  --without sources     只返回没有来源的笔记（sources 缺失或为空）
  --has sources         只返回有来源的笔记
  --tag <tag>           tags 包含该标签
  --bundle <dir>        笔记包目录，默认 notes

只解析 frontmatter，正文不参与判断，也不被修改（AC-04 用 mtime 证明）。
默认输出摘要；--json 输出完整结构。`,
  concepts: `concepts — 按学习状态筛选概念。

过滤条件（可组合，取交集）：
  --topic <slug>    只查指定主题；缺省遍历全部主题
  --mastery-lt N    掌握度低于 N（0-100）
  --mastery-gt N    掌握度高于 N（0-100）
  --state <state>   掌握等级：unseen | weak | fair | good | mastered
  --due             只返回已到期（含今天）的概念

掌握度由 reviews 实时计算（BKT），等级由卡片 stability 分档聚合，不读任何快照。
没有任何主题时报错退出 3，不返回空数组冒充成功。`,
};

const BADGES = ['unseen', 'weak', 'fair', 'good', 'mastered'] as const;

const notesCommand = defineCliCommand({
  name: 'notes',
  summary: '按元数据筛选笔记',
  usage: USAGE['notes'] as string,
  help: HELP['notes'] as string,
  args: {
    ...COMMON_ARGS,
    type: stringArg('概念类型'),
    status: stringArg('状态'),
    without: stringArg('排除具有某属性的笔记，目前仅支持 sources'),
    has: stringArg('只保留具有某属性的笔记，目前仅支持 sources'),
    tag: stringArg('标签'),
    bundle: stringArg('笔记包目录，默认 notes'),
  },
  run({ args, workspace }) {
    const root = bundleRoot(workspace, typeof args.bundle === 'string' ? args.bundle : NOTES_DIR);

    for (const [flag, value] of [['without', args.without], ['has', args.has]] as const) {
      if (value !== undefined && value !== 'sources') {
        throw new CliError(EXIT.USAGE, `参数 --${flag} 只接受 sources，收到 ${JSON.stringify(value)}`);
      }
    }

    const items = loadConcepts(root).map((note) => {
      const sources = Array.isArray(note.data['sources']) ? (note.data['sources'] as string[]) : [];
      const tags = Array.isArray(note.data['tags']) ? (note.data['tags'] as string[]) : [];
      return {
        id: note.relFromRoot,
        title: titleOf(note),
        type: note.data['type'] ?? null,
        status: note.data['status'] ?? null,
        tags,
        sources: sources.length,
      };
    });

    const filtered = items.filter((item) => {
      if (typeof args.type === 'string' && item.type !== args.type) return false;
      if (typeof args.status === 'string' && item.status !== args.status) return false;
      if (args.tag !== undefined && !item.tags.includes(args.tag)) return false;
      if (args.without === 'sources' && item.sources > 0) return false;
      if (args.has === 'sources' && item.sources === 0) return false;
      return true;
    });

    return {
      bundle: path.relative(workspace, root).split(path.sep).join('/'),
      count: filtered.length,
      items: filtered,
    };
  },
});

interface ConceptRow {
  topic: string;
  concept: string;
  name: string;
  module: string;
  mastery: number | null;
  state: string;
  due: string | null;
}

const conceptsCommand = defineCliCommand({
  name: 'concepts',
  summary: '按学习状态筛选概念',
  usage: USAGE['concepts'] as string,
  help: HELP['concepts'] as string,
  args: {
    ...COMMON_ARGS,
    topic: stringArg('只查指定主题'),
    'mastery-lt': stringArg('掌握度低于 N'),
    'mastery-gt': stringArg('掌握度高于 N'),
    state: stringArg(`掌握等级：${BADGES.join('|')}`),
    due: booleanArg('只返回已到期的概念'),
  },
  run({ args, workspace }) {
    const masteryLt = args['mastery-lt'] === undefined
      ? null
      : numberArg(args['mastery-lt'], 'mastery-lt', 0, 100);
    const masteryGt = args['mastery-gt'] === undefined
      ? null
      : numberArg(args['mastery-gt'], 'mastery-gt', 0, 100);
    const stateFilter = args.state;
    if (stateFilter !== undefined && !BADGES.includes(stateFilter as (typeof BADGES)[number])) {
      throw new CliError(
        EXIT.USAGE,
        `参数 --state 非法：${JSON.stringify(stateFilter)}，合法取值：${BADGES.join(' | ')}`,
      );
    }

    const slugs = args.topic ? [assertSlug(args.topic, 'topic')] : listTopics(workspace);
    if (slugs.length === 0) {
      throw new CliError(EXIT.DATA, `没有找到任何主题：${topicsRoot(workspace)} 为空`);
    }

    const today = nowInfo().date;
    const rows: ConceptRow[] = [];

    for (const slug of slugs) {
      const state = readState<TopicState>(workspace, slug);
      const reviews = readReviews(workspace, slug);
      const scored = scoreTopic(state, reviews, today);
      const { conceptBadges } = computeMastery(state);

      for (const concept of scored.concepts) {
        const cards = (state.concepts[concept.concept]?.cards ?? [])
          .map((id) => state.cards[id])
          .filter((card) => Boolean(card));
        const dues = cards
          .map((card) => card!.due)
          .filter((due): due is string => typeof due === 'string')
          .sort();
        rows.push({
          topic: slug,
          concept: concept.concept,
          name: concept.name,
          module: concept.module,
          mastery: concept.metrics.mastery.score,
          state: conceptBadges[concept.concept] ?? 'unseen',
          due: dues.length ? (dues[0] as string) : null,
        });
      }
    }

    const filtered = rows.filter((row) => {
      if (masteryLt !== null && (row.mastery === null || row.mastery >= masteryLt)) return false;
      if (masteryGt !== null && (row.mastery === null || row.mastery <= masteryGt)) return false;
      if (stateFilter !== undefined && row.state !== stateFilter) return false;
      if (args.due === true && !(row.due !== null && row.due <= today)) return false;
      return true;
    });

    // 按掌握度升序：先看最弱的。null（未测）排在最后，因为它不代表「差」。
    filtered.sort((a, b) => {
      const left = a.mastery === null ? Number.POSITIVE_INFINITY : a.mastery;
      const right = b.mastery === null ? Number.POSITIVE_INFINITY : b.mastery;
      if (left !== right) return left - right;
      return `${a.topic}/${a.concept}`.localeCompare(`${b.topic}/${b.concept}`);
    });

    return { today, count: filtered.length, items: filtered };
  },
});

export default buildDomain({
  name: 'query',
  description: DESCRIPTION,
  commands: { notes: notesCommand, concepts: conceptsCommand },
  usage: USAGE,
});
