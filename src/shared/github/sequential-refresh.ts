import type { FetchReleasesResult } from './github-client';

export interface SequentialRefreshOptions<T> {
  readonly refresh: (item: T) => Promise<FetchReleasesResult>;
  readonly onResult?: (item: T, result: FetchReleasesResult) => void | Promise<void>;
}

/**
 * Refreshes projects one after another. GitHub asks clients not to send concurrent
 * requests, and once the hourly rate limit is exhausted every further request only makes
 * it worse, so the loop stops at the first rate-limit error.
 */
export async function refreshSequentially<T>(
  items: readonly T[],
  options: SequentialRefreshOptions<T>,
): Promise<void> {
  for (const item of items) {
    const result = await options.refresh(item);
    await options.onResult?.(item, result);
    if (result.status === 'error' && result.error.code === 'RATE_LIMITED') {
      return;
    }
  }
}
