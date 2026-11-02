/**
 * 退出码契约，对应 `.handoff/spec/04-interfaces.md` 的 IF-06。
 *
 * 分层的目的不是好看，而是让调用方（技能）能区分下一步动作：
 * 拿到 1 说明参数写错了，改参数重试；拿到 2 说明环境不对，重试无用，要停下求助；
 * 拿到 3 说明数据本身坏了，改参数也修不好。
 *
 * 新增退出码属于改 SPEC，必须先改文档；禁止在实现里私自扩展。
 */
export const EXIT = {
  /** 成功 */
  OK: 0,
  /** 输入错误：未知参数、非法取值、缺少必填 */
  USAGE: 1,
  /** 环境错误：缺少运行时、工作区不可写、二进制缺资源 */
  ENV: 2,
  /** 数据不一致：frontmatter 解析失败、引用的概念不存在 */
  DATA: 3,
} as const;

export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

/** 带退出码的错误。只有它会被 `main` 翻译成对应的进程退出码。 */
export class CliError extends Error {
  readonly code: ExitCode;

  constructor(code: ExitCode, message: string) {
    super(message);
    this.name = 'CliError';
    this.code = code;
  }
}
