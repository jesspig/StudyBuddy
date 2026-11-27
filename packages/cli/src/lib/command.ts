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
  run: (input: { args: ParsedArgs<T>; workspace: string }) => unknown | Promise<unknown>;
}

/** 所有指令共有的两个参数。 */
export const COMMON_ARGS = {
  workspace: { type: 'string', description: '工作区目录；缺省用 STUDY_BUDDY_WORKSPACE（兼容 LEARN_WORKSPACE）或当前目录' },
  json: { type: 'boolean', description: '输出完整 JSON 而非摘要' },
} as const satisfies ArgsDef;

/**
 * 严格参数校验：出现未声明的 flag 直接退出码 1（FR-08 / AC-05）。
 *
 * citty 默认对未知 flag 睁一只眼闭一只眼，把它塞进解析结果了事。这在 CLI 里是坏消息：
 * 打错一个字母（`--mastry-lt`）不会报错，只会安静地返回全量结果，
 * 调用方还以为筛选生效了。宁可报错，也不能让「筛选条件被忽略」看起来像成功。
 */
function assertKnownFlags(rawArgs: readonly string[], args: ArgsDef, command: string): void {
  const known = new Set<string>();
  for (const [name, def] of Object.entries(args)) {
    known.add(name);
    const alias = (def as { alias?: string | string[] }).alias;
    const aliases = Array.isArray(alias) ? alias : alias ? [alias] : [];
    for (const item of aliases) known.add(item);
  }
  // --help 由入口与 citty 处理，不算未知
  known.add('help');
  known.add('h');

  for (const raw of rawArgs) {
    if (!raw.startsWith('--')) continue;
    const name = raw.slice(2).split('=')[0] as string;
    if (known.has(name)) continue;
    throw new CliError(
      EXIT.USAGE,
      `命令 ${command} 不认识参数 --${name}；本指令支持：${[...known].map((item) => `--${item}`).join(' ')}`,
    );
  }
}

export function defineCliCommand<T extends ArgsDef>(spec: CommandSpec<T>): CommandDef<T> {
  return defineCommand({
    meta: { name: spec.name, description: `${spec.summary}（${spec.usage}）` },
    args: spec.args,
    run: async (context) => {
      assertKnownFlags(context.rawArgs, spec.args, spec.name);
      const flat = context.args as unknown as Record<string, unknown>;
      const workspaceFlag = typeof flat['workspace'] === 'string' ? (flat['workspace'] as string) : undefined;
      const workspace = resolveWorkspace(workspaceFlag);
      // 必须 await：有些指令要动态取域表（capabilities），返回的是 Promise。
      // 直接序列化 Promise 会得到 `{}`，而且退出码还是 0——最糟的那种「成功」。
      const result = await spec.run({ args: context.args, workspace });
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
