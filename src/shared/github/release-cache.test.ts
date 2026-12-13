import { describe, expect, it } from 'vitest';
import { RELEASE_CACHE_TTL_MS } from '../constants';
import { isCacheFresh } from './release-cache';

const now = Date.parse('2026-06-01T12:00:00.000Z');

function cache(fetchedAt: string) {
  return { etag: 'W/"abc"', fetchedAt, releases: [] };
}

describe('isCacheFresh', () => {
  it('is false without a cache entry', () => {
    expect(isCacheFresh(null, now)).toBe(false);
    expect(isCacheFresh(undefined, now)).toBe(false);
  });

  it('is true inside the cache TTL', () => {
    expect(isCacheFresh(cache(new Date(now - RELEASE_CACHE_TTL_MS + 1).toISOString()), now)).toBe(
      true,
    );
    expect(isCacheFresh(cache(new Date(now).toISOString()), now)).toBe(true);
  });

  it('is false once the TTL has elapsed', () => {
    expect(isCacheFresh(cache(new Date(now - RELEASE_CACHE_TTL_MS).toISOString()), now)).toBe(
      false,
    );
    expect(isCacheFresh(cache('2026-01-01T00:00:00.000Z'), now)).toBe(false);
  });

  it('is false for a timestamp that cannot be parsed', () => {
    expect(isCacheFresh(cache('not a date'), now)).toBe(false);
  });

  it('is false when the clock moved backwards past the TTL', () => {
    expect(isCacheFresh(cache(new Date(now + RELEASE_CACHE_TTL_MS).toISOString()), now)).toBe(
      false,
    );
  });
});
