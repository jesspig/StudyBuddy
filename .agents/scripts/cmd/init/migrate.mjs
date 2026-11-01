import fs from 'node:fs';
import path from 'node:path';
import { MEMORY_DIR, memoryDir, notesDir, readState, topicsRoot, writeText } from '../../lib/store.mjs';
import { convertWikilinks, extractDescription, stripLegacyFrontmatter } from './scaffold.mjs';

export const USAGE = '           把旧结构迁移到 notes/ 与 .memory/';

export const HELP = `migrate — 把旧版目录结构迁移到当前结构（幂等，可重复执行）。

迁移内容：
  1. topics/<slug>/            → .memory/topics/<slug>/
  2. topics/<slug>/mission.md  → notes/<slug>/mission.md
  3. topics/<slug>/notes/*.md  → notes/<slug>/<原名>.md（补 KF frontmatter，双链转标准链接）
  4. 根 profile.md             → .memory/profile.md
  5. 根 index.md               → 删除（改由 kb reindex 由元数据重建）

注意：
  - 目标已存在时跳过，不覆盖。
  - 迁移后请运行：node .agents/scripts/main.mjs kb reindex`;

export function run(positionals, flags, workspace) {
  const report = { movedTopics: [], mission: [], notes: [], profile: null, droppedIndex: null, skipped: [] };

  const legacyTopics = path.join(workspace, 'topics');
  const targetTopics = topicsRoot(workspace);
  fs.mkdirSync(targetTopics, { recursive: true });

  if (fs.existsSync(legacyTopics)) {
    for (const slug of fs.readdirSync(legacyTopics)) {
      const from = path.join(legacyTopics, slug);
      const to = path.join(targetTopics, slug);
      if (!fs.statSync(from).isDirectory()) continue;
      if (fs.existsSync(to)) { report.skipped.push(`topic exists: ${slug}`); continue; }
      fs.renameSync(from, to);
      report.movedTopics.push(slug);
    }
    if (fs.readdirSync(legacyTopics).length === 0) fs.rmdirSync(legacyTopics);
  }

  for (const slug of fs.existsSync(targetTopics) ? fs.readdirSync(targetTopics) : []) {
    const topicPath = path.join(targetTopics, slug);
    if (!fs.statSync(topicPath).isDirectory()) continue;
    fs.mkdirSync(path.join(notesDir(workspace), slug), { recursive: true });

    const mission = path.join(topicPath, 'mission.md');
    if (fs.existsSync(mission)) {
      const to = path.join(notesDir(workspace), slug, 'mission.md');
      if (fs.existsSync(to)) report.skipped.push(`mission exists: ${slug}`);
      else {
        const raw = stripLegacyFrontmatter(fs.readFileSync(mission, 'utf8'));
        const heading = /^#\s*(.+)$/m.exec(raw);
        const front = [
          '---',
          'type: Learning Mission',
          `title: ${heading ? heading[1].trim() : `使命：${slug}`}`,
          `tags: [${slug}]`,
          `topic: ${slug}`,
          'status: stable',
          '---',
          '',
        ].join('\n');
        writeText(to, front + raw.trimStart());
        fs.rmSync(mission);
        report.mission.push(`${slug}/mission.md`);
      }
    }

    const legacyNotes = path.join(topicPath, 'notes');
    if (!fs.existsSync(legacyNotes)) continue;

    let state = null;
    try { state = readState(workspace, slug); } catch { state = null; }

    const titleToFile = new Map();
    for (const file of fs.readdirSync(legacyNotes)) {
      if (file.endsWith('.md')) titleToFile.set(path.basename(file, '.md'), file);
    }

    for (const file of fs.readdirSync(legacyNotes)) {
      if (!file.endsWith('.md')) continue;
      const title = path.basename(file, '.md');
      const raw = stripLegacyFrontmatter(fs.readFileSync(path.join(legacyNotes, file), 'utf8'));
      const body = convertWikilinks(raw, titleToFile).trimStart();
      const description = extractDescription(body);
      const conceptId = state
        ? Object.values(state.concepts).find((c) => title.includes(c.name) || c.name.includes(title))?.id
        : undefined;
      const front = [
        '---',
        'type: Concept Note',
        `title: ${title}`,
        description ? `description: ${description}` : 'description:',
        `tags: [${slug}]`,
        `topic: ${slug}`,
        conceptId ? `knows: [${conceptId}]` : 'knows: []',
        'status: stable',
        '---',
        '',
      ].join('\n');
      const to = path.join(notesDir(workspace), slug, file);
      writeText(to, front + body);
      fs.rmSync(path.join(legacyNotes, file));
      report.notes.push(`${slug}/${file}`);
    }
    if (fs.existsSync(legacyNotes) && fs.readdirSync(legacyNotes).length === 0) fs.rmdirSync(legacyNotes);
  }

  const legacyProfile = path.join(workspace, 'profile.md');
  if (fs.existsSync(legacyProfile)) {
    const to = path.join(memoryDir(workspace), 'profile.md');
    if (fs.existsSync(to)) report.skipped.push('profile.md already exists');
    else {
      fs.renameSync(legacyProfile, to);
      report.profile = `${MEMORY_DIR}/profile.md`;
    }
  }

  const legacyIndex = path.join(workspace, 'index.md');
  if (fs.existsSync(legacyIndex)) {
    fs.rmSync(legacyIndex);
    report.droppedIndex = 'index.md（改由 kb reindex 生成）';
  }

  return { workspace, ...report, ok: true };
}
