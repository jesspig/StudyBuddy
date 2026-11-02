import { defineCommand, type ArgsDef, type CommandDef, type ParsedArgs } from 'citty';
import { CliError, EXIT } from './exit.ts';
import { emit } from './output.ts';
import { resolveWorkspace } from './paths.ts';

/**
 * 指令装配器。
 *
 * 每条指令提供三段文字：`summary` 进域列表，`usage` 进一行用法，`help` 进详细说明。
 * 三段都和实现在同一个文件里（CONSTITUTION：说明与代码同文件），不另建命令手册——
 * 手册一旦独立存在，就一定会有人忘了同步它。
 */

export interface CommandSpec<T extends ArgsDef> {
  name: string;
  summary: string;
  usage: string;
  help: string;
  args: T;
  run: (input: { args: ParsedArgs<T>; workspace: string }) => unknown;
}

/** 所有指令共有的两个参数。 */
export const COMMON_ARGS = {
  workspace: { type: 'string', description: '工作区目录；缺省用 LEARN_WORKSPACE 或当前目录' },
  json: { type: 'boolean', description: '输出完整 JSON 而非摘要' },
} as const satisfies ArgsDef;

export function defineCliCommand<T extends ArgsDef>(spec: CommandSpec<T>): CommandDef<T> {
  return defineCommand({
    meta: { name: spec.name, description: `${spec.summary}（${spec.usage}）` },
    args: spec.args,
    run({ args }) {
      const flat = args as unknown as Record<string, unknown>;
      const workspaceFlag = typeof flat['workspace'] === 'string' ? (flat['workspace'] as string) : undefined;
      const workspace = resolveWorkspace(workspaceFlag);
      const result = spec.run({ args, workspace });
      emit(result, flat['json'] === true);
      return result;
    },
  });
}

/** 位置参数的常用声明，避免每条指令重复三段式。 */
export function positional(description: string, required = true) {
  return { type: 'positional' as const, description, required };
}

export function stringArg(description: string, required = false) {
  return { type: 'string' as const, description, required };
}

export function booleanArg(description: string) {
  return { type: 'boolean' as const, description };
}

export function enumArg(description: string, options: readonly string[], required = false) {
  return { type: 'enum' as const, description, options: [...options], required };
}

/**
 * 尚未实现的指令。
 *
 * 只用于跨阶段的占位（当前只有 query 域，实现在 T-04）。被调用时立刻报错退出 1，
 * 绝不静默成功——骨架期的「安静返回 0」会让上层误以为流程跑完了。
 */
export function notImplementedCommand(name: string, summary: string, task: string): CommandDef<any> {
  return defineCommand({
    meta: { name, description: `${summary}（尚未实现，${task} 交付）` },
    args: { workspace: { type: 'string' }, json: { type: 'boolean' } },
    run() {
      throw new CliError(EXIT.USAGE, `query ${name} 尚未实现：计划在 ${task} 交付`);
    },
  });
}
