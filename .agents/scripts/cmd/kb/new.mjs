import fs from 'node:fs';
import path from 'node:path';
import { notesDir, writeText } from '../../lib/store.mjs';
import { serializeFrontmatter } from '../../lib/frontmatter.mjs';
import { assertSlug, flagString } from '../../lib/util.mjs';
import { bundleRoot } from '../../lib/kb-bundle.mjs';
import { regenerateIndexes } from '../../lib/kb-index.mjs';

export const USAGE = '<主题>/<标题> --type <type> [--description "..."] [--tags a,b] [--knows c-x]    新建一篇笔记';

export const HELP = `new — 新建一篇笔记（只写信封 + 空正文，正文随后由模型补）。

用法：
  node .agents/scripts/main.mjs kb new <主题>/<标题> --type <type> [选项]

参数：
  <主题>/<标题>   主题目录 + 文件名（文件名即标题，中文可）。主题必须已存在。
  --type          必填。概念类型，例如 Concept Note / Learning Mission。
  --description   一句话摘要，供索引与概览使用。
  --tags          逗号分隔的标签，默认取主题名。
  --knows         逗号分隔的关联概念 id（学习系统中的概念，如 c-parity）。

行为：
  生成 notes/<主题>/<标题>.md，写入 frontmatter（type/title/description/tags/topic/knows/status）与空正文。

注意：
  - 目标已存在时报错，不覆盖。
  - 正文由模型用内置工具补写；frontmatter 由脚本维护，模型禁改。
  - 新建后运行 kb reindex 更新索引。`;

export function run(positionals, flags, workspace) {
  const spec = flagString(flags, 'type');
  const target = positionals[0];
  if (typeof target !== 'string' || !target.includes('/')) {
    throw new Error('expected <topic>/<title>');
  }
  const [topic, ...rest] = target.split('/');
  const title = rest.join('/');
  assertSlug(topic, 'topic');
  if (!title.trim()) throw new Error('missing title');

  const dir = path.join(notesDir(workspace), topic);
  if (!fs.existsSync(dir)) throw new Error(`topic directory not found: ${topic}`);
  const file = path.join(dir, `${title}.md`);
  if (fs.existsSync(file)) throw new Error(`note already exists: ${path.relative(workspace, file)}`);

  const data = {
    type: spec,
    title,
    description: typeof flags.description === 'string' ? flags.description : null,
    tags: typeof flags.tags === 'string' ? flags.tags.split(',').map((s) => s.trim()).filter(Boolean) : [topic],
    topic,
    knows: typeof flags.knows === 'string' ? flags.knows.split(',').map((s) => s.trim()).filter(Boolean) : [],
    status: 'stable',
  };

  writeText(file, serializeFrontmatter(data) + `# ${title}\n`);
  const root = bundleRoot(workspace, flags);
  const reindexed = regenerateIndexes(root).written.length;
  return { file: path.relative(workspace, file).split(path.sep).join('/'), created: true, reindexed };
}
