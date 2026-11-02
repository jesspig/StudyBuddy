import fs from 'node:fs';
import path from 'node:path';
import { buildDomain } from '../../lib/domain.ts';
import { COMMON_ARGS, defineCliCommand, booleanArg, stringArg } from '../../lib/command.ts';
import { nowInfo } from '../../lib/util.ts';
import { appendJsonl, readJsonl } from '../../lib/store.ts';
import { loadConcepts, bundleRoot } from '../../lib/kb-bundle.ts';
import { memoryDir, MEMORY_DIR, NOTES_DIR } from '../../lib/paths.ts';

export const DESCRIPTION = '来源登记：记录笔记引用的出处';

export const USAGE: Record<string, string> = {
  add: '--id <标识> --title "..." [--author "..."] [--year YYYY] [--resource <URL>] [--tier A-F] [--note "..."]',
  list: '[--summary]  列出已登记来源与核实状态',
};

export const HELP: Record<string, string> = {
  add: `add — 登记一条来源到来源库（${MEMORY_DIR}/sources.jsonl）。

参数：
  --id        必填，稳定标识（小写连字符），供正文脚注引用
  --title     必填，来源标题
  --author    作者或机构
  --year      年份
  --resource  URL 或文件路径
  --tier      可信度分级 A–F（A 系统综述 > B 原始研究 > C 预印本 > D 机构/教材 > E 实践者 > F 二次转述）
  --note      备注

为什么需要分级：
  预印本（C）未经同行评审，引用时必须标注；二次转述（F）必须回溯一手，不可单独引用。

只追加，不修改已有条目；重复 --id 会报错。`,
  list: `list — 列出来源库，并统计正文中的核实状态。

输出：
  sources           已登记来源（按 id 排序）
  byTier            各可信度分级计数
  unreviewedClaims  正文中标注了【未核实】/【推测】的位置
  unregisteredIds   正文脚注里出现、但来源库中没有的标识（可能漏登记）

扫描范围：${NOTES_DIR}/ 全部笔记。只读。`,
};

const addCommand = defineCliCommand({
  name: 'add',
  summary: '登记来源',
  usage: USAGE['add'] as string,
  help: HELP['add'] as string,
  args: {
    ...COMMON_ARGS,
    id: stringArg('稳定标识', true),
    title: stringArg('来源标题', true),
    author: stringArg('作者或机构'),
    year: stringArg('年份'),
    resource: stringArg('URL 或文件路径'),
    tier: stringArg('可信度分级 A-F'),
    note: stringArg('备注'),
  },
  run({ args, workspace }) {
    const id = args.id;
    const title = args.title;
    if (!id) throw new Error('missing --id');
    if (!title) throw new Error('missing --title');
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`invalid --id: ${id}`);
    const tier = typeof args.tier === 'string' ? args.tier.toUpperCase() : null;
    if (tier && !/^[A-F]$/.test(tier)) throw new Error(`invalid --tier: ${tier}`);

    const file = path.join(memoryDir(workspace), 'sources.jsonl');
    const existing = readJsonl<{ id: string }>(file);
    if (existing.some((entry) => entry.id === id)) throw new Error(`source already registered: ${id}`);

    const info = nowInfo();
    const entry = {
      id,
      title,
      author: typeof args.author === 'string' ? args.author : null,
      year: typeof args.year === 'string' ? args.year : null,
      resource: typeof args.resource === 'string' ? args.resource : null,
      tier,
      note: typeof args.note === 'string' ? args.note : null,
      accessedAt: info.utc,
    };
    appendJsonl(file, entry);
    return { ...entry, registered: true };
  },
});

const listCommand = defineCliCommand({
  name: 'list',
  summary: '列出来源',
  usage: USAGE['list'] as string,
  help: HELP['list'] as string,
  args: { ...COMMON_ARGS, summary: booleanArg('只输出计数') },
  run({ args, workspace }) {
    const file = path.join(memoryDir(workspace), 'sources.jsonl');
    const sources = readJsonl<{ id: string; tier: string | null }>(file)
      .sort((a, b) => a.id.localeCompare(b.id));

    const byTier: Record<string, number> = {};
    for (const source of sources) {
      const key = source.tier ?? 'UNRATED';
      byTier[key] = (byTier[key] ?? 0) + 1;
    }

    const known = new Set(sources.map((source) => source.id));
    const unreviewedClaims: unknown[] = [];
    const unregisteredIds: unknown[] = [];

    const scanText = (relFile: string, text: string): void => {
      const lines = text.split(/\r?\n/);
      lines.forEach((line, index) => {
        if (/【未核实】|【推测】/.test(line)) {
          unreviewedClaims.push({ file: relFile, line: index + 1, text: line.trim().slice(0, 80) });
        }
        const footnote = /\[\^([a-z0-9-]+)\]/g;
        let match: RegExpExecArray | null;
        while ((match = footnote.exec(line)) !== null) {
          if (!known.has(match[1] as string)) unregisteredIds.push({ file: relFile, id: match[1] });
        }
      });
    };

    for (const note of loadConcepts(bundleRoot(workspace, NOTES_DIR))) {
      scanText(note.relFromRoot, note.body);
    }

    const researchRoot = path.join(workspace, 'research');
    if (fs.existsSync(researchRoot)) {
      const stack = [researchRoot];
      while (stack.length) {
        const dir = stack.pop() as string;
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            stack.push(full);
            continue;
          }
          if (!entry.name.endsWith('.md')) continue;
          scanText(
            path.relative(workspace, full).split(path.sep).join('/'),
            fs.readFileSync(full, 'utf8'),
          );
        }
      }
    }

    const counts = {
      sources: sources.length,
      unreviewedClaims: unreviewedClaims.length,
      unregisteredIds: unregisteredIds.length,
    };

    if (args.summary === true) return { counts, byTier };

    return { sources, byTier, counts, unreviewedClaims, unregisteredIds };
  },
});

export default buildDomain({
  name: 'source',
  description: DESCRIPTION,
  commands: { add: addCommand, list: listCommand },
  usage: USAGE,
});
