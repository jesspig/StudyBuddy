import fs from 'node:fs';
import path from 'node:path';
import { readJsonl, readState } from '../../lib/store.mjs';
import { bundleRoot, isStructural, loadConcepts } from '../../lib/kb-bundle.mjs';

export const USAGE = '[--bundle notes] [--slug <主题>]    跨存储完整性体检（只读）';

export const HELP = `check — 跨存储引用完整性体检。

用法：
  node .agents/scripts/main.mjs kb check [--slug <主题>]

检查项（全部只读）。issues 参与 ok 判定，info 仅供参考：

issues（真正的问题）：
  danglingKnows     笔记的 knows 引用了不存在的概念 id
  brokenLinks       正文里指向不存在笔记的链接
  wikilinks         正文里的 [[双链]]（违反工具中立约束）
  filenameMismatch  文件名与 title 不一致（结构文件除外）

info（信息性，不算错）：
  orphanNotes        笔记的 knows 为空（未挂到任何知识点）
  conceptsWithoutNotes  state.json 中有概念但没有任何笔记挂上去

输出：{ checked, counts, issues, info, ok }
注意：只报告，不修改。修复由 kb reindex / kb sync / kb rm 等命令完成。`;

function topicOfNote(data) {
  return typeof data.topic === 'string' ? data.topic : null;
}

export function run(positionals, flags, workspace) {
  const root = bundleRoot(workspace, flags);
  const slugFilter = typeof flags.slug === 'string' ? flags.slug : null;
  const concepts = loadConcepts(root).filter((c) => !slugFilter || c.relFromRoot.startsWith(`${slugFilter}/`));
  const known = new Set(concepts.map((c) => path.resolve(c.file)));

  const danglingKnows = [];
  const orphanNotes = [];
  const brokenLinks = [];
  const wikilinks = [];
  const filenameMismatch = [];

  const linkRe = /\[[^\]]*\]\(([^)]+\.md)\)/g;
  for (const concept of concepts) {
    const knows = Array.isArray(concept.data.knows) ? concept.data.knows : [];
    if (knows.length === 0 && !isStructural(concept.name)) orphanNotes.push({ file: concept.relFromRoot });

    const topic = topicOfNote(concept.data);
    if (topic && knows.length) {
      let state = null;
      try { state = readState(workspace, topic); } catch { state = null; }
      if (state) {
        for (const id of knows) {
          if (!state.concepts[id]) danglingKnows.push({ file: concept.relFromRoot, concept: id, topic });
        }
      }
    }

    let m;
    while ((m = linkRe.exec(concept.body)) !== null) {
      if (!known.has(path.resolve(concept.dir, decodeURI(m[1])))) {
        brokenLinks.push({ file: concept.relFromRoot, target: m[1] });
      }
    }
    if (/\[\[[^\]]+\]\]/.test(concept.body)) wikilinks.push({ file: concept.relFromRoot });

    if (!isStructural(concept.name) && concept.data.title && concept.name !== `${concept.data.title}.md`) {
      filenameMismatch.push({ file: concept.relFromRoot, expected: `${concept.data.title}.md` });
    }
  }

  const referenced = new Set();
  for (const concept of concepts) {
    for (const review of readJsonl(path.join(workspace, '.memory', 'topics', topicOfNote(concept.data) || '', 'reviews.jsonl'))) {
      if (review.card) referenced.add(review.card);
    }
  }

  const conceptsWithoutNotes = [];
  const topicsRoot = path.join(workspace, '.memory', 'topics');
  const slugs = fs.existsSync(topicsRoot) ? fs.readdirSync(topicsRoot) : [];
  for (const slug of slugs) {
    if (slugFilter && slug !== slugFilter) continue;
    let state = null;
    try { state = readState(workspace, slug); } catch { continue; }
    const withNotes = new Set();
    for (const concept of concepts) {
      if (topicOfNote(concept.data) !== slug) continue;
      for (const id of (Array.isArray(concept.data.knows) ? concept.data.knows : [])) withNotes.add(id);
    }
    for (const concept of Object.values(state.concepts)) {
      if (!withNotes.has(concept.id)) conceptsWithoutNotes.push({ topic: slug, concept: concept.id, name: concept.name });
    }
  }

  const issues = { danglingKnows, brokenLinks, wikilinks, filenameMismatch };
  const info = { orphanNotes, conceptsWithoutNotes };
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
}
