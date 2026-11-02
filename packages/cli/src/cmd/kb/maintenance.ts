import fs from 'node:fs';
import path from 'node:path';
import { COMMON_ARGS, booleanArg, defineCliCommand, positional } from '../../lib/command.ts';
import { bundleRoot, isStructural, loadConcepts, relLink, titleOf } from '../../lib/kb-bundle.ts';
import { regenerateIndexes } from '../../lib/kb-index.ts';
import { atomicWrite, readText } from '../../lib/store.ts';
import { BUNDLE_ARG } from './commands.ts';

/**
 * 维护性操作：改名、移动、删除。
 *
 * 三者的共同点不是「危险」，而是「一旦执行就必须同步修复链接」：
 * 只搬文件不改引用，笔记库会立刻出现一批静默断链，而且要等到下次 lint 才被发现。
 * 所以每个操作都在同一次调用里完成「改文件 + 改引用 + 重建索引」。
 */

export const USAGE: Record<string, string> = {
  rename: '[--bundle notes] [--dry-run]  文件名对齐 frontmatter 的 title 并修复链接',
  move: '<旧路径> <新路径> [--bundle notes]  移动笔记并修复所有链接',
  rm: '<文件> --yes [--bundle notes]  删除笔记并级联修复引用',
};

export const HELP: Record<string, string> = {
  rename: `rename — 让文件名与 frontmatter 的 title 一致（中文文件名）。

参数：
  --dry-run   只输出计划，不落盘

规则：
  - 结构文件（mission.md 等）与 index.md/log.md 跳过
  - 标题冲突或目标已存在时报错并终止，不做部分改名
  - 改名后修复全部指向旧文件的链接，并重建索引`,
  move: `move — 移动一篇笔记到新位置，并修复指向它的全部链接。

规则：
  1. 源文件必须存在，目标不得已存在
  2. 移动后扫描整个 bundle，把指向旧路径的链接改写为新路径
  3. 自动重建索引`,
  rm: `rm — 删除一篇笔记，并级联修复所有指向它的引用。

行为（级联）：
  1. 必须带 --yes，否则拒绝执行（删除不可撤回）
  2. 找出所有指向该文件的链接，改写为纯文本，避免留下断链
  3. 删除该文件并重建索引

注意：破坏性操作。执行前应先向用户确认。`,
};

const LINK_FIX = /(\[[^\]]*\]\()([^)]+\.md)(\))/g;

export const renameCommand = defineCliCommand({
  name: 'rename',
  summary: '文件名对齐标题',
  usage: USAGE['rename'] as string,
  help: HELP['rename'] as string,
  args: { ...COMMON_ARGS, bundle: BUNDLE_ARG, 'dry-run': booleanArg('只输出计划') },
  run({ args, workspace }) {
    const root = bundleRoot(workspace, args.bundle);
    const dryRun = args['dry-run'] === true;

    const concepts = loadConcepts(root);
    const plan: Array<{ from: string; to: string; rel: string }> = [];
    const seen = new Map<string, string>();

    for (const note of concepts) {
      if (isStructural(note.name)) continue;
      const target = path.join(note.dir, `${titleOf(note)}.md`);
      if (seen.has(target)) throw new Error(`title collision: ${titleOf(note)}`);
      seen.set(target, note.file);
      if (target === note.file) continue;
      if (fs.existsSync(target)) throw new Error(`target already exists: ${path.relative(workspace, target)}`);
      plan.push({ from: note.file, to: target, rel: note.relFromRoot });
    }

    if (dryRun) {
      return {
        bundle: path.relative(workspace, root).split(path.sep).join('/'),
        dryRun: true,
        planned: plan.map((item) => ({
          from: item.rel,
          to: path.relative(workspace, item.to).split(path.sep).join('/'),
        })),
      };
    }

    const renameMap = new Map<string, string>();
    for (const item of plan) {
      fs.renameSync(item.from, item.to);
      renameMap.set(path.resolve(item.from), path.resolve(item.to));
    }

    const relinked: string[] = [];
    for (const note of loadConcepts(root)) {
      const before = readText(note.file);
      const after = before.replace(LINK_FIX, (whole, open: string, target: string, close: string) => {
        const abs = path.resolve(note.dir, decodeURI(target));
        const mapped = renameMap.get(abs);
        if (!mapped) return whole;
        return `${open}${relLink(note.dir, mapped)}${close}`;
      });
      if (after === before) continue;
      atomicWrite(note.file, after);
      relinked.push(note.relFromRoot);
    }

    const reindexed = regenerateIndexes(root).written.length;
    return {
      bundle: path.relative(workspace, root).split(path.sep).join('/'),
      renamed: plan.map((item) => ({
        from: item.rel,
        to: path.relative(workspace, item.to).split(path.sep).join('/'),
      })),
      relinked,
      reindexed,
    };
  },
});

