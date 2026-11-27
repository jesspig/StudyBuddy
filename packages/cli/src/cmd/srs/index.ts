import fs from 'node:fs';
import path from 'node:path';
import { buildDomain } from '../../lib/domain.ts';
import {
  COMMON_ARGS,
  defineCliCommand,
  enumArg,
  positional,
  stringArg,
} from '../../lib/command.ts';
import { assertSlug, clampLimit, formatSince, localDate, nowInfo, round, diffDays } from '../../lib/util.ts';
import { intArg, optionalString, slugListArg } from '../../lib/args.ts';
import { atomicWrite, listStrayTemp, listTopics, readState, writeText } from '../../lib/store.ts';
import { MEMORY_DIR, TOPICS_DIR, topicDir } from '../../lib/paths.ts';
import { cardsOfConcept } from '../../lib/graph.ts';
import { DEFAULT_DESIRED_RETENTION, retrievability } from '../../lib/fsrs.ts';
import { withTopicLock } from '../../lib/lock.ts';
import { readLedger } from '../../lib/ledger.ts';
import {
  appendSession,
  computeMastery,
  dueItems,
  paramsOf,
  readReviews,
  readSessions,
  replayCard,
  retentionOf,
  saveState,
  nextCardId,
  renderOutline,
} from '../../lib/srs-model.ts';
import type { TopicState } from '../../schema/state.ts';
import { rateCommand, USAGE as RATE_USAGE, HELP as RATE_HELP } from './rate.ts';
import { traceCommand, USAGE as TRACE_USAGE, HELP as TRACE_HELP } from './trace.ts';
import { suggestCommand, USAGE as SUGGEST_USAGE, HELP as SUGGEST_HELP } from './suggest.ts';
import { replayEvalCommand, USAGE as REPLAY_EVAL_USAGE, HELP as REPLAY_EVAL_HELP } from './replay-eval.ts';

export const DESCRIPTION = '复习调度：到期、评分、掌握度与审计';

export const USAGE: Record<string, string> = {
  init: '<topic> --name <名称>  新建主题',
  now: '输出当前本地时间 / UTC / 时区 / 周几',
  agenda: '[--topic <slug>]  跨主题到期队列与最近活动',
  'add-module': '<topic> --id <模块> --name <名称>  新增模块',
  'add-concept': '<topic> --id <概念> --name <名称> --module <模块> [--prereq a,b] [--links c,d]',
  'add-card': '<topic> --concept <概念> --q <问题> --a <答案> [--source <出处>]',
  due: '<topic> [--limit N]  到期卡片（按可回忆度升序）',
  rate: RATE_USAGE['rate'] as string,
  mastery: '<topic>  概念 / 模块掌握度汇总',
  trace: TRACE_USAGE['trace'] as string,
  suggest: SUGGEST_USAGE['suggest'] as string,
  'replay-eval': REPLAY_EVAL_USAGE['replay-eval'] as string,
  rebuild: '<topic>  由 reviews 重放重建卡片动态字段',
  audit: '<topic>  回路审计（未复习 / 无卡概念 / 逾期 / 临时文件）',
};

