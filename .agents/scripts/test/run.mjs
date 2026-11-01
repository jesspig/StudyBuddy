import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import {
  DEFAULT_PARAMS,
  MAX_INTERVAL,
  decay,
  factor,
  initDifficulty,
  initStability,
  interval,
  nextDifficulty,
  retrievability,
  stabilityAfterForget,
  stabilityAfterSuccess,
} from '../lib/fsrs.mjs';
import { DEFAULT_BKT, replayMastery, updateMastery } from '../lib/bkt.mjs';
import { scoreConcept, scoreTopic } from '../lib/score.mjs';
import { L1_LINE_LIMIT, L2_LINE_LIMIT, countLines } from '../lib/memory-model.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const MAIN = path.join(here, '..', 'main.mjs');
const NODE = process.execPath;

function run(args) {
  const stdout = execFileSync(NODE, [MAIN, 'srs', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(stdout);
}

function runFails(args) {
  assert.throws(() => execFileSync(NODE, [MAIN, 'srs', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
}

function runMemory(args) {
  const stdout = execFileSync(NODE, [MAIN, 'memory', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(stdout);
}

function runMemoryFails(args) {
  assert.throws(() => execFileSync(NODE, [MAIN, 'memory', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
}

const CASES = [
  ['R(S, S) === 0.9 for every stability', () => {
    for (const S of [0.5, 1, 5, 20, 100, 1000]) {
      const r = retrievability(S, S);
      assert.ok(Math.abs(r - 0.9) < 1e-6, `R(${S}, ${S}) = ${r}`);
    }
  }],
  ['I(0.9, S) rounds back to S for integer stability', () => {
    for (const S of [1, 2, 3, 10, 50, 365]) {
      assert.equal(interval(0.9, S), S);
    }
  }],
  ['FACTOR is positive and DECAY is negative', () => {
    assert.ok(factor() > 0, `factor=${factor()}`);
    assert.ok(decay() < 0, `decay=${decay()}`);
  }],
  ['initial stability increases with rating', () => {
    assert.ok(initStability(1) < initStability(2));
    assert.ok(initStability(2) < initStability(3));
    assert.ok(initStability(3) < initStability(4));
  }],
  ['initial difficulty stays within [1, 10]', () => {
    for (const rating of [1, 2, 3, 4]) {
      const d = initDifficulty(rating);
      assert.ok(d >= 1 && d <= 10, `D0(${rating}) = ${d}`);
    }
  }],
  ['difficulty update stays within [1, 10]', () => {
    for (const d of [1, 10]) {
      for (const rating of [1, 2, 3, 4]) {
        const next = nextDifficulty(d, rating);
        assert.ok(next >= 1 && next <= 10, `nextDifficulty(${d}, ${rating}) = ${next}`);
      }
    }
  }],
  ['successful review never lowers stability', () => {
    for (const S of [1, 10, 100]) {
      for (const D of [3, 7]) {
        assert.ok(stabilityAfterSuccess(S, D, 0.8, 2, 5) >= S);
        assert.ok(stabilityAfterSuccess(S, D, 0.8, 3, 5) >= S);
        assert.ok(stabilityAfterSuccess(S, D, 0.8, 4, 5) >= S);
      }
    }
  }],
  ['forgetting lowers stability', () => {
    for (const S of [5, 20, 100]) {
      for (const D of [3, 7]) {
        assert.ok(stabilityAfterForget(S, D, 0.8) < S);
      }
    }
  }],
  ['forgetting respects the post-lapse ceiling', () => {
    const cap = (S) => S / Math.exp(DEFAULT_PARAMS[17] * DEFAULT_PARAMS[18]);
    for (const S of [5, 20, 100]) {
      const next = stabilityAfterForget(S, 5, 0.8);
      assert.ok(next <= cap(S) + 1e-9, `${next} <= ${cap(S)}`);
      assert.ok(next > 0);
    }
  }],
  ['interval is clamped to [1, MAX_INTERVAL]', () => {
    assert.equal(interval(0.99, 0.0001), 1);
    assert.equal(interval(0.5, 1e9), MAX_INTERVAL);
  }],
  ['workspace path slug is sanitized', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-slug-'));
    try {
      runFails(['init', '../evil', '--name', 'X', '--workspace', ws]);
      runFails(['init', 'Bad Slash', '--name', 'X', '--workspace', ws]);
      runFails(['init', '-leading', '--name', 'X', '--workspace', ws]);
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['end-to-end lifecycle in a temp workspace', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-e2e-'));
    try {
      const init = run(['init', 'http-status', '--name', 'HTTP 状态码', '--workspace', ws]);
      assert.equal(init.topic, 'http-status');
      run(['add-module', 'http-status', '--id', 'm-3xx', '--name', '3xx 重定向', '--workspace', ws]);
      run(['add-concept', 'http-status', '--id', 'c-3xx', '--name', '3xx 重定向', '--module', 'm-3xx', '--workspace', ws]);
      const added = run(['add-card', 'http-status', '--concept', 'c-3xx', '--q', '301 表示什么?', '--a', '永久重定向', '--source', 'RFC 9110', '--workspace', ws]);
      assert.equal(added.card, 'k-0001');

      const dueBefore = run(['due', 'http-status', '--workspace', ws]);
      assert.ok(dueBefore.due.some((item) => item.card === 'k-0001'), 'new card should be due');

      const rated = run(['rate', 'http-status', 'k-0001', '--correct', 'yes', '--confidence', 'high', '--workspace', ws]);
      assert.equal(rated.card, 'k-0001');
      assert.equal(rated.status, 'review');
      assert.equal(rated.elapsed, 0);
      assert.equal(rated.retr, null);

      const dueAfter = run(['due', 'http-status', '--workspace', ws]);
      assert.ok(!dueAfter.due.some((item) => item.card === 'k-0001'), 'rated card should leave the due queue');

      run(['mastery', 'http-status', '--workspace', ws]);
      run(['trace', 'http-status', '--workspace', ws]);
      run(['suggest', 'http-status', '--workspace', ws]);

      const statePath = path.join(ws, '.memory', 'topics', 'http-status', 'state.json');
      const dynamic = (card) => ({
        difficulty: card.difficulty,
        stability: card.stability,
        lastReview: card.lastReview,
        due: card.due,
        reps: card.reps,
        lapses: card.lapses,
        status: card.status,
        lastConfidence: card.lastConfidence,
      });
      const before = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      const rebuilt = run(['rebuild', 'http-status', '--workspace', ws]);
      assert.equal(rebuilt.rebuilt, true);
      const after = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      assert.deepEqual(dynamic(after.cards['k-0001']), dynamic(before.cards['k-0001']));
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['repeated atomic writes leave valid JSON and no temp files', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-atomic-'));
    try {
      run(['init', 'atomic-topic', '--name', 'Atomic', '--workspace', ws]);
      run(['add-module', 'atomic-topic', '--id', 'm-1', '--name', 'M', '--workspace', ws]);
      run(['add-concept', 'atomic-topic', '--id', 'c-1', '--name', 'C', '--module', 'm-1', '--workspace', ws]);
      for (let i = 0; i < 25; i += 1) {
        run(['add-card', 'atomic-topic', '--concept', 'c-1', '--q', `q${i}`, '--a', `a${i}`, '--workspace', ws]);
      }
      const dir = path.join(ws, '.memory', 'topics', 'atomic-topic');
      const state = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
      assert.equal(Object.keys(state.cards).length, 25);
      for (const line of fs.readFileSync(path.join(dir, 'sessions.log.jsonl'), 'utf8').split('\n').filter(Boolean)) {
        JSON.parse(line);
      }
      const leftovers = fs.readdirSync(dir).filter((name) => name.startsWith('.tmp-'));
      assert.equal(leftovers.length, 0);
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['audit reports never-reviewed cards and concepts without cards', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-audit1-'));
    try {
      run(['init', 'audit-a', '--name', 'A', '--workspace', ws]);
      run(['add-module', 'audit-a', '--id', 'm-1', '--name', 'M', '--workspace', ws]);
      run(['add-concept', 'audit-a', '--id', 'c-has', '--name', '有卡', '--module', 'm-1', '--workspace', ws]);
      run(['add-concept', 'audit-a', '--id', 'c-empty', '--name', '无卡', '--module', 'm-1', '--workspace', ws]);
      run(['add-card', 'audit-a', '--concept', 'c-has', '--q', 'q', '--a', 'a', '--workspace', ws]);
      const audit = run(['audit', 'audit-a', '--workspace', ws]);
      assert.equal(audit.summary.cards, 1);
      assert.equal(audit.summary.neverReviewed, 1);
      assert.equal(audit.summary.concepts, 2);
      assert.equal(audit.summary.conceptsWithoutCards, 1);
      assert.equal(audit.summary.overdue, 0);
      assert.equal(audit.neverReviewed[0].card, 'k-0001');
      assert.equal(audit.neverReviewed[0].conceptName, '有卡');
      assert.equal(audit.conceptsWithoutCards[0].concept, 'c-empty');
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['audit clears neverReviewed after a rating', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-audit2-'));
    try {
      run(['init', 'audit-b', '--name', 'B', '--workspace', ws]);
      run(['add-module', 'audit-b', '--id', 'm-1', '--name', 'M', '--workspace', ws]);
      run(['add-concept', 'audit-b', '--id', 'c-1', '--name', 'C', '--module', 'm-1', '--workspace', ws]);
      run(['add-card', 'audit-b', '--concept', 'c-1', '--q', 'q', '--a', 'a', '--workspace', ws]);
      run(['rate', 'audit-b', 'k-0001', '--correct', 'yes', '--confidence', 'high', '--workspace', ws]);
      const audit = run(['audit', 'audit-b', '--workspace', ws]);
      assert.equal(audit.summary.neverReviewed, 0);
      assert.equal(audit.summary.overdue, 0);
      assert.equal(audit.neverReviewed.length, 0);
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['audit detects overdue cards', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-audit3-'));
    try {
      run(['init', 'audit-c', '--name', 'C', '--workspace', ws]);
      run(['add-module', 'audit-c', '--id', 'm-1', '--name', 'M', '--workspace', ws]);
      run(['add-concept', 'audit-c', '--id', 'c-1', '--name', 'C', '--module', 'm-1', '--workspace', ws]);
      run(['add-card', 'audit-c', '--concept', 'c-1', '--q', 'q', '--a', 'a', '--workspace', ws]);
      run(['rate', 'audit-c', 'k-0001', '--correct', 'yes', '--confidence', 'high', '--workspace', ws]);
      const statePath = path.join(ws, '.memory', 'topics', 'audit-c', 'state.json');
      const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      state.cards['k-0001'].due = '2020-01-01';
      state.cards['k-0001'].lastReview = '2020-01-01';
      fs.writeFileSync(statePath, JSON.stringify(state, null, 2));
      const audit = run(['audit', 'audit-c', '--workspace', ws]);
      assert.equal(audit.summary.overdue, 1);
      assert.equal(audit.overdue[0].card, 'k-0001');
      assert.ok(audit.overdue[0].overdueDays > 0, `overdueDays=${audit.overdue[0].overdueDays}`);
      assert.ok(audit.overdue[0].retr !== null, 'retr should be computed');
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['audit rejects invalid slug', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-audit4-'));
    try {
      runFails(['audit', '../evil', '--workspace', ws]);
      runFails(['audit', 'Bad Slash', '--workspace', ws]);
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['audit reports stray temp files', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-audit5-'));
    try {
      run(['init', 'audit-d', '--name', 'D', '--workspace', ws]);
      const dir = path.join(ws, '.memory', 'topics', 'audit-d');
      fs.writeFileSync(path.join(dir, '.tmp-deadbeef'), '{}');
      const audit = run(['audit', 'audit-d', '--workspace', ws]);
      assert.equal(audit.summary.strayTempFiles, 1);
      assert.equal(audit.strayTempFiles[0], '.tmp-deadbeef');
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['atomicWrite removes its temp file when the rename fails', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-audit6-'));
    try {
      run(['init', 'tmp-clean', '--name', 'T', '--workspace', ws]);
      const dir = path.join(ws, '.memory', 'topics', 'tmp-clean');
      fs.rmSync(path.join(dir, 'outline.md'));
      fs.mkdirSync(path.join(dir, 'outline.md'));
      runFails(['add-module', 'tmp-clean', '--id', 'm-1', '--name', 'M', '--workspace', ws]);
      const leftovers = fs.readdirSync(dir).filter((name) => name.startsWith('.tmp-'));
      assert.equal(leftovers.length, 0);
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['BKT: observing correct raises mastery', () => {
    const before = 0.3;
    assert.ok(updateMastery(before, true) > before);
  }],
  ['BKT: observing wrong lowers mastery', () => {
    const before = 0.7;
    assert.ok(updateMastery(before, false) < before);
  }],
  ['BKT: stays within [0, 1] at the boundaries and never divides by zero', () => {
    for (const pL of [0, 0.5, 1]) {
      for (const correct of [true, false]) {
        const next = updateMastery(pL, correct);
        assert.ok(next >= 0 && next <= 1, `updateMastery(${pL}, ${correct}) = ${next}`);
      }
    }
    assert.ok(Number.isFinite(updateMastery(0, true, { ...DEFAULT_BKT, pGuess: 0 })));
    assert.ok(Number.isFinite(updateMastery(1, false, { ...DEFAULT_BKT, pSlip: 0 })));
  }],
  ['BKT: an all-correct sequence converges near 1', () => {
    const observations = Array.from({ length: 30 }, () => true);
    assert.ok(replayMastery(observations) > 0.99);
  }],
  ['rating derivation: the three objective tiers', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-derive-'));
    try {
      run(['init', 'derive', '--name', 'Derive', '--workspace', ws]);
      run(['add-module', 'derive', '--id', 'm-1', '--name', 'M', '--workspace', ws]);
      run(['add-concept', 'derive', '--id', 'c-1', '--name', 'C', '--module', 'm-1', '--workspace', ws]);
      run(['add-card', 'derive', '--concept', 'c-1', '--q', 'q', '--a', 'a', '--workspace', ws]);
      const wrong = run(['rate', 'derive', 'k-0001', '--correct', 'no', '--workspace', ws]);
      assert.equal(wrong.ratingWord, 'again');
      assert.equal(wrong.derivedBy, 'correct=no');
      const hinted = run(['rate', 'derive', 'k-0001', '--correct', 'yes', '--hint', '1', '--workspace', ws]);
      assert.equal(hinted.ratingWord, 'hard');
      assert.equal(hinted.derivedBy, 'hint>=1');
      const retried = run(['rate', 'derive', 'k-0001', '--correct', 'yes', '--attempts', '2', '--workspace', ws]);
      assert.equal(retried.ratingWord, 'hard');
      assert.equal(retried.derivedBy, 'attempts>=2');
      const clean = run(['rate', 'derive', 'k-0001', '--correct', 'yes', '--workspace', ws]);
      assert.equal(clean.ratingWord, 'good');
      assert.equal(clean.derivedBy, 'clean-recall');
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['rating derivation: easy needs a speed baseline', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'srs-easy-'));
    try {
      run(['init', 'easy', '--name', 'Easy', '--workspace', ws]);
      run(['add-module', 'easy', '--id', 'm-1', '--name', 'M', '--workspace', ws]);
      run(['add-concept', 'easy', '--id', 'c-1', '--name', 'C', '--module', 'm-1', '--workspace', ws]);
      run(['add-card', 'easy', '--concept', 'c-1', '--q', 'q', '--a', 'a', '--workspace', ws]);
      const first = run(['rate', 'easy', 'k-0001', '--correct', 'yes', '--task', 'recall', '--dur', '100', '--workspace', ws]);
      assert.equal(first.ratingWord, 'good');
      for (let i = 0; i < 3; i += 1) {
        run(['rate', 'easy', 'k-0001', '--correct', 'yes', '--task', 'recall', '--dur', '10000', '--workspace', ws]);
      }
      const fast = run(['rate', 'easy', 'k-0001', '--correct', 'yes', '--task', 'recall', '--dur', '100', '--workspace', ws]);
      assert.equal(fast.ratingWord, 'easy');
      assert.equal(fast.derivedBy, 'fast-recall');
      const slow = run(['rate', 'easy', 'k-0001', '--correct', 'yes', '--task', 'recall', '--dur', '10000', '--workspace', ws]);
      assert.equal(slow.ratingWord, 'good');
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['score: a fresh topic is unmeasured with coverage zero', () => {
    const state = {
      topic: 'fresh',
      name: 'Fresh',
      desiredRetention: 0.9,
      params: null,
      modules: { 'm-1': { id: 'm-1', name: 'M', concepts: ['c-1'] } },
      concepts: { 'c-1': { id: 'c-1', name: 'C', module: 'm-1', prereq: [], links: [], cards: ['k-0001'] } },
      cards: { 'k-0001': { id: 'k-0001', concept: 'c-1', stability: null, difficulty: null } },
    };
    const result = scoreTopic(state, [], '2026-10-08');
    assert.equal(result.coverage.score, 0);
    assert.equal(result.coverage.measured, 0);
    assert.equal(result.concepts[0].metrics.mastery.status, 'unmeasured');
    assert.equal(result.knowledgeTotal.status, 'unmeasured');
    assert.equal(result.calibration.status, 'unmeasured');
    assert.equal(result.balance.status, 'unmeasured');
    assert.equal(result.generalizationRate.status, 'unmeasured');
  }],
  ['score: mastery and knowledge total have values after objective reviews', () => {
    const state = {
      topic: 'measured',
      name: 'Measured',
      desiredRetention: 0.9,
      params: null,
      modules: { 'm-1': { id: 'm-1', name: 'M', concepts: ['c-1', 'c-2'] } },
      concepts: {
        'c-1': { id: 'c-1', name: 'C1', module: 'm-1', prereq: [], links: [], cards: ['k-0001'] },
        'c-2': { id: 'c-2', name: 'C2', module: 'm-1', prereq: [], links: [], cards: ['k-0002'] },
      },
      cards: {
        'k-0001': { id: 'k-0001', concept: 'c-1', stability: 10, difficulty: 5 },
        'k-0002': { id: 'k-0002', concept: 'c-2', stability: 20, difficulty: 4 },
      },
    };
    const reviews = [];
    for (const card of ['k-0001', 'k-0002']) {
      for (let day = 1; day <= 3; day += 1) {
        reviews.push({ ts: `2026-10-0${day}T00:00:00Z`, card, rating: 3, correct: true, hint: 0, task: 'recall', conf: 'high' });
      }
    }
    const result = scoreTopic(state, reviews, '2026-10-08');
    const mastery = result.concepts[0].metrics.mastery;
    assert.equal(mastery.status, 'measured');
    assert.ok(mastery.score > 0 && mastery.score <= 100, `mastery=${mastery.score}`);
    assert.equal(result.coverage.score, 100);
    assert.equal(result.knowledgeTotal.status, 'measured');
    assert.ok(result.knowledgeTotal.score > 0, `knowledgeTotal=${result.knowledgeTotal.score}`);
    const single = scoreConcept(state, reviews, 'c-1', '2026-10-08');
    assert.equal(single.metrics.transferRate.status, 'unmeasured');
  }],
  ['score: Brier flags overconfidence when confident and wrong', () => {
    const state = {
      topic: 'brier',
      name: 'Brier',
      desiredRetention: 0.9,
      params: null,
      modules: { 'm-1': { id: 'm-1', name: 'M', concepts: ['c-1'] } },
      concepts: { 'c-1': { id: 'c-1', name: 'C', module: 'm-1', prereq: [], links: [], cards: ['k-0001'] } },
      cards: { 'k-0001': { id: 'k-0001', concept: 'c-1', stability: null, difficulty: null } },
    };
    const reviews = [
      { ts: '2026-10-01T00:00:00Z', card: 'k-0001', rating: 1, correct: false, conf: 'high' },
      { ts: '2026-10-02T00:00:00Z', card: 'k-0001', rating: 1, correct: false, conf: 'high' },
    ];
    const result = scoreTopic(state, reviews, '2026-10-08');
    assert.equal(result.calibration.status, 'measured');
    assert.equal(result.calibration.accuracy, 0);
    assert.equal(result.calibration.meanConfidence, 0.9);
    assert.ok(result.calibration.overconfidence > 0, `overconfidence=${result.calibration.overconfidence}`);
    assert.ok(result.calibration.brier > 0);
  }],
  ['memory: observe counts a repeated pattern and promote elevates it to L2', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-promote-'));
    try {
      const text = '复习奇偶性时易将「定义域关于原点对称」误记为「值域关于原点对称」';
      const first = runMemory(['observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text, '--evidence', 'reviews k-0002 x2', '--workspace', ws]);
      const second = runMemory(['observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text, '--workspace', ws]);
      assert.equal(first.count, 1);
      assert.equal(second.count, 2);
      assert.equal(second.promoted, true);

      const result = runMemory(['promote', '--workspace', ws]);
      assert.equal(result.promoted.length, 1);
      assert.equal(result.promoted[0].count, 2);
      assert.ok(result.promoted[0].firstSeen <= result.promoted[0].lastSeen);

      const l2 = fs.readFileSync(path.join(ws, '.memory', 'profile', 'math.md'), 'utf8');
      assert.ok(l2.includes(text), 'L2 should contain the promoted pattern');
      assert.ok(l2.includes('[观察 2 次]'), 'L2 should record the occurrence count');
      assert.ok(l2.includes('reviews k-0002 x2'), 'L2 should keep the evidence');

      const l3 = fs.readFileSync(path.join(ws, '.memory', 'observations.jsonl'), 'utf8').split('\n').filter(Boolean);
      assert.equal(l3.length, 2, 'L3 must stay append-only (still 2 records)');
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['memory: promote leaves a single observation below the threshold', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-single-'));
    try {
      runMemory(['observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', '只出现一次的模式', '--workspace', ws]);
      const result = runMemory(['promote', '--workspace', ws]);
      assert.equal(result.promoted.length, 0);
      assert.equal(result.written.length, 0);
      assert.ok(!fs.existsSync(path.join(ws, '.memory', 'profile', 'math.md')), 'no L2 file below the threshold');
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['memory: context returns the full L1 and the requested L2 slice', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-context-'));
    try {
      const text = '先做类比后立即答对，未做类比时需提示';
      runMemory(['observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text, '--workspace', ws]);
      runMemory(['observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text, '--workspace', ws]);
      runMemory(['promote', '--workspace', ws]);
      runMemory(['rebuild', '--workspace', ws]);

      const profile = fs.readFileSync(path.join(ws, '.memory', 'profile.md'), 'utf8');
      const base = runMemory(['context', '--workspace', ws]);
      assert.equal(base.l1.text, profile, 'context returns the full L1');
      assert.equal(base.l2, undefined, 'no L2 without --domain');

      const scoped = runMemory(['context', '--domain', 'math', '--workspace', ws]);
      const l2 = fs.readFileSync(path.join(ws, '.memory', 'profile', 'math.md'), 'utf8');
      assert.equal(scoped.l2.domain, 'math');
      assert.equal(scoped.l2.text, l2, 'context returns the full requested L2');
      assert.ok(scoped.l2.text.includes(text));
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['memory: distill leaves an under-limit L1 untouched and is idempotent', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-distill-'));
    try {
      const text = '有界性针对特定区间而言，容易遗漏';
      runMemory(['observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text, '--workspace', ws]);
      runMemory(['observe', '--domain', 'math', '--topic', 'elementary-functions', '--text', text, '--workspace', ws]);
      runMemory(['rebuild', '--workspace', ws]);
      const before = fs.readFileSync(path.join(ws, '.memory', 'profile.md'), 'utf8');
      assert.ok(countLines(before) <= L1_LINE_LIMIT);

      const first = runMemory(['distill', '--workspace', ws]);
      assert.equal(first.l1.action, 'unchanged');
      const second = runMemory(['distill', '--workspace', ws]);
      assert.equal(second.l1.action, 'unchanged');
      assert.equal(fs.readFileSync(path.join(ws, '.memory', 'profile.md'), 'utf8'), before);
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['memory: rebuild reproduces the promote+distill derived output', () => {
    const a = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-consist-a-'));
    const b = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-consist-b-'));
    const seed = (ws) => {
      runMemory(['observe', '--domain', 'math', '--topic', 't', '--text', '模式甲', '--workspace', ws]);
      runMemory(['observe', '--domain', 'math', '--topic', 't', '--text', '模式甲', '--workspace', ws]);
      runMemory(['observe', '--domain', 'math', '--topic', 't', '--text', '模式乙', '--workspace', ws]);
      runMemory(['observe', '--domain', 'math', '--topic', 't', '--text', '模式乙', '--workspace', ws]);
    };
    try {
      seed(a);
      runMemory(['promote', '--workspace', a]);
      runMemory(['distill', '--workspace', a]);
      seed(b);
      runMemory(['rebuild', '--workspace', b]);
      assert.equal(
        fs.readFileSync(path.join(a, '.memory', 'profile.md'), 'utf8'),
        fs.readFileSync(path.join(b, '.memory', 'profile.md'), 'utf8'),
        'L1 differs between pipelines',
      );
      assert.equal(
        fs.readFileSync(path.join(a, '.memory', 'profile', 'math.md'), 'utf8'),
        fs.readFileSync(path.join(b, '.memory', 'profile', 'math.md'), 'utf8'),
        'L2 differs between pipelines',
      );
    } finally {
      fs.rmSync(a, { recursive: true, force: true });
      fs.rmSync(b, { recursive: true, force: true });
    }
  }],
  ['memory: an invalid --domain is rejected', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-domain-'));
    try {
      runMemoryFails(['observe', '--domain', 'Bad Slash', '--topic', 't', '--text', 'x', '--workspace', ws]);
      runMemoryFails(['promote', '--domain', 'Bad Slash', '--workspace', ws]);
      runMemoryFails(['context', '--domain', 'Bad Slash', '--workspace', ws]);
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
  ['memory: resident L1 and per-domain L2 stay within their hard line limits', () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mem-limits-'));
    try {
      const observations = [];
      for (let i = 0; i < 45; i += 1) {
        observations.push({ ts: '2026-10-01T00:00:00.000Z', domain: 'math', topic: 't', kind: 'self', text: `自述特征 ${i}`, evidence: '', signature: `自述特征 ${i}`, count: 1 });
      }
      for (let i = 0; i < 60; i += 1) {
        observations.push({ ts: '2026-10-01T00:00:00.000Z', domain: 'ai', topic: 't', kind: 'behavior', text: `行为模式 ${i}`, evidence: `evidence ${i}`, signature: `行为模式 ${i}`, count: 1 });
        observations.push({ ts: '2026-10-02T00:00:00.000Z', domain: 'ai', topic: 't', kind: 'behavior', text: `行为模式 ${i}`, evidence: '', signature: `行为模式 ${i}`, count: 2 });
      }
      fs.mkdirSync(path.join(ws, '.memory'), { recursive: true });
      fs.writeFileSync(path.join(ws, '.memory', 'observations.jsonl'), `${observations.map((o) => JSON.stringify(o)).join('\n')}\n`);
      const result = runMemory(['rebuild', '--workspace', ws]);

      const l1 = fs.readFileSync(path.join(ws, '.memory', 'profile.md'), 'utf8');
      const l2 = fs.readFileSync(path.join(ws, '.memory', 'profile', 'ai.md'), 'utf8');
      assert.ok(countLines(l1) <= L1_LINE_LIMIT, `L1 = ${countLines(l1)} lines`);
      assert.ok(countLines(l2) <= L2_LINE_LIMIT, `L2 = ${countLines(l2)} lines`);
      assert.equal(result.l1.lines, countLines(l1));
    } finally {
      fs.rmSync(ws, { recursive: true, force: true });
    }
  }],
];

let failures = 0;
for (const [name, fn] of CASES) {
  try {
    fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    failures += 1;
    console.log(`not ok - ${name}`);
    console.log(`      ${error && error.message ? error.message : error}`);
  }
}

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log(`\nall ${CASES.length} tests passed`);
