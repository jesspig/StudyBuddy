import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 数据模型 v1 → v2 迁移（AC-06）。
 *
 * 这里刻意不用「比对结构」来证明成功，而是**迁移前后各跑一次 score topic**，
 * 要求输出完全一致。结构对不对是给人看的，评分对不对是给数据看的；
 * 后者才是「无损」的定义。
 */

const CLI = fileURLToPath(new URL('../src/main.ts', import.meta.url));
const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `learn-note-mig-${prefix}-`));
  workspaces.push(dir);
  return dir;
}

afterEach(() => {
  while (workspaces.length > 0) {
    fs.rmSync(workspaces.pop() as string, { recursive: true, force: true });
  }
});

function run(ws: string, args: string[]): { code: number | null; stdout: string; stderr: string } {
  const proc = Bun.spawnSync({
    cmd: [process.execPath, CLI, ...args, '--workspace', ws],
    cwd: ws,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return { code: proc.exitCode, stdout: proc.stdout.toString(), stderr: proc.stderr.toString() };
}

function ok<T = Record<string, unknown>>(ws: string, args: string[]): T {
  const result = run(ws, [...args, '--json']);
  if (result.code !== 0) throw new Error(`失败（${args.join(' ')}）：${result.stderr}`);
  return JSON.parse(result.stdout) as T;
}

/** 造一个货真价实的 v1 工作区：双向数组齐全，笔记带 knows/topic/learning 快照。 */
function seedV1(ws: string): void {
  const topicDir = path.join(ws, '.memory', 'topics', 'http-status');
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
        lastConfidence: 'high',
      },
    },
  };
  fs.writeFileSync(path.join(topicDir, 'state.json'), JSON.stringify(state, null, 2), 'utf8');
  fs.writeFileSync(
    path.join(topicDir, 'reviews.jsonl'),
    [
      { ts: '2026-10-03T00:00:00.000Z', card: 'k-0001', rating: 3, elapsed: 0, correct: true, hint: 0, task: 'recall', conf: 'high' },
      { ts: '2026-10-05T00:00:00.000Z', card: 'k-0001', rating: 3, elapsed: 2, correct: true, hint: 0, task: 'recall', conf: 'mid' },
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

describe('migrate', () => {
  test('--dry-run 不写任何文件，连备份都不建', () => {
    const ws = tempWorkspace('dry');
    seedV1(ws);

    const statePath = path.join(ws, '.memory', 'topics', 'http-status', 'state.json');
    const before = fs.readFileSync(statePath, 'utf8');

    const result = ok<{ dryRun: boolean; topics: Array<{ action: string }>; backupDir: null }>(ws, [
      'migrate', '--from', '1', '--to', '2', '--dry-run',
    ]);

    expect(result.dryRun).toBe(true);
    expect(result.backupDir).toBeNull();
    expect(result.topics[0]?.action).toBe('convert');
    expect(fs.readFileSync(statePath, 'utf8')).toBe(before);
    expect(fs.readdirSync(ws).some((name) => name.startsWith('.backup-'))).toBe(false);
  });

  test('迁移生成备份，并把 state 与 frontmatter 升到 v2', () => {
    const ws = tempWorkspace('run');
    seedV1(ws);

    const result = ok<{ backupDir: string; convertedTopics: string[]; convertedNotes: string[] }>(ws, [
      'migrate', '--from', '1', '--to', '2',
    ]);

    expect(result.backupDir.startsWith('.backup-')).toBe(true);
    expect(fs.existsSync(path.join(ws, result.backupDir, '.memory', 'topics', 'http-status', 'state.json'))).toBe(true);
    expect(result.convertedTopics).toEqual(['http-status']);
    expect(result.convertedNotes.length).toBe(1);

    const state = JSON.parse(
      fs.readFileSync(path.join(ws, '.memory', 'topics', 'http-status', 'state.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(state['schemaVersion']).toBe(2);
    expect(state['version']).toBeUndefined();
    expect((state['modules'] as Record<string, Record<string, unknown>>)['m-3xx']?.['concepts']).toBeUndefined();
    expect((state['concepts'] as Record<string, Record<string, unknown>>)['c-301']?.['cards']).toBeUndefined();
    expect((state['cards'] as Record<string, Record<string, unknown>>)['k-0001']?.['lastConfidence']).toBeUndefined();

    const noteText = fs.readFileSync(path.join(ws, 'notes', 'http-status', '301 永久重定向.md'), 'utf8');
    expect(noteText).toContain('concept: c-301');
    expect(noteText).toContain('sources: []');
    expect(noteText).toContain('aliases: []');
    expect(noteText).not.toContain('knows:');
    expect(noteText).not.toContain('learning:');
    expect(noteText).not.toContain('topic:');
    expect(noteText).toContain('正文内容。');
  });

  test('迁移前后 score topic 完全一致（AC-06 的核心）', () => {
    const ws = tempWorkspace('score');
    seedV1(ws);

    const before = ok<Record<string, unknown>>(ws, ['score', 'topic', 'http-status']);
    ok(ws, ['migrate', '--from', '1', '--to', '2']);
    const after = ok<Record<string, unknown>>(ws, ['score', 'topic', 'http-status']);

    expect(after).toEqual(before);
  });

  test('rebuild 两次结果相同（幂等）', () => {
    const ws = tempWorkspace('rebuild');
    seedV1(ws);
    ok(ws, ['migrate', '--from', '1', '--to', '2']);

    const statePath = path.join(ws, '.memory', 'topics', 'http-status', 'state.json');
    ok(ws, ['srs', 'rebuild', 'http-status']);
    const first = JSON.parse(fs.readFileSync(statePath, 'utf8')) as Record<string, unknown>;
    ok(ws, ['srs', 'rebuild', 'http-status']);
    const second = JSON.parse(fs.readFileSync(statePath, 'utf8')) as Record<string, unknown>;

    expect(second).toEqual(first);
  });

  test('已是 v2 的主题被跳过，重复执行安全', () => {
    const ws = tempWorkspace('again');
    seedV1(ws);
    ok(ws, ['migrate']);
    const second = ok<{ topics: Array<{ action: string; reason?: string }> }>(ws, ['migrate']);
    expect(second.topics[0]?.action).toBe('skip');
    expect(second.topics[0]?.reason).toBe('already v2');
  });

  test('不支持的迁移路径直接报错', () => {
    const ws = tempWorkspace('bad');
    const result = run(ws, ['migrate', '--from', '2', '--to', '3']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('1 → 2');
  });
});
