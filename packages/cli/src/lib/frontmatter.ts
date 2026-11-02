import { parse as parseYaml } from 'yaml';
import { CliError, EXIT } from './exit.ts';

const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

/** `index.md` 与 `log.md` 是脚本产出的文件，不参与笔记索引与扫描。 */
export const RESERVED = new Set(['index.md', 'log.md']);

export interface ParsedFrontmatter {
  data: Record<string, unknown>;
  raw: string;
  body: string;
  hasFrontmatter: boolean;
}

/**
 * 解析 frontmatter。
 *
 * 与旧实现的关键差异：旧的手写解析器只认 `key: value` 与行内数组，
 * 遇到块数组（`- a` 缩进列表）会静默解析成 null。换成真正的 YAML 解析器后
 * 块数组与多行值才成立。代价是历史上被容忍的脏数据会暴露出来——
 * 这类情况必须报错并指出文件，绝不返回空对象冒充成功（T-02 步骤 2）。
 */
export function parseFrontmatter(input: string, source?: string): ParsedFrontmatter {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const match = FM_RE.exec(text);
  if (!match) {
    return { data: {}, raw: '', body: text, hasFrontmatter: false };
  }

  const raw = match[1] as string;
  return {
    data: parseYamlBlock(raw, source),
    raw,
    body: text.slice(match[0].length),
    hasFrontmatter: true,
  };
}

function parseYamlBlock(raw: string, source?: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = parseYaml(raw);
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new CliError(
      EXIT.DATA,
      `frontmatter 解析失败${source ? `（${source}）` : ''}：${detail}`,
    );
  }

  if (value === null || value === undefined) return {};
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new CliError(
      EXIT.DATA,
      `frontmatter 必须是键值映射${source ? `（${source}）` : ''}，实际是 ${Array.isArray(value) ? '数组' : typeof value}`,
    );
  }
  return value as Record<string, unknown>;
}

/**
 * 序列化 frontmatter。
 *
 * 刻意不用 yaml 的 stringify：它对长字符串的折行与引号策略会随版本变化，
 * 而笔记文件会进 git，格式抖动会制造无意义的 diff。这里只输出最小可读形式，
 * 且保证 parseFrontmatter 能原样读回。
 */
export function serializeFrontmatter(data: Record<string, unknown>): string {
  const lines = ['---'];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    lines.push(`${key}: ${serializeScalar(value)}`);
  }
  lines.push('---');
  return `${lines.join('\n')}\n`;
}

function serializeScalar(value: unknown): string {
  if (value === null) return '';
  if (Array.isArray(value)) return `[${value.map((v) => formatText(String(v))).join(', ')}]`;
  if (typeof value === 'object') {
    const inner = Object.entries(value as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${formatInline(v)}`)
      .join(', ');
    return `{ ${inner} }`;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return formatText(String(value));
}

function formatInline(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return formatText(String(value));
}

function formatText(text: string): string {
  if (/[:#,[\]{}]/.test(text) || text !== text.trim()) return JSON.stringify(text);
  return text;
}

export function isReserved(name: string): boolean {
  return RESERVED.has(name);
}

/** 取正文第一段非标题行作为描述，供 index.md 使用。 */
export function extractDescription(body: string): string | null {
  for (const line of body.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || t.startsWith('-') || t.startsWith('>')) continue;
    return t;
  }
  return null;
}
