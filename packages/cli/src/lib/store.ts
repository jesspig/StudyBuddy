import fs from 'node:fs';
import path from 'node:path';
import { CliError, EXIT } from './exit.ts';
import { isSlug } from './util.ts';
import { stateFile, topicsRoot } from './paths.ts';

/**
 * 原子写：先写同目录临时文件，再 rename 覆盖。
 *
 * 这样做的意义不是性能，而是「崩溃时可读」：写一半断电，读到的要么是旧文件，
 * 要么是新文件，绝不会是半截 JSON。临时文件必须与目标同目录，跨分区 rename 不原子。
 * rename 失败时清理临时文件，否则会留下 `.tmp-*` 垃圾（audit 会报出来）。
 */
export function atomicWrite(file: string, data: string): void {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  // 临时文件名用 Web Crypto 的随机 UUID（Bun 全局提供），不引 node:crypto。
  const tmp = path.join(dir, `.tmp-${crypto.randomUUID()}`);
  try {
    fs.writeFileSync(tmp, data, 'utf8');
    fs.renameSync(tmp, file);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

export function readJson<T>(file: string): T;
export function readJson<T>(file: string, fallback: T): T;
export function readJson<T>(file: string, fallback?: T): T {
  if (!fs.existsSync(file)) {
    if (fallback === undefined) throw new CliError(EXIT.DATA, `file not found: ${file}`);
    return fallback;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new CliError(EXIT.DATA, `JSON 解析失败（${file}）：${detail}`);
  }
}

export function writeJson(file: string, value: unknown): void {
  atomicWrite(file, `${JSON.stringify(value, null, 2)}\n`);
}

export function readJsonl<T>(file: string): T[] {
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const out: T[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] as string;
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line) as T);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new CliError(EXIT.DATA, `JSONL 第 ${i + 1} 行解析失败（${file}）：${detail}`);
    }
  }
  return out;
}

export function appendJsonl(file: string, record: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(record)}\n`, 'utf8');
}

export function readText(file: string): string;
export function readText(file: string, fallback: string): string;
export function readText(file: string, fallback?: string): string {
  if (!fs.existsSync(file)) {
    if (fallback === undefined) throw new CliError(EXIT.DATA, `file not found: ${file}`);
    return fallback;
  }
  return fs.readFileSync(file, 'utf8');
}

export function writeText(file: string, text: string): void {
  atomicWrite(file, text.endsWith('\n') ? text : `${text}\n`);
}

export function exists(file: string): boolean {
  return fs.existsSync(file);
}

export function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

/**
 * 读某个主题的 state.json。
 * 「主题不存在」是调用方的输入问题而非环境问题，因此归到数据不一致（退出码 3），
 * 让技能知道该换个主题名，而不是重试或求助。
 */
export function readState<T>(workspace: string, slug: string): T {
  const file = stateFile(workspace, slug);
  if (!fs.existsSync(file)) {
    throw new CliError(EXIT.DATA, `topic not found: ${slug}`);
  }
  return readJson<T>(file);
}

export function listTopics(workspace: string): string[] {
  const root = topicsRoot(workspace);
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root)
    .filter((name) => isSlug(name) && fs.statSync(path.join(root, name)).isDirectory())
    .sort();
}

export function listStrayTemp(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.startsWith('.tmp-')).sort();
}
