import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { booleanArg, COMMON_ARGS, defineCliCommand } from '../lib/command.ts';
import { AGENTS_TEMPLATE } from '../lib/assets.ts';
import { COMMAND_SURFACE, DOMAIN_ORDER, TOP_LEVEL_USAGE } from '../lib/surface.ts';
import { observationsFile, profileFile, MEMORY_DIR, NOTES_DIR, topicsRoot } from '../lib/paths.ts';
import { listTopics, readState } from '../lib/store.ts';
import { readLedger } from '../lib/ledger.ts';
import { verifyManifest } from '../lib/integrity.ts';
import { loadConcepts, bundleRoot } from '../lib/kb-bundle.ts';
import { stateSchema } from '../schema/state.ts';
import type { TopicState } from '../schema/state.ts';
import { reviewSchema } from '../schema/review.ts';
import { sessionSchema } from '../schema/session.ts';
import { observationSchema } from '../schema/observation.ts';
import { noteFrontmatterSchema } from '../schema/note.ts';
import pkg from '../../package.json';
import { BUILD_COMMIT, BUILD_TIME, IS_COMPILED } from '../lib/build-info.ts';

/**
 * 自描述能力（IF-02 / FR-07）。
 *
 * 设计取向：参数与结构的真相只在实现里，文档靠命令生成。
 * 之所以坚持这一点，是因为「命令手册」这类东西一旦独立成文件，
 * 它和代码之间就开始了各自演化，几个月后没人能说清哪个是对的。
 */

export const USAGE: Record<string, string> = {
  capabilities: '输出全部命令与参数签名',
  schema: '输出全部数据结构的 JSON Schema',
  doctor: TOP_LEVEL_USAGE['doctor'] as string,
};

export const HELP: Record<string, string> = {
  capabilities: `capabilities — 输出全部命令与参数签名。

内容直接取自实现：域、指令名、一行用法。
技能册与文档应当引用本命令的输出，而不是另抄一份命令表。`,
  schema: `schema — 输出全部数据结构的 JSON Schema（draft 2020-12）。

覆盖 State / Review / Session / Observation / NoteFrontmatter 与命令面清单。
Schema 由 zod 定义生成，与运行时校验同源。`,
  doctor: `doctor — 自检运行环境与数据布局。

检查项：
  版本、数据目录可写性、主题数量与 schemaVersion 分布、
  孤立笔记数量、内嵌模板完整性、账本恒等式与完整性清单（SHA256）。

默认只读校验，任何一项失败都会让 ok 为 false。只有 --write-manifest 会写清单，
它先按当前事实层重算快照再落盘，不修改任何学习状态。`,
};

export const capabilitiesCommand = defineCliCommand({
  name: 'capabilities',
  summary: '命令签名清单',
  usage: USAGE['capabilities'] as string,
  help: HELP['capabilities'] as string,
  args: { ...COMMON_ARGS },
  async run({ workspace }) {
    const { DOMAINS } = await import('./index.ts');
    return {
      version: pkg.version,
      build: { commit: BUILD_COMMIT, time: BUILD_TIME, compiled: IS_COMPILED },
      domains: DOMAIN_ORDER.map((domain) => ({
        domain,
        description: DOMAINS[domain]?.description ?? '',
        commands: (COMMAND_SURFACE[domain] as readonly string[]).map((command) => ({
          command,
          usage: DOMAINS[domain]?.usage[command] ?? '',
        })),
      })),
      workspace,
    };
  },
});

const SCHEMAS = {
  TopicState: stateSchema,
  Review: reviewSchema,
  Session: sessionSchema,
  Observation: observationSchema,
  NoteFrontmatter: noteFrontmatterSchema,
} as const;

export const schemaCommand = defineCliCommand({
  name: 'schema',
  summary: '数据结构 JSON Schema',
  usage: USAGE['schema'] as string,
  help: HELP['schema'] as string,
  args: { ...COMMON_ARGS },
  run() {
    const schemas: Record<string, unknown> = {};
    for (const [name, schema] of Object.entries(SCHEMAS)) {
      schemas[name] = z.toJSONSchema(schema);
    }
    return {
      version: pkg.version,
      commandSurface: COMMAND_SURFACE,
      schemas,
    };
  },
});

interface Check {
  check: string;
  ok: boolean;
  detail: string | null;
}

