import { CliError, EXIT } from './exit.ts';

const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

export function isSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG_RE.test(value);
}

/**
 * 主题名与领域名都必须是 slug。
 * 这是防目录穿越的第一道闸：`../evil` 一类的输入在这里就被挡掉，
 * 而不是等到 path.join 之后再靠运气。
 */
export function assertSlug(value: unknown, label: string): string {
  if (!isSlug(value)) {
    throw new CliError(EXIT.USAGE, `invalid ${label}: ${JSON.stringify(value)}`);
  }
  return value;
}

export function clampLimit(value: unknown): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) {
    throw new CliError(EXIT.USAGE, `invalid limit: ${JSON.stringify(value)}`);
  }
  return n;
}

export function round(value: number | null | undefined, digits: number): number | null {
  if (value === null || value === undefined) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

export function localDate(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function utcDay(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y as number, (m as number) - 1, d as number);
}

export function diffDays(from: string, to: string): number {
  return Math.round((utcDay(to) - utcDay(from)) / 86400000);
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(utcDay(dateStr) + days * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export interface NowInfo {
  now: string;
  utc: string;
  tz: string;
  weekday: string;
  date: string;
  hour: number;
  minute: number;
}

/** 时间一律由工具产出，模型不参与计算（FR-02）。 */
export function nowInfo(): NowInfo {
  const d = new Date();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offset = -d.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  const abs = Math.abs(offset);
  const localIso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T`
    + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`
    + `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
  return {
    now: localIso,
    utc: d.toISOString(),
    tz,
    weekday: WEEKDAYS[d.getDay()] as string,
    date: localDate(d),
    hour: d.getHours(),
    minute: d.getMinutes(),
  };
}

export function formatSince(ms: number | null): string {
  if (ms === null) return 'never';
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function nfc(text: unknown): string {
  return String(text).normalize('NFC');
}