export const HELP: Record<string, string> = {
  init: `init — 新建一个学习主题。

参数：
  <topic>          主题 slug（小写字母、数字、连字符，首位为字母或数字）
  --name <名称>    主题显示名，必填且非空

行为（写操作）：
  在 ${MEMORY_DIR}/${TOPICS_DIR}/<topic>/ 下创建 state.json、outline.md、reviews.jsonl、
  sessions.log.jsonl，并追加一条 init 会话日志。

注意：主题已存在时报错，不会覆盖。`,
  now: `now — 报告当前时间信息，用来判断「今天」和周几。

不读取任何主题文件，直接返回运行机器的本地时间。
date 字段即调度所用的「今天」。`,
  agenda: `agenda — 跨主题的到期队列与最近活动总览。

参数：
  --topic <slug>   只看指定主题；缺省遍历工作区全部主题。

输出含每个主题的到期卡片、逾期数量、新卡数量、今日创建卡片、
最近 24h 复习过的卡片，以及最后活动时间。`,
  'add-module': `add-module — 在主题下新增一个模块。

参数：
  <topic>         主题 slug
  --id <模块>     模块 slug
  --name <名称>   模块显示名

注意：模块 id 已存在时报错。`,
  'add-concept': `add-concept — 在模块下新增一个概念。

参数：
  <topic>          主题 slug
  --id <概念>      概念 slug
  --name <名称>    概念显示名
  --module <模块>  所属模块 id，必须已存在
  --prereq a,b     前置概念 id 列表，逗号分隔
  --links c,d      关联链接列表（概念 id 或 主题:概念），逗号分隔`,
  'add-card': `add-card — 给概念新增一张卡片。

参数：
  <topic>            主题 slug
  --concept <概念>   概念 id，必须已存在
  --q <问题>         正面内容
  --a <答案>         背面内容
  --source <出处>    可选来源标注

自动分配卡号 k-NNNN（现有最大序号 +1，四位补零）。`,
  due: `due — 列出主题当前到期的卡片。

参数：
  <topic>      主题 slug
  --limit N    最多返回 N 张，非负整数

到期判定：status 为 new，或 due <= 今天；retired 跳过。
按可回忆度升序排列，未知 retr 排最后。`,
  rate: RATE_HELP['rate'] as string,
  mastery: `mastery — 汇总主题的掌握度。

按卡片 stability 分档（unseen/weak/fair/good/mastered），自下而上聚合出概念与模块等级。
completion 为模块内达到 good 及以上概念所占比例。`,
  trace: TRACE_HELP['trace'] as string,
  suggest: SUGGEST_HELP['suggest'] as string,
  'replay-eval': REPLAY_EVAL_HELP['replay-eval'] as string,
  rebuild: `rebuild — 由 reviews 重放重建卡片的动态字段。

按时间顺序重放 reviews.jsonl，重算 difficulty/stability/due/status/reps/lapses。
用于修复手动改动或异常导致的状态漂移。与增量评分共用同一状态转移函数，
因此「重放一次」与「重新评一次」必然得到同一结果。`,
  audit: `audit — 主题健康度审计。

检查：从未复习的卡片、没有卡片的概念、逾期卡片、残留的 .tmp- 临时文件，
以及账本恒等式（card.reps 与对应 reviews 条数、重复 (card, ts)、JSONL 坏行）。
只读，不修改任何文件。`,
};

const initCommand = defineCliCommand({
  name: 'init',
  summary: '新建主题',
  usage: USAGE['init'] as string,
  help: HELP['init'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug'), name: stringArg('主题显示名', true) },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const name = args.name;
    if (!name) throw new Error('missing --name');
    const dir = topicDir(workspace, slug);
    const target = path.join(dir, 'state.json');
    if (fs.existsSync(target)) throw new Error(`topic already exists: ${slug}`);

    return withTopicLock(dir, () => {
      const today = localDate();
      const state: TopicState = {
        schemaVersion: 2,
        topic: slug,
        name,
        created: today,
        desiredRetention: DEFAULT_DESIRED_RETENTION,
        params: null,
        modules: {},
        concepts: {},
        cards: {},
      };
      atomicWrite(target, JSON.stringify(state, null, 2));
      for (const file of ['reviews.jsonl', 'sessions.log.jsonl']) {
        const filePath = path.join(dir, file);
        if (!fs.existsSync(filePath)) fs.writeFileSync(filePath, '', 'utf8');
      }
      writeText(path.join(dir, 'outline.md'), renderOutline(state));
      appendSession(workspace, slug, 'init', { name });
      return { ok: true, topic: slug, name, created: today, path: `topics/${slug}` };
    });
  },
});

const nowCommand = defineCliCommand({
  name: 'now',
  summary: '当前时间',
  usage: USAGE['now'] as string,
  help: HELP['now'] as string,
  args: { ...COMMON_ARGS },
  run() {
    return nowInfo();
  },
});

const agendaCommand = defineCliCommand({
  name: 'agenda',
  summary: '跨主题总览',
  usage: USAGE['agenda'] as string,
  help: HELP['agenda'] as string,
  args: { ...COMMON_ARGS, topic: stringArg('只看指定主题') },
  run({ args, workspace }) {
    const info = nowInfo();
    const today = info.date;
    const slugs = args.topic ? [assertSlug(args.topic, 'topic')] : listTopics(workspace);
    const topics: unknown[] = [];
    let globalLast: string | null = null;

    for (const slug of slugs) {
      const state = readState<TopicState>(workspace, slug);
      const reviews = readReviews(workspace, slug);
      const sessions = readSessions(workspace, slug);
      const due = dueItems(state, today);
      const overdue = due.filter((item) => item.overdueDays > 0);
      const cards = Object.values(state.cards);
      const newCount = cards.filter((card) => card.status === 'new').length;
      const learnedToday = cards.filter((card) => card.created === today).map((card) => card.id);
      const cutoff = Date.now() - 86400000;
      const learnedRecently = [...new Set(
        reviews.filter((review) => Date.parse(review.ts) >= cutoff).map((review) => review.card),
      )];
      let lastActivity: string | null = null;
      for (const review of reviews) if (!lastActivity || review.ts > lastActivity) lastActivity = review.ts;
      for (const session of sessions) {
        const ts = session.ts;
        if (ts && (!lastActivity || ts > lastActivity)) lastActivity = ts;
      }
      if (lastActivity && (!globalLast || lastActivity > globalLast)) globalLast = lastActivity;

      topics.push({
        topic: slug,
        name: state.name,
        due,
        overdue,
        newCount,
        learnedToday,
        learnedRecently,
        lastActivity,
      });
    }

    return {
      now: info.now,
      tz: info.tz,
      sinceLastActivity: formatSince(globalLast === null ? null : Date.now() - Date.parse(globalLast)),
      topics,
    };
  },
});

