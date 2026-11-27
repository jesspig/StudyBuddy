#!/usr/bin/env bun
import process from 'node:process';
import { runCommand, showUsage, type CommandDef } from 'citty';
import pkg from '../package.json';
import { DOMAINS, DOMAIN_NAMES } from './cmd/index.ts';
import { TOP_LEVEL_COMMANDS } from './lib/surface.ts';
import { capabilitiesCommand, doctorCommand, schemaCommand } from './cmd/ops.ts';
import { migrateCommand } from './cmd/migrate.ts';
import { CliError, EXIT, type ExitCode } from './lib/exit.ts';

/**
 * 版本号的唯一来源是 `package.json`。用 import 而不是运行时读文件，
 * 是为了让 `bun build --compile` 能把它内联进二进制——T-06 打包后
 * 安装目录里不存在 package.json，运行时读文件必然失败。
 */
const VERSION = pkg.version;

const HELP_FLAGS = ['--help', '-h'];

/** 顶层自描述命令（IF-02）。它们不属于任何域，直接挂在根上。 */
// 四条顶层命令的参数表各不相同，域表这里只关心「名字 → 可执行定义」，
// 与 Domain.commands 同样擦成 CommandDef<any>，否则会被泛型逆变卡住。
const TOP_LEVEL: Record<string, CommandDef<any>> = {
  capabilities: capabilitiesCommand,
  schema: schemaCommand,
  doctor: doctorCommand,
  migrate: migrateCommand,
};

// 与 surface 保持同源，避免 lint 与入口对「顶层命令有哪些」各执一词
const TOP_LEVEL_NAMES = TOP_LEVEL_COMMANDS;

const OVERVIEW = [
  `study-buddy ${VERSION}`,
  '旧命令名 learn-note 仍可作为别名使用',
  '',
  '用法: study-buddy DOMAIN COMMAND [位置参数] [--标志] [--workspace 目录] [--json]',
  '      --workspace 可写在域前或末尾，位置不影响语义',
  '',
  `可用域: ${DOMAIN_NAMES.join(' | ')}`,
  `自描述: ${TOP_LEVEL_NAMES.join(' | ')}`,
  '',
  '查看域内指令: study-buddy DOMAIN --help',
  '查看指令详情: study-buddy DOMAIN COMMAND --help',
  '查看命令签名: study-buddy capabilities',
  '查看数据结构: study-buddy schema',
  '查看版本:     study-buddy --version',
  '',
].join('\n');

function out(text: string): void {
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
}

function err(text: string): void {
  process.stderr.write(text.endsWith('\n') ? text : `${text}\n`);
}

/**
 * 统一的失败出口。错误一律写 stderr（IF-07），并返回对应退出码，
 * 由调用方决定是继续还是终止。
 */
function fail(code: ExitCode, message: string, hint?: string): ExitCode {
  err(`study-buddy: ${message}`);
  if (hint) err(hint);
  return code;
}

/** 取第一个非标志参数。标志的取值（如 `--workspace x`）可能被误判，故仅用于域内指令定位。 */
function firstPositional(argv: readonly string[]): string | undefined {
  return argv.find((arg) => !arg.startsWith('-'));
}

/**
 * 把 `--workspace` 从任意位置摘出来，统一在末尾重挂。
 *
 * 这样 `--workspace X srs due y`、`srs due y --workspace X`、`srs --workspace X due y`
 * 三种写法等价。参数顺序不该成为使用门槛——尤其是这个参数几乎每个指令都收。
 */
function normalizeGlobalFlags(argv: readonly string[]): { argv: string[]; workspace: string | undefined } {
  const rest: string[] = [];
  let workspace: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] as string;
    if (arg === '--workspace') {
      const value = argv[i + 1];
      if (value !== undefined && !value.startsWith('-')) {
        workspace = value;
        i += 1;
        continue;
      }
    }
    if (arg.startsWith('--workspace=')) {
      workspace = arg.slice('--workspace='.length);
      continue;
    }
    rest.push(arg);
  }
  return { argv: rest, workspace };
}

