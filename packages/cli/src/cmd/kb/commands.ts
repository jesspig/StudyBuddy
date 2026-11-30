import fs from 'node:fs';
import path from 'node:path';
import { COMMON_ARGS, defineCliCommand, positional, stringArg } from '../../lib/command.ts';
import { assertSlug } from '../../lib/util.ts';
import { readJsonl, readState, readText, writeText } from '../../lib/store.ts';
import { parseFrontmatter, serializeFrontmatter } from '../../lib/frontmatter.ts';
import { assertNoteContract, type NoteFields } from '../../lib/note-contract.ts';
import { bundleRoot, isStructural, loadConcepts, relLink, titleOf, indexOfTitle, indexOfFile } from '../../lib/kb-bundle.ts';
import { regenerateIndexes } from '../../lib/kb-index.ts';
import { topicsRoot } from '../../lib/paths.ts';
import { notesDir } from '../../lib/paths.ts';
import type { TopicState } from '../../schema/state.ts';

/** kb 域的通用参数：指定笔记包（默认 notes/）。 */
export const BUNDLE_ARG = stringArg('笔记包目录名，默认 notes');

export const USAGE: Record<string, string> = {
  new: '<主题>/<标题> --type <type> [--description "..."] [--tags a,b] [--concept c-x]',
  fix: '<文件> [--bundle notes]  规范化单篇笔记的 frontmatter',
  check: '[--bundle notes] [--slug <主题>]  跨存储完整性体检（只读）',
  reindex: '[--bundle notes]  由 frontmatter 重建全部 index.md',
  links: '--format markdown|wikilink [--bundle notes]  链接格式互转',
  scan: '[--bundle notes] [--slug <主题>] [--type <type>]  只读元数据概览',
  lint: '[--bundle notes]  KF 一致性 + 工具中立校验',
};

export const HELP: Record<string, string> = {
  new: `new — 新建一篇笔记（只写信封 + 空正文，正文随后由模型补）。

参数：
  <主题>/<标题>   主题目录 + 文件名（文件名即标题，中文可）。主题目录必须已存在。
  --type          必填，概念类型，例如 Concept Note / Learning Mission
  --description   一句话摘要，供索引与概览使用
  --tags          逗号分隔标签，默认取主题名
  --concept       关联的学习系统概念 id（单值，v2 字段）
  --knows         逗号分隔的旧式概念 id，取第一个兼容写入 concept

注意：
  - 目标已存在时报错，不覆盖。
  - frontmatter 由脚本维护，模型只写正文。
  - 新建后自动重建 index.md。
  - v2 frontmatter 只写单值 concept，不写 topic / knows / learning。`,
  fix: `fix — 规范化一篇笔记的 frontmatter（模型写完正文后调用）。

规则：
  1. 缺少 type 时报错（type 是唯一必填字段，不可自动补）
  2. 缺少 title 时用文件名补上
  3. 字段按固定顺序重排，其余字段保留在末尾
  4. 正文原样不动

结构文件（index.md / log.md / mission.md）直接返回 changed:false。`,
  check: `check — 跨存储引用完整性体检。

issues（真正的问题，参与 ok 判定）：
  danglingKnows     笔记的 concept（或兼容回退的 knows[0]）引用了不存在的概念 id
  brokenLinks       正文里指向不存在笔记的链接
  wikilinks         正文里的 [[双链]]（违反工具中立约束）
  filenameMismatch  文件名与 title 不一致（结构文件除外）

info（信息性，不算错）：
  orphanNotes          笔记没有 concept（含 knows 为空的 v1 笔记）
  conceptsWithoutNotes state.json 中有概念但没有任何笔记挂上去
  compatFallbacks      通过 knows[0] 兼容回退读取概念的笔记（v1 遗留，不算错）

只读，不修改。`,
  reindex: `reindex — 由 frontmatter 元数据重新生成全部 index.md。

index.md 是派生文件，模型禁止手改；任何增删改后都应重新生成。
本指令幂等：重复执行结果一致。`,
  links: `links — 链接格式互转。

参数：
  --format markdown|wikilink   必填

markdown 模式下无法解析的双链会退化为纯文本并记入 unresolved，
不留坏链接——坏链接比没有链接更难发现。`,
  scan: `scan — 只读元数据概览。

参数：
  --slug <主题>   只看指定主题目录
  --type <type>   只看指定类型

不读正文，只解析 frontmatter。`,
  lint: `lint — KF 一致性 + 工具中立校验。

规则：
  KF-1  frontmatter 缺少 type
  KB-1  正文为空
  KB-2  断链
  KB-3  出现 [[双链]]，违反工具中立约束
  KB-4  文件名与标题不一致（应为 <title>.md）`,
};

