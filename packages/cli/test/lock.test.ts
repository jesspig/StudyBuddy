import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 写锁：同域写操作必须串行。
 *
 * 没有锁时，两个 `rate` 并发会各自读到旧 state、各自写回，后写的把先写的整个覆盖，
 * 而两个进程都报成功。这种丢数据最难查，因为日志上看不出任何异常。
 *
 * Windows 上 `wx` 独占创建的行为与 POSIX 一致，所以这组用例在两端都成立——
 * 这也是任务书里「写锁在 Windows 上行为与 POSIX 不同，需在本任务内验证」的落点。
 */

const CLI = fileURLToPath(new URL('../src/main.ts', import.meta.url));
const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `learn-note-lock-${prefix}-`));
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
    cmd: [process.execPath, CLI, ...args, '--workspace', ws, '--json'],
    cwd: ws,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return { code: proc.exitCode, stderr: proc.stderr.toString(), stdout: proc.stdout.toString() };
}

describe('写锁', () => {
  test('持锁期间第二个写进程被拒绝，退出码为 2', () => {
    const ws = tempWorkspace('busy');
    expect(run(ws, ['srs', 'init', 'locked', '--name', 'L']).code).toBe(0);

    const dir = path.join(ws, '.memory', 'topics', 'locked');
    const lockFile = path.join(dir, '.lock');
    fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, ts: Date.now() }), 'utf8');

    const blocked = run(ws, ['srs', 'add-module', 'locked', '--id', 'm-1', '--name', 'M']);
    expect(blocked.code).toBe(2);
    expect(blocked.stderr).toContain('另一个进程写入');

    fs.rmSync(lockFile, { force: true });
    expect(run(ws, ['srs', 'add-module', 'locked', '--id', 'm-1', '--name', 'M']).code).toBe(0);
  });

  test('陈旧锁（持有进程已退出）会被接管', () => {
    const ws = tempWorkspace('stale');
    expect(run(ws, ['srs', 'init', 'stale', '--name', 'S']).code).toBe(0);

    const lockFile = path.join(ws, '.memory', 'topics', 'stale', '.lock');
    // 一个几乎不可能存活的 PID；即使恰好存在，也超过 30 秒阈值后会被接管
    fs.writeFileSync(lockFile, JSON.stringify({ pid: 999_999, ts: Date.now() - 60_000 }), 'utf8');

    const result = run(ws, ['srs', 'add-module', 'stale', '--id', 'm-1', '--name', 'M']);
    expect(result.code).toBe(0);
    expect(fs.existsSync(lockFile)).toBe(false);
  });

  test('写操作结束后不残留锁文件', () => {
    const ws = tempWorkspace('clean');
    expect(run(ws, ['srs', 'init', 'clean', '--name', 'C']).code).toBe(0);
    expect(run(ws, ['srs', 'add-module', 'clean', '--id', 'm-1', '--name', 'M']).code).toBe(0);
    const dir = path.join(ws, '.memory', 'topics', 'clean');
    expect(fs.readdirSync(dir).filter((name) => name === '.lock').length).toBe(0);
  });
});
