import { AppError } from '../errors';

/** Subset of the Fetch `Headers` interface used to classify a failed GitHub response. */
export interface HeadersLike {
  get(name: string): string | null;
}

export type GithubFailure =
  | { readonly code: 'NOT_FOUND' }
  | { readonly code: 'UNAUTHORIZED' }
  | { readonly code: 'RATE_LIMITED'; readonly resetAt: number | null }
  | { readonly code: 'FORBIDDEN' }
  | { readonly code: 'HTTP_ERROR' };

/**
 * Maps a non-2xx GitHub status to a failure. GitHub reports exhausted rate limits either as
 * `429`, or as `403` together with `x-ratelimit-remaining: 0` or a `retry-after` header.
 */
export function classifyFailure(
  status: number,
  headers: HeadersLike,
  nowMs: number,
): GithubFailure {
  if (status === 401) {
    return { code: 'UNAUTHORIZED' };
  }
  if (status === 404) {
    return { code: 'NOT_FOUND' };
  }
  if (status === 403 || status === 429) {
    const retryAfter = parseRetryAfter(headers.get('retry-after'), nowMs);
    const remaining = headers.get('x-ratelimit-remaining');
    if (status === 429 || remaining === '0' || retryAfter !== null) {
      return {
        code: 'RATE_LIMITED',
        resetAt: retryAfter ?? parseUnixSeconds(headers.get('x-ratelimit-reset')),
      };
    }
  }
  if (status === 403) {
    return { code: 'FORBIDDEN' };
  }
  return { code: 'HTTP_ERROR' };
}

export function toAppError(failure: GithubFailure, status: number): AppError {
  switch (failure.code) {
    case 'NOT_FOUND':
      return new AppError('NOT_FOUND', 'Repository not found or has no published release', {
        status,
      });
    case 'UNAUTHORIZED':
      return new AppError('UNAUTHORIZED', 'GitHub rejected the access token', { status });
    case 'RATE_LIMITED':
      return new AppError('RATE_LIMITED', 'GitHub API rate limit exceeded', {
        status,
        ...(failure.resetAt === null ? {} : { resetAt: failure.resetAt }),
      });
    case 'FORBIDDEN':
      return new AppError('FORBIDDEN', 'GitHub refused the request', { status });
    case 'HTTP_ERROR':
      return new AppError('HTTP_ERROR', 'GitHub API request failed', { status });
  }
}

/** `Retry-After` is either a number of seconds or an HTTP date; result is epoch milliseconds. */
export function parseRetryAfter(value: string | null, nowMs: number): number | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    return nowMs + Number(trimmed) * 1000;
  }
  // HTTP dates start with a three-letter day name; anything else is not a usable date.
  if (!/^[A-Za-z]{3},\s/.test(trimmed)) {
    return null;
  }
  const date = Date.parse(trimmed);
  return Number.isNaN(date) ? null : date;
}

/** `x-ratelimit-reset` is UTC epoch seconds; result is epoch milliseconds. */
export function parseUnixSeconds(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value.trim())) {
    return null;
  }
  return Number(value.trim()) * 1000;
}
