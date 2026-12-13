import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../errors';
import type { FetchReleasesResult } from './github-client';
import { refreshSequentially } from './sequential-refresh';

const ok: FetchReleasesResult = {
  status: 'updated',
  cache: { etag: null, fetchedAt: '2026-06-01T12:00:00.000Z', releases: [] },
};
const limited: FetchReleasesResult = {
  status: 'error',
  error: new AppError('RATE_LIMITED', 'slow down'),
};
const offline: FetchReleasesResult = {
  status: 'error',
  error: new AppError('NETWORK', 'offline'),
};

describe('refreshSequentially', () => {
  it('refreshes every project, one at a time and in order', async () => {
    const order: string[] = [];
    const refresh = vi.fn(async (item: string) => {
      order.push(`start ${item}`);
      await Promise.resolve();
      order.push(`end ${item}`);
      return ok;
    });

    await refreshSequentially(['a', 'b', 'c'], { refresh });

    expect(order).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it('reports every result before moving on', async () => {
    const seen: string[] = [];

    await refreshSequentially(['a', 'b'], {
      refresh: async (item) => (item === 'a' ? offline : ok),
      onResult: async (item, result) => {
        seen.push(`${item}:${result.status}`);
      },
    });

    expect(seen).toEqual(['a:error', 'b:updated']);
  });

  it('keeps going after an error that is not a rate limit', async () => {
    const refresh = vi.fn(async () => offline);

    await refreshSequentially(['a', 'b'], { refresh });

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('stops at the first rate-limit error so no further request is spent', async () => {
    const refresh = vi.fn(async (item: string) => (item === 'b' ? limited : ok));

    await refreshSequentially(['a', 'b', 'c', 'd'], { refresh });

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('handles an empty list and a rejecting refresh by propagating the failure', async () => {
    await expect(refreshSequentially([], { refresh: async () => ok })).resolves.toBeUndefined();

    await expect(
      refreshSequentially(['a'], {
        refresh: () => Promise.reject(new AppError('STORAGE', 'write failed')),
      }),
    ).rejects.toMatchObject({ code: 'STORAGE' });
  });
});
