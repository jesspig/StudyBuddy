import { describe, expect, test } from 'bun:test';
import { fileURLToPath } from 'node:url';
import pkg from '../package.json';

/**
 * 冒烟测试只验证「入口能不能用」：版本、帮助、以及三类非零退出。
 * 业务行为在 T-02/T-03 迁入后再各自补测试，这里不预先假设。
 */

const CLI = fileURLToPath(new URL('../src/main.ts', import.meta.url));

interface Result {
  code: number | null;
  stdout: string;
  stderr: string;
}

function run(args: string[]): Result {
  const proc = Bun.spawnSync({
    cmd: [process.execPath, CLI, ...args],
    stdout: 'pipe',
    stderr: 'pipe',
  });

  return {
    code: proc.exitCode,
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString(),
  };
}

describe('入口', () => {
  test('--version 输出版本号且退出码为 0', () => {
    const result = run(['--version']);

    expect(result.code).toBe(0);
    expect(result.stdout.trim()).toBe(pkg.version);
    expect(result.stderr).toBe('');
  });

  test('--help 列出八个域且退出码为 0', () => {
    const result = run(['--help']);

    expect(result.code).toBe(0);
    for (const domain of [
      'init',
      'srs',
      'kb',
      'query',
      'score',
      'memory',
      'source',
      'lint',
    ]) {
      expect(result.stdout).toContain(domain);
    }
  });

  test('无参数时给出用法而不是报错', () => {
    const result = run([]);

    expect(result.code).toBe(0);
    expect(result.stdout).toContain('可用域');
  });

  test('未知域退出码为 1 且错误写 stderr', () => {
    const result = run(['nope']);

    expect(result.code).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('unknown domain');
    expect(result.stderr).toContain('"nope"');
  });

  test('已知域下的未知指令退出码为 1', () => {
    const result = run(['srs', 'nope']);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('unknown command');
  });

  test('顶层未知标志退出码为 1', () => {
    const result = run(['--nope']);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain('unknown flag');
  });
});
