import fs from 'node:fs';
import path from 'node:path';
import { defineCliCommand, COMMON_ARGS, booleanArg } from '../../lib/command.ts';
import { buildDomain } from '../../lib/domain.ts';
import { MEMORY_DIR, NOTES_DIR, TOPICS_DIR } from '../../lib/paths.ts';
import { memoryDir, notesDir, observationsFile, profileFile, topicsRoot } from '../../lib/paths.ts';
import { ensureAgents, ensureGitignore, ensureSkeleton } from './scaffold.ts';
import { migrate } from './migrate.ts';

export const DESCRIPTION = '工作区初始化 / 自检 / 旧结构迁移';

export const USAGE: Record<string, string> = {
  create: '[--force]  生成 AGENTS.md、.gitignore 与数据目录骨架',
  verify: '自检工作区完整性',
  migrate: `把旧结构迁移到 ${NOTES_DIR}/ 与 ${MEMORY_DIR}/`,
};

export const HELP: Record<string, string> = {
  create: `create — 初始化一个工作区。

做三件事：
  1. 写出工作区根 AGENTS.md（约束模板从二进制内嵌资源读取，不依赖安装目录）
  2. 创建或补充 .gitignore（追加 .tmp-* 忽略规则，保留用户已有规则）
  3. 建立数据骨架：${NOTES_DIR}/{index,log}.md 与 ${MEMORY_DIR}/{profile.md,profile/,observations.jsonl}

参数：
  --force    AGENTS.md 已存在且内容不同时覆盖它；默认只报告差异、不覆盖。

注意：幂等。重复执行不会破坏已有内容。`,
  verify: `verify — 自检工作区是否完整可用。

检查项：
  - AGENTS.md、${NOTES_DIR}/、${MEMORY_DIR}/ 是否存在
  - ${MEMORY_DIR}/profile.md 与 observations.jsonl 是否存在
  - ${MEMORY_DIR}/ 与 ${NOTES_DIR}/ 是否可写

输出：{ workspace, checks: [{check, ok, detail}], ok }
注意：只读，不修改任何文件。`,
  migrate: `migrate — 把旧版目录结构迁移到当前结构（幂等，可重复执行）。

迁移内容：
  1. topics/<slug>/            → ${MEMORY_DIR}/${TOPICS_DIR}/<slug>/
  2. topics/<slug>/mission.md  → ${NOTES_DIR}/<slug>/mission.md
  3. topics/<slug>/notes/*.md  → ${NOTES_DIR}/<slug>/<原名>.md（补 KF frontmatter，双链转标准链接）
  4. 根 profile.md             → ${MEMORY_DIR}/profile.md
  5. 根 index.md               → 删除（改由 kb reindex 从元数据重建）

注意：
  - 目标已存在时跳过，不覆盖。
  - 迁移后请运行：study-buddy kb reindex`,
};

const create = defineCliCommand({
  name: 'create',
  summary: '初始化工作区',
  usage: USAGE['create'] as string,
  help: HELP['create'] as string,
  args: { ...COMMON_ARGS, force: booleanArg('覆盖内容不同的 AGENTS.md') },
  run({ args, workspace }) {
    return {
      workspace,
      agents: ensureAgents(workspace, args.force === true),
      gitignore: ensureGitignore(workspace),
      skeleton: ensureSkeleton(workspace),
      ok: true,
    };
  },
});

/**
 * verify 与旧版的差异（有意为之，登记在证据里）：
 * 旧版检查 `.agents/skills`、`.agents/scripts` 与 Node 主版本——这些在新分发形态下
 * 都不存在（技能在项目 `skills/`，运行时不依赖 Node）。继续检查它们只会让
 * 每次自检都报红，反而训练用户忽略告警。
 */
const verify = defineCliCommand({
  name: 'verify',
  summary: '自检工作区',
  usage: USAGE['verify'] as string,
  help: HELP['verify'] as string,
  args: { ...COMMON_ARGS },
  run({ workspace }) {
    const checks: Array<{ check: string; ok: boolean; detail: string | null }> = [];
    const add = (check: string, ok: boolean, detail?: string): void => {
      checks.push({ check, ok, detail: detail ?? null });
    };

    add('AGENTS.md 存在', fs.existsSync(path.join(workspace, 'AGENTS.md')));
    add('notes/ 存在', fs.existsSync(notesDir(workspace)));
    add(`${MEMORY_DIR}/ 存在`, fs.existsSync(memoryDir(workspace)));
    add(`${MEMORY_DIR}/profile.md 存在`, fs.existsSync(profileFile(workspace)));
    add(`${MEMORY_DIR}/observations.jsonl 存在`, fs.existsSync(observationsFile(workspace)));

    try {
      fs.mkdirSync(topicsRoot(workspace), { recursive: true });
      const probe = path.join(memoryDir(workspace), `.tmp-write-probe-${process.pid}`);
      fs.writeFileSync(probe, 'ok', 'utf8');
      fs.rmSync(probe, { force: true });
      add(`${MEMORY_DIR}/ 可写`, true);
    } catch (error) {
      add(`${MEMORY_DIR}/ 可写`, false, error instanceof Error ? error.message : String(error));
    }

    try {
      fs.mkdirSync(notesDir(workspace), { recursive: true });
      const probe = path.join(notesDir(workspace), `.tmp-write-probe-${process.pid}`);
      fs.writeFileSync(probe, 'ok', 'utf8');
      fs.rmSync(probe, { force: true });
      add('notes/ 可写', true);
    } catch (error) {
      add('notes/ 可写', false, error instanceof Error ? error.message : String(error));
    }

    return { workspace, checks, ok: checks.every((check) => check.ok) };
  },
});

const migrateCommand = defineCliCommand({
  name: 'migrate',
  summary: '迁移旧目录结构',
  usage: USAGE['migrate'] as string,
  help: HELP['migrate'] as string,
  args: { ...COMMON_ARGS },
  run({ workspace }) {
    return migrate(workspace);
  },
});

export default buildDomain({
  name: 'init',
  description: DESCRIPTION,
  commands: { create, verify, migrate: migrateCommand },
  usage: USAGE,
});