export const newCommand = defineCliCommand({
  name: 'new',
  summary: '新建笔记',
  usage: USAGE['new'] as string,
  help: HELP['new'] as string,
  args: {
    ...COMMON_ARGS,
    spec: positional('<主题>/<标题>'),
    type: stringArg('概念类型', true),
    description: stringArg('一句话摘要'),
    tags: stringArg('逗号分隔标签'),
    concept: stringArg('关联概念 id（单值）'),
    knows: stringArg('逗号分隔概念 id（v1 兼容，取第一个）'),
    bundle: stringArg('笔记包目录名，默认 notes'),
  },
  run({ args, workspace }) {
    const type = args.type;
    if (!type) throw new Error('missing --type');
    const target = args.spec;
    if (typeof target !== 'string' || !target.includes('/')) {
      throw new Error('expected <topic>/<title>');
    }
    const [topic, ...rest] = target.split('/');
    const title = rest.join('/');
    assertSlug(topic, 'topic');
    if (!title.trim()) throw new Error('missing title');

    const dir = path.join(notesDir(workspace), topic as string);
    if (!fs.existsSync(dir)) throw new Error(`topic directory not found: ${topic}`);
    const file = path.join(dir, `${title}.md`);
    if (fs.existsSync(file)) throw new Error(`note already exists: ${path.relative(workspace, file)}`);

    const declaredConcept = typeof args.concept === 'string' ? args.concept.trim() : '';
    const legacyConcept = typeof args.knows === 'string'
      ? args.knows.split(',').map((s) => s.trim()).filter(Boolean)[0] ?? ''
      : '';
    const concept = declaredConcept || legacyConcept;

    const data: Record<string, unknown> = {
      type,
      title,
      description: typeof args.description === 'string' ? args.description : null,
      ...(concept ? { concept } : {}),
      status: 'stable',
      tags: typeof args.tags === 'string'
        ? args.tags.split(',').map((s) => s.trim()).filter(Boolean)
        : [topic],
    };

    writeText(file, serializeFrontmatter(data) + `# ${title}\n`);
    const root = bundleRoot(workspace, args.bundle);
    const reindexed = regenerateIndexes(root).written.length;
    return { file: path.relative(workspace, file).split(path.sep).join('/'), created: true, reindexed };
  },
});

const ORDER = [
  'type', 'title', 'description', 'concept', 'status', 'sources', 'tags', 'aliases',
  'generated', 'verified', 'stale_after',
];

export const fixCommand = defineCliCommand({
  name: 'fix',
  summary: '规范化 frontmatter',
  usage: USAGE['fix'] as string,
  help: HELP['fix'] as string,
  args: { ...COMMON_ARGS, target: positional('<文件>'), bundle: BUNDLE_ARG },
  run({ args, workspace }) {
    const target = args.target;
    if (typeof target !== 'string') throw new Error('missing <file>');
    const file = path.resolve(workspace, target);
    if (!file.startsWith(path.resolve(workspace))) throw new Error('file is outside workspace');

    const name = path.basename(file);
    const rel = path.relative(workspace, file).split(path.sep).join('/');
    if (isStructural(name) || name === 'index.md' || name === 'log.md') {
      return { file: rel, changed: false, reason: 'structural' };
    }

    const text = readText(file);
    const { data, body } = parseFrontmatter(text, rel);

    if (!data['type']) throw new Error(`missing required field "type" in ${rel}`);
    if (!data['title']) data['title'] = path.basename(file, '.md');

    const ordered: Record<string, unknown> = {};
    for (const key of ORDER) if (data[key] !== undefined) ordered[key] = data[key];
    for (const [key, value] of Object.entries(data)) if (!(key in ordered)) ordered[key] = value;

    const next = serializeFrontmatter(ordered) + body;
    const changed = next !== text;
    if (changed) writeText(file, next);

    return { file: rel, changed, before: Object.keys(data), after: Object.keys(ordered) };
  },
});

