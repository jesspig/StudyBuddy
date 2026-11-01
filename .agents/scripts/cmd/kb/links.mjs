import path from 'node:path';
import { readText, writeText } from '../../lib/store.mjs';
import { parseFrontmatter, serializeFrontmatter } from '../../lib/frontmatter.mjs';
import { flagString } from '../../lib/util.mjs';
import { bundleRoot, indexOfFile, indexOfTitle, loadConcepts, relLink } from '../../lib/kb-bundle.mjs';

export const USAGE = '--format markdown|wikilink [--bundle notes]   链接格式互转';

export function run(positionals, flags, workspace) {
  const root = bundleRoot(workspace, flags);
  const format = flagString(flags, 'format');
  if (!['markdown', 'wikilink'].includes(format)) throw new Error(`invalid --format: ${format}`);

  const concepts = loadConcepts(root);
  const byTitle = indexOfTitle(concepts);
  const byFile = indexOfFile(concepts);

  const changed = [];
  const unresolved = [];
  for (const c of concepts) {
    const { data, body } = parseFrontmatter(readText(c.file));
    let next = body;

    if (format === 'markdown') {
      next = body.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (whole, target, label) => {
        const text = (label || target).trim();
        const file = byTitle.get(target.trim());
        if (!file) {
          unresolved.push({ file: c.relFromRoot, target: target.trim() });
          return text;
        }
        return `[${text}](${relLink(c.dir, file)})`;
      });
    } else {
      next = body.replace(/\[([^\]]+)\]\(([^)]+\.md)\)/g, (whole, label, target) => {
        const abs = path.resolve(c.dir, decodeURI(target));
        const title = byFile.get(abs);
        if (!title) return whole;
        return `[[${title}]]`;
      });
    }

    if (next === body) continue;
    writeText(c.file, serializeFrontmatter(data) + next.replace(/^\n+/, ''));
    changed.push(c.relFromRoot);
  }

  return { bundle: path.relative(workspace, root).split(path.sep).join('/'), format, changed, unresolved };
}
