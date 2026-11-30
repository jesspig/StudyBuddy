import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { COMMAND_SURFACE } from '../src/lib/surface.ts';

/**
 * 查询与自描述（T-04）。
 *
 * 两个验收点值得单独强调：
 * 1. AC-04 要求 `query notes` 不读正文。这里用 mtime 做证——读完文件不改 mtime，
 *    但如果哪天有人「顺手」在查询里补写 learning 快照，mtime 就会变，测试立刻红。
 * 2. NFR-03 要求默认输出克制。用行数上限断言，而不是靠肉眼。
 */

const CLI = path.join(import.meta.dir, '../src/main.ts');
const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `study-buddy-q-${prefix}-`));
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

function seedNotes(ws: string): void {
  const dir = path.join(ws, 'notes', 'http');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, '有来源.md'),
    ['---', 'type: Concept Note', 'title: 有来源', 'sources: [RFC 9111]', 'tags: [http]', 'status: stable', '---', '正文'].join('\n'),
    'utf8',
  );
  fs.writeFileSync(
    path.join(dir, '无来源.md'),
    ['---', 'type: Concept Note', 'title: 无来源', 'tags: [http]', 'status: draft', '---', '正文'].join('\n'),
    'utf8',
  );
}

describe('query notes', () => {
  test('--without sources 只命中缺来源的笔记，且不修改文件', () => {
    const ws = tempWorkspace('notes');
    seedNotes(ws);

    const target = path.join(ws, 'notes', 'http', '无来源.md');
    const other = path.join(ws, 'notes', 'http', '有来源.md');
    const before = { target: fs.statSync(target).mtimeMs, other: fs.statSync(other).mtimeMs };

    const result = ok<{ count: number; items: Array<{ title: string }> }>(ws, [
      'query', 'notes', '--without', 'sources',
    ]);

    expect(result.count).toBe(1);
    expect(result.items[0]?.title).toBe('无来源');

    expect(fs.statSync(target).mtimeMs).toBe(before.target);
    expect(fs.statSync(other).mtimeMs).toBe(before.other);
  });

  test('--has sources 与 --tag 可组合', () => {
    const ws = tempWorkspace('combo');
    seedNotes(ws);

    const has = ok<{ count: number }>(ws, ['query', 'notes', '--has', 'sources']);
    expect(has.count).toBe(1);

    const tagged = ok<{ count: number }>(ws, ['query', 'notes', '--tag', 'http']);
    expect(tagged.count).toBe(2);

    const none = ok<{ count: number }>(ws, ['query', 'notes', '--tag', 'missing']);
    expect(none.count).toBe(0);
  });

  test('默认输出不超过 20 行', () => {
    const ws = tempWorkspace('lines');
    seedNotes(ws);
    const result = run(ws, ['query', 'notes']);
    expect(result.code).toBe(0);
    expect(result.stdout.trimEnd().split('\n').length).toBeLessThanOrEqual(20);
  });

  test('--without 只接受 sources', () => {
    const ws = tempWorkspace('badval');
    seedNotes(ws);
    const result = run(ws, ['query', 'notes', '--without', 'tags']);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain('sources');
  });
});

describe('query concepts', () => {
  function seedTopic(ws: string): void {
    expect(run(ws, ['srs', 'init', 'http-status', '--name', 'HTTP']).code).toBe(0);
    expect(run(ws, ['srs', 'add-module', 'http-status', '--id', 'm-1', '--name', 'M']).code).toBe(0);
    expect(run(ws, ['srs', 'add-concept', 'http-status', '--id', 'c-1', '--name', '301', '--module', 'm-1']).code).toBe(0);
    expect(run(ws, ['srs', 'add-card', 'http-status', '--concept', 'c-1', '--q', 'q', '--a', 'a']).code).toBe(0);
    expect(run(ws, ['srs', 'add-concept', 'http-status', '--id', 'c-2', '--name', '302', '--module', 'm-1']).code).toBe(0);
  }

  test('未测概念的 mastery 为 null，不被当成 0', () => {
    const ws = tempWorkspace('concepts');
    seedTopic(ws);
    const result = ok<{ count: number; items: Array<{ mastery: number | null; state: string }> }>(
      ws,
      ['query', 'concepts'],
    );
    expect(result.count).toBe(2);
    expect(result.items.every((item) => item.mastery === null)).toBe(true);
    expect(result.items.every((item) => item.state === 'unseen')).toBe(true);
  });

  test('--state unseen 命中未测概念，--mastery-lt 排除未测', () => {
    const ws = tempWorkspace('state');
    seedTopic(ws);

    const unseen = ok<{ count: number }>(ws, ['query', 'concepts', '--state', 'unseen']);
    expect(unseen.count).toBe(2);

    const lt = ok<{ count: number }>(ws, ['query', 'concepts', '--mastery-lt', '80']);
    expect(lt.count).toBe(0);
  });

  test('没有任何主题时退出码为 3，不返回空数组', () => {
    const ws = tempWorkspace('empty');
    const result = run(ws, ['query', 'concepts', '--json']);
    expect(result.code).toBe(3);
    expect(result.stderr).toContain('没有找到任何主题');
  });

  test('指定不存在的主题时退出码为 3', () => {
    const ws = tempWorkspace('missing');
    const result = run(ws, ['query', 'concepts', '--topic', 'nope', '--json']);
    expect(result.code).toBe(3);
  });
});

describe('自描述', () => {
  test('capabilities 列出命令面中的全部域与指令且带用法', () => {
    const ws = tempWorkspace('caps');
    const result = ok<{ domains: Array<{ domain: string; commands: Array<{ command: string; usage: string }> }> }>(
      ws,
      ['capabilities'],
    );
    // 命令面唯一来源是 surface.ts，不在测试里复制常量；T-04 加指令无需改这里。
    const expectedDomains = Object.keys(COMMAND_SURFACE).length;
    const expectedCommands = Object.values(COMMAND_SURFACE).reduce((sum, list) => sum + list.length, 0);
    expect(result.domains.length).toBe(expectedDomains);
    const total = result.domains.reduce((sum, domain) => sum + domain.commands.length, 0);
    expect(total).toBe(expectedCommands);
    expect(result.domains.every((domain) => domain.commands.every((item) => item.command.length > 0))).toBe(true);
  });

  test('schema 输出五类结构与命令面', () => {
    const ws = tempWorkspace('schema');
    const result = ok<{ schemas: Record<string, unknown>; commandSurface: Record<string, unknown> }>(
      ws,
      ['schema'],
    );
    expect(Object.keys(result.schemas).sort()).toEqual([
      'NoteFrontmatter', 'Observation', 'Review', 'Session', 'TopicState',
    ]);
    expect(Object.keys(result.commandSurface).length).toBe(9);
  });

  test('doctor 在空工作区报告缺失项但不崩溃', () => {
    const ws = tempWorkspace('doctor');
    const result = ok<{ checks: Array<{ check: string; ok: boolean }>; ok: boolean }>(ws, ['doctor']);
    expect(result.checks.some((check) => check.check.includes('内嵌模板完整'))).toBe(true);
    expect(result.ok).toBe(false);
  });
});
