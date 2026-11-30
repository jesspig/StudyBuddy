import path from 'node:path';
import process from 'node:process';

/**
 * 路径常量的唯一来源。
 *
 * 这里集中所有目录名，任何指令都不得再写死 `state` 或 `notes` 字面量——
 * 否则一旦目录布局变化，就得靠 grep 去猜哪里还会漏。T-03 的验收会 grep 全仓，
 * 除了本文件之外不该出现这两个字面量。
 *
 * 物理目录名用 `state/`：不带点前缀、且不再叫 memory，避免与 agent 宿主自有的
 * 记忆目录共用同一路径。逻辑上它仍是 `memory` 域的数据根，因此常量名保持
 * MEMORY_DIR，命令名与「三层记忆」的表述均不变——物理路径与逻辑概念刻意解耦。
 */
export const MEMORY_DIR = 'state';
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
 * 教师自我进化（决策 0002）：数据根独立于 `state/`，落在技能自己的目录下。
 * `state/` 是学生的客观学习轨迹（程序正义）；这里是教师的教学观测（体验层）。
 * 两者只用引用键关联，不复制、不回写。
 */
export const SKILLS_DIR = 'skills';
export const EVOLVE_SKILL = 'study-buddy-evolve';
export const EVOLVE_RECORDS_DIR = 'records';
export const EVOLVE_REFERENCES_DIR = 'references';
export const EVOLVE_OBSERVATIONS_FILE = 'observations.jsonl';
export const EVOLVE_EXPERIENCE_FILE = 'teaching-experience.md';
export const EVOLVE_CANDIDATES_FILE = 'skill-candidates.md';

/**
 * 工作区解析顺序（IF-01）：`--workspace` > `STUDY_BUDDY_WORKSPACE` > `LEARN_WORKSPACE`（兼容别名）> 当前目录。
 * 返回绝对路径，后续所有路径都由它派生。
 */
export function resolveWorkspace(
  workspaceFlag: string | undefined,
  cwd: string = process.cwd(),
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = workspaceFlag ?? env['STUDY_BUDDY_WORKSPACE'] ?? env['LEARN_WORKSPACE'] ?? cwd;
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

export function evolveRoot(workspace: string): string {
  return path.join(workspace, SKILLS_DIR, EVOLVE_SKILL);
}

export function evolveRecordsFile(workspace: string): string {
  return path.join(evolveRoot(workspace), EVOLVE_RECORDS_DIR, EVOLVE_OBSERVATIONS_FILE);
}

export function evolveExperienceFile(workspace: string): string {
  return path.join(evolveRoot(workspace), EVOLVE_REFERENCES_DIR, EVOLVE_EXPERIENCE_FILE);
}

export function evolveCandidatesFile(workspace: string): string {
  return path.join(evolveRoot(workspace), EVOLVE_REFERENCES_DIR, EVOLVE_CANDIDATES_FILE);
}