const addModule = defineCliCommand({
  name: 'add-module',
  summary: '新增模块',
  usage: USAGE['add-module'] as string,
  help: HELP['add-module'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug'), id: stringArg('模块 slug', true), name: stringArg('模块显示名', true) },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const id = assertSlug(args.id, 'module id');
    const name = args.name;
    if (!name) throw new Error('missing --name');

    return withTopicLock(topicDir(workspace, slug), () => {
      const state = readState<TopicState>(workspace, slug);
      if (state.modules[id]) throw new Error(`module already exists: ${id}`);
      state.modules[id] = { id, name };
      saveState(workspace, slug, state);
      appendSession(workspace, slug, 'add-module', { id, name });
      return { ok: true, topic: slug, module: id };
    });
  },
});

const addConcept = defineCliCommand({
  name: 'add-concept',
  summary: '新增概念',
  usage: USAGE['add-concept'] as string,
  help: HELP['add-concept'] as string,
  args: {
    ...COMMON_ARGS,
    topic: positional('主题 slug'),
    id: stringArg('概念 slug', true),
    name: stringArg('概念显示名', true),
    module: stringArg('所属模块 id', true),
    prereq: stringArg('前置概念 id 列表，逗号分隔'),
    links: stringArg('关联链接列表，逗号分隔'),
  },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const id = assertSlug(args.id, 'concept id');
    const name = args.name;
    if (!name) throw new Error('missing --name');
    const moduleId = assertSlug(args.module, 'module id');
    const prereq = slugListArg(args.prereq, 'prereq', assertSlug);
    const links = slugListArg(args.links, 'link', (item, label) => item);

    return withTopicLock(topicDir(workspace, slug), () => {
      const state = readState<TopicState>(workspace, slug);
      if (state.concepts[id]) throw new Error(`concept already exists: ${id}`);
      const targetModule = state.modules[moduleId];
      if (!targetModule) throw new Error(`module not found: ${moduleId}`);
      state.concepts[id] = { id, name, module: moduleId, prereq, links };
      saveState(workspace, slug, state);
      appendSession(workspace, slug, 'add-concept', { id, name, module: moduleId, prereq, links });
      return { ok: true, topic: slug, concept: id, module: moduleId };
    });
  },
});

const addCard = defineCliCommand({
  name: 'add-card',
  summary: '新增卡片',
  usage: USAGE['add-card'] as string,
  help: HELP['add-card'] as string,
  args: {
    ...COMMON_ARGS,
    topic: positional('主题 slug'),
    concept: stringArg('概念 id', true),
    q: stringArg('正面内容', true),
    a: stringArg('背面内容', true),
    source: stringArg('来源标注'),
  },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const conceptId = assertSlug(args.concept, 'concept id');
    const q = args.q;
    const a = args.a;
    if (!q) throw new Error('missing --q');
    if (!a) throw new Error('missing --a');

    return withTopicLock(topicDir(workspace, slug), () => {
      const state = readState<TopicState>(workspace, slug);
      const concept = state.concepts[conceptId];
      if (!concept) throw new Error(`concept not found: ${conceptId}`);
      const id = nextCardId(state);
      const source = optionalString(args.source) ?? null;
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
        created: localDate(),
      };
      saveState(workspace, slug, state);
      appendSession(workspace, slug, 'add-card', { card: id, concept: conceptId });
      return { ok: true, topic: slug, card: id, concept: conceptId };
    });
  },
});

const dueCommand = defineCliCommand({
  name: 'due',
  summary: '到期队列',
  usage: USAGE['due'] as string,
  help: HELP['due'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug'), limit: stringArg('最多返回张数') },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const state = readState<TopicState>(workspace, slug);
    const info = nowInfo();
    let due = dueItems(state, info.date);
    if (args.limit !== undefined) due = due.slice(0, clampLimit(args.limit));
    return { topic: slug, now: info.now, due };
  },
});

