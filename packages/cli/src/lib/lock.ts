import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';
import { CliError, EXIT } from './exit.ts';

/**
 * 写锁（T-03 步骤 3：写指令串行化）。
 *
 * 为什么需要：`rate` 与 `rebuild` 都是「读 state → 改 → 整体写回」。
 * 两个进程并发时，后写的那个会把先写的改动整个覆盖掉，而且没有任何报错——
 * 这类丢数据最难发现，因为每一步看起来都成功了。
 *
 * 实现用 `wx` 独占创建：文件系统层面的原子操作，不依赖额外的锁服务（C-05）。
 * 崩溃会留下锁文件，所以锁里记 PID；PID 已死则视为陈旧锁并接管，
 * 否则用户会被一个早已退出的进程永久挡在门外。
 */

const LOCK_FILE = '.lock';
const STALE_MS = 30_000;

interface LockBody {
  pid: number;
  ts: number;
}

function isAlive(pid: number): boolean {
  if (pid === process.pid) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readLock(file: string): LockBody | null {
  try {
    const body = JSON.parse(fs.readFileSync(file, 'utf8')) as LockBody;
    if (typeof body.pid !== 'number' || typeof body.ts !== 'number') return null;
    return body;
  } catch {
    return null;
  }
}

/**
 * 在主题目录上持锁执行。
 * 拿不到锁时抛退出码 2：这不是参数写错（重试没用），而是环境里另有进程在写，
 * 调用方应当停下、稍后再试，而不是改动参数。
 */
export function withTopicLock<T>(dir: string, fn: () => T): T {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, LOCK_FILE);

  const acquire = (): void => {
    try {
      const fd = fs.openSync(file, 'wx');
      fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, ts: Date.now() } satisfies LockBody));
      fs.closeSync(fd);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'EEXIST') throw error;
    }

    const holder = readLock(file);
    const stale = !holder || !isAlive(holder.pid) || Date.now() - holder.ts > STALE_MS;
    if (!stale) {
      throw new CliError(
        EXIT.ENV,
        `主题正被另一个进程写入（pid ${holder?.pid ?? '未知'}），请稍后重试：${file}`,
      );
    }
    fs.rmSync(file, { force: true });
    const fd = fs.openSync(file, 'wx');
    fs.writeFileSync(fd, JSON.stringify({ pid: process.pid, ts: Date.now() } satisfies LockBody));
    fs.closeSync(fd);
  };

  acquire();
  try {
    return fn();
  } finally {
    fs.rmSync(file, { force: true });
  }
}
