import { CliError, EXIT } from './exit.ts';

/**
 * 参数校验（T-04 步骤 7：任何未声明 flag 直接退出码 1）。
 *
 * 校验放在这里而不是散在每条指令里，是为了让报错长一个样：
 * 都能指出「哪个参数、错在哪、合法取值是什么」。调用方（技能）据此就能自己改参数重试，
 * 而不必猜。
 */

function fail(message: string): never {
  throw new CliError(EXIT.USAGE, message);
}

export function requiredString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    fail(`缺少必填参数 --${name}`);
  }
  return value;
}

export function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function intArg(value: unknown, name: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    fail(`参数 --${name} 非法：${JSON.stringify(value)}，应为 ${min}..${max === Number.MAX_SAFE_INTEGER ? '∞' : max} 的整数`);
  }
  return number;
}

export function enumArgValue<T extends string>(
  value: unknown,
  name: string,
  options: readonly T[],
): T {
  if (typeof value !== 'string' || !options.includes(value as T)) {
    fail(`参数 --${name} 非法：${JSON.stringify(value)}，合法取值：${options.join(' | ')}`);
  }
  return value as T;
}

export function numberArg(value: unknown, name: string, min: number, max: number): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    fail(`参数 --${name} 非法：${JSON.stringify(value)}，应为 ${min}..${max} 的数值`);
  }
  return number;
}

/** 逗号分隔的 slug 列表；空串视为空数组。 */
export function slugListArg(value: unknown, name: string, check: (item: string, label: string) => string): string[] {
  if (value === undefined || value === null || value === true) return [];
  const items = String(value).split(',').map((item) => item.trim()).filter(Boolean);
  return items.map((item) => check(item, name));
}