const masteryCommand = defineCliCommand({
  name: 'mastery',
  summary: '掌握度汇总',
  usage: USAGE['mastery'] as string,
  help: HELP['mastery'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug') },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const state = readState<TopicState>(workspace, slug);
    const { modules, summary } = computeMastery(state);
    return { topic: slug, name: state.name, modules, summary };
  },
});

const rebuildCommand = defineCliCommand({
  name: 'rebuild',
  summary: '重放重建',
  usage: USAGE['rebuild'] as string,
  help: HELP['rebuild'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug') },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    return withTopicLock(topicDir(workspace, slug), () => {
      const state = readState<TopicState>(workspace, slug);
      const reviews = readReviews(workspace, slug);
      const params = paramsOf(state);
      const retention = retentionOf(state);
      const byCard = new Map<string, typeof reviews>();
      for (const review of reviews) {
        if (!byCard.has(review.card)) byCard.set(review.card, []);
        (byCard.get(review.card) as typeof reviews).push(review);
      }
      let count = 0;
      for (const card of Object.values(state.cards)) {
        const { card: rebuilt } = replayCard({ ...card }, byCard.get(card.id) ?? [], retention, params);
        state.cards[card.id] = rebuilt as typeof card;
        count += 1;
      }
      saveState(workspace, slug, state);
      appendSession(workspace, slug, 'rebuild', { cards: count });
      return { rebuilt: true, cards: count };
    });
  },
});

const auditCommand = defineCliCommand({
  name: 'audit',
  summary: '回路审计',
  usage: USAGE['audit'] as string,
  help: HELP['audit'] as string,
  args: { ...COMMON_ARGS, topic: positional('主题 slug') },
  run({ args, workspace }) {
    const slug = assertSlug(args.topic, 'topic');
    const state = readState<TopicState>(workspace, slug);
    const info = nowInfo();
    const today = info.date;
    const params = paramsOf(state);
    const cards = Object.values(state.cards);

    const neverReviewed = cards
      .filter((card) => (card.reps ?? 0) === 0)
      .map((card) => {
        const concept = state.concepts[card.concept];
        return {
          card: card.id,
          concept: card.concept,
          conceptName: concept ? concept.name : null,
          created: card.created,
        };
      })
      .sort((a, b) => (a.card < b.card ? -1 : a.card > b.card ? 1 : 0));

    const conceptsWithoutCards = Object.values(state.concepts)
      .filter((concept) => cardsOfConcept(state, concept.id).length === 0)
      .map((concept) => ({ concept: concept.id, name: concept.name, module: concept.module }))
      .sort((a, b) => (a.concept < b.concept ? -1 : a.concept > b.concept ? 1 : 0));

    const overdue = cards
      .filter((card) => card.due !== null && card.due !== undefined && card.due < today && card.status !== 'retired')
      .map((card) => ({
        card: card.id,
        concept: card.concept,
        due: card.due,
        overdueDays: diffDays(card.due as string, today),
        retr: card.stability !== null && card.stability !== undefined
          && card.lastReview !== null && card.lastReview !== undefined
          ? round(retrievability(diffDays(card.lastReview, today), card.stability, params), 2)
          : null,
      }))
      .sort((a, b) => b.overdueDays - a.overdueDays);

    const strayTempFiles = listStrayTemp(topicDir(workspace, slug));
    const ledger = readLedger(workspace, slug, state);

    return {
      topic: slug,
      name: state.name,
      now: info.now,
      neverReviewed,
      conceptsWithoutCards,
      overdue,
      strayTempFiles,
      ledger,
      summary: {
        cards: cards.length,
        neverReviewed: neverReviewed.length,
        concepts: Object.keys(state.concepts).length,
        conceptsWithoutCards: conceptsWithoutCards.length,
        overdue: overdue.length,
        strayTempFiles: strayTempFiles.length,
      },
    };
  },
});

export default buildDomain({
  name: 'srs',
  description: DESCRIPTION,
  commands: {
    init: initCommand,
    now: nowCommand,
    agenda: agendaCommand,
    'add-module': addModule,
    'add-concept': addConcept,
    'add-card': addCard,
    due: dueCommand,
    rate: rateCommand,
    mastery: masteryCommand,
    trace: traceCommand,
    suggest: suggestCommand,
    'replay-eval': replayEvalCommand,
    rebuild: rebuildCommand,
    audit: auditCommand,
  },
  usage: USAGE,
});
