import path from 'node:path';
import { bundleRoot, loadConcepts, titleOf } from '../../lib/kb-bundle.mjs';

export const USAGE = '[--bundle notes] [--slug <主题>] [--type <type>]   只读元数据，输出概览';

export function run(positionals, flags, workspace) {
  const root = bundleRoot(workspace, flags);
  const slugFilter = typeof flags.slug === 'string' ? flags.slug : null;
  const typeFilter = typeof flags.type === 'string' ? flags.type : null;

  const items = loadConcepts(root)
    .filter((c) => !slugFilter || c.relFromRoot.startsWith(`${slugFilter}/`))
    .filter((c) => !typeFilter || c.data.type === typeFilter)
    .map((c) => ({
      path: c.relFromRoot,
      type: c.data.type || null,
      title: titleOf(c),
      description: c.data.description || null,
      status: c.data.status || 'stable',
      learning: c.data.learning && Object.keys(c.data.learning).length ? c.data.learning : null,
    }))
    .sort((a, b) => a.path.localeCompare(b.path));

  return { bundle: path.relative(workspace, root).split(path.sep).join('/'), count: items.length, items };
}
