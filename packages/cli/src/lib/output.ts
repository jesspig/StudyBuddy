import process from 'node:process';

/**
 * 输出约定（IF-07 / NFR-03）。
 *
 * 默认给人类可读摘要，`--json` 才给完整结构。这不是审美问题：
 * 这些命令主要被模型调用，每次调用都进上下文，全量 JSON 会挤掉真正的内容。
 *
 * 摘要采用「键：值」的行式渲染，数组只报条数，嵌套对象只报键数。
 * 它刻意不是通用格式化器——通用格式化最后一定会变成一门半吊子模板语言。
 * 需要细节时用 `--json`，别指望摘要替你挑字段。
 */
export function emit(result: unknown, json: boolean): void {
  if (json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }
  process.stdout.write(renderHuman(result));
}

export function renderHuman(result: unknown): string {
  if (result === null || result === undefined) return 'ok\n';
  if (typeof result !== 'object') return `${String(result)}\n`;
  if (Array.isArray(result)) return `${renderArray(result)}\n`;

  const lines: string[] = [];
  for (const [key, value] of Object.entries(result as Record<string, unknown>)) {
    lines.push(`${key}: ${renderValue(value)}`);
  }
  return `${lines.join('\n')}\n`;
}

function renderValue(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return renderArray(value);
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>);
    if (keys.length === 0) return '{}';
    return keys.length <= 4
      ? keys.map((key) => `${key}=${renderValue((value as Record<string, unknown>)[key])}`).join(' ')
      : `${keys.length} 个字段`;
  }
  return String(value);
}

function renderArray(items: readonly unknown[]): string {
  if (items.length === 0) return '0 项';
  const head = items.slice(0, 3).map((item) => renderValue(item));
  return items.length <= 3
    ? `${items.length} 项（${head.join('; ')}）`
    : `${items.length} 项（${head.join('; ')}; …）`;
}
