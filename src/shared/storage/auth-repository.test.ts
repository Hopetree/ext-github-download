import { describe, expect, it } from 'vitest';
import { STORAGE_KEYS } from '../constants';
import { createMemoryKeyValueStorage } from '../../testing/memory-key-value-storage';
import { createSlowKeyValueStorage } from '../../testing/slow-key-value-storage';
import { AuthRepository, normalizeToken } from './auth-repository';

const token = 'github_pat_11ABCDEFG0exampleTokenValue';

describe('AuthRepository', () => {
  it('has no token before one is configured', async () => {
    expect(await new AuthRepository(createMemoryKeyValueStorage()).get()).toEqual({
      token: null,
      login: null,
    });
  });

  it('stores the token together with the login it was verified with', async () => {
    const repository = new AuthRepository(createMemoryKeyValueStorage());

    await repository.save(token, 'octocat');

    expect(await repository.get()).toEqual({ token, login: 'octocat' });
    expect(await repository.getToken()).toBe(token);
  });

  it('clears the token again', async () => {
    const repository = new AuthRepository(createMemoryKeyValueStorage());
    await repository.save(token, 'octocat');

    await repository.clear();

    expect(await repository.get()).toEqual({ token: null, login: null });
  });

  it('trims a pasted token and refuses one with inner whitespace', async () => {
    const repository = new AuthRepository(createMemoryKeyValueStorage());

    await repository.save(`  ${token}\n`, 'octocat');
    expect(await repository.getToken()).toBe(token);

    await expect(repository.save('github pat with spaces', null)).rejects.toMatchObject({
      code: 'INVALID_INPUT',
    });
  });

  it('keeps the newest token when saves arrive at once', async () => {
    const repository = new AuthRepository(createSlowKeyValueStorage());

    await Promise.all([
      repository.save('token-one', null),
      repository.save('token-two', null),
      repository.save(token, 'octocat'),
    ]);

    expect(await repository.get()).toEqual({ token, login: 'octocat' });
  });

  it('falls back to "no token" when the stored document is unusable', async () => {
    const storage = createMemoryKeyValueStorage();
    await storage.set(STORAGE_KEYS.auth, { version: 1, token: 42 });

    expect(await new AuthRepository(storage).get()).toEqual({ token: null, login: null });
    expect(await storage.get(STORAGE_KEYS.auth)).toEqual({
      version: 1,
      token: null,
      login: null,
    });
  });
});

describe('normalizeToken', () => {
  it('keeps a token unchanged after trimming', () => {
    expect(normalizeToken(` ${token} `)).toBe(token);
  });

  it.each([[''], ['   '], ['a b'], ['x'.repeat(256)]])('rejects %j', (value) => {
    expect(() => normalizeToken(value)).toThrowError(
      expect.objectContaining({ code: 'INVALID_INPUT' }),
    );
  });
});
