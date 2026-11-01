import fs from 'node:fs';
import path from 'node:path';
import { readText } from './store.mjs';
import { isReserved, parseFrontmatter } from './frontmatter.mjs';

export const NOTES_BUNDLE = 'notes';

export const STRUCTURAL = new Set(['mission.md']);

export function isStructural(name) {
  return STRUCTURAL.has(name);
}

export function bundleRoot(workspace, flags) {
  const name = typeof flags.bundle === 'string' ? flags.bundle : NOTES_BUNDLE;
  return path.resolve(workspace, name);
}

export function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

export function titleOf(concept) {
  return concept.data.title || path.basename(concept.file, '.md');
}

export function loadConcepts(root) {
  const concepts = [];
  for (const file of walk(root)) {
    if (isReserved(path.basename(file))) continue;
    const { data, body } = parseFrontmatter(readText(file));
    concepts.push({
      file,
      dir: path.dirname(file),
      relFromRoot: path.relative(root, file).split(path.sep).join('/'),
      name: path.basename(file),
      data,
      body,
    });
  }
  return concepts;
}

export function relLink(fromDir, targetFile) {
  return path.relative(fromDir, targetFile).split(path.sep).join('/');
}

export function indexOfTitle(concepts) {
  const map = new Map();
  for (const c of concepts) {
    const title = titleOf(c);
    if (!map.has(title)) map.set(title, c.file);
  }
  return map;
}

export function indexOfFile(concepts) {
  const map = new Map();
  for (const c of concepts) map.set(c.file, titleOf(c));
  return map;
}
