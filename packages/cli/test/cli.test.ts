import { afterEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * CLI 级断言迁移（对应旧 run.mjs 的 18 项）。
 *
 * 迁移时唯一的改动是给每次调用加 `--json`：输出契约变了（NFR-03 要求默认摘要、
 * `--json` 才给全量），断言本身逐条保持原样。这样「等价」才有可比性。
 */

const CLI = fileURLToPath(new URL('../src/main.ts', import.meta.url));

interface Result {
  code: number | null;
  stdout: string;
  stderr: string;
}

const workspaces: string[] = [];

function tempWorkspace(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `learn-note-${prefix}-`));
  workspaces.push(dir);
  return dir;
}

afterEach(() => {
  while (workspaces.length > 0) {
    const dir = workspaces.pop() as string;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function run(ws: string, args: string[]): Result {
  const proc = Bun.spawnSync({
    cmd: [process.execPath, CLI, ...args, '--workspace', ws, '--json'],
    cwd: ws,
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return {
    code: proc.exitCode,
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString(),
  };
}

function ok<T = Record<string, unknown>>(ws: string, args: string[]): T {
  const result = run(ws, args);
  if (result.code !== 0) {
    throw new Error(`命令失败（${args.join(' ')}）：${result.stderr || result.stdout}`);
  }
  try {
    return JSON.parse(result.stdout) as T;
  } catch {
    throw new Error(`输出不是 JSON（${args.join(' ')}）：${result.stdout.slice(0, 200)}`);
  }
}

function fails(ws: string, args: string[]): Result {
  const result = run(ws, args);
  expect(result.code).not.toBe(0);
  return result;
}

describe('主题生命周期', () => {
  test('workspace path slug is sanitized', () => {
    const ws = tempWorkspace('slug');
    fails(ws, ['srs', 'init', '../evil', '--name', 'X']);
    fails(ws, ['srs', 'init', 'Bad Slash', '--name', 'X']);
    fails(ws, ['srs', 'init', '-leading', '--name', 'X']);
  });

  test('end-to-end lifecycle in a temp workspace', () => {
    const ws = tempWorkspace('e2e');
    const init = ok(ws, ['srs', 'init', 'http-status', '--name', 'HTTP 状态码']);
    expect(init['topic']).toBe('http-status');

    ok(ws, ['srs', 'add-module', 'http-status', '--id', 'm-3xx', '--name', '3xx 重定向']);
    ok(ws, [
      'srs', 'add-concept', 'http-status',
      '--id', 'c-3xx', '--name', '3xx 重定向', '--module', 'm-3xx',
    ]);
    const added = ok(ws, [
      'srs', 'add-card', 'http-status',
      '--concept', 'c-3xx', '--q', '301 表示什么?', '--a', '永久重定向', '--source', 'RFC 9110',
    ]);
    expect(added['card']).toBe('k-0001');

    const dueBefore = ok<{ due: Array<{ card: string }> }>(ws, ['srs', 'due', 'http-status']);
    expect(dueBefore.due.some((item) => item.card === 'k-0001')).toBe(true);

    const rated = ok(ws, [
      'srs', 'rate', 'http-status', 'k-0001', '--correct', 'yes', '--confidence', 'high',
    ]);
    expect(rated['card']).toBe('k-0001');
    expect(rated['status']).toBe('review');
    expect(rated['elapsed']).toBe(0);
    expect(rated['retr']).toBeNull();

    const dueAfter = ok<{ due: Array<{ card: string }> }>(ws, ['srs', 'due', 'http-status']);
    expect(dueAfter.due.some((item) => item.card === 'k-0001')).toBe(false);

    ok(ws, ['srs', 'mastery', 'http-status']);
    ok(ws, ['srs', 'trace', 'http-status']);
    ok(ws, ['srs', 'suggest', 'http-status']);

    const statePath = path.join(ws, '.memory', 'topics', 'http-status', 'state.json');
    const dynamic = (card: Record<string, unknown>) => ({
      difficulty: card['difficulty'],
      stability: card['stability'],
      lastReview: card['lastReview'],
      due: card['due'],
      reps: card['reps'],
      lapses: card['lapses'],
      status: card['status'],
      lastConfidence: card['lastConfidence'],
    });
    const before = JSON.parse(fs.readFileSync(statePath, 'utf8')) as {
      cards: Record<string, Record<string, unknown>>;
    };
    const rebuilt = ok(ws, ['srs', 'rebuild', 'http-status']);
    expect(rebuilt['rebuilt']).toBe(true);
    const after = JSON.parse(fs.readFileSync(statePath, 'utf8')) as {
      cards: Record<string, Record<string, unknown>>;
    };
    expect(dynamic(after.cards['k-0001'] as Record<string, unknown>))
      .toEqual(dynamic(before.cards['k-0001'] as Record<string, unknown>));
  });

  test('repeated atomic writes leave valid JSON and no temp files', () => {
    const ws = tempWorkspace('atomic');
    ok(ws, ['srs', 'init', 'atomic-topic', '--name', 'Atomic']);
    ok(ws, ['srs', 'add-module', 'atomic-topic', '--id', 'm-1', '--name', 'M']);
    ok(ws, ['srs', 'add-concept', 'atomic-topic', '--id', 'c-1', '--name', 'C', '--module', 'm-1']);
    for (let i = 0; i < 25; i += 1) {
      ok(ws, ['srs', 'add-card', 'atomic-topic', '--concept', 'c-1', '--q', `q${i}`, '--a', `a${i}`]);
    }
    const dir = path.join(ws, '.memory', 'topics', 'atomic-topic');
    const state = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8')) as { cards: object };
    expect(Object.keys(state.cards).length).toBe(25);
    for (const line of fs.readFileSync(path.join(dir, 'sessions.log.jsonl'), 'utf8').split('\n').filter(Boolean)) {
      JSON.parse(line);
    }
    expect(fs.readdirSync(dir).filter((name) => name.startsWith('.tmp-')).length).toBe(0);
  });

  test('atomicWrite removes its temp file when the rename fails', () => {
    const ws = tempWorkspace('tmpclean');
    ok(ws, ['srs', 'init', 'tmp-clean', '--name', 'T']);
    const dir = path.join(ws, '.memory', 'topics', 'tmp-clean');
    fs.rmSync(path.join(dir, 'outline.md'));
    fs.mkdirSync(path.join(dir, 'outline.md'));
    fails(ws, ['srs', 'add-module', 'tmp-clean', '--id', 'm-1', '--name', 'M']);
    expect(fs.readdirSync(dir).filter((name) => name.startsWith('.tmp-')).length).toBe(0);
  });
});

describe('审计', () => {
  test('reports never-reviewed cards and concepts without cards', () => {
    const ws = tempWorkspace('audit1');
    ok(ws, ['srs', 'init', 'audit-a', '--name', 'A']);
    ok(ws, ['srs', 'add-module', 'audit-a', '--id', 'm-1', '--name', 'M']);
    ok(ws, ['srs', 'add-concept', 'audit-a', '--id', 'c-has', '--name', '有卡', '--module', 'm-1']);
    ok(ws, ['srs', 'add-concept', 'audit-a', '--id', 'c-empty', '--name', '无卡', '--module', 'm-1']);
    ok(ws, ['srs', 'add-card', 'audit-a', '--concept', 'c-has', '--q', 'q', '--a', 'a']);

    const audit = ok<{
      summary: Record<string, number>;
      neverReviewed: Array<{ card: string; conceptName: string }>;
      conceptsWithoutCards: Array<{ concept: string }>;
    }>(ws, ['srs', 'audit', 'audit-a']);

    expect(audit.summary['cards']).toBe(1);
    expect(audit.summary['neverReviewed']).toBe(1);
    expect(audit.summary['concepts']).toBe(2);
    expect(audit.summary['conceptsWithoutCards']).toBe(1);
    expect(audit.summary['overdue']).toBe(0);
    expect(audit.neverReviewed[0]?.card).toBe('k-0001');
    expect(audit.neverReviewed[0]?.conceptName).toBe('有卡');
    expect(audit.conceptsWithoutCards[0]?.concept).toBe('c-empty');
  });

  test('clears neverReviewed after a rating', () => {
    const ws = tempWorkspace('audit2');
    ok(ws, ['srs', 'init', 'audit-b', '--name', 'B']);
    ok(ws, ['srs', 'add-module', 'audit-b', '--id', 'm-1', '--name', 'M']);
    ok(ws, ['srs', 'add-concept', 'audit-b', '--id', 'c-1', '--name', 'C', '--module', 'm-1']);
    ok(ws, ['srs', 'add-card', 'audit-b', '--concept', 'c-1', '--q', 'q', '--a', 'a']);
    ok(ws, ['srs', 'rate', 'audit-b', 'k-0001', '--correct', 'yes', '--confidence', 'high']);
    const audit = ok<{ summary: Record<string, number>; neverReviewed: unknown[] }>(ws, ['srs', 'audit', 'audit-b']);
    expect(audit.summary['neverReviewed']).toBe(0);
    expect(audit.summary['overdue']).toBe(0);
    expect(audit.neverReviewed.length).toBe(0);
  });

  test('detects overdue cards', () => {
    const ws = tempWorkspace('audit3');
    ok(ws, ['srs', 'init', 'audit-c', '--name', 'C']);
    ok(ws, ['srs', 'add-module', 'audit-c', '--id', 'm-1', '--name', 'M']);
    ok(ws, ['srs', 'add-concept', 'audit-c', '--id', 'c-1', '--name', 'C', '--module', 'm-1']);
    ok(ws, ['srs', 'add-card', 'audit-c', '--concept', 'c-1', '--q', 'q', '--a', 'a']);
    ok(ws, ['srs', 'rate', 'audit-c', 'k-0001', '--correct', 'yes', '--confidence', 'high']);

    const statePath = path.join(ws, '.memory', 'topics', 'audit-c', 'state.json');
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8')) as {
      cards: Record<string, { due: string; lastReview: string }>;
    };
    (state.cards['k-0001'] as { due: string }).due = '2020-01-01';
    (state.cards['k-0001'] as { lastReview: string }).lastReview = '2020-01-01';
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2));

    const audit = ok<{ summary: Record<string, number>; overdue: Array<Record<string, unknown>> }>(
      ws,
      ['srs', 'audit', 'audit-c'],
    );
    expect(audit.summary['overdue']).toBe(1);
    expect(audit.overdue[0]?.['card']).toBe('k-0001');
    expect(audit.overdue[0]?.['overdueDays'] as number).toBeGreaterThan(0);
    expect(audit.overdue[0]?.['retr']).not.toBeNull();
  });

  test('rejects invalid slug', () => {
    const ws = tempWorkspace('audit4');
    fails(ws, ['srs', 'audit', '../evil']);
    fails(ws, ['srs', 'audit', 'Bad Slash']);
  });

  test('reports stray temp files', () => {
    const ws = tempWorkspace('audit5');
    ok(ws, ['srs', 'init', 'audit-d', '--name', 'D']);
    const dir = path.join(ws, '.memory', 'topics', 'audit-d');
    fs.writeFileSync(path.join(dir, '.tmp-deadbeef'), '{}');
    const audit = ok<{ summary: Record<string, number>; strayTempFiles: string[] }>(ws, ['srs', 'audit', 'audit-d']);
    expect(audit.summary['strayTempFiles']).toBe(1);
    expect(audit.strayTempFiles[0]).toBe('.tmp-deadbeef');
  });
});

describe('评分派生', () => {
  function seed(ws: string, topic: string): void {
    ok(ws, ['srs', 'init', topic, '--name', topic]);
    ok(ws, ['srs', 'add-module', topic, '--id', 'm-1', '--name', 'M']);
    ok(ws, ['srs', 'add-concept', topic, '--id', 'c-1', '--name', 'C', '--module', 'm-1']);
    ok(ws, ['srs', 'add-card', topic, '--concept', 'c-1', '--q', 'q', '--a', 'a']);
  }

  test('rating derivation: the three objective tiers', () => {
    const ws = tempWorkspace('derive');
    seed(ws, 'derive');

    const wrong = ok(ws, ['srs', 'rate', 'derive', 'k-0001', '--correct', 'no']);
    expect(wrong['ratingWord']).toBe('again');
    expect(wrong['derivedBy']).toBe('correct=no');

    const hinted = ok(ws, ['srs', 'rate', 'derive', 'k-0001', '--correct', 'yes', '--hint', '1']);
    expect(hinted['ratingWord']).toBe('hard');
    expect(hinted['derivedBy']).toBe('hint>=1');

    const retried = ok(ws, ['srs', 'rate', 'derive', 'k-0001', '--correct', 'yes', '--attempts', '2']);
    expect(retried['ratingWord']).toBe('hard');
    expect(retried['derivedBy']).toBe('attempts>=2');

    const clean = ok(ws, ['srs', 'rate', 'derive', 'k-0001', '--correct', 'yes']);
    expect(clean['ratingWord']).toBe('good');
    expect(clean['derivedBy']).toBe('clean-recall');
  });

  test('rating derivation: easy needs a speed baseline', () => {
    const ws = tempWorkspace('easy');
    seed(ws, 'easy');

    // v2 不再接受 --dur：耗时由作答区间计算，模型无法自报
    const timed = (startedAt: string, answeredAt: string): string[] => [
      'srs', 'rate', 'easy', 'k-0001', '--correct', 'yes', '--task', 'recall',
      '--started-at', startedAt, '--answered-at', answeredAt,
    ];

    const first = ok(ws, timed('2026-10-01T00:00:00.000Z', '2026-10-01T00:00:00.100Z'));
    expect(first['ratingWord']).toBe('good');
    expect(first['durMs']).toBe(100);

    for (let i = 0; i < 3; i += 1) {
      ok(ws, timed(`2026-10-0${i + 2}T00:00:00.000Z`, `2026-10-0${i + 2}T00:00:10.000Z`));
    }

    const fast = ok(ws, timed('2026-10-06T00:00:00.000Z', '2026-10-06T00:00:00.100Z'));
    expect(fast['ratingWord']).toBe('easy');
    expect(fast['derivedBy']).toBe('fast-recall');

    const slow = ok(ws, timed('2026-10-07T00:00:00.000Z', '2026-10-07T00:00:10.000Z'));
    expect(slow['ratingWord']).toBe('good');
  });
});

describe('学习者画像', () => {
  test('observe counts a repeated pattern and promote elevates it to L2', () => {
    const ws = tempWorkspace('promote');
    const text = '复习奇偶性时易将「定义域关于原点对称」误记为「值域关于原点对称」';

    const first = ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text, '--evidence', 'reviews k-0002 x2']);
    const second = ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text]);
    expect(first['count']).toBe(1);
    expect(second['count']).toBe(2);
    expect(second['promoted']).toBe(true);

    const result = ok<{ promoted: Array<{ count: number; firstSeen: string; lastSeen: string }> }>(
      ws,
      ['memory', 'promote'],
    );
    expect(result.promoted.length).toBe(1);
    expect(result.promoted[0]?.count).toBe(2);
    expect((result.promoted[0]?.firstSeen as string) <= (result.promoted[0]?.lastSeen as string)).toBe(true);

    const l2 = fs.readFileSync(path.join(ws, '.memory', 'profile', 'math.md'), 'utf8');
    expect(l2).toContain(text);
    expect(l2).toContain('[观察 2 次]');
    expect(l2).toContain('reviews k-0002 x2');

    const l3 = fs.readFileSync(path.join(ws, '.memory', 'observations.jsonl'), 'utf8').split('\n').filter(Boolean);
    expect(l3.length).toBe(2);
  });

  test('promote leaves a single observation below the threshold', () => {
    const ws = tempWorkspace('single');
    ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', '只出现一次的模式']);
    const result = ok<{ promoted: unknown[]; written: unknown[] }>(ws, ['memory', 'promote']);
    expect(result.promoted.length).toBe(0);
    expect(result.written.length).toBe(0);
    expect(fs.existsSync(path.join(ws, '.memory', 'profile', 'math.md'))).toBe(false);
  });

  test('context returns the full L1 and the requested L2 slice', () => {
    const ws = tempWorkspace('context');
    const text = '先做类比后立即答对，未做类比时需提示';
    ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text]);
    ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text]);
    ok(ws, ['memory', 'promote']);
    ok(ws, ['memory', 'rebuild']);

    const profile = fs.readFileSync(path.join(ws, '.memory', 'profile.md'), 'utf8');
    const base = ok<{ l1: { text: string }; l2?: unknown }>(ws, ['memory', 'context']);
    expect(base.l1.text).toBe(profile);
    expect(base.l2).toBeUndefined();

    const scoped = ok<{ l2: { domain: string; text: string } }>(ws, ['memory', 'context', '--domain', 'math']);
    const l2 = fs.readFileSync(path.join(ws, '.memory', 'profile', 'math.md'), 'utf8');
    expect(scoped.l2.domain).toBe('math');
    expect(scoped.l2.text).toBe(l2);
    expect(scoped.l2.text).toContain(text);
  });

  test('distill leaves an under-limit L1 untouched and is idempotent', () => {
    const ws = tempWorkspace('distill');
    const text = '有界性针对特定区间而言，容易遗漏';
    ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text]);
    ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text]);
    ok(ws, ['memory', 'rebuild']);

    const before = fs.readFileSync(path.join(ws, '.memory', 'profile.md'), 'utf8');
    const first = ok<{ l1: { action: string } }>(ws, ['memory', 'distill']);
    expect(first.l1.action).toBe('unchanged');
    const second = ok<{ l1: { action: string } }>(ws, ['memory', 'distill']);
    expect(second.l1.action).toBe('unchanged');
    expect(fs.readFileSync(path.join(ws, '.memory', 'profile.md'), 'utf8')).toBe(before);
  });

  test('rebuild reproduces the promote+distill derived output', () => {
    const a = tempWorkspace('consist-a');
    const b = tempWorkspace('consist-b');
    const seed = (ws: string): void => {
      ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 't', '--text', '模式甲']);
      ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 't', '--text', '模式甲']);
      ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 't', '--text', '模式乙']);
      ok(ws, ['memory', 'observe', '--domain', 'math', '--topic', 't', '--text', '模式乙']);
    };

    seed(a);
    ok(a, ['memory', 'promote']);
    ok(a, ['memory', 'distill']);
    seed(b);
    ok(b, ['memory', 'rebuild']);

    expect(fs.readFileSync(path.join(a, '.memory', 'profile.md'), 'utf8'))
      .toBe(fs.readFileSync(path.join(b, '.memory', 'profile.md'), 'utf8'));
    expect(fs.readFileSync(path.join(a, '.memory', 'profile', 'math.md'), 'utf8'))
      .toBe(fs.readFileSync(path.join(b, '.memory', 'profile', 'math.md'), 'utf8'));
  });

  test('an invalid --domain is rejected', () => {
    const ws = tempWorkspace('domain');
    fails(ws, ['memory', 'observe', '--domain', 'Bad Slash', '--topic', 't', '--text', 'x']);
    fails(ws, ['memory', 'promote', '--domain', 'Bad Slash']);
    fails(ws, ['memory', 'context', '--domain', 'Bad Slash']);
  });

  test('resident L1 and per-domain L2 stay within their hard line limits', () => {
    const ws = tempWorkspace('limits');
    const observations: unknown[] = [];
    for (let i = 0; i < 45; i += 1) {
      observations.push({
        ts: '2026-10-01T00:00:00.000Z',
        domain: 'math',
        topic: 't',
        kind: 'self',
        text: `自述特征 ${i}`,
        evidence: '',
        signature: `自述特征 ${i}`,
        count: 1,
      });
    }
    for (let i = 0; i < 60; i += 1) {
      observations.push({ ts: '2026-10-01T00:00:00.000Z', domain: 'ai', topic: 't', kind: 'behavior', text: `行为模式 ${i}`, evidence: `evidence ${i}`, signature: `行为模式 ${i}`, count: 1 });
      observations.push({ ts: '2026-10-02T00:00:00.000Z', domain: 'ai', topic: 't', kind: 'behavior', text: `行为模式 ${i}`, evidence: '', signature: `行为模式 ${i}`, count: 2 });
    }
    fs.mkdirSync(path.join(ws, '.memory'), { recursive: true });
    fs.writeFileSync(
      path.join(ws, '.memory', 'observations.jsonl'),
      `${observations.map((o) => JSON.stringify(o)).join('\n')}\n`,
    );

    const result = ok<{ l1: { lines: number } }>(ws, ['memory', 'rebuild']);
    const l1 = fs.readFileSync(path.join(ws, '.memory', 'profile.md'), 'utf8');
    const l2 = fs.readFileSync(path.join(ws, '.memory', 'profile', 'ai.md'), 'utf8');

    const countLines = (text: string): number => {
      const body = text.endsWith('\n') ? text.slice(0, -1) : text;
      return body === '' ? 0 : body.split(/\r?\n/).length;
    };

    expect(countLines(l1)).toBeLessThanOrEqual(30);
    expect(countLines(l2)).toBeLessThanOrEqual(100);
    expect(result.l1.lines).toBe(countLines(l1));
  });
});
