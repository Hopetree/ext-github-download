import { describe, expect, it } from 'vitest';
import type { CachedReleases } from '../shared/github/release-cache';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import type { Project } from '../shared/storage/projects-repository';
import { ProjectsRepository } from '../shared/storage/projects-repository';
import type { ReleaseCacheEntry } from '../shared/storage/release-cache-repository';
import { ReleaseCacheRepository } from '../shared/storage/release-cache-repository';
import { createMemoryKeyValueStorage } from '../testing/memory-key-value-storage';
import { cachedLatest, cachedVersions, loadPopupSnapshot } from './popup-state';
import type { PopupSnapshot } from './popup-state';

const now = Date.parse('2026-06-01T12:00:00.000Z');

const release = (id: number, tag: string): ReleaseSummary => ({
  id,
  tag,
  name: null,
  prerelease: false,
  publishedAt: '2026-01-02T03:04:05Z',
  assets: [],
});

const project = (id: string, owner: string, repo: string): Project => ({
  id,
  owner,
  repo,
  addedAt: '2026-05-01T00:00:00.000Z',
  pattern: null,
});

const cached = (fetchedAgoMs: number, releases: ReleaseSummary[]): CachedReleases => ({
  etag: 'W/"etag"',
  fetchedAt: new Date(now - fetchedAgoMs).toISOString(),
  releases,
});

function snapshot(
  projects: readonly Project[],
  entries: Record<string, ReleaseCacheEntry>,
): PopupSnapshot {
  return { projects, cache: new Map(Object.entries(entries)) };
}

describe('cachedLatest and cachedVersions', () => {
  const latest = release(1, 'v2.0.0');
  const older = release(2, 'v1.0.0');
  const shown = project('p', 'OctoCat', 'Hello-World');
  const state = snapshot([shown], {
    'octocat/hello-world': { latest: cached(0, [latest]), list: cached(0, [latest, older]) },
  });

  it('read the newest release and the version list regardless of letter case', () => {
    expect(cachedLatest(state, shown)).toEqual(latest);
    expect(cachedVersions(state, shown)).toEqual([latest, older]);
  });

  it('return whatever is stored, no matter how old it is', () => {
    const old = snapshot([shown], {
      'octocat/hello-world': { latest: cached(365 * 24 * 3_600_000, [latest]) },
    });

    expect(cachedLatest(old, shown)).toEqual(latest);
  });

  it('are undefined when nothing was cached', () => {
    const empty = snapshot([shown], {});

    expect(cachedLatest(empty, shown)).toBeUndefined();
    expect(cachedVersions(empty, shown)).toBeUndefined();
  });
});

describe('loadPopupSnapshot', () => {
  it('reads the projects and their release caches together', async () => {
    const local = createMemoryKeyValueStorage();
    const projects = new ProjectsRepository(local, { generateId: () => 'id-1' });
    await projects.add({ owner: 'octocat', repo: 'Hello-World' });
    const releaseCache = new ReleaseCacheRepository(local);
    await releaseCache.save('octocat/hello-world', 'latest', cached(0, [release(1, 'v1')]));

    const loaded = await loadPopupSnapshot({ projects, releaseCache });

    expect(loaded.projects.map((item) => item.repo)).toEqual(['Hello-World']);
    expect(loaded.cache.get('octocat/hello-world')?.latest?.releases[0]?.tag).toBe('v1');
  });
});