export const checkCommand = defineCliCommand({
  name: 'check',
  summary: '完整性体检',
  usage: USAGE['check'] as string,
  help: HELP['check'] as string,
  args: { ...COMMON_ARGS, bundle: BUNDLE_ARG, slug: stringArg('只检查指定主题') },
  run({ args, workspace }) {
    const root = bundleRoot(workspace, args.bundle);
    const slugFilter = typeof args.slug === 'string' ? args.slug : null;
    const concepts = loadConcepts(root).filter(
      (note) => !slugFilter || note.relFromRoot.startsWith(`${slugFilter}/`),
    );
    const known = new Set(concepts.map((note) => path.resolve(note.file)));

    const danglingKnows: unknown[] = [];
    const orphanNotes: unknown[] = [];
    const compatFallbacks: unknown[] = [];
    const fieldsByFile = new Map<string, NoteFields>();
    const brokenLinks: unknown[] = [];
    const wikilinks: unknown[] = [];
    const filenameMismatch: unknown[] = [];

    for (const note of concepts) {
      const fields = assertNoteContract(note.data, note.relFromRoot);
      fieldsByFile.set(note.file, fields);
      if (fields.compatFallback) {
        compatFallbacks.push({ file: note.relFromRoot, concept: fields.concept });
      }
      if (!fields.concept && !isStructural(note.name)) orphanNotes.push({ file: note.relFromRoot });

      if (fields.concept) {
        let state: TopicState | null = null;
        try {
          state = readState<TopicState>(workspace, fields.topic);
        } catch {
          state = null;
        }
        if (state && !state.concepts[fields.concept]) {
          danglingKnows.push({ file: note.relFromRoot, concept: fields.concept, topic: fields.topic });
        }
      }

      const linkRe = /\[[^\]]*\]\(([^)]+\.md)\)/g;
      let match: RegExpExecArray | null;
      while ((match = linkRe.exec(note.body)) !== null) {
        if (!known.has(path.resolve(note.dir, decodeURI(match[1] as string)))) {
          brokenLinks.push({ file: note.relFromRoot, target: match[1] });
        }
      }
      if (/\[\[[^\]]+\]\]/.test(note.body)) wikilinks.push({ file: note.relFromRoot });

      const title = note.data['title'];
      if (!isStructural(note.name) && typeof title === 'string' && note.name !== `${title}.md`) {
        filenameMismatch.push({ file: note.relFromRoot, expected: `${title}.md` });
      }
    }

    const conceptsWithoutNotes: unknown[] = [];
    const root1 = topicsRoot(workspace);
    const slugs = fs.existsSync(root1) ? fs.readdirSync(root1) : [];
    for (const slug of slugs) {
      if (slugFilter && slug !== slugFilter) continue;
      let state: TopicState;
      try {
        state = readState<TopicState>(workspace, slug);
      } catch {
        continue;
      }
      const withNotes = new Set<string>();
      for (const note of concepts) {
        const fields = fieldsByFile.get(note.file);
        if (!fields || fields.topic !== slug || !fields.concept) continue;
        withNotes.add(fields.concept);
      }
      for (const concept of Object.values(state.concepts)) {
        if (!withNotes.has(concept.id)) {
          conceptsWithoutNotes.push({ topic: slug, concept: concept.id, name: concept.name });
        }
      }
    }

    const issues = { danglingKnows, brokenLinks, wikilinks, filenameMismatch };
    const info = { orphanNotes, conceptsWithoutNotes, compatFallbacks };
    const counts = Object.fromEntries(
      [...Object.entries(issues), ...Object.entries(info)].map(([key, list]) => [key, list.length]),
    );

    return {
      bundle: path.relative(workspace, root).split(path.sep).join('/'),
      checked: concepts.length,
      counts,
      issues,
      info,
      ok: Object.values(issues).every((list) => list.length === 0),
    };
  },
});

export const reindexCommand = defineCliCommand({
  name: 'reindex',
  summary: '重建索引',
  usage: USAGE['reindex'] as string,
  help: HELP['reindex'] as string,
  args: { ...COMMON_ARGS, bundle: BUNDLE_ARG },
  run({ args, workspace }) {
    const root = bundleRoot(workspace, args.bundle);
    const { concepts, written } = regenerateIndexes(root);
    return {
      bundle: path.relative(workspace, root).split(path.sep).join('/'),
      concepts,
      written: written.map((file) => path.relative(workspace, file).split(path.sep).join('/')),
    };
  },
});

