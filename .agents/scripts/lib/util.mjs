const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function isSlug(value) {
  return typeof value === 'string' && SLUG_RE.test(value);
}

export function assertSlug(value, label) {
  if (!isSlug(value)) throw new Error(`invalid ${label}: ${JSON.stringify(value)}`);
  return value;
}

export function clampLimit(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new Error(`invalid limit: ${JSON.stringify(value)}`);
  return n;
}

export function round(value, digits) {
  if (value == null) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function pad(value, width = 2) {
  return String(value).padStart(width, '0');
}

export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function utcDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function diffDays(from, to) {
  return Math.round((utcDay(to) - utcDay(from)) / 86400000);
}

export function addDays(dateStr, days) {
  const d = new Date(utcDay(dateStr) + days * 86400000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function nowInfo() {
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
    weekday: WEEKDAYS[d.getDay()],
    date: localDate(d),
    hour: d.getHours(),
    minute: d.getMinutes(),
  };
}

export function formatSince(ms) {
  if (ms == null) return 'never';
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const body = arg.slice(2);
      if (body.includes('=')) {
        const index = body.indexOf('=');
        flags[body.slice(0, index)] = body.slice(index + 1);
      } else {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) {
          flags[body] = true;
        } else {
          flags[body] = next;
          i += 1;
        }
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

export function flagString(flags, name) {
  const value = flags[name];
  if (value === undefined || value === true) throw new Error(`missing --${name}`);
  return String(value);
}

export function nfc(text) {
  return String(text).normalize('NFC');
}
