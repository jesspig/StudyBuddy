import { afterEach, describe, expect, test } from 'bun:test';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_PARAMS } from '../src/lib/fsrs.ts';
import { comparePolicies } from '../src/lib/replay-compare.ts';
import type { Review } from '../src/schema/review.ts';
import type { TopicState } from '../src/schema/state.ts';

const CLI = path.join(import.meta.dir, '../src/main.ts');
const TOPIC = 'replay-eval';
const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-eval-' + prefix + '-'));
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

/** 沙箱下捕获式 stdio 会触发 EPERM；一律用文件描述符重定向再读回。 */
function spawnCapture(cmd: string, args: readonly string[], cwd: string): Result {
  spawnSeq += 1;
  const prefix = path.join(os.tmpdir(), 'replay-eval-capture-' + process.pid + '-' + spawnSeq);
  const outFile = prefix + '.out';
  const errFile = prefix + '.err';
  const outFd = fs.openSync(outFile, 'w');
  const errFd = fs.openSync(errFile, 'w');
  let code: number | null;
  try {
    const proc = Bun.spawnSync({ cmd: [cmd, ...args], cwd, stdout: outFd, stderr: errFd });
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

function run(ws: string, args: readonly string[]): Result {
  return spawnCapture(process.execPath, [CLI, ...args, '--workspace', ws, '--json'], ws);
}

function ok(ws: string, args: readonly string[]): Record<string, unknown> {
  const result = run(ws, args);
  if (result.code !== 0) {
    throw new Error('命令失败（' + args.join(' ') + '）：' + (result.stderr || result.stdout));
  }
  return JSON.parse(result.stdout) as Record<string, unknown>;
}

function runGit(ws: string, args: readonly string[]): Result {
  return spawnCapture('git', args, ws);
}

function gitStatus(ws: string): string {
  return runGit(ws, ['status', '--short']).stdout.trim();
}

function initGit(ws: string): void {
  expect(runGit(ws, ['init', '-q']).code).toBe(0);
  const identity = ['-c', 'user.email=test@example.invalid', '-c', 'user.name=Test'];
  expect(runGit(ws, [...identity, 'add', '-A']).code).toBe(0);
  expect(runGit(ws, [...identity, 'commit', '-q', '-m', 'seed']).code).toBe(0);
}

function listFiles(dir: string, base: string = dir): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else out.push(path.relative(base, full).split(path.sep).join('/'));
  }
  return out.sort();
}

function sha256(file: string): string {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

const sampleReviews: Review[] = [
  { ts: '2026-10-01T00:00:00.000Z', card: 'k-0001', rating: 3 },
  { ts: '2026-10-04T00:00:00.000Z', card: 'k-0001', rating: 3, elapsed: 3 },
  { ts: '2026-10-09T00:00:00.000Z', card: 'k-0001', rating: 1, elapsed: 5 },
  { ts: '2026-10-12T00:00:00.000Z', card: 'k-0001', rating: 3, elapsed: 3 },
  { ts: '2026-10-02T00:00:00.000Z', card: 'k-0002', rating: 4 },
  { ts: '2026-10-06T00:00:00.000Z', card: 'k-0002', rating: 3, elapsed: 4 },
  { ts: '2026-10-20T00:00:00.000Z', card: 'k-0002', rating: 2, elapsed: 14 },
  { ts: '2026-10-25T00:00:00.000Z', card: 'k-0002', rating: 3, elapsed: 5 },
];

function seed(ws: string): string {
  const dir = path.join(ws, 'state', 'topics', TOPIC);
  fs.mkdirSync(dir, { recursive: true });
  const state: TopicState = {
    schemaVersion: 2,
    topic: TOPIC,
    name: 'Replay Eval',
    desiredRetention: 0.9,
    params: null,
    modules: {},
    concepts: {},
    cards: {
      'k-0001': { id: 'k-0001', concept: 'c-1' },
      'k-0002': { id: 'k-0002', concept: 'c-1' },
    },
  };
  const statePath = path.join(dir, 'state.json');
  fs.writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  fs.writeFileSync(
    path.join(dir, 'reviews.jsonl'),
    sampleReviews.map((review) => JSON.stringify(review)).join('\n') + '\n',
    'utf8',
  );
  return statePath;
}

interface Metrics {
  reviews: number;
  logLoss: number;
  meanInterval: number;
  budgetCurve: Array<{ budget: number; achievement: number }>;
}

describe('只读候选回放评估', () => {
  test('AC-07 临时工作区写样本 reviews，输出对照指标且不产生任何文件变化', () => {
    const ws = tempWorkspace('ac07');
    const statePath = seed(ws);
    initGit(ws);

    const beforeStatus = gitStatus(ws);
    const beforeHash = sha256(statePath);
    const beforeFiles = listFiles(ws);
    expect(beforeStatus).toBe('');

    const result = ok(ws, ['srs', 'replay-eval', TOPIC]);
    const incumbent = result['incumbent'] as Metrics;
    const candidate = result['candidate'] as Metrics;

    expect(incumbent.reviews).toBe(6);
    expect(incumbent.logLoss).toBeGreaterThan(0);
    expect(incumbent.meanInterval).toBeGreaterThan(0);
    expect(incumbent.budgetCurve.length).toBe(5);
    expect(incumbent.budgetCurve[0]?.budget).toBe(0.5);
    expect(incumbent.budgetCurve[4]?.achievement).toBeGreaterThanOrEqual(incumbent.budgetCurve[0]?.achievement as number);
    expect(candidate.logLoss).toBe(incumbent.logLoss);
    expect(result['keep_incumbent']).toBe(true);
    expect(result['disclaimer']).toBe('仅为调度拟合指标，不代表学习成效');

    expect(gitStatus(ws)).toBe('');
    expect(sha256(statePath)).toBe(beforeHash);
    expect(listFiles(ws)).toEqual(beforeFiles);
  });

  test('AC-08 候选不优时 keep_incumbent=true 且 state.json SHA256 不变', () => {
    const ws = tempWorkspace('ac08');
    const statePath = seed(ws);
    const candidateFile = path.join(ws, 'candidate.json');
    fs.writeFileSync(candidateFile, JSON.stringify({ params: DEFAULT_PARAMS }), 'utf8');

    const beforeHash = sha256(statePath);
    const result = ok(ws, ['srs', 'replay-eval', TOPIC, '--candidate', candidateFile, '--desired-retention', '0.85']);

    expect(result['keep_incumbent']).toBe(true);
    expect(result['candidate']).toEqual(result['incumbent']);
    expect(sha256(statePath)).toBe(beforeHash);
  });

  test('elapsed 为负时 comparePolicies 直接抛错', () => {
    const invalid: Review[] = [{ ts: '2026-10-01T00:00:00.000Z', card: 'k-0001', rating: 3, elapsed: -1 }];
    expect(() => comparePolicies(invalid, DEFAULT_PARAMS, DEFAULT_PARAMS, 0.9)).toThrow(/elapsed/);
  });

  test('非法的目标保持率被拒绝', () => {
    const ws = tempWorkspace('badret');
    seed(ws);
    const result = run(ws, ['srs', 'replay-eval', TOPIC, '--desired-retention', '1.5']);
    expect(result.code).toBe(1);
  });
});
