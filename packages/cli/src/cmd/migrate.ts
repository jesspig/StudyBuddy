import fs from 'node:fs';
import path from 'node:path';
import { COMMON_ARGS, booleanArg, defineCliCommand, stringArg } from '../lib/command.ts';
import { CliError, EXIT } from '../lib/exit.ts';
import { readJson, readText, writeJson, writeText } from '../lib/store.ts';
import { listTopics, listStrayTemp } from '../lib/store.ts';
import { parseFrontmatter, serializeFrontmatter } from '../lib/frontmatter.ts';
import { loadConcepts, bundleRoot } from '../lib/kb-bundle.ts';
import { MEMORY_DIR, NOTES_DIR, stateFile, topicDir } from '../lib/paths.ts';

/**
 * 数据模型 v1 → v2 迁移（T-05）。
 *
 * 与 `init migrate` 的区别：那个搬的是**目录结构**（topics/ → .memory/topics/），
 * 这个改的是**数据结构**（去冗余、去快照、升 schemaVersion）。两者互不替代。
 *
 * 三条硬规则：
 * 1. 先备份再动。备份目录名带时间戳，一次性写全，不增量。
 * 2. `--dry-run` 一个字节都不写——包括备份目录本身，否则「不写」就不成立。
 * 3. 无法推断的字段填 null，不填 0。0 是一个断言（「测过，得零分」），
 *    null 才是「不知道」，两者在评分里天差地别。
 */

export const USAGE: Record<string, string> = {
  migrate: '--from 1 --to 2 [--dry-run]  数据模型 v1→v2 迁移（带备份）',
};

export const HELP: Record<string, string> = {
  migrate: `migrate — 数据模型 v1 → v2 迁移。

用法：
  learn-note migrate [--from 1] [--to 2] [--dry-run]

改什么：
  1. state.json：加 schemaVersion=2；删 modules[].concepts[] 与 concepts[].cards[]
     （关系只留 concept.module 与 card.concept）；删 card.lastConfidence
  2. notes frontmatter：knows[] → 单值 concept（取第一个）；删 topic 与 learning；
     补齐 sources / aliases 空数组
  3. reviews / sessions / observations：结构兼容，不改动

保护：
  - 默认先写 .backup-YYYYMMDD-HHMMSS/（含 notes/ 与 .memory/ 全量副本）
  - --dry-run 只输出计划，不写任何文件（连备份也不写）
  - 目标已存在或版本已是 2 的主题跳过，不重复处理

注意：迁移不可逆，请保留备份直到确认评分与查询结果正常。`,
};

interface TopicPlan {
  topic: string;
  from: string;
  action: 'convert' | 'skip';
  reason?: string;
}

interface NotePlan {
  file: string;
  action: 'convert' | 'skip';
  reason?: string;
}

function backupRoot(workspace: string): string {
  const now = new Date();
  const pad = (value: number): string => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`
    + `-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return path.join(workspace, `.backup-${stamp}`);
}

function copyTree(from: string, to: string): void {
  if (!fs.existsSync(from)) return;
  fs.cpSync(from, to, { recursive: true });
}

/** v1 state → v2 state。保留一切可推断的事实，删掉反向冗余与快照字段。 */
function convertState(raw: Record<string, unknown>): Record<string, unknown> {
  const modules: Record<string, unknown> = {};
  for (const [id, module] of Object.entries((raw['modules'] as Record<string, unknown>) ?? {})) {
    const source = module as Record<string, unknown>;
    modules[id] = { id: source['id'], name: source['name'] };
  }

  const concepts: Record<string, unknown> = {};
  for (const [id, concept] of Object.entries((raw['concepts'] as Record<string, unknown>) ?? {})) {
    const source = concept as Record<string, unknown>;
    concepts[id] = {
      id: source['id'],
      name: source['name'],
      module: source['module'],
      prereq: Array.isArray(source['prereq']) ? source['prereq'] : [],
      links: Array.isArray(source['links']) ? source['links'] : [],
    };
  }

  const cards: Record<string, unknown> = {};
  for (const [id, card] of Object.entries((raw['cards'] as Record<string, unknown>) ?? {})) {
    const source = { ...(card as Record<string, unknown>) };
    delete source['lastConfidence'];
    cards[id] = source;
  }

  return {
    schemaVersion: 2,
    topic: raw['topic'],
    name: raw['name'],
    created: raw['created'],
    desiredRetention: raw['desiredRetention'],
    params: raw['params'] ?? null,
    modules,
    concepts,
    cards,
  };
}

