import { GITHUB_HOST } from '../constants';
import type { ReleaseSummary } from './release-mapper';
import type { RepoRef } from './repo-input';

export type DownloadTargetKind = 'asset' | 'source';

export interface DownloadTarget {
  readonly kind: DownloadTargetKind;
  /** Shown on the download button and in the notice after the download started. */
  readonly fileName: string;
  readonly url: string;
  /** Size in bytes when GitHub reports one; `null` for auto-generated source archives. */
  readonly size: number | null;
}

/**
 * Everything a release offers for download: its uploaded assets, or — when the release
 * has none — the source archives GitHub generates for every tag.
 */
export function listDownloadTargets(repo: RepoRef, release: ReleaseSummary): DownloadTarget[] {
  if (release.assets.length > 0) {
    return release.assets.map((asset) => ({
      kind: 'asset',
      fileName: asset.name,
      url: asset.downloadUrl,
      size: asset.size,
    }));
  }
  return [
    {
      kind: 'source',
      fileName: `${repo.repo}-${release.tag}.zip`,
      url: sourceArchiveUrl(repo, release.tag, 'zip'),
      size: null,
    },
    {
      kind: 'source',
      fileName: `${repo.repo}-${release.tag}.tar.gz`,
      url: sourceArchiveUrl(repo, release.tag, 'tar.gz'),
      size: null,
    },
  ];
}

/** Finds the counterpart of `target` inside a newer release, or `null` when there is none. */
export function matchTarget(
  release: ReleaseSummary,
  target: DownloadTarget,
  repo: RepoRef,
): DownloadTarget | null {
  const candidates = listDownloadTargets(repo, release).filter(
    (candidate) => candidate.kind === target.kind,
  );
  if (candidates.length === 1) {
    return candidates[0] ?? null;
  }
  return candidates.find((candidate) => candidate.fileName === target.fileName) ?? null;
}

function sourceArchiveUrl(repo: RepoRef, tag: string, format: 'zip' | 'tar.gz'): string {
  const encodedTag = tag
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const owner = encodeURIComponent(repo.owner);
  const name = encodeURIComponent(repo.repo);
  return `https://${GITHUB_HOST}/${owner}/${name}/archive/refs/tags/${encodedTag}.${format}`;
}
