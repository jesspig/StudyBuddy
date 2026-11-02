import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 评分 v2：四维 rubric、sessionId、作答区间（T-05）。
 *
 * 核心约束只有一条：**耗时不能由模型自报**。
 * 自己报耗时、再用这个耗时给自己评 easy，这条链上没有一处是客观的。
 * 所以 durMs 改由 --started-at / --answered-at 计算，并把 --dur 从参数表里删掉。
 */

const CLI = fileURLToPath(new URL('../src/main.ts', import.meta.url));
const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `learn-note-rate-${prefix}-`));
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

function seed(ws: string): void {
  ok(ws, ['srs', 'init', 't', '--name', 'T']);
  ok(ws, ['srs', 'add-module', 't', '--id', 'm-1', '--name', 'M']);
  ok(ws, ['srs', 'add-concept', 't', '--id', 'c-1', '--name', 'C', '--module', 'm-1']);
  ok(ws, ['srs', 'add-card', 't', '--concept', 'c-1', '--q', 'q', '--a', 'a']);
}

function readReviews(ws: string): Array<Record<string, unknown>> {
  const file = path.join(ws, '.memory', 'topics', 't', 'reviews.jsonl');
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

describe('rubric 与 sessionId', () => {
  test('四维 rubric 可写入并读回', () => {
    const ws = tempWorkspace('rubric');
    seed(ws);

    const result = ok(ws, [
      'srs', 'rate', 't', 'k-0001',
      '--correct', 'yes',
      '--rubric', 'accuracy=1,transfer=0.5,discrimination=0.75',
      '--session-id', 's-2026-11-02-01',
      '--seed', '42',
    ]);

    expect(result['rubric']).toEqual({ accuracy: 1, transfer: 0.5, discrimination: 0.75 });
    expect(result['sessionId']).toBe('s-2026-11-02-01');
    expect(result['seed']).toBe(42);

    const record = readReviews(ws)[0] as Record<string, unknown>;
    expect(record['rubric']).toEqual({ accuracy: 1, transfer: 0.5, discrimination: 0.75 });
    expect(record['sessionId']).toBe('s-2026-11-02-01');
  });

  test('rubric 可省略，旧记录缺 rubric 不影响评分', () => {
    const ws = tempWorkspace('norubric');
    seed(ws);
    ok(ws, ['srs', 'rate', 't', 'k-0001', '--correct', 'yes']);
    const record = readReviews(ws)[0] as Record<string, unknown>;
    expect(record['rubric']).toBeNull();

    const score = ok<{ coverage: { measured: number } }>(ws, ['score', 'topic', 't']);
    expect(score.coverage.measured).toBe(1);
  });

  test('accuracy=0 与 correct=yes 冲突时报错', () => {
    const ws = tempWorkspace('conflict');
    seed(ws);

    const result = run(ws, [
      'srs', 'rate', 't', 'k-0001', '--correct', 'yes', '--rubric', 'accuracy=0',
    ]);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('accuracy');
    expect(result.stderr).toContain('矛盾');
  });

  test('未知 rubric 维度被拒绝', () => {
    const ws = tempWorkspace('baddim');
    seed(ws);
    const result = run(ws, ['srs', 'rate', 't', 'k-0001', '--correct', 'yes', '--rubric', 'speed=1']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('speed');
    expect(result.stderr).toContain('accuracy');
  });
});

describe('作答区间', () => {
  test('durMs 由 started-at / answered-at 计算', () => {
    const ws = tempWorkspace('dur');
    seed(ws);

    const result = ok(ws, [
      'srs', 'rate', 't', 'k-0001', '--correct', 'yes',
      '--started-at', '2026-11-02T10:00:00.000Z',
      '--answered-at', '2026-11-02T10:00:12.500Z',
    ]);

    expect(result['durMs']).toBe(12_500);
    const record = readReviews(ws)[0] as Record<string, unknown>;
    expect(record['durMs']).toBe(12_500);
    expect(record['startedAt']).toBe('2026-11-02T10:00:00.000Z');
  });

  test('--dur 已被移除，传了要报错', () => {
    const ws = tempWorkspace('removed');
    seed(ws);
    const result = run(ws, ['srs', 'rate', 't', 'k-0001', '--correct', 'yes', '--dur', '100']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('--dur');
  });

  test('只给一个时间点时报错', () => {
    const ws = tempWorkspace('half');
    seed(ws);
    const result = run(ws, [
      'srs', 'rate', 't', 'k-0001', '--correct', 'yes', '--started-at', '2026-11-02T10:00:00.000Z',
    ]);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('同时提供');
  });

  test('answered-at 早于 started-at 时报错', () => {
    const ws = tempWorkspace('negative');
    seed(ws);
    const result = run(ws, [
      'srs', 'rate', 't', 'k-0001', '--correct', 'yes',
      '--started-at', '2026-11-02T10:00:10.000Z',
      '--answered-at', '2026-11-02T10:00:00.000Z',
    ]);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('不能早于');
  });
});
