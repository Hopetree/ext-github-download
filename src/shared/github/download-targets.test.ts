import { describe, expect, it } from 'vitest';
import type { ReleaseSummary } from './release-mapper';
import type { DownloadTarget } from './download-targets';
import { listDownloadTargets, matchTarget } from './download-targets';

const repo = { owner: 'octocat', repo: 'Hello-World' };

function release(overrides: Partial<ReleaseSummary> = {}): ReleaseSummary {
  return {
    id: 1,
    tag: 'v1.0.0',
    name: null,
    prerelease: false,
    publishedAt: '2026-01-02T03:04:05Z',
    assets: [],
    ...overrides,
  };
}

const asset = (id: number, name: string, size = 10, tag = 'v1.0.0') => ({
  id,
  name,
  size,
  downloadUrl: `https://github.com/octocat/Hello-World/releases/download/${tag}/${name}`,
});

describe('listDownloadTargets', () => {
  it('lists every uploaded asset with its name, url and size', () => {
    const targets = listDownloadTargets(
      repo,
      release({
        assets: [asset(1, 'chrome.zip', 2048), asset(2, 'firefox.zip', 4096)],
      }),
    );
    expect(targets).toEqual([
      {
        kind: 'asset',
        fileName: 'chrome.zip',
        url: 'https://github.com/octocat/Hello-World/releases/download/v1.0.0/chrome.zip',
        size: 2048,
      },
      {
        kind: 'asset',
        fileName: 'firefox.zip',
        url: 'https://github.com/octocat/Hello-World/releases/download/v1.0.0/firefox.zip',
        size: 4096,
      },
    ]);
  });

  it('falls back to the GitHub-generated source archives when there is no asset', () => {
    const targets = listDownloadTargets(repo, release());
    expect(targets).toEqual([
      {
        kind: 'source',
        fileName: 'Hello-World-v1.0.0.zip',
        url: 'https://github.com/octocat/Hello-World/archive/refs/tags/v1.0.0.zip',
        size: null,
      },
      {
        kind: 'source',
        fileName: 'Hello-World-v1.0.0.tar.gz',
        url: 'https://github.com/octocat/Hello-World/archive/refs/tags/v1.0.0.tar.gz',
        size: null,
      },
    ]);
  });

  it('percent-encodes owner, repository and every tag path segment', () => {
    const targets = listDownloadTargets(
      { owner: 'octo cat', repo: 'hello#world' },
      release({ tag: 'release/1.0 beta' }),
    );
    expect(targets[0]?.url).toBe(
      'https://github.com/octo%20cat/hello%23world/archive/refs/tags/release/1.0%20beta.zip',
    );
  });
});

describe('matchTarget', () => {
  const current: DownloadTarget = {
    kind: 'asset',
    fileName: 'chrome.zip',
    url: 'https://github.com/octocat/Hello-World/releases/download/v1.0.0/chrome.zip',
    size: 10,
  };

  it('returns the only target of the same kind when a newer release still has exactly one', () => {
    const newer = release({
      id: 2,
      tag: 'v1.1.0',
      assets: [asset(3, 'chrome.zip', 3000, 'v1.1.0')],
    });
    expect(matchTarget(newer, current, repo)).toEqual({
      kind: 'asset',
      fileName: 'chrome.zip',
      url: 'https://github.com/octocat/Hello-World/releases/download/v1.1.0/chrome.zip',
      size: 3000,
    });
  });

  it('matches by file name when the newer release has several assets', () => {
    const newer = release({
      assets: [asset(3, 'chrome.zip'), asset(4, 'firefox.zip')],
    });
    expect(matchTarget(newer, current, repo)?.fileName).toBe('chrome.zip');
  });

  it('returns null when the file name no longer exists among several assets', () => {
    const newer = release({ assets: [asset(3, 'chrome-v2.zip'), asset(4, 'firefox.zip')] });
    expect(matchTarget(newer, current, repo)).toBeNull();
  });

  it('returns null when the newer release offers another kind only', () => {
    const newer = release({ assets: [] });
    expect(matchTarget(newer, current, repo)).toBeNull();
  });
});
