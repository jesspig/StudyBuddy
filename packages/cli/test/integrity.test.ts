import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MANIFEST_FILE, verifyManifest } from '../src/lib/integrity.ts';

const CLI = path.join(import.meta.dir, '../src/main.ts');
const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `integrity-${prefix}-`));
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

function writeFixture(ws: string): string {
  const topicDir = path.join(ws, 'state', 'topics', 't');
  fs.mkdirSync(topicDir, { recursive: true });
  const reviews = path.join(topicDir, 'reviews.jsonl');
  fs.writeFileSync(path.join(ws, 'state', 'observations.jsonl'), '{"ts":"2026-01-01"}\n');
  fs.writeFileSync(path.join(ws, 'state', 'sources.jsonl'), '{"id":"rfc"}\n');
  fs.writeFileSync(path.join(topicDir, 'state.json'), '{"schemaVersion":2,"topic":"t"}\n');
  fs.writeFileSync(reviews, '{"ts":"2026-01-01T00:00:00.000Z","card":"k-0001","rating":3}\n');
  return reviews;
}

describe('完整性清单（IF-03）', () => {
  test('write=false 只读校验，不创建清单', async () => {
    const ws = tempWorkspace('readonly');
    writeFixture(ws);
    const report = await verifyManifest(ws, false);
    expect(report.ok).toBe(false);
    expect(report.issues[0]?.reason).toBe('no-manifest');
    expect(fs.existsSync(path.join(ws, MANIFEST_FILE))).toBe(false);
  });

  test('write=true 覆盖四类事实层文件，SHA256 能检出篡改', async () => {
    const ws = tempWorkspace('sha');
    const reviews = writeFixture(ws);
    const written = await verifyManifest(ws, true);
    expect(written.ok).toBe(true);
    expect(written.written).toBe(true);

    const manifest = JSON.parse(fs.readFileSync(path.join(ws, MANIFEST_FILE), 'utf8')) as {
      algorithm: string;
      files: Record<string, { sha256: string }>;
    };
    expect(manifest.algorithm).toBe('sha256');
    expect(Object.keys(manifest.files).sort()).toEqual([
      'state/observations.jsonl',
      'state/sources.jsonl',
      'state/topics/t/reviews.jsonl',
      'state/topics/t/state.json',
    ]);
    expect(manifest.files['state/topics/t/reviews.jsonl']?.sha256).toMatch(/^[0-9a-f]{64}$/);

    const clean = await verifyManifest(ws, false);
    expect(clean.ok).toBe(true);
    expect(clean.counts.verified).toBe(4);

    const original = fs.readFileSync(reviews, 'utf8');
    fs.writeFileSync(reviews, original.replace('"rating":3', '"rating":4'));
    const tampered = await verifyManifest(ws, false);
    expect(tampered.ok).toBe(false);
    expect(tampered.issues).toContainEqual({ file: 'state/topics/t/reviews.jsonl', reason: 'changed' });
  });
});

describe('AC-04 doctor 的完整性清单', () => {
  test('--write-manifest 生成清单；篡改 reviews 后 doctor.ok=false，未篡改时 true', () => {
    const ws = tempWorkspace('ac04');
    fs.writeFileSync(path.join(ws, 'AGENTS.md'), '# 测试工作区\n');
    ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 't', '--text', '模式甲']);
    ok(ws, ['memory', 'rebuild']);
    ok(ws, ['srs', 'init', 't', '--name', 'T']);
    ok(ws, ['srs', 'add-module', 't', '--id', 'm-1', '--name', 'M']);
    ok(ws, ['srs', 'add-concept', 't', '--id', 'c-1', '--name', 'C', '--module', 'm-1']);
    ok(ws, ['srs', 'add-card', 't', '--concept', 'c-1', '--q', 'q', '--a', 'a']);
    ok(ws, ['srs', 'rate', 't', 'k-0001', '--correct', 'yes']);
    ok(ws, ['source', 'add', '--id', 'rfc', '--title', 'RFC', '--tier', 'D']);

    type Doctor = { ok: boolean; checks: Array<{ check: string; ok: boolean; detail: string | null }> };
    const before = ok<Doctor>(ws, ['doctor']);
    expect(before.ok).toBe(false);
    expect(before.checks.find((check) => check.check.includes('完整性清单'))?.ok).toBe(false);

    const written = ok<Doctor>(ws, ['doctor', '--write-manifest']);
    expect(written.ok).toBe(true);
    expect(written.checks.find((check) => check.check.includes('完整性清单'))?.detail).toContain('已写入');
    expect(fs.existsSync(path.join(ws, MANIFEST_FILE))).toBe(true);

    const clean = ok<Doctor>(ws, ['doctor']);
    expect(clean.ok).toBe(true);
    expect(clean.checks.find((check) => check.check.includes('完整性清单'))?.ok).toBe(true);

    const reviews = path.join(ws, 'state', 'topics', 't', 'reviews.jsonl');
    const original = fs.readFileSync(reviews, 'utf8');
    fs.writeFileSync(reviews, `${original.trimEnd()} \n`);
    const tampered = ok<Doctor>(ws, ['doctor']);
    expect(tampered.ok).toBe(false);
    expect(tampered.checks.find((check) => check.check.includes('完整性清单'))?.ok).toBe(false);
    expect(tampered.checks.find((check) => check.check.includes('账本恒等式'))?.ok).toBe(true);

    fs.writeFileSync(reviews, original);
    expect(ok<Doctor>(ws, ['doctor']).ok).toBe(true);
  });
});
