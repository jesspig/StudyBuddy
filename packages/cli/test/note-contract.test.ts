import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * v1 → v2 迁移后的字段契约回归（T-01）。
 *
 * 这里守的是迁移的「最后一公里」：migrate 本身改对了 frontmatter，但下游
 * 读取方如果还在问 topic/knows，就会让迁移后的知识库不可用。证明方式不是
 * 比对字段，而是迁移前后真跑 show / sync / check，再用新建笔记走完
 * new → fix → reindex → check → lint。
 */

const CLI = path.join(import.meta.dir, '../src/main.ts');

interface Result {
  code: number | null;
  stdout: string;
  stderr: string;
}

interface ShowResult {
  topic: string;
  concept: string;
  contract: {
    conceptSource: 'concept' | 'knows[0]' | null;
    topicSource: 'topic' | 'path';
    compatFallback: boolean;
  };
}

interface CheckResult {
  ok: boolean;
  counts: Record<string, number>;
  issues: Record<string, unknown[]>;
  info: Record<string, unknown[]>;
}

const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `study-buddy-contract-${prefix}-`));
  workspaces.push(dir);
  return dir;
}

afterEach(() => {
  while (workspaces.length > 0) {
    fs.rmSync(workspaces.pop() as string, { recursive: true, force: true });
  }
});

let runSeq = 0;

function run(ws: string, args: string[]): Result {
  const tag = `${process.pid}-${runSeq++}`;
  const outFile = path.join(os.tmpdir(), `study-buddy-out-${tag}.txt`);
  const errFile = path.join(os.tmpdir(), `study-buddy-err-${tag}.txt`);
  const outFd = fs.openSync(outFile, 'w');
  const errFd = fs.openSync(errFile, 'w');
  let code: number | null;
  try {
    const proc = Bun.spawnSync({
      cmd: [process.execPath, CLI, ...args, '--workspace', ws, '--json'],
      cwd: ws,
      stdout: outFd,
      stderr: errFd,
    });
    code = proc.exitCode;
  } finally {
    fs.closeSync(outFd);
    fs.closeSync(errFd);
  }
  const stdout = fs.readFileSync(outFile, 'utf8');
  const stderr = fs.readFileSync(errFile, 'utf8');
  fs.rmSync(outFile, { force: true });
  fs.rmSync(errFile, { force: true });
  return { code, stdout, stderr };
}

function runOk<T = Record<string, unknown>>(ws: string, args: string[]): { code: number; data: T } {
  const result = run(ws, args);
  if (result.code !== 0) {
    throw new Error(`命令失败（${args.join(' ')}，退出码 ${result.code}）：${result.stderr || result.stdout}`);
  }
  return { code: result.code as number, data: JSON.parse(result.stdout) as T };
}

