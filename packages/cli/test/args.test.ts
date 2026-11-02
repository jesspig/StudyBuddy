import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 严格参数校验（AC-05 / FR-08）。
 *
 * 这里验的不是「报错了吗」，而是「报错有没有用」：
 * stderr 必须指出是哪个参数、合法取值是什么。只说「参数错误」的报错，
 * 对调用方等于没说话——它不知道是该改拼写还是该换值。
 */

const CLI = fileURLToPath(new URL('../src/main.ts', import.meta.url));
const workspaces: string[] = [];

function tempWorkspace(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-note-args-'));
  workspaces.push(dir);
  return dir;
}

afterEach(() => {
  while (workspaces.length > 0) {
    fs.rmSync(workspaces.pop() as string, { recursive: true, force: true });
  }
});

function run(ws: string, args: string[]): { code: number | null; stderr: string; stdout: string } {
  const proc = Bun.spawnSync({
    cmd: [process.execPath, CLI, ...args, '--workspace', ws],
    cwd: ws,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return { code: proc.exitCode, stderr: proc.stderr.toString(), stdout: proc.stdout.toString() };
}

function seed(ws: string): void {
  expect(run(ws, ['srs', 'init', 't', '--name', 'T']).code).toBe(0);
  expect(run(ws, ['srs', 'add-module', 't', '--id', 'm-1', '--name', 'M']).code).toBe(0);
  expect(run(ws, ['srs', 'add-concept', 't', '--id', 'c-1', '--name', 'C', '--module', 'm-1']).code).toBe(0);
  expect(run(ws, ['srs', 'add-card', 't', '--concept', 'c-1', '--q', 'q', '--a', 'a']).code).toBe(0);
}

describe('未知参数', () => {
  test('未知 flag 退出码 1，并列出本指令支持的参数', () => {
    const ws = tempWorkspace();
    seed(ws);

    const result = run(ws, ['srs', 'rate', 't', 'k-0001', '--correct', 'yes', '--nope', 'x']);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('--nope');
    expect(result.stderr).toContain('本指令支持');
    expect(result.stderr).toContain('--correct');
  });

  test('--rubric 的取值错误由维度校验拦下，并列出合法维度', () => {
    const ws = tempWorkspace();
    seed(ws);

    const result = run(ws, ['srs', 'rate', 't', 'k-0001', '--correct', 'yes', '--rubric', '高']);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('--rubric');
    expect(result.stderr).toContain('accuracy');
    expect(result.stderr).toContain('retention');
  });

  test('查询里的拼写错误不会被静默忽略', () => {
    const ws = tempWorkspace();
    seed(ws);

    const result = run(ws, ['query', 'concepts', '--mastry-lt', '60']);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('--mastry-lt');
    expect(result.stderr).toContain('--mastery-lt');
  });

  test('未知域与未知指令仍分别报错', () => {
    const ws = tempWorkspace();
    const domain = run(ws, ['nope']);
    expect(domain.code).toBe(1);
    expect(domain.stderr).toContain('unknown domain');

    const command = run(ws, ['srs', 'nope']);
    expect(command.code).toBe(1);
    expect(command.stderr).toContain('unknown command');
  });
});

describe('参数位置', () => {
  test('--workspace 写在域前面与写在末尾等价', () => {
    const ws = tempWorkspace();
    const before = run(ws, ['init', 'create']);
    expect(before.code).toBe(0);

    const other = tempWorkspace();
    // 前置写法必须真的作用到那个目录，而不是被当成未知 flag 丢掉
    const prefixed = run(other, ['--workspace', other, 'init', 'create']);
    expect(prefixed.code).toBe(0);
    expect(fs.existsSync(path.join(other, 'AGENTS.md'))).toBe(true);
    expect(fs.existsSync(path.join(other, 'notes', 'index.md'))).toBe(true);
  });
});

describe('非法取值', () => {
  test('--correct 只接受 yes / no', () => {
    const ws = tempWorkspace();
    seed(ws);

    const result = run(ws, ['srs', 'rate', 't', 'k-0001', '--correct', 'maybe']);

    expect(result.code).toBe(1);
    expect(result.stderr.toLowerCase()).toContain('correct');
    expect(result.stderr).toContain('yes');
    expect(result.stderr).toContain('no');
  });

  test('--hint 超出 0-3 时报错', () => {
    const ws = tempWorkspace();
    seed(ws);

    const result = run(ws, ['srs', 'rate', 't', 'k-0001', '--correct', 'yes', '--hint', '9']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('hint');
  });

  test('--state 非法值列出合法取值', () => {
    const ws = tempWorkspace();
    seed(ws);

    const result = run(ws, ['query', 'concepts', '--state', 'strong']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('unseen');
    expect(result.stderr).toContain('mastered');
  });

  test('缺少必填位置参数时报错', () => {
    const ws = tempWorkspace();
    const result = run(ws, ['srs', 'due']);
    expect(result.code).toBe(1);
  });

  test('缺少必填 flag 时报错', () => {
    const ws = tempWorkspace();
    const result = run(ws, ['srs', 'init', 't']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('name');
  });
});