export const moveCommand = defineCliCommand({
  name: 'move',
  summary: '移动笔记',
  usage: USAGE['move'] as string,
  help: HELP['move'] as string,
  args: { ...COMMON_ARGS, from: positional('<旧路径>'), to: positional('<新路径>'), bundle: BUNDLE_ARG },
  run({ args, workspace }) {
    const fromArg = args.from;
    const toArg = args.to;
    if (!fromArg || !toArg) throw new Error('expected <from> <to>');
    const from = path.resolve(workspace, fromArg);
    const to = path.resolve(workspace, toArg);
    if (!fs.existsSync(from)) throw new Error(`source not found: ${fromArg}`);
    if (fs.existsSync(to)) throw new Error(`target already exists: ${toArg}`);

    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);

    const root = bundleRoot(workspace, args.bundle);
    const relinked: string[] = [];
    for (const note of loadConcepts(root)) {
      const before = readText(note.file);
      const after = before.replace(LINK_FIX, (whole, open: string, target: string, close: string) => {
        const abs = path.resolve(note.dir, decodeURI(target));
        if (path.resolve(abs) !== path.resolve(from)) return whole;
        return `${open}${relLink(note.dir, to)}${close}`;
      });
      if (after === before) continue;
      atomicWrite(note.file, after);
      relinked.push(note.relFromRoot);
    }

    const reindexed = regenerateIndexes(root).written.length;
    return {
      bundle: path.relative(workspace, root).split(path.sep).join('/'),
      from: path.relative(workspace, from).split(path.sep).join('/'),
      to: path.relative(workspace, to).split(path.sep).join('/'),
      relinked,
      reindexed,
    };
  },
});

export const rmCommand = defineCliCommand({
  name: 'rm',
  summary: '删除笔记',
  usage: USAGE['rm'] as string,
  help: HELP['rm'] as string,
  args: { ...COMMON_ARGS, target: positional('<文件>'), yes: booleanArg('确认删除'), bundle: BUNDLE_ARG },
  run({ args, workspace }) {
    if (args.yes !== true) throw new Error('refusing to delete without --yes');
    const target = args.target;
    if (typeof target !== 'string') throw new Error('missing <file>');
    const file = path.resolve(workspace, target);
    if (!fs.existsSync(file)) throw new Error(`not found: ${target}`);

    const root = bundleRoot(workspace, args.bundle);
    const linkRe = /\[([^\]]*)\]\(([^)]+\.md)\)/g;
    const freedLinks: unknown[] = [];

    for (const note of loadConcepts(root)) {
      if (path.resolve(note.file) === path.resolve(file)) continue;
      let count = 0;
      const next = note.body.replace(linkRe, (whole, label: string, linkTarget: string) => {
        if (path.resolve(note.dir, decodeURI(linkTarget)) !== path.resolve(file)) return whole;
        count += 1;
        return label || path.basename(linkTarget, '.md');
      });
      if (count === 0) continue;
      // 只替换正文片段，frontmatter 逐字保留——整体重写会把字段顺序和未识别字段搞乱。
      atomicWrite(note.file, readText(note.file).replace(note.body, next));
      freedLinks.push({ file: note.relFromRoot, count });
    }

    fs.rmSync(file);
    const reindexed = regenerateIndexes(root).written.length;

    return {
      bundle: path.relative(workspace, root).split(path.sep).join('/'),
      removed: path.relative(workspace, file).split(path.sep).join('/'),
      freedLinks,
      reindexed,
    };
  },
});
