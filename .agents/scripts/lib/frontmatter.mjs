const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export const RESERVED = new Set(['index.md', 'log.md']);

export function parseFrontmatter(input) {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const match = FM_RE.exec(text);
  if (!match) return { data: {}, raw: '', body: text, hasFrontmatter: false };
  return {
    data: parseYamlLite(match[1]),
    raw: match[1],
    body: text.slice(match[0].length),
    hasFrontmatter: true,
  };
}

export function parseYamlLite(source) {
  const data = {};
  let currentKey = null;
  for (const rawLine of source.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trimStart().startsWith('#')) continue;
    const indented = /^\s+\S/.test(rawLine);
    const line = rawLine.trim();
    if (indented && currentKey) {
      const entry = parseKeyValue(line);
      if (entry) {
        if (!Array.isArray(data[currentKey])) data[currentKey] = data[currentKey] ?? {};
        data[currentKey][entry.key] = entry.value;
      }
      continue;
    }
    const entry = parseKeyValue(line);
    if (!entry) continue;
    currentKey = entry.key;
    data[entry.key] = entry.value;
  }
  return data;
}

function parseKeyValue(line) {
  const idx = line.indexOf(':');
  if (idx === -1) return null;
  const key = line.slice(0, idx).trim();
  const rest = line.slice(idx + 1).trim();
  if (!key) return null;
  return { key, value: parseScalar(rest) };
}

function parseScalar(raw) {
  if (raw === '') return null;
  if (raw.startsWith('[') && raw.endsWith(']')) {
    return raw.slice(1, -1).split(',').map((s) => unquote(s.trim())).filter((s) => s !== '');
  }
  if (raw.startsWith('{') && raw.endsWith('}')) {
    const out = {};
    for (const part of splitTopLevel(raw.slice(1, -1))) {
      const [k, v] = part.split(':');
      if (k) out[k.trim()] = parseScalar((v || '').trim());
    }
    return out;
  }
  if (/^-?\d+(\.\d+)?$/.test(raw)) return Number(raw);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (raw === 'null') return null;
  return unquote(raw);
}

function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let buf = '';
  for (const ch of text) {
    if (ch === '{' || ch === '[') depth += 1;
    if (ch === '}' || ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) { parts.push(buf); buf = ''; continue; }
    buf += ch;
  }
  if (buf.trim()) parts.push(buf);
  return parts;
}

function unquote(value) {
  const v = value.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    return v.slice(1, -1);
  }
  return v;
}

export function serializeFrontmatter(data) {
  const lines = ['---'];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined) continue;
    lines.push(`${key}: ${serializeScalar(value)}`);
  }
  lines.push('---');
  return `${lines.join('\n')}\n`;
}

function serializeScalar(value) {
  if (value === null) return '';
  if (Array.isArray(value)) return `[${value.map((v) => formatText(String(v))).join(', ')}]`;
  if (typeof value === 'object') {
    const inner = Object.entries(value).map(([k, v]) => `${k}: ${formatInline(v)}`).join(', ');
    return `{ ${inner} }`;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return formatText(String(value));
}

function formatInline(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return formatText(String(value));
}

function formatText(text) {
  if (/[:#,\[\]{}]/.test(text) || text !== text.trim()) return JSON.stringify(text);
  return text;
}

export function isReserved(name) {
  return RESERVED.has(name);
}

export function extractDescription(body) {
  for (const line of body.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#') || t.startsWith('-') || t.startsWith('>')) continue;
    return t;
  }
  return null;
}