/** frontmatter v1 → v2。knows 取第一个作为 concept；缺失字段写 null 而不是空串。 */
function convertNoteData(data: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...data };
  const knows = Array.isArray(next['knows']) ? (next['knows'] as string[]) : [];
  const existing = typeof next['concept'] === 'string' ? (next['concept'] as string) : null;

  next['concept'] = existing ?? knows[0] ?? null;
  delete next['knows'];
  delete next['topic'];
  delete next['learning'];
  if (!Array.isArray(next['sources'])) next['sources'] = [];
  if (!Array.isArray(next['aliases'])) next['aliases'] = [];
  return next;
}

export const migrateCommand = defineCliCommand({
  name: 'migrate',
  summary: '数据模型迁移',
  usage: USAGE['migrate'] as string,
  help: HELP['migrate'] as string,
  args: {
    ...COMMON_ARGS,
    from: stringArg('源版本，默认 1'),
    to: stringArg('目标版本，默认 2'),
    'dry-run': booleanArg('只输出计划，不写文件'),
  },
  run({ args, workspace }) {
    const from = args.from === undefined ? 1 : Number(args.from);
    const to = args.to === undefined ? 2 : Number(args.to);
    if (from !== 1 || to !== 2) {
      throw new CliError(EXIT.USAGE, `不支持的迁移路径：${from} → ${to}；目前只支持 1 → 2`);
    }
    const dryRun = args['dry-run'] === true;

    const topics: TopicPlan[] = [];
    for (const slug of listTopics(workspace)) {
      const raw = readJson<Record<string, unknown>>(stateFile(workspace, slug));
      const version = raw['schemaVersion'] ?? raw['version'];
      if (version === 2) {
        topics.push({ topic: slug, from: '2', action: 'skip', reason: 'already v2' });
        continue;
      }
      topics.push({ topic: slug, from: String(version ?? 'unknown'), action: 'convert' });
    }

    const root = bundleRoot(workspace, NOTES_DIR);
    const notes: NotePlan[] = [];
    for (const note of loadConcepts(root)) {
      const data = note.data;
      const hasV1Field = 'knows' in data || 'learning' in data || 'topic' in data;
      notes.push({
        file: note.relFromRoot,
        action: hasV1Field ? 'convert' : 'skip',
        ...(hasV1Field ? {} : { reason: 'no v1 field' }),
      });
    }

    const stray = listStrayTemp(topicDir(workspace, topics[0]?.topic ?? '_none'));

    if (dryRun) {
      return {
        dryRun: true,
        from,
        to,
        backupDir: null,
        topics,
        notes,
        strayTempFiles: stray,
        ok: true,
      };
    }

    const backup = backupRoot(workspace);
    copyTree(path.join(workspace, NOTES_DIR), path.join(backup, NOTES_DIR));
    copyTree(path.join(workspace, MEMORY_DIR), path.join(backup, MEMORY_DIR));

    const convertedTopics: string[] = [];
    for (const plan of topics) {
      if (plan.action !== 'convert') continue;
      const file = stateFile(workspace, plan.topic);
      const raw = readJson<Record<string, unknown>>(file);
      writeJson(file, convertState(raw));
      convertedTopics.push(plan.topic);
    }

    const convertedNotes: string[] = [];
    for (const plan of notes) {
      if (plan.action !== 'convert') continue;
      // plan.file 是相对**笔记包根**的路径（relFromRoot），不是相对工作区；
      // 这里必须以 root 为基准拼接，否则会拼到工作区根下的同名目录。
      const file = path.join(root, plan.file);
      const text = readText(file);
      const { data, body } = parseFrontmatter(text, plan.file);
      writeText(file, serializeFrontmatter(convertNoteData(data)) + body);
      convertedNotes.push(plan.file);
    }

    return {
      dryRun: false,
      from,
      to,
      backupDir: path.relative(workspace, backup).split(path.sep).join('/'),
      topics,
      notes,
      convertedTopics,
      convertedNotes,
      ok: true,
    };
  },
});
