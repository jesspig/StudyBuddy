import fs from 'node:fs';
import path from 'node:path';
import { writeText } from './store.ts';
import { loadConcepts, relLink, titleOf, type KbNote } from './kb-bundle.ts';

/**
 * 重建 `index.md`。
 *
 * 索引是派生文件：它由目录里所有笔记的 frontmatter 决定，随时可以整份重写。
 * 因此这里不做增量、不做缓存——增量会引入「索引与实际不同步」这类最难查的问题。
 */
export function regenerateIndexes(root: string): { concepts: number; written: string[]; root: string } {
  const concepts = loadConcepts(root);
  const byDir = new Map<string, KbNote[]>();
  for (const concept of concepts) {
    if (!byDir.has(concept.dir)) byDir.set(concept.dir, []);
    (byDir.get(concept.dir) as KbNote[]).push(concept);
  }
  byDir.set(root, byDir.get(root) ?? []);

  const written: string[] = [];
  for (const [dir, items] of byDir.entries()) {
    const lines = ['# 索引', ''];
    const groups = new Map<string, KbNote[]>();
    for (const item of items.slice().sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'zh'))) {
      const type = typeof item.data['type'] === 'string' ? item.data['type'] : 'Concept';
      if (!groups.has(type)) groups.set(type, []);
      (groups.get(type) as KbNote[]).push(item);
    }
    for (const [type, group] of groups.entries()) {
      lines.push(`## ${type}`, '');
      for (const item of group) {
        const description = typeof item.data['description'] === 'string' ? ` - ${item.data['description']}` : '';
        lines.push(`- [${titleOf(item)}](${relLink(dir, item.file)})${description}`);
      }
      lines.push('');
    }

    const subdirs = fs.readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort();
    if (subdirs.length) {
      lines.push('## 子目录', '');
      for (const sub of subdirs) lines.push(`- [${sub}](${sub}/index.md)`);
      lines.push('');
    }

    const file = path.join(dir, 'index.md');
    writeText(file, lines.join('\n'));
    written.push(file);
  }

  return { concepts: concepts.length, written, root };
}
