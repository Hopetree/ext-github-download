import * as v from 'valibot';
import { describe, expect, it } from 'vitest';
import { IsoTimestampSchema } from './schema-primitives';

const isTimestamp = (value: unknown) => v.safeParse(IsoTimestampSchema, value).success;

describe('IsoTimestampSchema', () => {
  it.each([
    '2026-06-01T12:00:00.000Z',
    '2026-06-01T12:00:00Z',
    '2026-06-01T12:00:00.5Z',
    '2026-06-01T12:00:00+08:00',
    '2026-12-31T23:59:59-05:00',
  ])('accepts %s', (value) => {
    expect(isTimestamp(value)).toBe(true);
  });

  it('accepts exactly what Date.prototype.toISOString() produces', () => {
    expect(isTimestamp(new Date(0).toISOString())).toBe(true);
    expect(isTimestamp(new Date('2026-12-13T08:00:00.123Z').toISOString())).toBe(true);
  });

  it.each([
    ['an empty string', ''],
    ['a date without a time zone', '2026-06-01T12:00:00'],
    ['a date-only value', '2026-06-01'],
    ['a non-ISO date', 'June 1, 2026'],
    ['a relative time', 'yesterday'],
    ['a number of milliseconds', 1_797_145_878_000],
    ['an impossible day', '2026-02-30T00:00:00Z'],
    ['an impossible month', '2026-13-01T00:00:00Z'],
    ['an impossible hour', '2026-06-01T24:00:00Z'],
    ['a leap day in a non-leap year', '2026-02-29T00:00:00Z'],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expect(isTimestamp(value)).toBe(false);
  });

  it('accepts a real leap day', () => {
    expect(isTimestamp('2028-02-29T00:00:00.000Z')).toBe(true);
  });
});
