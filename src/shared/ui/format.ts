const numberFormat = (digits: number) =>
  new Intl.NumberFormat('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Human readable file size; an empty string when the size is unknown or unusable. */
export function formatSize(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) {
    return '';
  }
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = value >= 100 || unit === 0 ? 0 : value >= 10 ? 1 : 2;
  return `${numberFormat(digits).format(value)} ${BYTE_UNITS[unit]}`;
}

/** Local calendar date such as `2026/12/13`; `—` when the value is not a date. */
export function formatDate(isoDateTime: string | null): string {
  const millis = isoDateTime === null ? Number.NaN : Date.parse(isoDateTime);
  if (Number.isNaN(millis)) {
    return '—';
  }
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(millis);
}

/** Local time of day such as `14:30`. */
export function formatTime(epochMilliseconds: number): string {
  return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(
    epochMilliseconds,
  );
}

/** Coarse age such as `5 分钟前`, falling back to a calendar date after a month. */
export function formatAge(isoDateTime: string, nowMs: number): string {
  const age = nowMs - Date.parse(isoDateTime);
  if (!Number.isFinite(age) || age < MINUTE) {
    return '刚刚';
  }
  if (age < HOUR) {
    return `${Math.floor(age / MINUTE)} 分钟前`;
  }
  if (age < DAY) {
    return `${Math.floor(age / HOUR)} 小时前`;
  }
  if (age < 30 * DAY) {
    return `${Math.floor(age / DAY)} 天前`;
  }
  return formatDate(isoDateTime);
}
