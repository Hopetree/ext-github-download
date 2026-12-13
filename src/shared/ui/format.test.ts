import { describe, expect, it } from 'vitest';
import { formatAge, formatDate, formatSize, formatTime } from './format';

describe('formatSize', () => {
  it('prints bytes up to the kilobyte', () => {
    expect(formatSize(0)).toBe('0 B');
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(1023)).toBe('1,023 B');
  });

  it('switches units and trims decimals as the number grows', () => {
    expect(formatSize(1024)).toBe('1 KB');
    expect(formatSize(1536)).toBe('1.5 KB');
    expect(formatSize(12 * 1024)).toBe('12 KB');
    expect(formatSize(123 * 1024)).toBe('123 KB');
    expect(formatSize(1.5 * 1024 * 1024)).toBe('1.5 MB');
    expect(formatSize(2 * 1024 ** 4)).toBe('2 TB');
  });

  it('prints nothing for an unknown or unusable size', () => {
    expect(formatSize(null)).toBe('');
    expect(formatSize(-1)).toBe('');
    expect(formatSize(Number.NaN)).toBe('');
  });
});

describe('formatDate', () => {
  it('prints a calendar date in local time', () => {
    expect(formatDate('2026-12-13T08:00:00.000Z')).toMatch(/^\d{4}\/\d{2}\/\d{2}$/);
  });

  it('prints a placeholder for a missing or invalid date', () => {
    expect(formatDate(null)).toBe('—');
    expect(formatDate('not a date')).toBe('—');
  });
});

describe('formatTime', () => {
  it('prints an hour and minute', () => {
    expect(formatTime(Date.parse('2026-12-13T08:05:00.000Z'))).toMatch(/^\d{1,2}:\d{2}$/);
  });
});

describe('formatAge', () => {
  const now = Date.parse('2026-12-13T12:00:00.000Z');

  it.each([
    [10_000, '刚刚'],
    [5 * 60_000, '5 分钟前'],
    [3 * 3_600_000, '3 小时前'],
    [2 * 86_400_000, '2 天前'],
  ])('describes %d ms as %s', (age, text) => {
    expect(formatAge(new Date(now - age).toISOString(), now)).toBe(text);
  });

  it('falls back to a calendar date after a month', () => {
    expect(formatAge('2026-01-02T03:04:05Z', now)).toMatch(/^\d{4}\/\d{2}\/\d{2}$/);
  });

  it('treats a timestamp from the future as brand new', () => {
    expect(formatAge(new Date(now + 3_600_000).toISOString(), now)).toBe('刚刚');
  });
});
