import fs from 'node:fs';
import path from 'node:path';
import { buildDomain } from '../../lib/domain.ts';
import { COMMON_ARGS, defineCliCommand, stringArg } from '../../lib/command.ts';
import { COMMAND_SURFACE, TOP_LEVEL_COMMANDS } from '../../lib/surface.ts';
import { readText } from '../../lib/store.ts';
import { lintEvidence } from '../../lib/evidence-gate.ts';

export { lintEvidence } from '../../lib/evidence-gate.ts';
export type { EvidenceIssue, EvidenceReport } from '../../lib/evidence-gate.ts';

export const DESCRIPTION = '一致性校验：文档引用与实际命令面是否一致';

export const USAGE: Record<string, string> = {
  skills: '[--dir skills]  校验技能文档中引用的命令是否真实存在',
  evidence: '  校验教学候选的证据字段与评分泄漏词（只读）',
};

export const HELP: Record<string, string> = {
  skills: `skills — 命令漂移校验。

扫描 skills/**/SKILL.md 中出现的 \`study-buddy <域> <指令>\` 引用，逐一核对：
  1. 该域是否存在
  2. 该指令是否在冻结的命令面中（lib/surface.ts）

同时把旧式脚本路径引用（.agents/scripts/main.mjs …）记为 badPaths：
新分发形态下技能只能通过裸命令调用 CLI（IF-05），出现脚本路径就说明这条技能没迁完。

用途：命令改名或删除后，及时发现文档里失效的引用。只读，不修改文件。

输出：{ checked, references, missing, badPaths, ok }
missing 的 reason 区分：unknown-domain / unknown-command。`,


  evidence: `evidence — 证据闸门校验（只读）。

扫描 skills/study-buddy-evolve/records/observations.jsonl 与
skills/study-buddy-evolve/references/skill-candidates.md；文件不存在按空处理。
候选必须声明 cue、lesson、evidence、confidence 四类非空字段；confidence 取
high/mid/low；evidence 须含可解析的 sessionId（s-...）或 cardId（k-NNNN）；
grader/score/rubric/correct/rating/mastery 任一出现在候选文本里即判为泄漏。
没有四类字段标记的老记录不追溯，只过禁用词 tripwire（R-03）。

固定声明：本闸门只校验字段与禁用词，不判断学习成效；体验层信号不进评分与掌握度。

输出：{ checked, issues, ok }；issues 为可机读数组，含 source、index、kind、field、word、message。`,
};

/**
 * `study-buddy <域> <指令>`；指令可省略（只引用域）。
 *
 * 用 `[ \t]+` 而不是 `\s+`：后者会跨行匹配，把 frontmatter 里的
 * `name: study-buddy` 与下一行的 `description:` 连成一条假引用。
 */
const COMMAND_REF = /study-buddy[ \t]+([a-z][a-z-]*)(?:[ \t]+([a-z][a-z-]*))?/g;

/** 旧式脚本路径引用，属于未迁移的残留。 */
const LEGACY_PATH = /(?:\.agents\/scripts\/main\.mjs|scripts\/main\.mjs)/g;

export const skillsCommand = defineCliCommand({
  name: 'skills',
  summary: '技能命令漂移校验',
  usage: USAGE['skills'] as string,
  help: HELP['skills'] as string,
  args: { ...COMMON_ARGS, dir: stringArg('技能目录，默认 skills') },
  run({ args, workspace }) {
    const dirName = typeof args.dir === 'string' ? args.dir : 'skills';
    const root = path.resolve(workspace, dirName);

    const files: string[] = [];
    const walk = (dir: string): void => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name === 'SKILL.md') files.push(full);
      }
    };
    walk(root);

    const references: unknown[] = [];
    const missing: Array<{ file: string; domain: string; command: string | null; reason: string }> = [];
    const badPaths: unknown[] = [];

    for (const file of files) {
      const rel = path.relative(workspace, file).split(path.sep).join('/');
      const text = readText(file);

      if (LEGACY_PATH.test(text)) {
        badPaths.push({ file: rel, pattern: 'scripts/main.mjs', expected: 'study-buddy <域> <指令>' });
      }

      let match: RegExpExecArray | null;
      COMMAND_REF.lastIndex = 0;
      while ((match = COMMAND_REF.exec(text)) !== null) {
        const domain = match[1] as string;
        const command = match[2] ?? null;
        if (domain === '--help' || domain === '--version') continue;

        // 顶层命令（capabilities / schema / doctor / migrate）没有子指令，
        // 写法是 `study-buddy capabilities`，这里要单独放行，否则会误报未知域。
        const isTopLevel = TOP_LEVEL_COMMANDS.includes(domain);
        const known = isTopLevel || Object.prototype.hasOwnProperty.call(COMMAND_SURFACE, domain);
        const commands = isTopLevel ? [] : (COMMAND_SURFACE[domain] as readonly string[]);
        const ok = isTopLevel ? command === null : (known && (command === null || commands.includes(command)));
        const reason = !known ? 'unknown-domain' : ok ? null : 'unknown-command';

        references.push({ file: rel, domain, command, ok, ...(reason ? { reason } : {}) });
        if (!ok) missing.push({ file: rel, domain, command, reason: reason as string });
      }
    }

    return {
      checked: references.length,
      references,
      missing,
      badPaths,
      ok: missing.length === 0 && badPaths.length === 0,
    };
  },
});

export const evidenceCommand = defineCliCommand({
  name: 'evidence',
  summary: '证据闸门校验',
  usage: USAGE['evidence'] as string,
  help: HELP['evidence'] as string,
  args: { ...COMMON_ARGS },
  run({ workspace }) {
    return lintEvidence(workspace);
  },
});

export default buildDomain({
  name: 'lint',
  description: DESCRIPTION,
  commands: { skills: skillsCommand, evidence: evidenceCommand },
  usage: USAGE,
});
