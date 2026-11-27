/**
 * 冻结的命令面（T-03 步骤 5）。
 *
 * 这份清单是「哪些命令可以用」的唯一静态来源：
 *  - `capabilities` 直接输出它（T-04）；
 *  - 技能册校验用它判断文档里引用的命令是否存在（T-07）；
 *  - 测试用它对照真实注册的命令，防止清单漂移。
 *
 * 它必须与实际定义保持一致。`test/surface.test.ts` 会逐条核对，
 * 不一致就红——否则这份清单会在几周内变成一份好看但错误的文档。
 */
export const COMMAND_SURFACE: Readonly<Record<string, readonly string[]>> = Object.freeze({
  init: ['create', 'verify', 'migrate'],
  srs: [
    'init',
    'now',
    'agenda',
    'add-module',
    'add-concept',
    'add-card',
    'due',
    'rate',
    'mastery',
    'trace',
    'suggest',
    'replay-eval',
    'rebuild',
    'audit',
  ],
  kb: ['new', 'fix', 'check', 'reindex', 'links', 'scan', 'lint', 'rename', 'move', 'rm', 'sync', 'show'],
  query: ['notes', 'concepts'],
  score: ['topic', 'concept'],
  memory: ['observe', 'promote', 'distill', 'context', 'rebuild'],
  source: ['add', 'list'],
  lint: ['skills', 'evidence'],
  evolve: ['log', 'context', 'rebuild'],
});

export const DOMAIN_ORDER: readonly string[] = Object.keys(COMMAND_SURFACE);

/** 顶层自描述命令的一行用法；与域命令分开，避免把 doctor 混进 COMMAND_SURFACE。 */
export const TOP_LEVEL_USAGE: Readonly<Record<string, string>> = Object.freeze({
  doctor: '版本、数据布局、可写性、环境自检 [--write-manifest 写入完整性清单]',
});

/** 顶层自描述命令：不属于任何域，直接挂在根上。 */
export const TOP_LEVEL_COMMANDS: readonly string[] = ['capabilities', 'schema', 'doctor', 'migrate'];

/** 全部可调用的一级名字，供技能文档校验使用。 */
export const KNOWN_TOP_NAMES: readonly string[] = [...Object.keys(COMMAND_SURFACE), ...TOP_LEVEL_COMMANDS];
