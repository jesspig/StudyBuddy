import fs from 'node:fs';
import path from 'node:path';
import { AGENTS_TEMPLATE } from '../../lib/assets.ts';
import { writeText } from '../../lib/store.ts';
import { MEMORY_DIR, memoryDir, notesDir, observationsFile, profileDir, profileFile, topicsRoot } from '../../lib/paths.ts';

/**
 * 工作区脚手架。
 *
 * 三个 ensure* 都必须是幂等的：`init create` 会在同一个仓库里被反复执行
 * （升级后、换人接手时），任何一次都要么保持不变、要么只补缺失的文件。
 */

export const GITIGNORE = '.gitignore';
export const GITIGNORE_LINE = '.tmp-*';
export const NOTES_INDEX_HEADER = '# 笔记索引';
export const PROFILE_L1_HEADER = '# 学习者画像（常驻摘要）';

export interface StepResult {
  file: string;
  action: 'created' | 'updated' | 'overwritten' | 'unchanged' | 'skipped-exists-differs';
}

/** 写 AGENTS.md：已存在且内容不同则默认不动，只有 --force 才覆盖。 */
export function ensureAgents(workspace: string, force: boolean): StepResult {
  const target = path.join(workspace, 'AGENTS.md');
  const body = AGENTS_TEMPLATE;
  if (fs.existsSync(target)) {
    if (fs.readFileSync(target, 'utf8') === body) return { file: 'AGENTS.md', action: 'unchanged' };
    if (!force) return { file: 'AGENTS.md', action: 'skipped-exists-differs' };
    writeText(target, body);
    return { file: 'AGENTS.md', action: 'overwritten' };
  }
  writeText(target, body);
  return { file: 'AGENTS.md', action: 'created' };
}

/** 追加忽略规则，而不是整份重写——用户自己的规则必须留着。 */
export function ensureGitignore(workspace: string): StepResult {
  const target = path.join(workspace, GITIGNORE);
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (current.split(/\r?\n/).includes(GITIGNORE_LINE)) return { file: GITIGNORE, action: 'unchanged' };
  const trimmed = current.trimEnd();
  writeText(target, `${trimmed}${trimmed ? '\n' : ''}${GITIGNORE_LINE}`);
  return { file: GITIGNORE, action: trimmed ? 'updated' : 'created' };
}

export function ensureSkeleton(workspace: string): string[] {
  const created: string[] = [];
  const notes = notesDir(workspace);

  const indexPath = path.join(notes, 'index.md');
  if (!fs.existsSync(indexPath)) {
    writeText(indexPath, NOTES_INDEX_HEADER);
    created.push('notes/index.md');
  }

  const logPath = path.join(notes, 'log.md');
  if (!fs.existsSync(logPath)) {
    writeText(logPath, '# 笔记更新日志');
    created.push('notes/log.md');
  }

  fs.mkdirSync(topicsRoot(workspace), { recursive: true });

  const profile = profileFile(workspace);
  if (!fs.existsSync(profile)) {
    writeText(profile, `${PROFILE_L1_HEADER}\n\n## 稳定特征\n\n（暂无）\n\n## 领域索引\n\n（暂无）`);
    created.push(`${MEMORY_DIR}/profile.md`);
  }

  fs.mkdirSync(profileDir(workspace), { recursive: true });

  const obs = observationsFile(workspace);
  if (!fs.existsSync(obs)) {
    fs.writeFileSync(obs, '', 'utf8');
    created.push(`${MEMORY_DIR}/observations.jsonl`);
  }

  fs.mkdirSync(memoryDir(workspace), { recursive: true });
  return created;
}

/** 去掉旧版 frontmatter（`---` 到下一行 `---`）。 */
export function stripLegacyFrontmatter(text: string): string {
  if (!text.startsWith('---\n')) return text;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return text;
  return text.slice(text.indexOf('\n', end + 1) + 1);
}

/** 取「## 一句话定义」下的第一行，作为迁移后的 description。 */
export function extractDescriptionFromBody(body: string): string | null {
  const lines = body.split(/\r?\n/);
  const index = lines.findIndex((line) => line.startsWith('## 一句话定义'));
  if (index === -1) return null;
  for (let i = index + 1; i < lines.length; i += 1) {
    const line = (lines[i] as string).trim();
    if (line) return line;
  }
  return null;
}

/**
 * 把 Obsidian 双链转成标准 Markdown 链接（KF 要求工具中立）。
 * 找不到目标时退化为纯文本，而不是留下一个坏链接——坏链接比没有链接更糟。
 */
export function convertWikilinks(text: string, titleToFile: Map<string, string>): string {
  return text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_whole, target: string, label?: string) => {
    const file = titleToFile.get(target.trim());
    if (!file) return (label || target).trim();
    return `[${(label || target).trim()}](${file})`;
  });
}
