import { describe, expect, it, vi } from 'vitest';
import type { StorageAreaLike } from './key-value-storage';
import { createKeyValueStorageForArea } from './key-value-storage';

function fakeArea(initial: Record<string, unknown> = {}): StorageAreaLike & {
  emit(changes: Record<string, unknown>): void;
} {
  const data = new Map(Object.entries(initial));
  const listeners = new Set<(changes: Record<string, unknown>) => void>();
  return {
    get: async (key) => (data.has(key) ? { [key]: data.get(key) } : {}),
    set: async (items) => {
      for (const [key, value] of Object.entries(items)) {
        data.set(key, value);
      }
    },
    remove: async (key) => {
      data.delete(key);
    },
    onChanged: {
      addListener: (listener) => listeners.add(listener),
      removeListener: (listener) => listeners.delete(listener),
    },
    emit: (changes) => {
      for (const listener of listeners) {
        listener(changes);
      }
    },
  };
}

describe('createKeyValueStorageForArea', () => {
  it('reads, writes and removes values through the storage area', async () => {
    const storage = createKeyValueStorageForArea(fakeArea({ present: 'yes' }));

    expect(await storage.get('present')).toBe('yes');
    expect(await storage.get('missing')).toBeUndefined();
    await storage.set('key', { a: 1 });
    expect(await storage.get('key')).toEqual({ a: 1 });
    await storage.remove('key');
    expect(await storage.get('key')).toBeUndefined();
  });

  it('notifies a subscriber only for its own key, until it unsubscribes', async () => {
    const area = fakeArea();
    const storage = createKeyValueStorageForArea(area);
    const listener = vi.fn();
    const unsubscribe = storage.onChange('projects', listener);

    area.emit({ releaseCache: { newValue: {} } });
    area.emit({ projects: { newValue: {} } });
    unsubscribe();
    area.emit({ projects: { newValue: {} } });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('surfaces a failing read, write and removal as STORAGE errors', async () => {
    const area = fakeArea();
    area.get = () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'));
    area.set = () => Promise.reject(new Error('set failed'));
    area.remove = () => Promise.reject(new Error('remove failed'));
    const storage = createKeyValueStorageForArea(area);

    await expect(storage.get('k')).rejects.toMatchObject({
      code: 'STORAGE',
      details: { key: 'k', operation: 'read' },
    });
    await expect(storage.set('k', 1)).rejects.toMatchObject({
      code: 'STORAGE',
      details: { operation: 'write' },
    });
    await expect(storage.remove('k')).rejects.toMatchObject({
      code: 'STORAGE',
      details: { operation: 'remove' },
    });
  });

  it('keeps the original failure as the error cause', async () => {
    const cause = new Error('boom');
    const area = fakeArea();
    area.get = () => Promise.reject(cause);

    const error = await createKeyValueStorageForArea(area)
      .get('k')
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as { cause?: unknown }).cause).toBe(cause);
  });
});
