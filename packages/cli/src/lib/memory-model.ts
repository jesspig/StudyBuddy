import { readJsonl } from './store.ts';
import { nfc } from './util.ts';
import { MEMORY_DIR, OBSERVATIONS_FILE, observationsFile, profileFile, profileSliceFile } from './paths.ts';

/** 渲染文本里引用的 L3 相对路径，由常量拼出，避免和实际布局脱节。 */
const OBSERVATIONS_REL = `${MEMORY_DIR}/${OBSERVATIONS_FILE}`;

/**
 * 学习者画像的三层记忆（规格来源：画像技能的 `references/memory-design.md`）。
 *
 * L1 `profile.md`    常驻摘要，硬上限 30 行——它每次都要进上下文，超了就是净负担。
 * L2 `profile/<域>.md` 分片，每片 100 行，按域按需加载。
 * L3 `observations.jsonl` 事实层，append-only，只增不改。
 *
 * 派生关系是单向的：L1 与 L2 都能由 L3 完全重建。任何「在 L1 里手改一句」的做法
 * 都会在下一次 rebuild 时被抹掉，这是设计意图，不是 bug。
 */

export const L1_LINE_LIMIT = 30;
export const L2_LINE_LIMIT = 100;
export const MIN_OCCURRENCES = 2;

export const KINDS = ['behavior', 'self', 'stat', 'calibration'] as const;
export type Kind = (typeof KINDS)[number];

const KIND_LABEL: Record<string, string> = {
  behavior: '观察',
  self: '自述',
  stat: '统计',
  calibration: '校准',
};

/** 升格优先级：自述与校准最该进常驻摘要，行为观察最次（它量大且重复）。 */
const FEATURE_PRIORITY: Record<string, number> = {
  self: 0,
  calibration: 0,
  stat: 1,
  behavior: 3,
};

export interface ObservationRecord {
  ts?: string | undefined;
  domain: string;
  topic?: string | null | undefined;
  kind?: string | undefined;
  text: string;
  evidence?: string | null | undefined;
  promoted?: boolean | undefined;
  supersedes?: string | null | undefined;
  signature?: string | undefined;
}

export interface DomainPattern {
  domain: string;
  signature: string;
  text: string;
  kind: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  evidence: string[];
  topics: string[];
}

export interface CrossDomainPattern {
  signature: string;
  text: string;
  kind: string;
  count: number;
  domains: string[];
  firstSeen: string;
  lastSeen: string;
}

export interface Feature {
  text: string;
  priority: number;
  count: number;
  kind: string;
  domain?: string;
}

export interface DomainIndexEntry {
  domain: string;
  count: number;
  file: string;
}

/** 归一化指纹：全角半角、大小写、空白都不该把同一个模式拆成两条。 */
export function signatureOf(text: string): string {
  return nfc(text).trim().replace(/\s+/g, ' ').toLowerCase();
}

export function observationsPath(workspace: string): string {
  return observationsFile(workspace);
}

export function l1Path(workspace: string): string {
  return profileFile(workspace);
}

export function l2Path(workspace: string, domain: string): string {
  return profileSliceFile(workspace, domain);
}

export function countLines(text: string): number {
  const value = String(text);
  if (value === '') return 0;
  const body = value.endsWith('\n') ? value.slice(0, -1) : value;
  return body.split(/\r?\n/).length;
}

export function readObservations(workspace: string): ObservationRecord[] {
  return readJsonl<ObservationRecord>(observationsPath(workspace));
}

