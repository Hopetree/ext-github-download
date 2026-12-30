import { describe, expect, it } from 'vitest';
import { createMemoryKeyValueStorage } from '../../testing/memory-key-value-storage';
import { DownloadSettingsRepository } from './download-settings-repository';
import type { KeyValueStorage } from './key-value-storage';

function setup(
  storage: KeyValueStorage = createMemoryKeyValueStorage(),
): DownloadSettingsRepository {
  return new DownloadSettingsRepository(storage);
}

describe('DownloadSettingsRepository', () => {
  it('defaults to direct GitHub downloads', async () => {
    expect(await setup().get()).toEqual({ version: 2, mirrorTemplate: null });
  });

  it('saves a preset or custom mirror template and can clear it', async () => {
    const repository = setup();

    await repository.setMirrorTemplate('https://gh-proxy.com/{url}');
    expect((await repository.get()).mirrorTemplate).toBe('https://gh-proxy.com/{url}');

    await repository.setMirrorTemplate('https://mirror.example/proxy/');
    expect((await repository.get()).mirrorTemplate).toBe('https://mirror.example/proxy/{url}');

    await repository.setMirrorTemplate(null);
    expect((await repository.get()).mirrorTemplate).toBeNull();
  });

  it('rejects an invalid mirror and keeps the stored one', async () => {
    const repository = setup();
    await repository.setMirrorTemplate('https://mirror.example/{url}');

    await expect(repository.setMirrorTemplate('ftp://mirror.example/')).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
    expect((await repository.get()).mirrorTemplate).toBe('https://mirror.example/{url}');
  });
});
