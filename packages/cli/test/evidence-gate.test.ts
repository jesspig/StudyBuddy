import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/**
 * 证据闸门验收（AC-05 / AC-06）。
 * 本沙箱禁止命名管道：用文件描述符重定向捕获子进程输出，不使用 stdout:'pipe'。
 */
const CLI = path.join(import.meta.dir, '../src/main.ts');
const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'study-buddy-gate-' + prefix + '-'));
  workspaces.push(dir);
  return dir;
}

afterEach(() => {
  while (workspaces.length > 0) {
    fs.rmSync(workspaces.pop() as string, { recursive: true, force: true });
  }
});

interface Captured {
  code: number | null;
  stdout: string;
  stderr: string;
}

function capture(ws: string, args: string[]): Captured {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-gate-capture-'));
  const outPath = path.join(dir, 'stdout');
  const errPath = path.join(dir, 'stderr');
  const outFd = fs.openSync(outPath, 'w+');
  const errFd = fs.openSync(errPath, 'w+');
  try {
    const proc = Bun.spawnSync({
      cmd: [process.execPath, CLI, ...args, '--workspace', ws],
      cwd: ws,
      stdout: outFd,
      stderr: errFd,
    });
    return {
      code: proc.exitCode,
      stdout: fs.readFileSync(outPath, 'utf8'),
      stderr: fs.readFileSync(errPath, 'utf8'),
    };
  } finally {
    fs.closeSync(outFd);
    fs.closeSync(errFd);
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function ok(ws: string, args: string[]): Record<string, unknown> {
  const result = capture(ws, [...args, '--json']);
  if (result.code !== 0) throw new Error('失败（' + args.join(' ') + '）：' + result.stderr);
  return JSON.parse(result.stdout) as Record<string, unknown>;
}

function logArgs(overrides: Record<string, string> = {}): string[] {
  const base: Record<string, string> = {
    '--topic': 'http-status',
    '--strategy': 'contrast-table',
    '--accept': 'requested-change',
    '--note': '两次打断要求换例子',
  };
  for (const [key, value] of Object.entries(overrides)) base[key] = value;
  return ['evolve', 'log', ...Object.entries(base).flatMap(([key, value]) => [key, value])];
}

function recordsFile(ws: string): string {
  return path.join(ws, 'skills', 'study-buddy-evolve', 'records', 'observations.jsonl');
}

describe('AC-05 证据字段', () => {
  test('缺 evidence 字段退出码 1 且不写记录', () => {
    const ws = tempWorkspace('ac05-missing');
    const result = capture(ws, logArgs({
      '--cue': '定义域混淆',
      '--lesson': '先给反例再下定义',
      '--confidence': 'mid',
    }));
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('evidence');
    expect(result.stderr).toContain('missing-field');
    expect(fs.existsSync(recordsFile(ws))).toBe(false);
  });

  test('完整候选退出码 0 并写入四类字段', () => {
    const ws = tempWorkspace('ac05-complete');
    const result = capture(ws, logArgs({
      '--cue': '定义域混淆',
      '--lesson': '先给反例再下定义',
      '--evidence': 's-2026-11-10-01 / k-0002',
      '--confidence': 'mid',
    }));
    expect(result.code).toBe(0);
    const lines = fs.readFileSync(recordsFile(ws), 'utf8').trim().split('\n');
    expect(lines.length).toBe(1);
    const record = JSON.parse(lines[0] as string) as Record<string, unknown>;
    expect(record['cue']).toBe('定义域混淆');
    expect(record['lesson']).toBe('先给反例再下定义');
    expect(String(record['evidence'])).toContain('s-2026-11-10-01');
    expect(record['confidence']).toBe('mid');
  });
});

describe('AC-06 评分泄漏 tripwire', () => {
  test('--note 含 score 被拒绝，退出码 1 且不写记录', () => {
    const ws = tempWorkspace('ac06');
    const result = capture(ws, logArgs({ '--note': 'score 提高了，学员更满意' }));
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('score');
    expect(result.stderr).toContain('banned-word');
    expect(fs.existsSync(recordsFile(ws))).toBe(false);
  });
});

describe('lint evidence', () => {
  test('无文件时按空处理', () => {
    const ws = tempWorkspace('lint-empty');
    expect(ok(ws, ['lint', 'evidence'])).toEqual({ checked: 0, issues: [], ok: true });
  });

  test('候选行含禁用词输出可机读 issues', () => {
    const ws = tempWorkspace('lint-issue');
    const dir = path.join(ws, 'skills', 'study-buddy-evolve', 'references');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'skill-candidates.md'),
      '- cue: 定义域混淆；lesson: score 更高；evidence: s-2026-11-10-01；confidence: mid\n',
      'utf8',
    );
    const report = ok(ws, ['lint', 'evidence']);
    expect(report['ok']).toBe(false);
    const issues = report['issues'] as Array<Record<string, unknown>>;
    expect(issues.some((issue) => issue['word'] === 'score')).toBe(true);
  });
});