export const linksCommand = defineCliCommand({
  name: 'links',
  summary: '链接格式互转',
  usage: USAGE['links'] as string,
  help: HELP['links'] as string,
  args: {
    ...COMMON_ARGS,
    format: stringArg('markdown 或 wikilink', true),
    bundle: BUNDLE_ARG,
  },
  run({ args, workspace }) {
    const root = bundleRoot(workspace, args.bundle);
    const format = args.format;
    if (format !== 'markdown' && format !== 'wikilink') {
      throw new Error(`invalid --format: ${String(format)}，合法取值：markdown | wikilink`);
    }

    const concepts = loadConcepts(root);
    const byTitle = indexOfTitle(concepts);
    const byFile = indexOfFile(concepts);

    const changed: string[] = [];
    const unresolved: unknown[] = [];
    for (const note of concepts) {
      const { data, body } = parseFrontmatter(readText(note.file), note.relFromRoot);
      let next = body;

      if (format === 'markdown') {
        next = body.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_whole, target: string, label?: string) => {
          const text = (label || target).trim();
          const file = byTitle.get(target.trim());
          if (!file) {
            unresolved.push({ file: note.relFromRoot, target: target.trim() });
            return text;
          }
          return `[${text}](${relLink(note.dir, file)})`;
        });
      } else {
        next = body.replace(/\[([^\]]+)\]\(([^)]+\.md)\)/g, (whole, _label: string, target: string) => {
          const abs = path.resolve(note.dir, decodeURI(target));
          const title = byFile.get(abs);
          if (!title) return whole;
          return `[[${title}]]`;
        });
      }

      if (next === body) continue;
      writeText(note.file, serializeFrontmatter(data) + next.replace(/^\n+/, ''));
      changed.push(note.relFromRoot);
    }

    return { bundle: path.relative(workspace, root).split(path.sep).join('/'), format, changed, unresolved };
  },
});

export const scanCommand = defineCliCommand({
  name: 'scan',
  summary: '元数据概览',
  usage: USAGE['scan'] as string,
  help: HELP['scan'] as string,
  args: {
    ...COMMON_ARGS,
    bundle: BUNDLE_ARG,
    slug: stringArg('只扫描指定主题'),
    type: stringArg('只扫描指定类型'),
  },
  run({ args, workspace }) {
    const root = bundleRoot(workspace, args.bundle);
    const slugFilter = typeof args.slug === 'string' ? args.slug : null;
    const typeFilter = typeof args.type === 'string' ? args.type : null;

    const items = loadConcepts(root)
      .filter((note) => !slugFilter || note.relFromRoot.startsWith(`${slugFilter}/`))
      .filter((note) => !typeFilter || note.data['type'] === typeFilter)
      .map((note) => ({
        path: note.relFromRoot,
        type: note.data['type'] ?? null,
        title: titleOf(note),
        description: note.data['description'] ?? null,
        status: note.data['status'] ?? 'stable',
        learning: note.data['learning'] && Object.keys(note.data['learning'] as object).length
          ? note.data['learning']
          : null,
      }))
      .sort((a, b) => String(a.path).localeCompare(String(b.path)));

    return { bundle: path.relative(workspace, root).split(path.sep).join('/'), count: items.length, items };
  },
});

export const lintCommand = defineCliCommand({
  name: 'lint',
  summary: 'KF 一致性校验',
  usage: USAGE['lint'] as string,
  help: HELP['lint'] as string,
  args: { ...COMMON_ARGS, bundle: BUNDLE_ARG },
  run({ args, workspace }) {
    const root = bundleRoot(workspace, args.bundle);
    const concepts = loadConcepts(root);
    const known = new Set(concepts.map((note) => path.resolve(note.file)));
    const issues: unknown[] = [];

    for (const note of concepts) {
      if (!note.data['type']) issues.push({ file: note.relFromRoot, rule: 'KF-1', detail: 'frontmatter 缺少 type' });
      if (!note.body.trim()) issues.push({ file: note.relFromRoot, rule: 'KB-1', detail: '正文为空' });

      const linkRe = /\[[^\]]*\]\(([^)]+\.md)\)/g;
      let match: RegExpExecArray | null;
      while ((match = linkRe.exec(note.body)) !== null) {
        const target = path.resolve(note.dir, decodeURI(match[1] as string));
        if (!known.has(target)) issues.push({ file: note.relFromRoot, rule: 'KB-2', detail: `断链: ${match[1]}` });
      }

      if (/\[\[[^\]]+\]\]/.test(note.body)) {
        issues.push({ file: note.relFromRoot, rule: 'KB-3', detail: '存在 [[双链]]，违反工具中立约束' });
      }

      if (!isStructural(note.name)) {
        const expected = `${titleOf(note)}.md`;
        if (note.name !== expected) {
          issues.push({ file: note.relFromRoot, rule: 'KB-4', detail: `文件名与标题不一致（应为 ${expected}）` });
        }
      }
    }

    return {
      bundle: path.relative(workspace, root).split(path.sep).join('/'),
      checked: concepts.length,
      issues,
      ok: issues.length === 0,
    };
  },
});
