import fs from 'node:fs';
import path from 'node:path';
import { listTopics, writeJson } from './store.ts';
import {
  OBSERVATIONS_FILE,
  REVIEWS_FILE,
  STATE_FILE,
  memoryDir,
  topicDir,
} from './paths.ts';

/**
 * 完整性清单（IF-03）：对事实层文件做 SHA256 快照。
 *
 * write=false 是只读校验，绝不落盘；write=true 才重写清单。
 * 清单自身不进哈希，否则每次写入都会让下一轮校验自相矛盾。
 */
export const MANIFEST_FILE = '.integrity-manifest.json';

interface ManifestFile {
  sha256: string;
  size: number;
}

interface ManifestContent {
  version: 1;
  algorithm: 'sha256';
  files: Record<string, ManifestFile>;
}

export type ManifestIssueReason = 'no-manifest' | 'invalid-manifest' | 'missing' | 'changed' | 'unexpected';

export interface ManifestIssue {
  file: string;
  reason: ManifestIssueReason;
  message?: string;
}

export interface ManifestCounts {
  files: number;
  verified: number;
  missing: number;
  changed: number;
  unexpected: number;
}

export interface ManifestReport {
  ok: boolean;
  issues: ManifestIssue[];
  counts: ManifestCounts;
  manifestPath: string;
  written: boolean;
}

const SOURCES_FILE = 'sources.jsonl';

function trackedFiles(workspace: string): string[] {
  const files = [
    path.join(memoryDir(workspace), OBSERVATIONS_FILE),
    path.join(memoryDir(workspace), SOURCES_FILE),
  ];
  for (const slug of listTopics(workspace)) {
    files.push(path.join(topicDir(workspace, slug), STATE_FILE));
    files.push(path.join(topicDir(workspace, slug), REVIEWS_FILE));
  }
  return files.filter((file) => fs.existsSync(file)).sort();
}

function relative(workspace: string, file: string): string {
  return path.relative(workspace, file).split(path.sep).join('/');
}

async function sha256(file: string): Promise<string> {
  const bytes = new Uint8Array(fs.readFileSync(file));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function failed(
  manifestPath: string,
  issues: ManifestIssue[],
  current: readonly string[],
): ManifestReport {
  return {
    ok: false,
    issues,
    counts: {
      files: current.length,
      verified: 0,
      missing: issues.filter((issue) => issue.reason === 'missing').length,
      changed: issues.filter((issue) => issue.reason === 'changed').length,
      unexpected: issues.filter((issue) => issue.reason === 'unexpected').length,
    },
    manifestPath,
    written: false,
  };
}

export async function verifyManifest(workspace: string, write: boolean): Promise<ManifestReport> {
  const manifestPath = path.join(workspace, MANIFEST_FILE);
  const current = trackedFiles(workspace);
  const files: Record<string, ManifestFile> = {};
  for (const file of current) {
    files[relative(workspace, file)] = { sha256: await sha256(file), size: fs.statSync(file).size };
  }

  if (write) {
    const content: ManifestContent = { version: 1, algorithm: 'sha256', files };
    writeJson(manifestPath, content);
    return {
      ok: true,
      issues: [],
      counts: {
        files: current.length,
        verified: current.length,
        missing: 0,
        changed: 0,
        unexpected: 0,
      },
      manifestPath,
      written: true,
    };
  }

  if (!fs.existsSync(manifestPath)) {
    return failed(manifestPath, [{ file: MANIFEST_FILE, reason: 'no-manifest' }], current);
  }

  let baseline: ManifestContent;
  try {
    baseline = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ManifestContent;
    if (!baseline || baseline.algorithm !== 'sha256' || typeof baseline.files !== 'object' || baseline.files === null) {
      throw new Error('清单结构不是 sha256 文件表');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return failed(manifestPath, [{ file: MANIFEST_FILE, reason: 'invalid-manifest', message }], current);
  }

  const issues: ManifestIssue[] = [];
  let verified = 0;
  for (const [name, expected] of Object.entries(baseline.files)) {
    const actual = files[name];
    if (!actual) {
      issues.push({ file: name, reason: 'missing' });
    } else if (actual.sha256 !== expected.sha256 || actual.size !== expected.size) {
      issues.push({ file: name, reason: 'changed' });
    } else {
      verified += 1;
    }
  }
  for (const name of Object.keys(files)) {
    if (!(name in baseline.files)) issues.push({ file: name, reason: 'unexpected' });
  }

  return {
    ok: issues.length === 0,
    issues,
    counts: {
      files: current.length,
      verified,
      missing: issues.filter((issue) => issue.reason === 'missing').length,
      changed: issues.filter((issue) => issue.reason === 'changed').length,
      unexpected: issues.filter((issue) => issue.reason === 'unexpected').length,
    },
    manifestPath,
    written: false,
  };
}
