import fs from 'node:fs';
import path from 'node:path';
import { writeText } from './store.mjs';
import { loadConcepts, relLink, titleOf } from './kb-bundle.mjs';

export function regenerateIndexes(root) {
  const concepts = loadConcepts(root);
  const byDir = new Map();
  for (const concept of concepts) {
    if (!byDir.has(concept.dir)) byDir.set(concept.dir, []);
    byDir.get(concept.dir).push(concept);
  }
  byDir.set(root, byDir.get(root) || []);

  const written = [];
  for (const [dir, items] of byDir.entries()) {
    const lines = ['# 索引', ''];
    const groups = new Map();
    for (const item of items.slice().sort((a, b) => titleOf(a).localeCompare(titleOf(b), 'zh'))) {
      const type = item.data.type || 'Concept';
      if (!groups.has(type)) groups.set(type, []);
      groups.get(type).push(item);
    }
    for (const [type, group] of groups.entries()) {
      lines.push(`## ${type}`, '');
      for (const item of group) {
        const desc = item.data.description ? ` - ${item.data.description}` : '';
        lines.push(`- [${titleOf(item)}](${relLink(dir, item.file)})${desc}`);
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
