import fs from 'node:fs';
import path from 'node:path';
import { memoryDir, notesDir, readJsonl } from '../../lib/store.mjs';
import { bundleRoot, loadConcepts } from '../../lib/kb-bundle.mjs';

export const USAGE = '[--summary]    列出已登记来源与核实状态';

export const HELP = `list — 列出来源库，并统计正文中的核实状态。

用法：
  node .agents/scripts/main.mjs source list

输出：
  sources           已登记来源（按 id 排序，含 tier 与访问时间）
  byTier            各可信度分级计数
  unreviewedClaims  笔记与研究正文中标注了【未核实】/【推测】的位置（需补证或明确标注）
  unregisteredIds   正文脚注/引用里出现、但来源库中没有的标识（可能是漏登记）

扫描范围：notes/ 知识库全部笔记 + research/ 全部研究项目文档。
注意：只读，不修改文件。`;

export function run(positionals, flags, workspace) {
  const file = path.join(memoryDir(workspace), 'sources.jsonl');
  const sources = readJsonl(file).sort((a, b) => a.id.localeCompare(b.id));

  const byTier = {};
  for (const s of sources) {
    const key = s.tier || 'UNRATED';
    byTier[key] = (byTier[key] || 0) + 1;
  }

  const known = new Set(sources.map((s) => s.id));
  const unreviewedClaims = [];
  const unregisteredIds = [];

  const scanText = (relFile, text) => {
    const lines = text.split(/\r?\n/);
    lines.forEach((line, idx) => {
      if (/【未核实】|【推测】/.test(line)) {
        unreviewedClaims.push({ file: relFile, line: idx + 1, text: line.trim().slice(0, 80) });
      }
      const footnote = /\[\^([a-z0-9-]+)\]/g;
      let m;
      while ((m = footnote.exec(line)) !== null) {
        if (!known.has(m[1])) unregisteredIds.push({ file: relFile, id: m[1] });
      }
    });
  };

  // 1. 扫描知识库（notes/）
  const root = bundleRoot(workspace, {});
  for (const c of loadConcepts(root)) {
    scanText(c.relFromRoot, c.body);
  }

  // 2. 扫描研究项目（research/<slug>/ 下全部 md：brief / sources / notes / synthesis / output）
  const researchRoot = path.join(workspace, 'research');
  if (fs.existsSync(researchRoot)) {
    const stack = [researchRoot];
    while (stack.length) {
      const dir = stack.pop();
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { stack.push(full); continue; }
        if (!entry.name.endsWith('.md')) continue;
        scanText(
          path.relative(workspace, full).split(path.sep).join('/'),
          fs.readFileSync(full, 'utf8'),
        );
      }
    }
  }

  return {
    sources,
    byTier,
    counts: { sources: sources.length, unreviewedClaims: unreviewedClaims.length, unregisteredIds: unregisteredIds.length },
    unreviewedClaims,
    unregisteredIds,
  };
}
