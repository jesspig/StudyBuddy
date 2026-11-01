import { ensureAgents, ensureGitignore, ensureSkeleton } from './scaffold.mjs';

export const USAGE = '[--force]    生成 AGENTS.md、.gitignore 与数据目录骨架';

export const HELP = `create — 初始化一个工作区。

做三件事：
  1. 从 .agents/scripts/templates/AGENTS.md 生成工作区根 AGENTS.md（宪法）
  2. 创建/更新 .gitignore（忽略 .tmp-* 残留）
  3. 创建数据骨架：notes/{index,log}.md 与 .memory/{profile.md,profile/,observations.jsonl}

参数：
  --force        已存在且内容不同的 AGENTS.md 时，覆盖它。默认不覆盖，只报告差异。

注意：
  - 幂等：重复执行不会破坏已有内容。
  - 在新仓库里复制 .agents/ 之后运行本指令，即可让宪法进入"初始加载"范围。`;

export function run(positionals, flags, workspace) {
  const force = flags.force === true;
  return {
    workspace,
    agents: ensureAgents(workspace, force),
    gitignore: ensureGitignore(workspace),
    skeleton: ensureSkeleton(workspace),
    ok: true,
  };
}
