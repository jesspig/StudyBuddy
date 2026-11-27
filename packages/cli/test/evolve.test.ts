import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * 教师自我进化（决策 0002）。
 *
 * 四条不变量：
 * 1. records/ 只追加，门槛由工具计数；
 * 2. rebuild 幂等，且绝不改事实层与 SKILL.md；
 * 3. 教师经验不落进 state/（程序正义层与体验层分离）；
 * 4. 非法接受度信号被拒绝，不会静默写入。
 */

const CLI = path.join(import.meta.dir, '../src/main.ts');
const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `study-buddy-evolve-${prefix}-`));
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

function logArgs(overrides: Record<string, string> = {}): string[] {
  const base: Record<string, string> = {
    '--topic': 'http-status',
    '--strategy': 'example-first',
    '--accept': 'requested-change',
    '--note': '两次打断要求换例子',
  };
  for (const [key, value] of Object.entries(overrides)) base[key] = value;
  return ['evolve', 'log', ...Object.entries(base).flatMap(([key, value]) => [key, value])];
}

function recordsFile(ws: string): string {
  return path.join(ws, 'skills', 'study-buddy-evolve', 'records', 'observations.jsonl');
}

function experienceFile(ws: string): string {
  return path.join(ws, 'skills', 'study-buddy-evolve', 'references', 'teaching-experience.md');
}

describe('教师侧事实层', () => {
  test('观测只追加，≥2 次才满足升格门槛', () => {
    const ws = tempWorkspace('log');
    const first = ok(ws, logArgs());
    expect(first['count']).toBe(1);
    expect(first['promoted']).toBe(false);

    const second = ok(ws, logArgs());
    expect(second['count']).toBe(2);
    expect(second['promoted']).toBe(true);

    const lines = fs.readFileSync(recordsFile(ws), 'utf8').trim().split('\n');
    expect(lines.length).toBe(2);
    expect(JSON.parse(lines[0] as string)['strategy']).toBe('example-first');
    expect(JSON.parse(lines[0] as string)['signature']).toBe('http-status|example-first|requested-change');
  });

  test('引用键写入，认知成效信号不写进 records', () => {
    const ws = tempWorkspace('refs');
    ok(ws, logArgs({ '--session-id': 's-2026-11-10-01', '--card': 'k-0002' }));
    const record = JSON.parse(fs.readFileSync(recordsFile(ws), 'utf8').trim()) as Record<string, unknown>;
    expect(record['sessionId']).toBe('s-2026-11-10-01');
    expect(record['card']).toBe('k-0002');
    expect(record['correct']).toBeUndefined();
    expect(record['hint']).toBeUndefined();
    expect(record['rating']).toBeUndefined();
  });

  test('非法 accept 被拒绝，退出码 1', () => {
    const ws = tempWorkspace('bad');
    const result = run(ws, logArgs({ '--accept': 'whatever' }));
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('accept');
    expect(fs.existsSync(recordsFile(ws))).toBe(false);
  });
});

describe('派生层', () => {
  test('rebuild 幂等，不改事实层、不改 SKILL.md', () => {
    const ws = tempWorkspace('rebuild');
    ok(ws, logArgs());
    ok(ws, logArgs());
    const before = fs.readFileSync(recordsFile(ws), 'utf8');

    const first = ok(ws, ['evolve', 'rebuild']);
    expect(first['promoted']).toBe(1);
    expect(first['pending']).toBe(0);
    const experience = fs.readFileSync(experienceFile(ws), 'utf8');
    expect(experience).toContain('http-status|example-first|requested-change');
    expect(experience).toContain('推翻条件');

    const second = ok(ws, ['evolve', 'rebuild']);
    expect(second['experience']).toBe('unchanged');
    expect(second['candidates']).toBe('unchanged');
    expect(fs.readFileSync(experienceFile(ws), 'utf8')).toBe(experience);
    expect(fs.readFileSync(recordsFile(ws), 'utf8')).toBe(before);
    expect(fs.existsSync(path.join(ws, 'skills', 'study-buddy-evolve', 'SKILL.md'))).toBe(false);
  });

  test('未达门槛的模式只进候选，不进经验', () => {
    const ws = tempWorkspace('pending');
    ok(ws, logArgs());
    const result = ok(ws, ['evolve', 'rebuild']);
    expect(result['promoted']).toBe(0);
    expect(result['pending']).toBe(1);
    expect(fs.readFileSync(experienceFile(ws), 'utf8')).toContain('暂无达到门槛');
  });

  test('context 无经验时返回空，重建后返回经验全文', () => {
    const ws = tempWorkspace('context');
    const empty = ok(ws, ['evolve', 'context']);
    expect(empty['found']).toBe(false);
    expect(empty['text']).toBe('');

    ok(ws, logArgs());
    ok(ws, logArgs());
    ok(ws, ['evolve', 'rebuild']);
    const loaded = ok(ws, ['evolve', 'context']);
    expect(loaded['found']).toBe(true);
    expect(String(loaded['text'])).toContain('http-status|example-first|requested-change');
  });
});

describe('层级隔离', () => {
  test('教师经验不写入 state/', () => {
    const ws = tempWorkspace('isolation');
    ok(ws, logArgs());
    ok(ws, ['evolve', 'rebuild']);
    expect(fs.existsSync(recordsFile(ws))).toBe(true);
    expect(fs.existsSync(path.join(ws, 'state'))).toBe(false);
  });
});