function withWorkspace(args: readonly string[], workspace: string | undefined): string[] {
  return workspace === undefined ? [...args] : [...args, '--workspace', workspace];
}

async function main(argv: string[]): Promise<ExitCode> {
  // `--workspace` 允许写在域前面（`study-buddy --workspace X srs due y`）。
  // 用户不该因为参数顺序不同就撞上「未知 flag」。做法是把前缀里的 --workspace
  // 挪到末尾——所有指令都接受这个参数，位置对它们无意义。
  const normalized = normalizeGlobalFlags(argv);
  const [first, ...rest] = normalized.argv;
  const globalWorkspace = normalized.workspace;

  if (first === undefined || first === '--help' || first === '-h' || first === 'help') {
    out(OVERVIEW);
    return EXIT.OK;
  }

  if (first === '--version' || first === '-v' || first === 'version') {
    out(VERSION);
    return EXIT.OK;
  }

  if (first.startsWith('-')) {
    return fail(EXIT.USAGE, `unknown flag: ${first}`, '用法见: study-buddy --help');
  }

  // 顶层自描述命令先于域解析：它们与「域 指令」同一层，但不受域表约束。
  const topLevel = TOP_LEVEL[first as keyof typeof TOP_LEVEL];
  if (topLevel) {
    await runCommand(topLevel, { rawArgs: withWorkspace(rest, globalWorkspace) });
    return EXIT.OK;
  }

  const domain = DOMAINS[first];
  if (!domain) {
    return fail(
      EXIT.USAGE,
      `unknown domain: ${JSON.stringify(first)}`,
      `可用域: ${DOMAIN_NAMES.join(' | ')}`,
    );
  }

  const commandName = firstPositional(rest);

  // 只给了域、没给指令（或显式要帮助）时展示该域用法，退出码 0。
  // 这是「用户在探索」而不是「用户输错了」，两者退出码必须不同，
  // 否则技能无法区分该继续还是该停下。
  if (commandName === undefined || rest.some((arg) => HELP_FLAGS.includes(arg))) {
    const subCommand = commandName === undefined ? undefined : domain.commands[commandName];
    await showUsage(subCommand ?? domain.command, subCommand ? domain.command : undefined);
    return EXIT.OK;
  }

  /**
   * 域内未知指令在这里拦下，不交给 citty 兜底。
   * citty 的 runCommand 遇到未知子命令会抛 `CLIError`（code 为 E_UNKNOWN_COMMAND），
   * 但那是个不带分类信息的通用错误，冒泡到入口只会被归到「环境错误」，
   * 调用方会误以为是运行时问题而白白重试。在入口处判掉，才能给出退出码 1
   * 和「这个域有哪些指令」的可操作提示（FR-08）。
   */
  if (!Object.hasOwn(domain.commands, commandName)) {
    return fail(
      EXIT.USAGE,
      `unknown command: ${JSON.stringify(commandName)}`,
      `域 ${first} 的可用指令: ${Object.keys(domain.commands).join(', ')}`,
    );
  }

  await runCommand(domain.command, { rawArgs: withWorkspace(rest, globalWorkspace) });
  return EXIT.OK;
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    if (error instanceof CliError) {
      err(`study-buddy: ${error.message}`);
      process.exitCode = error.code;
      return;
    }
    // citty 抛出的 CLIError 不属于本项目的 CliError，但语义上都是输入问题。
    // 按 name 判断，因为该类型没有从 citty 导出。
    if (error instanceof Error && error.name === 'CLIError') {
      err(`study-buddy: ${error.message}`);
      process.exitCode = EXIT.USAGE;
      return;
    }
    // 其余都是非预期异常：不冒泡成未捕获拒绝，也不假装成功。
    // 归到环境错误，因为这类错误基本意味着运行时或依赖出了问题。
    err(`study-buddy: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = EXIT.ENV;
  });
