import { describe, expect, it } from 'vitest';
import type { HeadersLike } from './rate-limit';
import { classifyFailure, parseRetryAfter, parseUnixSeconds, toAppError } from './rate-limit';

const now = Date.parse('2026-06-01T12:00:00.000Z');

function headers(entries: Record<string, string>): HeadersLike {
  return {
    get(name: string) {
      const key = Object.keys(entries).find((entry) => entry.toLowerCase() === name.toLowerCase());
      return key === undefined ? null : (entries[key] ?? null);
    },
  };
}

describe('classifyFailure', () => {
  it('maps 404 to NOT_FOUND', () => {
    expect(classifyFailure(404, headers({}), now)).toEqual({ code: 'NOT_FOUND' });
  });

  it('maps 429 to RATE_LIMITED using Retry-After seconds', () => {
    expect(classifyFailure(429, headers({ 'retry-after': '60' }), now)).toEqual({
      code: 'RATE_LIMITED',
      resetAt: now + 60_000,
    });
  });

  it('maps 429 to RATE_LIMITED using x-ratelimit-reset when there is no Retry-After', () => {
    expect(classifyFailure(429, headers({ 'x-ratelimit-reset': '1797145878' }), now)).toEqual({
      code: 'RATE_LIMITED',
      resetAt: 1797145878_000,
    });
  });

  it('maps 403 with an exhausted quota to RATE_LIMITED', () => {
    expect(
      classifyFailure(
        403,
        headers({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1000' }),
        now,
      ),
    ).toEqual({ code: 'RATE_LIMITED', resetAt: 1_000_000 });
  });

  it('maps 403 with Retry-After (secondary rate limit) to RATE_LIMITED', () => {
    expect(
      classifyFailure(403, headers({ 'retry-after': '30', 'x-ratelimit-remaining': '42' }), now),
    ).toEqual({
      code: 'RATE_LIMITED',
      resetAt: now + 30_000,
    });
  });

  it('maps 403 without rate-limit evidence to FORBIDDEN', () => {
    expect(classifyFailure(403, headers({ 'x-ratelimit-remaining': '42' }), now)).toEqual({
      code: 'FORBIDDEN',
    });
  });

  it('maps 401 to UNAUTHORIZED', () => {
    expect(classifyFailure(401, headers({}), now)).toEqual({ code: 'UNAUTHORIZED' });
  });

  it.each([400, 410, 422, 500, 502, 503])('maps %s to HTTP_ERROR', (status) => {
    expect(classifyFailure(status, headers({}), now)).toEqual({ code: 'HTTP_ERROR' });
  });
});

describe('toAppError', () => {
  it('carries the status and the reset time into the error details', () => {
    const error = toAppError({ code: 'RATE_LIMITED', resetAt: 1_797_145_878_000 }, 403);
    expect(error).toMatchObject({
      code: 'RATE_LIMITED',
      details: { status: 403, resetAt: 1_797_145_878_000 },
    });
  });

  it('omits the reset time when GitHub did not announce one', () => {
    expect(toAppError({ code: 'RATE_LIMITED', resetAt: null }, 429).details).toEqual({
      status: 429,
    });
  });

  it.each([
    [{ code: 'NOT_FOUND' } as const, 'NOT_FOUND'],
    [{ code: 'FORBIDDEN' } as const, 'FORBIDDEN'],
    [{ code: 'HTTP_ERROR' } as const, 'HTTP_ERROR'],
  ])('maps %o to %s', (failure, code) => {
    expect(toAppError(failure, 500)).toMatchObject({ code, details: { status: 500 } });
  });
});

describe('parseRetryAfter', () => {
  it('accepts seconds and HTTP dates', () => {
    expect(parseRetryAfter(' 90 ', now)).toBe(now + 90_000);
    expect(parseRetryAfter('Sun, 01 Feb 2026 12:00:00 GMT', now)).toBe(
      Date.parse('2026-02-01T12:00:00.000Z'),
    );
  });

  it('returns null for missing or unusable values', () => {
    expect(parseRetryAfter(null, now)).toBeNull();
    expect(parseRetryAfter('soon', now)).toBeNull();
    expect(parseRetryAfter('-5', now)).toBeNull();
  });
});

describe('parseUnixSeconds', () => {
  it('converts epoch seconds to milliseconds', () => {
    expect(parseUnixSeconds('1797145878')).toBe(1_797_145_878_000);
  });

  it('returns null for missing or non-numeric values', () => {
    expect(parseUnixSeconds(null)).toBeNull();
    expect(parseUnixSeconds('later')).toBeNull();
  });
});

describe('HeadersLike', () => {
  it('looks headers up case-insensitively, like Fetch Headers', () => {
    const like = headers({ 'X-RateLimit-Remaining': '0' });
    expect(like.get('x-ratelimit-remaining')).toBe('0');
    expect(like.get('retry-after')).toBeNull();
    expect(new Headers({ 'X-RateLimit-Remaining': '3' }).get('x-ratelimit-remaining')).toBe('3');
  });
});

describe('classifyFailure authentication', () => {
  it('still treats 403 with an exhausted quota as RATE_LIMITED', () => {
    expect(classifyFailure(403, headers({ 'x-ratelimit-remaining': '0' }), now)).toEqual({
      code: 'RATE_LIMITED',
      resetAt: null,
    });
  });

  it('describes UNAUTHORIZED with the HTTP status', () => {
    expect(toAppError({ code: 'UNAUTHORIZED' }, 401)).toMatchObject({
      code: 'UNAUTHORIZED',
      details: { status: 401 },
    });
  });
});
