import { describe, expect, it } from 'vitest';
import { AppError } from '../errors';
import type { DownloadTarget } from './download-targets';
import { planLatestDownload } from './latest-download';
import type { ReleaseSummary } from './release-mapper';
import type { CachedReleases } from './release-cache';
import type { FetchReleasesResult } from './github-client';

const repo = { owner: 'octocat', repo: 'Hello-World' };

function release(id: number, tag: string, assetNames: string[] = ['app.zip']): ReleaseSummary {
  return {
    id,
    tag,
    name: null,
    prerelease: false,
    publishedAt: '2026-01-02T03:04:05Z',
    assets: assetNames.map((name, index) => ({
      id: id * 10 + index,
      name,
      size: 100,
      downloadUrl: `https://github.com/octocat/Hello-World/releases/download/${tag}/${name}`,
    })),
  };
}

function cached(releases: ReleaseSummary[]): CachedReleases {
  return { etag: null, fetchedAt: '2026-06-01T12:00:00.000Z', releases };
}

const updated = (releases: ReleaseSummary[]): FetchReleasesResult => ({
  status: 'updated',
  cache: cached(releases),
});
const notModified = (releases: ReleaseSummary[]): FetchReleasesResult => ({
  status: 'not-modified',
  cache: cached(releases),
});
const failed = (code: AppError['code']): FetchReleasesResult => ({
  status: 'error',
  error: new AppError(code, 'x'),
});

describe('planLatestDownload', () => {
  const shown = release(1, 'v1.0.0');
  const wanted: DownloadTarget = {
    kind: 'asset',
    fileName: 'app.zip',
    url: 'https://github.com/octocat/Hello-World/releases/download/v1.0.0/app.zip',
    size: 100,
  };

  it('downloads the clicked file when GitHub still reports the same latest release', () => {
    expect(planLatestDownload(repo, shown, wanted, notModified([shown]))).toEqual({
      kind: 'download',
      target: wanted,
      status: 'confirmed',
    });
    expect(planLatestDownload(repo, shown, wanted, updated([shown]))).toEqual({
      kind: 'download',
      target: wanted,
      status: 'confirmed',
    });
  });

  it('downloads the counterpart from a newer release', () => {
    const newer = release(2, 'v1.1.0');

    const outcome = planLatestDownload(repo, shown, wanted, updated([newer]));

    expect(outcome.kind === 'download' && outcome.status).toBe('updated');
    expect(outcome.kind === 'download' && outcome.target.url).toContain('/download/v1.1.0/app.zip');
  });

  it('downloads the file with the same name when the newer release has several', () => {
    const newer = release(2, 'v1.1.0', ['other.zip', 'app.zip']);

    const outcome = planLatestDownload(repo, shown, wanted, updated([newer]));

    expect(outcome.kind === 'download' && outcome.target.fileName).toBe('app.zip');
  });

  it('does not guess when the newer release has several files and none matches', () => {
    const newer = release(2, 'v1.1.0', ['chrome.zip', 'firefox.zip']);

    expect(planLatestDownload(repo, shown, wanted, updated([newer]))).toEqual({
      kind: 'choose-again',
      release: newer,
    });
  });

  it.each(['RATE_LIMITED', 'NETWORK', 'NOT_FOUND', 'HTTP_ERROR'] as const)(
    'downloads nothing when GitHub could not confirm the latest release (%s)',
    (code) => {
      const outcome = planLatestDownload(repo, shown, wanted, failed(code));

      expect(outcome.kind).toBe('unverified');
      expect(outcome.kind === 'unverified' && outcome.error.code).toBe(code);
    },
  );

  it('downloads nothing when the latest endpoint answers without a release', () => {
    expect(planLatestDownload(repo, shown, wanted, updated([])).kind).toBe('unverified');
  });
});
