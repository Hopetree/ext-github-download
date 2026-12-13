import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import { ErrorCodes } from '../errors';
import { describeError } from './error-text';
import { formatTime } from './format';

describe('describeError', () => {
  it('gives every error code a non-empty title', () => {
    for (const code of ErrorCodes) {
      expect(describeError(new AppError(code, 'technical message')).title.length).toBeGreaterThan(
        0,
      );
    }
  });

  it('explains the accepted input formats', () => {
    expect(describeError(new AppError('INVALID_INPUT', 'x')).detail).toContain('owner/repo');
  });

  it('names the time the rate limit resets when GitHub announced one', () => {
    const resetAt = Date.parse('2026-12-13T08:05:00.000Z');

    const text = describeError(new AppError('RATE_LIMITED', 'x', { status: 403, resetAt }));

    expect(text.detail).toContain(formatTime(resetAt));
    expect(describeError(new AppError('RATE_LIMITED', 'x', { status: 429 })).detail).not.toContain(
      '预计',
    );
  });

  it('distinguishes a timeout from a general network failure', () => {
    expect(describeError(new AppError('NETWORK', 'x', { timeout: 'true' })).title).toContain(
      '超时',
    );
    expect(describeError(new AppError('NETWORK', 'x')).title).not.toContain('超时');
  });

  it('adds the HTTP status when there is one', () => {
    expect(describeError(new AppError('HTTP_ERROR', 'x', { status: 502 })).detail).toBe('HTTP 502');
    expect(describeError(new AppError('HTTP_ERROR', 'x')).detail).toBeUndefined();
  });

  it('shows the technical message only for unknown errors', () => {
    expect(describeError(new AppError('UNKNOWN', 'something odd')).detail).toBe('something odd');
  });

  it('points to the GitHub release page when a download could not be started', () => {
    const text = describeError(new AppError('DOWNLOAD_FAILED', 'x', { url: 'https://github.com' }));

    expect(text.title).toBe('无法开始下载');
    expect(text.detail).not.toContain('https://');
  });
});
