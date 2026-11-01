import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MEMORY_DIR, memoryDir, notesDir, topicsRoot, writeText } from '../../lib/store.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));

export const TEMPLATE = path.join(here, '..', '..', 'templates', 'AGENTS.md');
export const GITIGNORE = '.gitignore';
export const GITIGNORE_LINE = '.tmp-*';
export const NOTES_INDEX_HEADER = '# 笔记索引';
export const PROFILE_L1_HEADER = '# 学习者画像（常驻摘要）';

export function ensureAgents(workspace, force) {
  const target = path.join(workspace, 'AGENTS.md');
  const body = fs.readFileSync(TEMPLATE, 'utf8');
  if (fs.existsSync(target)) {
    if (fs.readFileSync(target, 'utf8') === body) return { file: 'AGENTS.md', action: 'unchanged' };
    if (!force) return { file: 'AGENTS.md', action: 'skipped-exists-differs' };
    writeText(target, body);
    return { file: 'AGENTS.md', action: 'overwritten' };
  }
  writeText(target, body);
  return { file: 'AGENTS.md', action: 'created' };
}

export function ensureGitignore(workspace) {
  const target = path.join(workspace, GITIGNORE);
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (current.split(/\r?\n/).includes(GITIGNORE_LINE)) return { file: GITIGNORE, action: 'unchanged' };
  const trimmed = current.trimEnd();
  writeText(target, `${trimmed}${trimmed ? '\n' : ''}${GITIGNORE_LINE}`);
  return { file: GITIGNORE, action: trimmed ? 'updated' : 'created' };
}

export function ensureSkeleton(workspace) {
  const created = [];
  const notes = notesDir(workspace);
  if (!fs.existsSync(path.join(notes, 'index.md'))) {
    writeText(path.join(notes, 'index.md'), NOTES_INDEX_HEADER);
    created.push('notes/index.md');
  }
  if (!fs.existsSync(path.join(notes, 'log.md'))) {
    writeText(path.join(notes, 'log.md'), '# 笔记更新日志');
    created.push('notes/log.md');
  }
  fs.mkdirSync(topicsRoot(workspace), { recursive: true });
  const profile = path.join(memoryDir(workspace), 'profile.md');
  if (!fs.existsSync(profile)) {
    writeText(profile, `${PROFILE_L1_HEADER}\n\n## 稳定特征\n\n（暂无）\n\n## 领域索引\n\n（暂无）`);
    created.push(`${MEMORY_DIR}/profile.md`);
  }
  fs.mkdirSync(path.join(memoryDir(workspace), 'profile'), { recursive: true });
  const obs = path.join(memoryDir(workspace), 'observations.jsonl');
  if (!fs.existsSync(obs)) {
    fs.writeFileSync(obs, '', 'utf8');
    created.push(`${MEMORY_DIR}/observations.jsonl`);
  }
  return created;
}

export function stripLegacyFrontmatter(text) {
  if (!text.startsWith('---\n')) return text;
  const end = text.indexOf('\n---', 3);
  if (end === -1) return text;
  return text.slice(text.indexOf('\n', end + 1) + 1);
}

export function extractDescription(body) {
  const lines = body.split(/\r?\n/);
  const idx = lines.findIndex((line) => line.startsWith('## 一句话定义'));
  if (idx === -1) return null;
  for (let i = idx + 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (line) return line;
  }
  return null;
}

export function convertWikilinks(text, titleToFile) {
  return text.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (whole, target, label) => {
    const file = titleToFile.get(target.trim());
    if (!file) return (label || target).trim();
    return `[${(label || target).trim()}](${file})`;
  });
}
