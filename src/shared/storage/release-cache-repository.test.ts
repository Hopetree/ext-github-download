import { describe, expect, it } from 'vitest';
import { STORAGE_KEYS } from '../constants';
import type { CachedReleases } from '../github/release-cache';
import { createMemoryKeyValueStorage } from '../../testing/memory-key-value-storage';
import { ReleaseCacheRepository } from './release-cache-repository';

function cache(tag: string, etag = `W/"${tag}"`): CachedReleases {
  return {
    etag,
    fetchedAt: '2026-06-01T12:00:00.000Z',
    releases: [
      {
        id: 1,
        tag,
        name: null,
        prerelease: false,
        publishedAt: '2026-01-02T03:04:05Z',
        assets: [],
      },
    ],
  };
}

const entry = async (repository: ReleaseCacheRepository, key: string) =>
  (await repository.listEntries())[key];

describe('ReleaseCacheRepository', () => {
  it('has no entry before anything was fetched', async () => {
    expect(await new ReleaseCacheRepository(createMemoryKeyValueStorage()).listEntries()).toEqual(
      {},
    );
  });

  it('stores the latest release and the release list of a project independently', async () => {
    const repository = new ReleaseCacheRepository(createMemoryKeyValueStorage());

    await repository.save('octocat/x', 'latest', cache('v2.0.0'));
    await repository.save('octocat/x', 'list', cache('v2.0.0', 'W/"list"'));

    expect(await entry(repository, 'octocat/x')).toEqual({
      latest: cache('v2.0.0'),
      list: cache('v2.0.0', 'W/"list"'),
    });
  });

  it('keys entries case-insensitively', async () => {
    const repository = new ReleaseCacheRepository(createMemoryKeyValueStorage());

    await repository.save('OctoCat/X', 'latest', cache('v1.0.0'));

    expect(await entry(repository, 'octocat/x')).toEqual({ latest: cache('v1.0.0') });
  });

  it('overwrites only the query that was saved', async () => {
    const repository = new ReleaseCacheRepository(createMemoryKeyValueStorage());
    await repository.save('a/b', 'latest', cache('v1.0.0'));
    await repository.save('a/b', 'list', cache('v1.0.0'));

    await repository.save('a/b', 'latest', cache('v1.1.0'));

    expect(await entry(repository, 'a/b')).toEqual({
      latest: cache('v1.1.0'),
      list: cache('v1.0.0'),
    });
  });

  it('keeps every entry when several projects are refreshed at the same time', async () => {
    const repository = new ReleaseCacheRepository(createMemoryKeyValueStorage());

    await Promise.all([
      repository.save('a/one', 'latest', cache('v1.0.0')),
      repository.save('a/two', 'latest', cache('v2.0.0')),
      repository.save('a/three', 'latest', cache('v3.0.0')),
    ]);

    expect(Object.keys(await repository.listEntries()).sort()).toEqual([
      'a/one',
      'a/three',
      'a/two',
    ]);
  });

  it('drops entries of projects that no longer exist', async () => {
    const repository = new ReleaseCacheRepository(createMemoryKeyValueStorage());
    await repository.save('a/kept', 'latest', cache('v1.0.0'));
    await repository.save('b/gone', 'latest', cache('v1.0.0'));

    await repository.retainOnly(['A/KEPT']);

    expect(await entry(repository, 'a/kept')).toEqual({ latest: cache('v1.0.0') });
    expect(await entry(repository, 'b/gone')).toBeUndefined();
  });

  it('drops a cache document that does not match the schema', async () => {
    const storage = createMemoryKeyValueStorage();
    await storage.set(STORAGE_KEYS.releaseCache, {
      version: 1,
      entries: { 'a/b': { latest: { etag: 1 } } },
    });
    const repository = new ReleaseCacheRepository(storage);

    expect(await repository.listEntries()).toEqual({});
    expect(await storage.get(STORAGE_KEYS.releaseCache)).toEqual({ version: 1, entries: {} });
  });
});
