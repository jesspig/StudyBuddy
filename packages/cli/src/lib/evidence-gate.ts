import path from 'node:path';
import { CliError, EXIT } from './exit.ts';
import { evolveCandidatesFile, evolveRecordsFile } from './paths.ts';
import { readJsonl, readText } from './store.ts';

/**
 * 证据闸门（IF-04）。
 *
 * 只校验候选必填字段、引用键格式与评分泄漏词，不判断学习成效。
 * 体验层信号永远不进评分与掌握度；本模块不产出任何成效结论。
 */

export const GATE_FIELDS = ['cue', 'lesson', 'evidence', 'confidence'] as const;
export type GateField = (typeof GATE_FIELDS)[number];

export const BANNED_WORDS = ['grader', 'score', 'rubric', 'correct', 'rating', 'mastery'] as const;
export const CONFIDENCE_LEVELS = ['high', 'mid', 'low'] as const;

/** 引用键只认格式可解析的 id：sessionId 形如 s-...，cardId 形如 k-NNNN。 */
const SESSION_KEY_RE = /\bs-[0-9A-Za-z][0-9A-Za-z-]*\b/;
const CARD_KEY_RE = /\bk-\d+\b/;

const FIELD_MARKERS = new RegExp(
  '(?:^|[\\s，,；;|])(cue|lesson|evidence|confidence)\\s*[:：=]\\s*([^，,；;|]+)',
  'g',
);
const BULLET = /^\s*[-*]\s+/;

export type EvidenceIssueKind =
  | 'missing-field'
  | 'empty-field'
  | 'invalid-confidence'
  | 'unresolved-reference'
  | 'banned-word';

/** 可机读 issue：source 为相对路径或命令名，index 为记录/行号（0 表示命令输入）。 */
export interface EvidenceIssue {
  source: string;
  index: number;
  kind: EvidenceIssueKind;
  field: string;
  word?: string;
  message: string;
}

export interface EvidenceReport {
  checked: number;
  issues: EvidenceIssue[];
  ok: boolean;
}

export interface EvidenceCandidate {
  cue?: unknown;
  lesson?: unknown;
  evidence?: unknown;
  confidence?: unknown;
  [key: string]: unknown;
}

/** 闸门失败统一走 EXIT.USAGE，并把完整 issues 挂在 error 与 stderr 上。 */
export class EvidenceGateError extends CliError {
  readonly issues: readonly EvidenceIssue[];

  constructor(issues: readonly EvidenceIssue[]) {
    const summary = issues.map((issue) => `${issue.field}:${issue.kind}`).join('；');
    super(EXIT.USAGE, `证据闸门未通过：${summary} ${JSON.stringify(issues)}`);
    this.name = 'EvidenceGateError';
    this.issues = issues;
  }
}

export function hasReferenceKey(text: string): boolean {
  return SESSION_KEY_RE.test(text) || CARD_KEY_RE.test(text);
}

/** 评分泄漏词 tripwire；大小写不敏感、按整词匹配，避免误伤 inscription 一类子串。 */
export function scanBannedWords(
  text: string,
  source: string,
  field: string,
  index = 0,
): EvidenceIssue[] {
  const issues: EvidenceIssue[] = [];
  for (const word of BANNED_WORDS) {
    if (!new RegExp(`\\b${word}\\b`, 'i').test(text)) continue;
    issues.push({
      source,
      index,
      kind: 'banned-word',
      field,
      word,
      message: `${field} 含评分泄漏词 ${word}；体验层只记可观测行为`,
    });
  }
  return issues;
}

/** 纯函数：收集一条候选的全部问题，不抛异常，供 lint 汇总。 */
export function validateCandidate(
  candidate: EvidenceCandidate,
  source: string,
  index = 0,
): EvidenceIssue[] {
  const issues: EvidenceIssue[] = [];
  for (const field of GATE_FIELDS) {
    const value = candidate[field];
    if (value === undefined || value === null || value === '') {
      issues.push({
        source,
        index,
        kind: 'missing-field',
        field,
        message: `${field} 必填且非空`,
      });
      continue;
    }
    if (typeof value !== 'string') {
      issues.push({
        source,
        index,
        kind: 'empty-field',
        field,
        message: `${field} 必须是非空字符串`,
      });
      continue;
    }
    const text = value.trim();
    if (!text) {
      issues.push({
        source,
        index,
        kind: 'missing-field',
        field,
        message: `${field} 必填且非空`,
      });
      continue;
    }
    if (field === 'confidence' && !CONFIDENCE_LEVELS.includes(text.toLowerCase() as (typeof CONFIDENCE_LEVELS)[number])) {
      issues.push({
        source,
        index,
        kind: 'invalid-confidence',
        field,
        message: 'confidence 只能是 high / mid / low',
      });
    }
    if (field === 'evidence' && !hasReferenceKey(text)) {
      issues.push({
        source,
        index,
        kind: 'unresolved-reference',
        field,
        message: 'evidence 须含可解析的 sessionId（s-...）或 cardId（k-NNNN）',
      });
    }
    issues.push(...scanBannedWords(text, source, field, index));
  }
  return issues;
}

/** 写入前的硬闸门：有问题就抛 EXIT.USAGE，绝不返回「差不多通过」。 */
export function assertCandidate(
  candidate: EvidenceCandidate,
  source: string,
  index = 0,
): EvidenceReport {
  const issues = validateCandidate(candidate, source, index);
  if (issues.length > 0) throw new EvidenceGateError(issues);
  return { checked: 1, issues: [], ok: true };
}

function relative(workspace: string, file: string): string {
  return path.relative(workspace, file).split(path.sep).join('/');
}

/**
 * IF-04：扫描事实层与运行时生成的候选文件。文件不存在按空处理。
 * 老记录（没有四类字段的纯观测）不追溯，只对声明了候选字段的新记录生效（R-03）。
 */
export function lintEvidence(workspace: string): EvidenceReport {
  const issues: EvidenceIssue[] = [];
  let checked = 0;

  const recordsFile = evolveRecordsFile(workspace);
  const records = readJsonl<EvidenceCandidate>(recordsFile);
  for (let i = 0; i < records.length; i += 1) {
    const record = records[i] as EvidenceCandidate;
    if (typeof record !== 'object' || record === null) continue;
    if (!GATE_FIELDS.some((field) => Object.hasOwn(record, field))) continue;
    checked += 1;
    issues.push(...validateCandidate(record, relative(workspace, recordsFile), i + 1));
  }

  const candidatesFile = evolveCandidatesFile(workspace);
  const text = readText(candidatesFile, '');
  text.split(/\r?\n/).forEach((line, i) => {
    if (!BULLET.test(line)) return;
    checked += 1;
    const source = relative(workspace, candidatesFile);
    const candidate: EvidenceCandidate = {};
    let found = false;
    FIELD_MARKERS.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = FIELD_MARKERS.exec(line)) !== null) {
      candidate[match[1] as GateField] = (match[2] as string).trim();
      found = true;
    }
    // 有字段标记的按候选校验；旧式候选行没有标记，只过禁用词 tripwire。
    if (found) issues.push(...validateCandidate(candidate, source, i + 1));
    else issues.push(...scanBannedWords(line, source, 'text', i + 1));
  });

  return { checked, issues, ok: issues.length === 0 };
}

/** 供调用方在写事实层前核验整棵数据根；失败时错误里带可机读 issues。 */
export function assertEvidenceGate(workspace: string): EvidenceReport {
  const report = lintEvidence(workspace);
  if (!report.ok) throw new EvidenceGateError(report.issues);
  return report;
}
