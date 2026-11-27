import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertLedger, readLedger } from '../src/lib/ledger.ts';
import type { Review } from '../src/schema/review.ts';
import type { TopicState } from '../src/schema/state.ts';

const CLI = path.join(import.meta.dir, '../src/main.ts');
const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ledger-${prefix}-`));
  workspaces.push(dir);
  return dir;
}

afterEach(() => {
  while (workspaces.length > 0) {
    fs.rmSync(workspaces.pop() as string, { recursive: true, force: true });
  }
});

interface Result {
  code: number | null;
  stdout: string;
  stderr: string;
}

let spawnSeq = 0;

function run(ws: string, args: string[]): Result {
  // 沙箱下捕获式 stdio 会触发 EPERM；改用文件描述符重定向再读回。
  spawnSeq += 1;
  const prefix = path.join(os.tmpdir(), `study-buddy-capture-${process.pid}-${spawnSeq}`);
  const outFile = `${prefix}.out`;
  const errFile = `${prefix}.err`;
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

function ok<T = Record<string, unknown>>(ws: string, args: string[]): T {
  const result = run(ws, args);
  if (result.code !== 0) throw new Error(`命令失败（${args.join(' ')}）：${result.stderr || result.stdout}`);
  return JSON.parse(result.stdout) as T;
}

function seedTopic(ws: string, topic: string): void {
  ok(ws, ['srs', 'init', topic, '--name', topic]);
  ok(ws, ['srs', 'add-module', topic, '--id', 'm-1', '--name', 'M']);
  ok(ws, ['srs', 'add-concept', topic, '--id', 'c-1', '--name', 'C', '--module', 'm-1']);
  ok(ws, ['srs', 'add-card', topic, '--concept', 'c-1', '--q', 'q', '--a', 'a']);
  ok(ws, ['srs', 'rate', topic, 'k-0001', '--correct', 'yes']);
}

function state(reps: number | undefined): TopicState {
  return {
    schemaVersion: 2,
    topic: 't',
    name: 'T',
    modules: {},
    concepts: {},
    cards: { 'k-0001': { id: 'k-0001', concept: 'c-1', reps } },
  };
}

describe('账本恒等式（IF-02）', () => {
  test('assertLedger 对齐时通过，reps 不符时报错', () => {
    const reviews: Review[] = [{ ts: '2026-01-01T00:00:00.000Z', card: 'k-0001', rating: 3 }];
    const aligned = assertLedger(state(1), reviews);
    expect(aligned.ok).toBe(true);
    expect(aligned.counts).toEqual({ cards: 1, reviews: 1, mismatches: 0, duplicates: 0, badLines: 0 });

    const drifted = assertLedger(state(2), reviews);
    expect(drifted.ok).toBe(false);
    expect(drifted.issues[0]?.kind).toBe('reps-mismatch');
    expect(drifted.counts.mismatches).toBe(1);
  });

  test('重复 (card, ts) 独立记为 issue', () => {
    const review: Review = { ts: '2026-01-01T00:00:00.000Z', card: 'k-0001', rating: 3 };
    const report = assertLedger(state(2), [review, { ...review }]);
    expect(report.ok).toBe(false);
    expect(report.issues.map((issue) => issue.kind)).toEqual(['duplicate-review']);
  });

  test('readJsonl 坏行转成报告项而不是抛栈', () => {
    const ws = tempWorkspace('badline');
    seedTopic(ws, 'badline');
    const file = path.join(ws, 'state', 'topics', 'badline', 'reviews.jsonl');
    fs.appendFileSync(file, 'not-json\n');
    const report = readLedger(ws, 'badline');
    expect(report.ok).toBe(false);
    expect(report.issues[0]?.kind).toBe('bad-jsonl');
    expect(report.counts.badLines).toBe(1);
  });
});

describe('AC-03 audit 的 ledger 字段', () => {
  test('正常复习后 ledger.ok=true，注入重复 (card, ts) 后变 false', () => {
    const ws = tempWorkspace('ac03');
    seedTopic(ws, 'ac03');

    const clean = ok<{ ledger: { ok: boolean; counts: { cards: number; reviews: number } } }>(
      ws,
      ['srs', 'audit', 'ac03'],
    );
    expect(clean.ledger.ok).toBe(true);
    expect(clean.ledger.counts.cards).toBe(1);
    expect(clean.ledger.counts.reviews).toBe(1);

    const file = path.join(ws, 'state', 'topics', 'ac03', 'reviews.jsonl');
    const line = fs.readFileSync(file, 'utf8').split('\n').find(Boolean) as string;
    fs.appendFileSync(file, `${line}\n`);

    const tampered = ok<{ ledger: { ok: boolean; issues: Array<{ kind: string }> } }>(ws, ['srs', 'audit', 'ac03']);
    expect(tampered.ledger.ok).toBe(false);
    expect(tampered.ledger.issues.some((issue) => issue.kind === 'duplicate-review')).toBe(true);
  });
});
