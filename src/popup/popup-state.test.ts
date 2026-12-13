import { describe, expect, it } from 'vitest';
import { RELEASE_CACHE_TTL_MS } from '../shared/constants';
import type { CachedReleases } from '../shared/github/release-cache';
import type { ReleaseSummary } from '../shared/github/release-mapper';
import type { Project } from '../shared/storage/projects-repository';
import { ProjectsRepository } from '../shared/storage/projects-repository';
import type { ReleaseCacheEntry } from '../shared/storage/release-cache-repository';
import { ReleaseCacheRepository } from '../shared/storage/release-cache-repository';
import { createMemoryKeyValueStorage } from '../testing/memory-key-value-storage';
import {
  cachedLatest,
  cachedVersions,
  loadPopupSnapshot,
  projectsNeedingRefresh,
} from './popup-state';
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

describe('projectsNeedingRefresh', () => {
  it('skips projects whose latest release was confirmed inside the cache TTL', () => {
    const state = snapshot([project('p', 'octocat', 'fresh')], {
      'octocat/fresh': { latest: cached(RELEASE_CACHE_TTL_MS - 1, [release(1, 'v1')]) },
    });

    expect(projectsNeedingRefresh(state, now)).toEqual([]);
  });

  it('includes projects with a stale, missing or list-only cache, keeping their order', () => {
    const state = snapshot(
      [
        project('fresh', 'octocat', 'fresh'),
        project('stale', 'octocat', 'stale'),
        project('uncached', 'octocat', 'uncached'),
        project('list-only', 'octocat', 'list-only'),
      ],
      {
        'octocat/fresh': { latest: cached(60_000, [release(1, 'v1')]) },
        'octocat/stale': { latest: cached(RELEASE_CACHE_TTL_MS, [release(2, 'v2')]) },
        'octocat/list-only': { list: cached(60_000, [release(3, 'v3')]) },
      },
    );

    expect(projectsNeedingRefresh(state, now).map((item) => item.id)).toEqual([
      'stale',
      'uncached',
      'list-only',
    ]);
  });
});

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
