import path from 'node:path';
import process from 'node:process';

/**
 * 路径常量的唯一来源。
 *
 * 这里集中所有目录名，任何指令都不得再写死 `.memory` 或 `notes` 字面量——
 * 否则一旦目录布局变化，就得靠 grep 去猜哪里还会漏。T-03 的验收会 grep 全仓，
 * 除了本文件之外不该出现这两个字面量。
 */
export const MEMORY_DIR = '.memory';
export const NOTES_DIR = 'notes';
export const TOPICS_DIR = 'topics';
export const PROFILE_DIR = 'profile';

export const PROFILE_FILE = 'profile.md';
export const OBSERVATIONS_FILE = 'observations.jsonl';
export const STATE_FILE = 'state.json';
export const REVIEWS_FILE = 'reviews.jsonl';
export const SESSIONS_FILE = 'sessions.log.jsonl';
export const OUTLINE_FILE = 'outline.md';

/**
 * 工作区解析顺序（IF-01）：`--workspace` > `LEARN_WORKSPACE` > 当前目录。
 * 返回绝对路径，后续所有路径都由它派生。
 */
export function resolveWorkspace(
  workspaceFlag: string | undefined,
  cwd: string = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = workspaceFlag ?? env['LEARN_WORKSPACE'] ?? cwd;
  return path.resolve(raw);
}

export function memoryDir(workspace: string): string {
  return path.join(workspace, MEMORY_DIR);
}

export function notesDir(workspace: string): string {
  return path.join(workspace, NOTES_DIR);
}

export function topicsRoot(workspace: string): string {
  return path.join(memoryDir(workspace), TOPICS_DIR);
}

export function topicDir(workspace: string, slug: string): string {
  return path.join(topicsRoot(workspace), slug);
}

export function stateFile(workspace: string, slug: string): string {
  return path.join(topicDir(workspace, slug), STATE_FILE);
}

export function reviewsFile(workspace: string, slug: string): string {
  return path.join(topicDir(workspace, slug), REVIEWS_FILE);
}

export function sessionsFile(workspace: string, slug: string): string {
  return path.join(topicDir(workspace, slug), SESSIONS_FILE);
}

export function outlineFile(workspace: string, slug: string): string {
  return path.join(topicDir(workspace, slug), OUTLINE_FILE);
}

export function observationsFile(workspace: string): string {
  return path.join(memoryDir(workspace), OBSERVATIONS_FILE);
}

export function profileFile(workspace: string): string {
  return path.join(memoryDir(workspace), PROFILE_FILE);
}

export function profileDir(workspace: string): string {
  return path.join(memoryDir(workspace), PROFILE_DIR);
}

export function profileSliceFile(workspace: string, domain: string): string {
  return path.join(profileDir(workspace), `${domain}.md`);
}
