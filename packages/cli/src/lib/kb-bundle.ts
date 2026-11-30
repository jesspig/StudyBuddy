import fs from 'node:fs';
import path from 'node:path';
import { readText } from './store.ts';
import { isReserved, parseFrontmatter } from './frontmatter.ts';
import { NOTES_DIR } from './paths.ts';

/**
 * 笔记包（bundle）扫描。
 *
 * 这一层只负责「把磁盘上的 Markdown 读成结构」，不做任何判断也不写文件；
 * 索引重建、链接检查、查询都建立在它之上。保持只读是有意的：
 * 让所有写操作集中在少数几个明确的地方，是「模型只写正文」这条约束的落点。
 */

export const NOTES_BUNDLE = NOTES_DIR;

export const STRUCTURAL = new Set(['mission.md']);

export function isStructural(name: string): boolean {
  return STRUCTURAL.has(name);
}

export function bundleRoot(workspace: string, bundle: string | undefined): string {
  return path.resolve(workspace, bundle ?? NOTES_BUNDLE);
}

export function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

export interface KbNote {
  file: string;
  dir: string;
  relFromRoot: string;
  name: string;
  data: Record<string, unknown>;
  body: string;
}

export function titleOf(note: KbNote): string {
  const title = note.data['title'];
  return typeof title === 'string' && title ? title : path.basename(note.file, '.md');
}

export function loadConcepts(root: string): KbNote[] {
  const notes: KbNote[] = [];
  for (const file of walk(root)) {
    if (isReserved(path.basename(file))) continue;
    const { data, body } = parseFrontmatter(readText(file), file);
    notes.push({
      file,
      dir: path.dirname(file),
      relFromRoot: path.relative(root, file).split(path.sep).join('/'),
      name: path.basename(file),
      data,
      body,
    });
  }
  return notes;
}

/** 生成相对链接：一律用 `/` 分隔，保证在 Windows 上产出的 Markdown 也能被其他工具读。 */
export function relLink(fromDir: string, targetFile: string): string {
  return path.relative(fromDir, targetFile).split(path.sep).join('/');
}

export function indexOfTitle(notes: readonly KbNote[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const note of notes) {
    const title = titleOf(note);
    if (!map.has(title)) map.set(title, note.file);
  }
  return map;
}

export function indexOfFile(notes: readonly KbNote[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const note of notes) map.set(note.file, titleOf(note));
  return map;
}