export const doctorCommand = defineCliCommand({
  name: 'doctor',
  summary: '环境自检',
  usage: USAGE['doctor'] as string,
  help: HELP['doctor'] as string,
  args: { ...COMMON_ARGS, 'write-manifest': booleanArg('写入完整性清单（默认只读校验）') },
  async run({ args, workspace }) {
    const checks: Check[] = [];
    const add = (check: string, ok: boolean, detail?: string | null): void => {
      checks.push({ check, ok, detail: detail ?? null });
    };

    add(`版本 ${pkg.version}`, true, `commit ${BUILD_COMMIT} / ${BUILD_TIME}`);
    add('内嵌模板完整', AGENTS_TEMPLATE.length > 200, `${AGENTS_TEMPLATE.length} 字符`);

    for (const dir of [NOTES_DIR, MEMORY_DIR]) {
      const target = path.join(workspace, dir);
      try {
        fs.mkdirSync(target, { recursive: true });
        const probe = path.join(target, `.tmp-doctor-${process.pid}`);
        fs.writeFileSync(probe, 'ok', 'utf8');
        fs.rmSync(probe, { force: true });
        add(`${dir}/ 可写`, true);
      } catch (error) {
        add(`${dir}/ 可写`, false, error instanceof Error ? error.message : String(error));
      }
    }

    add('AGENTS.md 存在', fs.existsSync(path.join(workspace, 'AGENTS.md')));
    add(`${MEMORY_DIR}/profile.md 存在`, fs.existsSync(profileFile(workspace)));
    add(`${MEMORY_DIR}/observations.jsonl 存在`, fs.existsSync(observationsFile(workspace)));

    const slugs = listTopics(workspace);
    const versions: Record<string, number> = {};
    for (const slug of slugs) {
      try {
        const state = readState<{ version?: number; schemaVersion?: number }>(workspace, slug);
        const version = String(state.schemaVersion ?? state.version ?? 'unknown');
        versions[version] = (versions[version] ?? 0) + 1;
      } catch {
        versions['unreadable'] = (versions['unreadable'] ?? 0) + 1;
      }
    }
    add(`主题可读（${slugs.length} 个）`, !versions['unreadable'], JSON.stringify(versions));

    // 孤立笔记：有 knows 但主题 state 里找不到对应概念
    let orphan = 0;
    const root = bundleRoot(workspace, NOTES_DIR);
    for (const note of loadConcepts(root)) {
      const topic = typeof note.data['topic'] === 'string' ? note.data['topic'] : null;
      const knows = Array.isArray(note.data['knows']) ? (note.data['knows'] as string[]) : [];
      if (!topic || knows.length === 0) continue;
      try {
        const state = readState<{ concepts: Record<string, unknown> }>(workspace, topic);
        for (const id of knows) if (!state.concepts[id]) orphan += 1;
      } catch {
        orphan += knows.length;
      }
    }
    add('无孤立 notes→concepts 引用', orphan === 0, orphan === 0 ? null : `${orphan} 处`);

    // IF-02：逐主题断言账本恒等式，读取异常也归入检查结论而不是让 doctor 崩溃。
    const ledgerIssues: string[] = [];
    for (const slug of slugs) {
      try {
        const report = readLedger(workspace, slug, readState<TopicState>(workspace, slug));
        for (const issue of report.issues) ledgerIssues.push(`${slug}: ${issue.message}`);
      } catch (error) {
        ledgerIssues.push(`${slug}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    add(
      '账本恒等式（IF-02）',
      ledgerIssues.length === 0,
      ledgerIssues.length === 0 ? `${slugs.length} 个主题` : ledgerIssues.join('; '),
    );

    // IF-03：默认只读；--write-manifest 才写快照，写后本轮校验必然通过。
    const manifest = await verifyManifest(workspace, args['write-manifest'] === true);
    add(
      '完整性清单（IF-03）',
      manifest.ok,
      manifest.ok
        ? `${manifest.written ? '已写入' : '已校验'} ${manifest.counts.verified}/${manifest.counts.files} 个文件`
        : manifest.issues.map((issue) => `${issue.file}: ${issue.reason}`).join('; '),
    );

    return {
      version: pkg.version,
      workspace,
      topicsRoot: topicsRoot(workspace),
      checks,
      ok: checks.every((check) => check.ok),
    };
  },
});