/** 一份真实的 v1 工作区：双向数组齐全，笔记带 topic / knows / learning。 */
function seedV1(ws: string): void {
  const topicDir = path.join(ws, 'state', 'topics', 'http-status');
  fs.mkdirSync(topicDir, { recursive: true });

  const state = {
    version: 1,
    topic: 'http-status',
    name: 'HTTP 状态码',
    created: '2026-10-01',
    desiredRetention: 0.9,
    params: null,
    modules: { 'm-3xx': { id: 'm-3xx', name: '3xx', concepts: ['c-301'] } },
    concepts: {
      'c-301': { id: 'c-301', name: '301', module: 'm-3xx', prereq: [], links: [], cards: ['k-0001'] },
    },
    cards: {
      'k-0001': {
        id: 'k-0001',
        concept: 'c-301',
        q: '301 语义?',
        a: '永久重定向',
        status: 'review',
        stability: 12.5,
        difficulty: 4.2,
        lastReview: '2026-10-05',
        due: '2026-10-20',
        reps: 3,
        lapses: 0,
      },
    },
  };
  fs.writeFileSync(path.join(topicDir, 'state.json'), JSON.stringify(state, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(topicDir, 'reviews.jsonl'),
    [
      { ts: '2026-10-03T00:00:00.000Z', card: 'k-0001', rating: 3, elapsed: 0, correct: true, hint: 0, task: 'recall' },
      { ts: '2026-10-05T00:00:00.000Z', card: 'k-0001', rating: 3, elapsed: 2, correct: true, hint: 0, task: 'recall' },
    ].map((line) => JSON.stringify(line)).join('\n') + '\n',
    'utf8',
  );
  fs.writeFileSync(path.join(topicDir, 'sessions.log.jsonl'), '', 'utf8');

  const notesDir = path.join(ws, 'notes', 'http-status');
  fs.mkdirSync(notesDir, { recursive: true });
  fs.writeFileSync(
    path.join(notesDir, '301 永久重定向.md'),
    [
      '---',
      'type: Concept Note',
      'title: 301 永久重定向',
      'topic: http-status',
      'knows: [c-301, c-302]',
      'status: stable',
      'learning:',
      '  mastery: 62.5',
      '  state: fair',
      '---',
      '',
      '正文内容。',
    ].join('\n'),
    'utf8',
  );
}

function seedV2Topic(ws: string): void {
  runOk(ws, ['srs', 'init', 'math', '--name', '数学']);
  runOk(ws, ['srs', 'add-module', 'math', '--id', 'm-1', '--name', '基础']);
  runOk(ws, ['srs', 'add-concept', 'math', '--id', 'c-1', '--name', '奇偶性', '--module', 'm-1']);
  fs.mkdirSync(path.join(ws, 'notes', 'math'), { recursive: true });
}

describe('笔记字段契约回归', () => {
  test('AC-01：migrate 后 show/sync/check 退出码 0，conceptsWithoutNotes 为 0', () => {
    const ws = tempWorkspace('migrated');
    seedV1(ws);
    const note = 'notes/http-status/301 永久重定向.md';

    const legacy = runOk<ShowResult>(ws, ['kb', 'show', note]);
    expect(legacy.code).toBe(0);
    expect(legacy.data.contract).toEqual({
      conceptSource: 'knows[0]',
      topicSource: 'topic',
      compatFallback: true,
    });
    expect(legacy.data.concept).toBe('c-301');
    expect(legacy.data.topic).toBe('http-status');

    const migration = runOk<{ ok: boolean }>(ws, ['migrate', '--from', '1', '--to', '2']);
    expect(migration.data.ok).toBe(true);

    const shown = runOk<ShowResult>(ws, ['kb', 'show', note]);
    expect(shown.code).toBe(0);
    expect(shown.data.contract).toEqual({
      conceptSource: 'concept',
      topicSource: 'path',
      compatFallback: false,
    });
    expect(shown.data.concept).toBe('c-301');
    expect(shown.data.topic).toBe('http-status');

    const synced = runOk<{ updated: unknown[]; skipped: unknown[]; compatFallbacks: unknown[] }>(ws, ['kb', 'sync']);
    expect(synced.code).toBe(0);
    expect(synced.data.updated.length).toBe(1);
    expect(synced.data.skipped.length).toBe(0);
    expect(synced.data.compatFallbacks.length).toBe(0);

    const checked = runOk<CheckResult>(ws, ['kb', 'check']);
    expect(checked.code).toBe(0);
    expect(checked.data.ok).toBe(true);
    expect(checked.data.counts['conceptsWithoutNotes']).toBe(0);
    expect(checked.data.counts['danglingKnows']).toBe(0);
    expect(checked.data.counts['orphanNotes']).toBe(0);
    expect(checked.data.info['compatFallbacks']).toEqual([]);
  });

  test('AC-02：v2 新笔记 new/fix/reindex/check/lint 零 issue 且无 learning', () => {
    const ws = tempWorkspace('v2');
    seedV2Topic(ws);

    const created = runOk<{ created: boolean }>(ws, [
      'kb', 'new', 'math/奇偶性', '--type', 'Concept Note', '--concept', 'c-1', '--description', '一句话摘要',
    ]);
    expect(created.data.created).toBe(true);

    const file = path.join(ws, 'notes', 'math', '奇偶性.md');
    fs.appendFileSync(file, '\n正文由模型补写。\n', 'utf8');

    const fixed = runOk<{ after: string[] }>(ws, ['kb', 'fix', 'notes/math/奇偶性.md']);
    expect(fixed.data.after).toContain('concept');
    expect(fixed.data.after).not.toContain('learning');
    expect(fixed.data.after).not.toContain('knows');
    expect(fixed.data.after).not.toContain('topic');

    expect(runOk(ws, ['kb', 'reindex']).code).toBe(0);

    const checked = runOk<CheckResult>(ws, ['kb', 'check']);
    expect(checked.code).toBe(0);
    expect(checked.data.ok).toBe(true);
    for (const count of Object.values(checked.data.counts)) expect(count).toBe(0);

    const lint = runOk<{ ok: boolean; issues: unknown[] }>(ws, ['kb', 'lint']);
    expect(lint.code).toBe(0);
    expect(lint.data.ok).toBe(true);
    expect(lint.data.issues).toEqual([]);

    const text = fs.readFileSync(file, 'utf8');
    expect(text).toContain('concept: c-1');
    expect(text).not.toContain('learning:');
    expect(text).not.toContain('knows:');
    expect(text).not.toContain('topic:');

    const shown = runOk<ShowResult>(ws, ['kb', 'show', 'notes/math/奇偶性.md']);
    expect(shown.code).toBe(0);
    expect(shown.data.contract.topicSource).toBe('path');
    expect(shown.data.concept).toBe('c-1');
  });
});
