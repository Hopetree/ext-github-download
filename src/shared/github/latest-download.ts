import { AppError } from '../errors';
import type { DownloadTarget } from './download-targets';
import { matchTarget } from './download-targets';
import type { ReleaseSummary } from './release-mapper';
import type { RepoRef } from './repo-input';
import type { FetchReleasesResult } from './github-client';

export type RevalidationOutcome =
  | {
      readonly kind: 'download';
      readonly target: DownloadTarget;
      readonly status: 'confirmed' | 'updated';
    }
  | { readonly kind: 'choose-again'; readonly release: ReleaseSummary }
  | { readonly kind: 'unverified'; readonly error: AppError };

/**
 * Decides what "download the latest release" means after GitHub was asked again:
 *
 * - GitHub still reports the release the user saw: download exactly what was clicked.
 * - GitHub reports a newer release: download the counterpart (same file name, or the only
 *   file) so the user still gets the latest package with one click.
 * - The newer release has several files and none matches: do not guess, show the new release.
 * - GitHub could not be asked: nothing is downloaded; the caller offers the cached release
 *   as "not confirmed to be the latest" instead of silently downloading a stale package.
 */
export function planLatestDownload(
  repo: RepoRef,
  shown: ReleaseSummary,
  wanted: DownloadTarget,
  result: FetchReleasesResult,
): RevalidationOutcome {
  if (result.status === 'error') {
    return { kind: 'unverified', error: result.error };
  }
  const release = result.cache.releases[0];
  if (!release) {
    return {
      kind: 'unverified',
      error: new AppError('NOT_FOUND', 'GitHub reports no latest release'),
    };
  }
  if (release.id === shown.id) {
    return { kind: 'download', target: wanted, status: 'confirmed' };
  }
  const counterpart = matchTarget(release, wanted, repo);
  if (counterpart) {
    return { kind: 'download', target: counterpart, status: 'updated' };
  }
  return { kind: 'choose-again', release };
}
