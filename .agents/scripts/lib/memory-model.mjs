import path from 'node:path';
import { readJsonl } from './store.mjs';
import { nfc } from './util.mjs';

// 规格出处：.agents/design/05-memory.md（L1 硬上限 30 行，L2 每片 100 行，升格门槛 ≥2 次）
export const L1_LINE_LIMIT = 30;
export const L2_LINE_LIMIT = 100;
export const MIN_OCCURRENCES = 2;

export const KINDS = ['behavior', 'self', 'stat', 'calibration'];

export const OBSERVATIONS_REL = '.memory/observations.jsonl';

const KIND_LABEL = {
  behavior: '观察',
  self: '自述',
  stat: '统计',
  calibration: '校准',
};

const FEATURE_PRIORITY = {
  self: 0,
  calibration: 0,
  stat: 1,
  behavior: 3,
};

export function signatureOf(text) {
  return nfc(text).trim().replace(/\s+/g, ' ').toLowerCase();
}

export function observationsPath(workspace) {
  return path.join(workspace, '.memory', 'observations.jsonl');
}

export function l1Path(workspace) {
  return path.join(workspace, '.memory', 'profile.md');
}

export function l2Path(workspace, domain) {
  return path.join(workspace, '.memory', 'profile', `${domain}.md`);
}

export function countLines(text) {
  const value = String(text);
  if (value === '') return 0;
  const body = value.endsWith('\n') ? value.slice(0, -1) : value;
  return body.split(/\r?\n/).length;
}

export function readObservations(workspace) {
  return readJsonl(observationsPath(workspace));
}

export function aggregateDomain(observations) {
  const groups = new Map();
  for (const observation of observations) {
    const key = `${observation.domain}\u0000${observation.signature}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        domain: observation.domain,
        signature: observation.signature,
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
  return [...groups.values()].sort((a, b) => b.count - a.count
    || b.lastSeen.localeCompare(a.lastSeen)
    || a.domain.localeCompare(b.domain)
    || a.text.localeCompare(b.text, 'zh'));
}

export function crossDomainPatterns(observations) {
  const groups = new Map();
  for (const observation of observations) {
    let group = groups.get(observation.signature);
    if (!group) {
      group = {
        signature: observation.signature,
        text: observation.text,
        kind: observation.kind || 'behavior',
        count: 0,
        domains: new Map(),
        firstSeen: '',
        lastSeen: '',
      };
      groups.set(observation.signature, group);
    }
    group.count += 1;
    group.domains.set(observation.domain, (group.domains.get(observation.domain) || 0) + 1);
    const date = dateOf(observation.ts);
    if (date && (!group.firstSeen || date < group.firstSeen)) group.firstSeen = date;
    if (date && date > group.lastSeen) group.lastSeen = date;
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      domains: [...group.domains.entries()]
        .filter(([, count]) => count >= MIN_OCCURRENCES)
        .map(([domain]) => domain)
        .sort(),
    }))
    .filter((group) => group.domains.length >= 2)
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'zh'));
}

export function domainIndex(observations) {
  const promoted = new Set(aggregateDomain(observations)
    .filter((pattern) => pattern.count >= MIN_OCCURRENCES)
    .map((pattern) => pattern.domain));
  const totals = new Map();
  for (const observation of observations) {
    totals.set(observation.domain, (totals.get(observation.domain) || 0) + 1);
  }
  return [...promoted].sort().map((domain) => ({
    domain,
    count: totals.get(domain) || 0,
    file: `profile/${domain}.md`,
  }));
}

export function buildFeatures(observations) {
  const features = [];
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

export function renderL1(features, index) {
  const lines = ['# 学习者画像（常驻摘要）', '', '## 稳定特征', ''];
  if (features.length === 0) lines.push('- （暂无）');
  else lines.push(...features.map((feature) => `- ${feature}`));
  lines.push('', '## 领域索引', '');
  if (index.length === 0) lines.push('- （暂无）');
  else lines.push(...index.map((entry) => `- ${entry.domain}：${entry.count} 条观察 → ${entry.file}`));
  return `${lines.join('\n')}\n`;
}

export function renderL2(domain, entries) {
  const lines = [
    `# 画像分片：${domain}`,
    '',
    '> 事实来源：`.memory/observations.jsonl`（L3）；本文件可由 `memory rebuild` 重建。',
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
      const meta = [];
      const seen = entry.firstSeen === entry.lastSeen ? entry.firstSeen : `${entry.firstSeen} → ${entry.lastSeen}`;
      if (seen) meta.push(seen);
      if (entry.topics && entry.topics.length) meta.push(`主题：${entry.topics.join('、')}`);
      if (entry.evidence && entry.evidence.length) meta.push(`证据：${entry.evidence.join('；')}`);
      if (meta.length) lines.push(`  - ${meta.join('；')}`);
    }
  }
  return `${lines.join('\n')}\n`;
}

export function fitL1(features, index, limit = L1_LINE_LIMIT) {
  const ordered = features.slice().sort((a, b) => a.priority - b.priority
    || b.count - a.count
    || String(a.text).localeCompare(String(b.text), 'zh'));
  const kept = ordered.slice();
  while (kept.length > 0 && countLines(renderL1(kept.map((feature) => feature.text), index)) > limit) {
    kept.pop();
  }
  return renderL1(kept.map((feature) => feature.text), index);
}

export function fitL2(domain, entries, limit = L2_LINE_LIMIT) {
  const ordered = entries.slice().sort((a, b) => b.count - a.count
    || b.lastSeen.localeCompare(a.lastSeen)
    || a.text.localeCompare(b.text, 'zh'));
  const kept = ordered.slice();
  const dropped = () => ordered.length - kept.length;
  const render = () => {
    const body = renderL2(domain, kept);
    if (dropped() === 0) return body;
    return `${body.trimEnd()}\n- （另有 ${dropped()} 条较低频观察，原文见 \`${OBSERVATIONS_REL}\`）\n`;
  };
  while (kept.length > 0 && countLines(render()) > limit) kept.pop();
  return render();
}

export function planRegeneration(observations) {
  const promoted = aggregateDomain(observations).filter((pattern) => pattern.count >= MIN_OCCURRENCES);
  const domains = [...new Set(promoted.map((pattern) => pattern.domain))].sort();
  const l2 = domains.map((domain) => {
    const entries = promoted.filter((pattern) => pattern.domain === domain);
    return { domain, entries, text: fitL2(domain, entries) };
  });
  return { l1: fitL1(buildFeatures(observations), domainIndex(observations)), l2 };
}

export function parseProfile(markdown) {
  const features = [];
  const index = [];
  let section = null;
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

function dateOf(ts) {
  return typeof ts === 'string' && ts.length >= 10 ? ts.slice(0, 10) : '';
}
