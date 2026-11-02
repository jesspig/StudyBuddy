import fs from 'node:fs';
import path from 'node:path';
import { MEMORY_DIR, memoryDir, notesDir, profileFile, topicsRoot } from '../../lib/paths.ts';
import { readState, writeText } from '../../lib/store.ts';
import type { TopicState } from '../../schema/state.ts';
import {
  convertWikilinks,
  extractDescriptionFromBody,
  stripLegacyFrontmatter,
} from './scaffold.ts';

interface MigrateReport {
  workspace: string;
  movedTopics: string[];
  mission: string[];
  notes: string[];
  profile: string | null;
  droppedIndex: string | null;
  skipped: string[];
  ok: boolean;
}

/**
 * 旧结构迁移。
 *
 * 原则是「目标已存在就不动」：迁移脚本宁可少搬一个文件，也不能覆盖用户
 * 在新结构里已经写好的内容。所有跳过项都进 report.skipped，让人能核对。
 */
export function migrate(workspace: string): MigrateReport {
  const report: MigrateReport = {
    workspace,
    movedTopics: [],
    mission: [],
    notes: [],
    profile: null,
    droppedIndex: null,
    skipped: [],
    ok: true,
  };

  const legacyTopics = path.join(workspace, 'topics');
  const targetTopics = topicsRoot(workspace);
  fs.mkdirSync(targetTopics, { recursive: true });

  if (fs.existsSync(legacyTopics)) {
    for (const slug of fs.readdirSync(legacyTopics)) {
      const from = path.join(legacyTopics, slug);
      const to = path.join(targetTopics, slug);
      if (!fs.statSync(from).isDirectory()) continue;
      if (fs.existsSync(to)) {
        report.skipped.push(`topic exists: ${slug}`);
        continue;
      }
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
      if (fs.existsSync(to)) {
        report.skipped.push(`mission exists: ${slug}`);
      } else {
        const raw = stripLegacyFrontmatter(fs.readFileSync(mission, 'utf8'));
        const heading = /^#\s*(.+)$/m.exec(raw);
        const front = [
          '---',
          'type: Learning Mission',
          `title: ${heading ? (heading[1] as string).trim() : `使命：${slug}`}`,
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

    let state: TopicState | null = null;
    try {
      state = readState<TopicState>(workspace, slug);
    } catch {
      state = null;
    }

    const titleToFile = new Map<string, string>();
    for (const file of fs.readdirSync(legacyNotes)) {
      if (file.endsWith('.md')) titleToFile.set(path.basename(file, '.md'), file);
    }

    for (const file of fs.readdirSync(legacyNotes)) {
      if (!file.endsWith('.md')) continue;
      const title = path.basename(file, '.md');
      const raw = stripLegacyFrontmatter(fs.readFileSync(path.join(legacyNotes, file), 'utf8'));
      const body = convertWikilinks(raw, titleToFile).trimStart();
      const description = extractDescriptionFromBody(body);
      const conceptId = state
        ? Object.values(state.concepts).find(
          (concept) => title.includes(concept.name) || concept.name.includes(title),
        )?.id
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
    const to = profileFile(workspace);
    if (fs.existsSync(to)) {
      report.skipped.push('profile.md already exists');
    } else {
      fs.mkdirSync(memoryDir(workspace), { recursive: true });
      fs.renameSync(legacyProfile, to);
      report.profile = `${MEMORY_DIR}/profile.md`;
    }
  }

  const legacyIndex = path.join(workspace, 'index.md');
  if (fs.existsSync(legacyIndex)) {
    fs.rmSync(legacyIndex);
    report.droppedIndex = 'index.md（改由 kb reindex 生成）';
  }

  return report;
}