export function aggregateDomain(observations: readonly ObservationRecord[]): DomainPattern[] {
  const groups = new Map<string, DomainPattern>();
  for (const observation of observations) {
    const signature = observation.signature ?? signatureOf(observation.text);
    const key = `${observation.domain}\u0000${signature}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        domain: observation.domain,
        signature,
        text: observation.text,
        kind: observation.kind || 'behavior',
        count: 0,
        firstSeen: '',
        lastSeen: '',
        evidence: [],
        topics: [],
      };
      groups.set(key, group);
    }
    group.count += 1;
    const date = dateOf(observation.ts);
    if (date && (!group.firstSeen || date < group.firstSeen)) group.firstSeen = date;
    if (date && date > group.lastSeen) group.lastSeen = date;
    if (observation.evidence && !group.evidence.includes(observation.evidence)) {
      group.evidence.push(observation.evidence);
    }
    if (observation.topic && !group.topics.includes(observation.topic)) {
      group.topics.push(observation.topic);
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.count - a.count
      || b.lastSeen.localeCompare(a.lastSeen)
      || a.domain.localeCompare(b.domain)
      || a.text.localeCompare(b.text, 'zh'),
  );
}

export function crossDomainPatterns(observations: readonly ObservationRecord[]): CrossDomainPattern[] {
  // 内部用 Map 计数，对外再摊平成有序数组。两种形状不能混用同一个类型：
  // 前者要可变计数，后者要跨域判断结果，硬合并只会让类型撒谎。
  interface CrossGroup {
    signature: string;
    text: string;
    kind: string;
    count: number;
    domains: Map<string, number>;
    firstSeen: string;
    lastSeen: string;
  }

  const groups = new Map<string, CrossGroup>();
  for (const observation of observations) {
    const signature = observation.signature ?? signatureOf(observation.text);
    let group = groups.get(signature);
    if (!group) {
      group = {
        signature,
        text: observation.text,
        kind: observation.kind || 'behavior',
        count: 0,
        domains: new Map<string, number>(),
        firstSeen: '',
        lastSeen: '',
      };
      groups.set(signature, group);
    }
    group.count += 1;
    group.domains.set(observation.domain, (group.domains.get(observation.domain) ?? 0) + 1);
    const date = dateOf(observation.ts);
    if (date && (!group.firstSeen || date < group.firstSeen)) group.firstSeen = date;
    if (date && date > group.lastSeen) group.lastSeen = date;
  }
  return [...groups.values()]
    .map((group) => ({
      signature: group.signature,
      text: group.text,
      kind: group.kind,
      count: group.count,
      domains: [...group.domains.entries()]
        .filter(([, count]) => count >= MIN_OCCURRENCES)
        .map(([domain]) => domain)
        .sort(),
      firstSeen: group.firstSeen,
      lastSeen: group.lastSeen,
    }))
    .filter((group) => group.domains.length >= 2)
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'zh'));
}

export function domainIndex(observations: readonly ObservationRecord[]): DomainIndexEntry[] {
  const promoted = new Set(
    aggregateDomain(observations)
      .filter((pattern) => pattern.count >= MIN_OCCURRENCES)
      .map((pattern) => pattern.domain),
  );
  const totals = new Map<string, number>();
  for (const observation of observations) {
    totals.set(observation.domain, (totals.get(observation.domain) ?? 0) + 1);
  }
  return [...promoted].sort().map((domain) => ({
    domain,
    count: totals.get(domain) ?? 0,
    file: `profile/${domain}.md`,
  }));
}

export function buildFeatures(observations: readonly ObservationRecord[]): Feature[] {
  const features: Feature[] = [];
  for (const pattern of aggregateDomain(observations)) {
    if (pattern.kind === 'behavior') continue;
    const label = KIND_LABEL[pattern.kind] || pattern.kind;
    features.push({
      text: `${pattern.text}（[${label}] ${pattern.count} 次；${pattern.firstSeen}）`,
      priority: FEATURE_PRIORITY[pattern.kind] ?? 2,
      count: pattern.count,
      kind: pattern.kind,
      domain: pattern.domain,
    });
  }
  for (const pattern of crossDomainPatterns(observations)) {
    if (pattern.kind !== 'behavior') continue;
    features.push({
      text: `${pattern.text}（[观察 ${pattern.count} 次]；跨领域：${pattern.domains.join('、')}）`,
      priority: 2,
      count: pattern.count,
      kind: 'behavior',
    });
  }
  return features;
}

export function renderL1(features: readonly string[], index: readonly DomainIndexEntry[]): string {
  const lines = ['# 学习者画像（常驻摘要）', '', '## 稳定特征', ''];
  if (features.length === 0) lines.push('- （暂无）');
  else lines.push(...features.map((feature) => `- ${feature}`));
  lines.push('', '## 领域索引', '');
  if (index.length === 0) lines.push('- （暂无）');
  else lines.push(...index.map((entry) => `- ${entry.domain}：${entry.count} 条观察 → ${entry.file}`));
  return `${lines.join('\n')}\n`;
}

export function renderL2(domain: string, entries: readonly DomainPattern[]): string {
  const lines = [
    `# 画像分片：${domain}`,
    '',
    `> 事实来源：\`${OBSERVATIONS_REL}\`（L3）；本文件可由 \`memory rebuild\` 重建。`,
    '',
    '## 行为观察',
    '',
  ];
  if (entries.length === 0) {
    lines.push('- （暂无）');
  } else {
    for (const entry of entries) {
      const label = KIND_LABEL[entry.kind] || entry.kind;
      lines.push(`- [${label} ${entry.count} 次] ${entry.text}`);
      const meta: string[] = [];
      const seen = entry.firstSeen === entry.lastSeen ? entry.firstSeen : `${entry.firstSeen} → ${entry.lastSeen}`;
      if (seen) meta.push(seen);
      if (entry.topics.length) meta.push(`主题：${entry.topics.join('、')}`);
      if (entry.evidence.length) meta.push(`证据：${entry.evidence.join('；')}`);
      if (meta.length) lines.push(`  - ${meta.join('；')}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

/**
 * 把特征裁剪进 L1 行数上限：按优先级与出现次数排序后从头保留，
 * 直到渲染结果不超限。被裁掉的不是「不重要」，只是「这一层放不下」——
 * 原文仍在 L3，随时可查。
 */
export function fitL1(features: readonly Feature[], index: readonly DomainIndexEntry[], limit = L1_LINE_LIMIT): string {
  const ordered = features.slice().sort(
    (a, b) => a.priority - b.priority || b.count - a.count || String(a.text).localeCompare(String(b.text), 'zh'),
  );
  const kept = ordered.slice();
  while (kept.length > 0 && countLines(renderL1(kept.map((feature) => feature.text), index)) > limit) {
    kept.pop();
  }
  return renderL1(kept.map((feature) => feature.text), index);
}

export function fitL2(domain: string, entries: readonly DomainPattern[], limit = L2_LINE_LIMIT): string {
  const ordered = entries.slice().sort(
    (a, b) => b.count - a.count || b.lastSeen.localeCompare(a.lastSeen) || a.text.localeCompare(b.text, 'zh'),
  );
  const kept = ordered.slice();
  const dropped = (): number => ordered.length - kept.length;
  const render = (): string => {
    const body = renderL2(domain, kept);
    if (dropped() === 0) return body;
    return `${body.trimEnd()}\n- （另有 ${dropped()} 条较低频观察，原文见 \`${OBSERVATIONS_REL}\`）\n`;
  };
  while (kept.length > 0 && countLines(render()) > limit) kept.pop();
  return render();
}

export interface RegenerationPlan {
  l1: string;
  l2: Array<{ domain: string; entries: DomainPattern[]; text: string }>;
}

export function planRegeneration(observations: readonly ObservationRecord[]): RegenerationPlan {
  const promoted = aggregateDomain(observations).filter((pattern) => pattern.count >= MIN_OCCURRENCES);
  const domains = [...new Set(promoted.map((pattern) => pattern.domain))].sort();
  const l2 = domains.map((domain) => {
    const entries = promoted.filter((pattern) => pattern.domain === domain);
    return { domain, entries, text: fitL2(domain, entries) };
  });
  return { l1: fitL1(buildFeatures(observations), domainIndex(observations)), l2 };
}

export function parseProfile(markdown: string): { features: string[]; index: string[] } {
  const features: string[] = [];
  const index: string[] = [];
  let section: 'features' | 'index' | null = null;
  for (const raw of String(markdown).split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '## 稳定特征') {
      section = 'features';
      continue;
    }
    if (line === '## 领域索引') {
      section = 'index';
      continue;
    }
    if (!line.startsWith('- ')) continue;
    const item = line.slice(2).trim();
    if (item === '（暂无）') continue;
    if (section === 'features') features.push(item);
    else if (section === 'index') index.push(item);
  }
  return { features, index };
}

function dateOf(ts: string | undefined): string {
  return typeof ts === 'string' && ts.length >= 10 ? ts.slice(0, 10) : '';
}
